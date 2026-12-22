import { Avatar, Button, Slider } from '@douyinfe/semi-ui';
import type { RoomMember } from '../api';
import './user-card.css';

interface UserCardProps {
  member: RoomMember;
  channelName: string;
  isMe?: boolean;
  /** 个人音量（0–2，0 = 单独静音），缺省 1。 */
  volume?: number;
  onVolume?: (v: number) => void;
  /** 戳一戳这个人（右上角按钮）；不传则不显示，自己的卡片也不显示。 */
  onPoke?: () => void;
}

const PERMISSION_LABELS: Record<string, string> = {
  'room.manage': '管理频道',
  'room.member.invite': '邀请成员',
  'room.member.kick': '踢出成员',
  'room.member.ban': '封禁成员',
  'voice.listen': '收听语音',
  'voice.speak': '语音发言',
  'voice.video': '视频发言',
  'voice.mute_others': '禁言他人',
  'role.manage': '管理角色',
  'audit.view': '查看审计',
};

function permissionSummary(permissions?: string[]): string {
  const labels = (permissions ?? [])
    .filter((item) => item.trim())
    .map((item) => PERMISSION_LABELS[item] ?? item);
  if (labels.length === 0) return '暂无权限信息';
  return labels.length > 4 ? `${labels.slice(0, 4).join('、')} 等 ${labels.length} 项` : labels.join('、');
}

function avatarInitial(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '?';
}

/** 悬停成员时显示的用户资料卡（参考 huixiang UserCard 的布局）。 */
export default function UserCard({
  member,
  channelName,
  isMe = false,
  volume = 1,
  onVolume,
  onPoke,
}: UserCardProps) {
  const tag = member.tag?.trim() ?? '';
  const roleNames = (member.roles ?? []).map((role) => role.name).filter((name) => name.trim().length > 0);
  const pct = Math.round(Math.min(2, Math.max(0, volume)) * 100);

  return (
    <div className="user-card">
      <div className="user-card-head">
        <Avatar
          size="extra-large"
          src={member.avatar || undefined}
          className="user-card-avatar"
          style={{ background: 'var(--mp-green, #00b42a)' }}
        >
          {avatarInitial(member.username)}
        </Avatar>
        <div className="user-card-ident">
          <div className="user-card-name" title={member.username}>
            {member.username}
            {isMe && <span className="user-card-me">我</span>}
          </div>
          <div className="user-card-badges">
            <span className={`uc-badge ${member.online === false ? 'uc-offline' : 'uc-online'}`}>
              {member.online === false ? '离线' : '在线'}
            </span>
            {member.away && <span className="uc-badge uc-away">离开</span>}
            {tag && <span className="uc-badge uc-tag-badge">{tag}</span>}
          </div>
        </div>
        {!isMe && onPoke && (
          <Button
            htmlType="button"
            className="uc-poke"
            onClick={(event) => {
              event.stopPropagation();
              onPoke();
            }}
            title="戳一戳"
          >
            戳一戳
          </Button>
        )}
      </div>

      <dl className="user-card-rows">
        <div className="uc-row">
          <dt>频道</dt>
          <dd>{channelName || '—'}</dd>
        </div>
        <div className="uc-row">
          <dt>身份组</dt>
          <dd className="uc-groups">
            {roleNames.length > 0 ? (
              roleNames.map((name) => (
                <span className="uc-group" key={name}>
                  {name}
                </span>
              ))
            ) : (
              '暂无身份组'
            )}
          </dd>
        </div>
        <div className="uc-row">
          <dt>标签</dt>
          <dd className="uc-tag">{tag || '暂无标签'}</dd>
        </div>
        <div className="uc-row">
          <dt>权限</dt>
          <dd className="uc-perms">{permissionSummary(member.permissions)}</dd>
        </div>
        {!isMe && onVolume ? (
          <div className="uc-row uc-vol">
            <dt>音量</dt>
            <dd>
              <Slider
                className="uc-vol-range"
                min={0}
                max={200}
                step={5}
                value={pct}
                onChange={(value) => onVolume(Number(value) / 100)}
                aria-label="个人音量"
              />
              <span className="uc-vol-pct">{pct}%</span>
            </dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}
