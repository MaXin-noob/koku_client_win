import cloudbase from '@cloudbase/js-sdk';

const CLOUDBASE_ENV_ID =
  (import.meta.env.VITE_CLOUDBASE_ENV_ID as string | undefined) || 'mcp-d8g7q8ars1c8af365';
const CLOUDBASE_PUBLISHABLE_KEY =
  (import.meta.env.VITE_CLOUDBASE_PUBLISHABLE_KEY as string | undefined) || '';

let cloudbaseApp: ReturnType<typeof cloudbase.init> | null = null;

function getCloudBaseAuth() {
  if (!CLOUDBASE_PUBLISHABLE_KEY) {
    throw new Error('CloudBase 登录未配置，请检查 VITE_CLOUDBASE_PUBLISHABLE_KEY');
  }
  if (!cloudbaseApp) {
    cloudbaseApp = cloudbase.init({
      env: CLOUDBASE_ENV_ID,
      region: 'ap-shanghai',
      accessKey: CLOUDBASE_PUBLISHABLE_KEY,
      auth: { detectSessionInUrl: true },
    });
  }
  return cloudbaseApp.auth;
}

function readCloudBaseError(error: unknown, fallback: string): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback;
}

async function readAccessToken(auth: ReturnType<typeof getCloudBaseAuth>): Promise<string> {
  // 按 CloudBase v3 文档：用 getSession 判断会话是否有效（不要用已弃用的 getLoginState）。
  const { data, error } = await auth.getSession();
  if (error) throw new Error(readCloudBaseError(error, 'CloudBase 登录失败'));
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error('CloudBase 未返回登录会话，请重试');
  return accessToken;
}

/** 用 CloudBase 邮箱 + 密码登录，成功后返回 CloudBase access_token。 */
export async function signInWithCloudBase(email: string, password: string): Promise<string> {
  const auth = getCloudBaseAuth();
  const { data, error } = await auth.signInWithPassword({ email, password });
  if (error) throw new Error(readCloudBaseError(error, 'CloudBase 登录失败'));
  return data.session?.access_token || (await readAccessToken(auth));
}

/** 发送 CloudBase 邮箱注册验证码（内部是 signUp）。返回的 handle 用于校验验证码完成注册。 */
export interface CloudBaseSignUpHandle {
  verifyOtp(token: string): Promise<string>;
}

export async function signUpWithCloudBase(email: string, password: string): Promise<CloudBaseSignUpHandle> {
  const auth = getCloudBaseAuth();
  let verification;
  try {
    verification = await auth.getVerification({ email, usage: 'email' });
  } catch (error) {
    throw new Error(readCloudBaseError(error, '发送验证码失败'));
  }
  const verificationId = verification.verification_id;
  if (!verificationId) throw new Error('CloudBase 未返回邮箱验证码，请重试');
  const isUser = Boolean(verification.is_user);

  return {
    verifyOtp: async (token: string) => {
      let verified;
      try {
        verified = await auth.verify({ verification_id: verificationId, verification_code: token });
      } catch (error) {
        throw new Error(readCloudBaseError(error, '验证码错误或已过期'));
      }
      const verificationToken = verified.verification_token;
      if (!verificationToken) throw new Error('CloudBase 未返回验证凭证，请重试');
      try {
        if (isUser) {
          await auth.signIn({ username: email, verification_token: verificationToken });
        } else {
          // 显式带上 password 和 verification_token 完成注册（SDK 的 signUp(email,password) 快捷路径不能可靠落库密码）
          await auth.signUp({ email, password, verification_token: verificationToken });
        }
      } catch (error) {
        throw new Error(readCloudBaseError(error, isUser ? '验证码登录失败' : '注册失败，请重试'));
      }

      if (!isUser) {
        // 邮箱验证码注册后 CloudBase 未保存 password，已登录态下用同一 verification_token 申请 sudo 后补设密码
        try {
          const sudo = await auth.sudo({ verification_token: verificationToken });
          if (!sudo.sudo_token) throw new Error('未取得密码设置凭证');
          await auth.setPassword({ new_password: password, sudo_token: sudo.sudo_token });
        } catch (error) {
          throw new Error(readCloudBaseError(error, '注册成功，但设置密码失败，请重试'));
        }
      }

      const resultToken = await readAccessToken(auth);
      if (!resultToken) throw new Error('CloudBase 注册成功但未取得登录会话，请重新登录');
      return resultToken;
    },
  };
}

/** 用 CloudBase 当前登录账号修改密码（按旧密码校验，走 SDK 的 resetPasswordForOld）。 */
export async function changeCloudBasePassword(oldPassword: string, newPassword: string): Promise<void> {
  const auth = getCloudBaseAuth();
  const result = await auth.resetPasswordForOld({ old_password: oldPassword, new_password: newPassword });
  if (result.error) throw new Error(readCloudBaseError(result.error, '修改密码失败'));
}
