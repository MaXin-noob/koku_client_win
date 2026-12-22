import { useEffect, useRef, useState } from 'react';
import { Button } from '@douyinfe/semi-ui';
import { friendlyError, verifyVaptcha } from '../api';
import { VAPTCHA_VID, VaptchaController, VaptchaError, isVaptchaConfigured } from '../vaptcha';

interface Props {
  open: boolean;
  email: string;
  onCancel: () => void;
  onVerified: (ticket: string) => void;
}

type Phase = 'loading' | 'verifying' | 'error' | 'success';

const CONTAINER_ID = 'vaptcha-container';

function errorMessage(error: unknown): string {
  if (error instanceof VaptchaError) return error.message;
  return friendlyError(error);
}

/** VAPTCHA V4 人机验证弹窗：初始化 SDK → 自动发起验证（页面内 iframe 浮层）→ 服务端换取 ticket → onVerified(ticket)。 */
export default function VaptchaVerification({ open, email, onCancel, onVerified }: Props) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const controllerRef = useRef<VaptchaController | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPhase('loading');
    setMessage('');
    if (!isVaptchaConfigured()) {
      setPhase('error');
      setMessage('人机验证未配置，暂时无法继续');
      return;
    }
    const controller = new VaptchaController(`#${CONTAINER_ID}`);
    controllerRef.current = controller;
    void (async () => {
      try {
        await controller.init();
      } catch (error) {
        if (cancelled) return;
        setPhase('error');
        setMessage(errorMessage(error));
        return;
      }
      if (cancelled) return;
      // 初始化成功后自动发起验证，不再需要用户先点一次「开始验证」
      setPhase('verifying');
      let challenge;
      try {
        challenge = await controller.validate();
      } catch (error) {
        if (cancelled) return;
        setPhase('error');
        setMessage(errorMessage(error));
        void controller.reset();
        return;
      }
      if (cancelled) return;
      try {
        const result = await verifyVaptcha(
          email,
          VAPTCHA_VID,
          challenge.token,
          challenge.knock,
          challenge.dfu,
          challenge.ip,
        );
        if (cancelled) return;
        if (!result || typeof result.ticket !== 'string' || !result.ticket) {
          throw new Error('人机验证未返回有效凭证，请重试');
        }
        setPhase('success');
        setMessage('验证通过，正在继续…');
        onVerified(result.ticket);
      } catch (error) {
        if (cancelled) return;
        setPhase('error');
        setMessage(errorMessage(error));
        void controller.reset();
      }
    })();
    return () => {
      cancelled = true;
      if (controllerRef.current === controller) controllerRef.current = null;
      void controller.dispose();
    };
    // 只在打开切换或点击「重试」时重新初始化；email/onVerified 在弹窗打开期间不变
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, attempt]);

  if (!open) return null;

  const configured = isVaptchaConfigured();

  return (
    <div className="vaptcha-overlay">
      <div className="vaptcha-modal" role="dialog" aria-modal="true" aria-labelledby="vaptcha-title">
        <Button
          className="vaptcha-close"
          htmlType="button"
          theme="borderless"
          type="tertiary"
          aria-label="关闭"
          onClick={onCancel}
        >
          ×
        </Button>
        <h2 id="vaptcha-title" className="vaptcha-title">
          安全验证
        </h2>
        <p className="vaptcha-desc">请完成人机验证，以继续{email ? ` ${email} ` : ''}的操作</p>

        <div id={CONTAINER_ID} className="vaptcha-container" />

        <div className={`vaptcha-status ${phase}`} aria-live="polite">
          {phase === 'loading' && '正在加载人机验证…'}
          {phase === 'verifying' && '请完成人机验证'}
          {phase === 'error' && message}
          {phase === 'success' && message}
        </div>

        <div className="vaptcha-actions">
          <Button
            htmlType="button"
            className="vaptcha-cancel"
            theme="borderless"
            type="tertiary"
            onClick={onCancel}
          >
            取消
          </Button>
          {phase === 'error' && configured && (
            <Button
              htmlType="button"
              className="vaptcha-start btn-semi"
              theme="solid"
              type="primary"
              onClick={() => setAttempt((value) => value + 1)}
            >
              重试
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
