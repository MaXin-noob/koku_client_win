/** 房间 RBAC 的 10 个权限及中文说明，与 kuko_server/docs/API.md §1.4 保持一致。 */

export interface RoomPermissionOption {
  value: string;
  label: string;
  description: string;
}

export const ROOM_PERMISSION_OPTIONS: RoomPermissionOption[] = [
  { value: 'room.manage', label: '管理房间', description: '修改房间信息（改名等）' },
  { value: 'room.member.invite', label: '邀请成员', description: '直接用 userId 添加成员' },
  { value: 'room.member.kick', label: '踢出成员', description: '将成员踢出频道（不封禁）' },
  { value: 'room.member.ban', label: '封禁/解封', description: '封禁、解封成员并查看封禁列表' },
  { value: 'voice.listen', label: '收听语音', description: '订阅语音，也是领取 RTC Token 的必需权限' },
  { value: 'voice.speak', label: '发布音频', description: '发布音频/数据流' },
  { value: 'voice.video', label: '发布视频', description: '在 voice.speak 基础上额外允许发布视频' },
  { value: 'voice.mute_others', label: '禁麦他人', description: '禁麦 / 解除禁麦' },
  { value: 'role.manage', label: '角色管理', description: '管理角色并给成员分配角色' },
  { value: 'audit.view', label: '查看审计日志', description: '查看审计日志与封禁列表' },
];

const PERMISSION_LABEL = new Map(ROOM_PERMISSION_OPTIONS.map((option) => [option.value, option.label]));

export function permissionLabel(value: string): string {
  return PERMISSION_LABEL.get(value) ?? value;
}
