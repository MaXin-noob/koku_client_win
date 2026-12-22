import { useEffect, useState } from 'react';
import {
  Avatar,
  Button,
  Checkbox,
  Input,
  Modal,
  Select,
  Spin,
  Tabs,
  Tag,
  TextArea,
  Toast,
} from '@douyinfe/semi-ui';
import {
  banRoomMember,
  createRoomRole,
  deleteRoomRole,
  friendlyError,
  listRoomAuditLogs,
  listRoomBans,
  listRoomRoles,
  muteRoomMember,
  setRoomMemberRoles,
  unbanRoomMember,
  updateRoomRole,
  type RoomAuditLog,
  type RoomBan,
  type RoomMember,
  type RoomRole,
} from '../api';
import { permissionLabel, ROOM_PERMISSION_OPTIONS } from '../roomPermissions';
import './room-permission.css';

const AUDIT_PAGE_SIZE = 50;

const AUDIT_ACTION_LABELS: Record<string, string> = {
  'room.create': '创建房间',
  'room.update': '修改房间',
  'room.delete': '删除房间',
  'member.join': '加入房间',
  'member.leave': '离开房间',
  'member.kick': '踢出成员',
  'member.ban': '封禁成员',
  'member.unban': '解封成员',
  'member.mute': '禁音',
  'member.unmute': '解除禁麦',
  'member.roles.set': '设置成员角色',
  'member.role.set': '设置成员角色',
  'role.create': '创建角色',
  'role.update': '修改角色',
  'role.delete': '删除角色',
  'rtc.token.issue': '签发语音令牌',
  'admin.channel.update': '修改频道',
  'admin.channel.delete': '删除频道',
  'admin.server_notice.update': '修改公告',
};

function displayUser(id: number | null | undefined, name?: string | null): string {
  const trimmed = (name ?? '').trim();
  if (trimmed) return trimmed;
  if (id === null || id === undefined) return '—';
  return `用户 #${id}`;
}

function initialOf(name: string): string {
  return (name.trim().slice(0, 1) || '?').toUpperCase();
}

function formatDateTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  return new Date(seconds * 1000).toLocaleString('zh-CN', { hour12: false });
}

function formatExpiry(expiresAt: number | null | undefined): string {
  if (expiresAt === null) return '永久';
  return formatDateTime(expiresAt);
}

function formatAuditDetail(detail: unknown): string {
  if (detail === null || detail === undefined) return '—';
  if (typeof detail === 'string') return detail;
  try {
    const text = JSON.stringify(detail);
    return text === '{}' ? '—' : text;
  } catch {
    return String(detail);
  }
}

interface RoomPermissionDialogProps {
  visible: boolean;
  sessionToken: string;
  roomId: string;
  roomName?: string;
  permissions: string[];
  onClose: () => void;
}

/** 房间权限管理：角色管理 / 封禁列表 / 审计日志。 */
export default function RoomPermissionDialog({
  visible,
  sessionToken,
  roomId,
  roomName,
  permissions,
  onClose,
}: RoomPermissionDialogProps) {
  const canManageRoles = permissions.includes('role.manage');
  const canManageBans = permissions.includes('room.member.ban');
  const canViewBans = canManageBans || permissions.includes('audit.view');
  const canViewAudit = permissions.includes('audit.view');

  const tabList = [
    ...(canManageRoles ? [{ itemKey: 'roles', tab: '角色管理' }] : []),
    ...(canViewBans ? [{ itemKey: 'bans', tab: '封禁列表' }] : []),
    ...(canViewAudit ? [{ itemKey: 'audit', tab: '审计日志' }] : []),
  ];
  const defaultTab = tabList[0]?.itemKey ?? '';
  const [activeTab, setActiveTab] = useState('');

  const [roles, setRoles] = useState<RoomRole[]>([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [rolesError, setRolesError] = useState<string | null>(null);

  const [bans, setBans] = useState<RoomBan[]>([]);
  const [bansLoading, setBansLoading] = useState(false);
  const [bansError, setBansError] = useState<string | null>(null);

  const [auditItems, setAuditItems] = useState<RoomAuditLog[]>([]);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditLoadingMore, setAuditLoadingMore] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [roleEditorVisible, setRoleEditorVisible] = useState(false);
  const [editingRole, setEditingRole] = useState<RoomRole | null>(null);

  const reloadRoles = async () => {
    if (!canManageRoles) return;
    setRolesLoading(true);
    setRolesError(null);
    try {
      const data = await listRoomRoles(sessionToken, roomId);
      setRoles(data.items ?? []);
    } catch (error) {
      setRolesError(friendlyError(error));
    } finally {
      setRolesLoading(false);
    }
  };

  const reloadBans = async () => {
    if (!canViewBans) return;
    setBansLoading(true);
    setBansError(null);
    try {
      const data = await listRoomBans(sessionToken, roomId);
      setBans(data.items ?? []);
    } catch (error) {
      setBansError(friendlyError(error));
    } finally {
      setBansLoading(false);
    }
  };

  const reloadAudit = async (append = false) => {
    if (!canViewAudit) return;
    const offset = append ? auditItems.length : 0;
    if (append) setAuditLoadingMore(true);
    else setAuditLoading(true);
    setAuditError(null);
    try {
      const data = await listRoomAuditLogs(sessionToken, roomId, {
        limit: AUDIT_PAGE_SIZE,
        offset,
      });
      const items = data.items ?? [];
      setAuditItems((prev) => (append ? [...prev, ...items] : items));
      setAuditTotal(Number(data.total ?? items.length));
    } catch (error) {
      setAuditError(friendlyError(error));
    } finally {
      if (append) setAuditLoadingMore(false);
      else setAuditLoading(false);
    }
  };

  useEffect(() => {
    if (!visible) return;
    setActiveTab(defaultTab);
    void reloadRoles();
    void reloadBans();
    void reloadAudit();
    // 每次重新打开弹窗都从服务端拉取最新数据。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, roomId, defaultTab]);

  const sortedRoles = [...roles].sort((a, b) => b.priority - a.priority || a.id - b.id);
  const hasMoreAudit = auditItems.length < auditTotal;

  const requestDeleteRole = (role: RoomRole) => {
    Modal.confirm({
      title: '删除角色',
      content: `确定删除角色「${role.name}」吗？该角色会从所有成员身上移除。`,
      okText: '删除',
      cancelText: '取消',
      onOk: async () => {
        try {
          await deleteRoomRole(sessionToken, roomId, role.id);
          Toast.success('角色已删除');
          await reloadRoles();
        } catch (error) {
          Toast.error(friendlyError(error));
        }
      },
    });
  };

  const requestUnban = (ban: RoomBan) => {
    const name = displayUser(ban.userId, ban.username);
    Modal.confirm({
      title: '解除封禁',
      content: `确定解除对 ${name} 的封禁吗？`,
      okText: '解封',
      cancelText: '取消',
      onOk: async () => {
        try {
          await unbanRoomMember(sessionToken, roomId, ban.userId);
          Toast.success(`已解除对 ${name} 的封禁`);
          await reloadBans();
        } catch (error) {
          Toast.error(friendlyError(error));
        }
      },
    });
  };

  const title = `权限管理 · ${roomName?.trim() || roomId}`;

  return (
    <>
      <Modal
        className="rp-modal"
        title={title}
        visible={visible}
        onCancel={onClose}
        footer={null}
        width={980}
        maskClosable={true}
      >
        <div className="rp-dialog-body">
          {tabList.length === 0 ? (
            <div className="rp-empty">没有可用的权限管理项</div>
          ) : (
            <Tabs
              className="rp-tabs"
              type="button"
              activeKey={activeTab}
              onChange={(key) => setActiveTab(String(key))}
              tabList={tabList}
            />
          )}

          {activeTab === 'roles' && canManageRoles && (
            <div className="rp-section">
              <div className="rp-toolbar">
                <span className="rp-summary">共 {roles.length} 个角色</span>
                <div className="rp-toolbar-actions">
                  <Button size="small" onClick={() => void reloadRoles()}>
                    刷新
                  </Button>
                  <Button
                    size="small"
                    theme="solid"
                    type="primary"
                    onClick={() => {
                      setEditingRole(null);
                      setRoleEditorVisible(true);
                    }}
                  >
                    新建角色
                  </Button>
                </div>
              </div>
              {rolesLoading ? (
                <div className="rp-loading">
                  <Spin size="small" />
                </div>
              ) : rolesError ? (
                <div className="rp-error">
                  <span>{rolesError}</span>
                  <Button size="small" onClick={() => void reloadRoles()}>
                    重试
                  </Button>
                </div>
              ) : sortedRoles.length === 0 ? (
                <div className="rp-empty">暂无角色</div>
              ) : (
                <div className="rp-table-wrap">
                  <table className="rp-table">
                    <thead>
                      <tr>
                        <th>角色名称</th>
                        <th>优先级</th>
                        <th>成员数</th>
                        <th>权限</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedRoles.map((role) => (
                        <tr key={role.id}>
                          <td>
                            <span className="rp-role-name">{role.name}</span>
                            {role.isDefault && (
                              <Tag size="small" color="green" className="rp-role-default">
                                默认
                              </Tag>
                            )}
                          </td>
                          <td>{role.priority}</td>
                          <td>{typeof role.memberCount === 'number' ? role.memberCount : '—'}</td>
                          <td>
                            <div className="rp-perm-tags">
                              {(role.permissions ?? []).map((permission) => (
                                <Tag size="small" key={permission} className="rp-perm-tag">
                                  {permissionLabel(permission)}
                                </Tag>
                              ))}
                            </div>
                          </td>
                          <td>
                            <div className="rp-actions">
                              <Button
                                size="small"
                                theme="borderless"
                                type="primary"
                                onClick={() => {
                                  setEditingRole(role);
                                  setRoleEditorVisible(true);
                                }}
                              >
                                编辑
                              </Button>
                              <Button
                                size="small"
                                theme="borderless"
                                type="danger"
                                disabled={role.isDefault}
                                title={role.isDefault ? '默认角色不可删除' : undefined}
                                onClick={() => requestDeleteRole(role)}
                              >
                                删除
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'bans' && canViewBans && (
            <div className="rp-section">
              <div className="rp-toolbar">
                <span className="rp-summary">共 {bans.length} 条封禁记录</span>
                <div className="rp-toolbar-actions">
                  <Button size="small" onClick={() => void reloadBans()}>
                    刷新
                  </Button>
                </div>
              </div>
              {bansLoading ? (
                <div className="rp-loading">
                  <Spin size="small" />
                </div>
              ) : bansError ? (
                <div className="rp-error">
                  <span>{bansError}</span>
                  <Button size="small" onClick={() => void reloadBans()}>
                    重试
                  </Button>
                </div>
              ) : bans.length === 0 ? (
                <div className="rp-empty">暂无封禁记录</div>
              ) : (
                <div className="rp-table-wrap">
                  <table className="rp-table">
                    <thead>
                      <tr>
                        <th>用户</th>
                        <th>理由</th>
                        <th>到期时间</th>
                        <th>操作人</th>
                        <th>封禁时间</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bans.map((ban) => {
                        const name = displayUser(ban.userId, ban.username);
                        return (
                          <tr key={ban.userId}>
                            <td>
                              <div className="rp-user-cell">
                                <Avatar size="small" src={ban.avatar || undefined}>
                                  {initialOf(name)}
                                </Avatar>
                                <span className="rp-user-name">{name}</span>
                                <span className="rp-user-id">#{ban.userId}</span>
                              </div>
                            </td>
                            <td>{ban.reason?.trim() || '—'}</td>
                            <td>{formatExpiry(ban.expiresAt)}</td>
                            <td>{displayUser(ban.bannedBy, ban.bannedByName)}</td>
                            <td>{formatDateTime(ban.createdAt)}</td>
                            <td>
                              {canManageBans ? (
                                <Button
                                  size="small"
                                  theme="borderless"
                                  type="primary"
                                  onClick={() => requestUnban(ban)}
                                >
                                  解封
                                </Button>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeTab === 'audit' && canViewAudit && (
            <div className="rp-section">
              <div className="rp-toolbar">
                <span className="rp-summary">共 {auditTotal} 条审计日志</span>
                <div className="rp-toolbar-actions">
                  <Button size="small" onClick={() => void reloadAudit()}>
                    刷新
                  </Button>
                </div>
              </div>
              {auditLoading ? (
                <div className="rp-loading">
                  <Spin size="small" />
                </div>
              ) : auditError ? (
                <div className="rp-error">
                  <span>{auditError}</span>
                  <Button size="small" onClick={() => void reloadAudit()}>
                    重试
                  </Button>
                </div>
              ) : auditItems.length === 0 ? (
                <div className="rp-empty">暂无审计日志</div>
              ) : (
                <div className="rp-table-wrap">
                  <table className="rp-table">
                    <thead>
                      <tr>
                        <th>时间</th>
                        <th>操作人</th>
                        <th>动作</th>
                        <th>目标</th>
                        <th>详情</th>
                      </tr>
                    </thead>
                    <tbody>
                      {auditItems.map((entry) => (
                        <tr key={entry.id}>
                          <td className="rp-nowrap">{formatDateTime(entry.createdAt)}</td>
                          <td>{displayUser(entry.actorId, entry.actorName)}</td>
                          <td>
                            <span title={entry.action}>
                              {AUDIT_ACTION_LABELS[entry.action] ?? entry.action}
                            </span>
                          </td>
                          <td>
                            {entry.targetId === null || entry.targetId === undefined
                              ? '—'
                              : displayUser(entry.targetId, entry.targetName)}
                          </td>
                          <td className="rp-audit-detail">{formatAuditDetail(entry.detail)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="rp-more-row">
                    <span className="rp-more-hint">
                      已显示 {auditItems.length} / {auditTotal}
                    </span>
                    {hasMoreAudit && (
                      <Button
                        size="small"
                        loading={auditLoadingMore}
                        onClick={() => void reloadAudit(true)}
                      >
                        加载更多
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      <RoleEditorDialog
        visible={roleEditorVisible}
        role={editingRole}
        sessionToken={sessionToken}
        roomId={roomId}
        onCancel={() => {
          setRoleEditorVisible(false);
          setEditingRole(null);
        }}
        onSaved={() => {
          setRoleEditorVisible(false);
          setEditingRole(null);
          void reloadRoles();
        }}
      />
    </>
  );
}

interface RoleEditorDialogProps {
  visible: boolean;
  role: RoomRole | null;
  sessionToken: string;
  roomId: string;
  onCancel: () => void;
  onSaved: () => void;
}

function RoleEditorDialog({
  visible,
  role,
  sessionToken,
  roomId,
  onCancel,
  onSaved,
}: RoleEditorDialogProps) {
  const [name, setName] = useState('');
  const [priority, setPriority] = useState('0');
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(role?.name ?? '');
    setPriority(String(role?.priority ?? 0));
    setSelectedPermissions(role?.permissions ?? []);
  }, [visible, role]);

  const togglePermission = (value: string, checked: boolean) => {
    setSelectedPermissions((prev) => {
      if (checked) return prev.includes(value) ? prev : [...prev, value];
      return prev.filter((item) => item !== value);
    });
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      Toast.warning('请输入角色名称');
      return;
    }
    if (Array.from(trimmedName).length > 32) {
      Toast.warning('角色名称不能超过 32 个字符');
      return;
    }
    const priorityValue = Number(priority);
    if (!Number.isInteger(priorityValue)) {
      Toast.warning('优先级必须是整数');
      return;
    }
    setSaving(true);
    try {
      const input = { name: trimmedName, priority: priorityValue, permissions: selectedPermissions };
      if (role) await updateRoomRole(sessionToken, roomId, role.id, input);
      else await createRoomRole(sessionToken, roomId, input);
      Toast.success(role ? '角色已更新' : '角色已创建');
      onSaved();
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      className="rp-modal"
      title={role ? `编辑角色 · ${role.name}` : '新建角色'}
      visible={visible}
      onCancel={onCancel}
      onOk={() => void handleSave()}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      width={620}
      maskClosable={!saving}
    >
      <div className="rp-role-editor">
        <div className="rp-field">
          <span className="rp-field-label">角色名称</span>
          <Input
            value={name}
            maxLength={32}
            placeholder="例如：dj"
            onChange={(value) => setName(value)}
          />
        </div>
        <div className="rp-field">
          <span className="rp-field-label">优先级</span>
          <Input
            value={priority}
            placeholder="0"
            onChange={(value) => setPriority(value)}
          />
          <span className="rp-help">数值越大级别越高；不能设置高于自己的级别。</span>
        </div>
        <div className="rp-field">
          <span className="rp-field-label">权限（{selectedPermissions.length} / {ROOM_PERMISSION_OPTIONS.length}）</span>
          <div className="rp-perm-grid">
            {ROOM_PERMISSION_OPTIONS.map((option) => (
              <Checkbox
                key={option.value}
                className="rp-perm-option"
                checked={selectedPermissions.includes(option.value)}
                onChange={(event) => togglePermission(option.value, Boolean(event.target.checked))}
              >
                <span className="rp-perm-option-text">
                  <span className="rp-perm-option-title">
                    {option.label}
                    <code className="rp-perm-code">{option.value}</code>
                  </span>
                  <span className="rp-perm-option-desc">{option.description}</span>
                </span>
              </Checkbox>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

interface MemberRoleDialogProps {
  visible: boolean;
  sessionToken: string;
  roomId: string;
  member: RoomMember;
  onClose: () => void;
  onSuccess?: () => void;
}

/** 给成员分配角色（全量覆盖 roleIds）。 */
export function MemberRoleDialog({
  visible,
  sessionToken,
  roomId,
  member,
  onClose,
  onSuccess,
}: MemberRoleDialogProps) {
  const [roles, setRoles] = useState<RoomRole[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSelected((member.roles ?? []).map((role) => role.id));
    setError(null);
    setLoading(true);
    listRoomRoles(sessionToken, roomId)
      .then((data) => setRoles(data.items ?? []))
      .catch((err) => setError(friendlyError(err)))
      .finally(() => setLoading(false));
  }, [visible, roomId, member]);

  const toggle = (roleId: number, checked: boolean) => {
    setSelected((prev) => {
      if (checked) return prev.includes(roleId) ? prev : [...prev, roleId];
      return prev.filter((id) => id !== roleId);
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await setRoomMemberRoles(sessionToken, roomId, member.userId, selected);
      Toast.success(`已更新 ${member.username} 的角色`);
      onSuccess?.();
      onClose();
    } catch (err) {
      Toast.error(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      className="rp-modal"
      title={`修改角色 · ${member.username}`}
      visible={visible}
      onCancel={onClose}
      onOk={() => void handleSave()}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      width={560}
      maskClosable={!saving}
    >
      <div className="rp-role-pick">
        <p className="rp-help">勾选该成员拥有的角色（全量覆盖）。当前成员：{member.username}（#{member.userId}）</p>
        {loading ? (
          <div className="rp-loading">
            <Spin size="small" />
          </div>
        ) : error ? (
          <div className="rp-error">{error}</div>
        ) : roles.length === 0 ? (
          <div className="rp-empty">没有可分配的角色</div>
        ) : (
          <div className="rp-role-list">
            {roles.map((role) => (
              <Checkbox
                key={role.id}
                className="rp-role-option"
                checked={selected.includes(role.id)}
                onChange={(event) => toggle(role.id, Boolean(event.target.checked))}
              >
                <span className="rp-role-option-name">{role.name}</span>
                <span className="rp-role-option-meta">优先级 {role.priority}</span>
              </Checkbox>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

interface MemberBanDialogProps {
  visible: boolean;
  sessionToken: string;
  roomId: string;
  member: RoomMember;
  onClose: () => void;
  onSuccess?: () => void;
}

const BAN_DURATION_OPTIONS = [
  { value: 10, label: '10 秒' },
  { value: 60, label: '1 分钟' },
  { value: 600, label: '10 分钟' },
  { value: 3600, label: '1 小时' },
  { value: 86400, label: '1 天' },
  { value: 604800, label: '7 天' },
  { value: 0, label: '永久' },
];

/** 封禁成员：时长（秒） + 理由。 */
export function MemberBanDialog({
  visible,
  sessionToken,
  roomId,
  member,
  onClose,
  onSuccess,
}: MemberBanDialogProps) {
  const [seconds, setSeconds] = useState(86400);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSeconds(86400);
    setReason('');
  }, [visible, member]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await banRoomMember(sessionToken, roomId, member.userId, {
        seconds,
        reason: reason.trim() || undefined,
      });
      Toast.success(`已封禁 ${member.username}`);
      onSuccess?.();
      onClose();
    } catch (err) {
      Toast.error(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      className="rp-modal"
      title={`封禁成员 · ${member.username}`}
      visible={visible}
      onCancel={onClose}
      onOk={() => void handleSave()}
      okText="封禁"
      cancelText="取消"
      confirmLoading={saving}
      width={520}
      maskClosable={!saving}
    >
      <div className="rp-form">
        <div className="rp-field">
          <span className="rp-field-label">封禁时长</span>
          <Select
            id="rp-ban-duration"
            className="rp-field-select"
            value={seconds}
            onChange={(value) => setSeconds(Number(value))}
          >
            {BAN_DURATION_OPTIONS.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
        </div>
        <div className="rp-field">
          <span className="rp-field-label">理由（可选）</span>
          <TextArea
            value={reason}
            maxCount={200}
            maxLength={200}
            autosize
            placeholder="填写封禁原因"
            onChange={(value) => setReason(value)}
          />
        </div>
        <p className="rp-help">
          将封禁 {member.username}（#{member.userId}）。封禁后该用户无法进入房间。
        </p>
      </div>
    </Modal>
  );
}

interface MemberMuteDialogProps {
  visible: boolean;
  sessionToken: string;
  roomId: string;
  member: RoomMember;
  kind: 'audio' | 'video';
  onClose: () => void;
  onSuccess?: () => void;
}

const MUTE_DURATION_OPTIONS = [
  { value: 60, label: '1 分钟' },
  { value: 300, label: '5 分钟' },
  { value: 1800, label: '30 分钟' },
  { value: 3600, label: '1 小时' },
  { value: 86400, label: '1 天' },
  { value: 259200, label: '3 天' },
  { value: 0, label: '永久' },
];

/** 禁音 / 禁视频。 */
export function MemberMuteDialog({
  visible,
  sessionToken,
  roomId,
  member,
  kind,
  onClose,
  onSuccess,
}: MemberMuteDialogProps) {
  const [seconds, setSeconds] = useState(300);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSeconds(300);
  }, [visible, member, kind]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await muteRoomMember(sessionToken, roomId, member.userId, {
        audio: kind === 'audio',
        video: kind === 'video',
        seconds,
      });
      Toast.success(kind === 'audio' ? `已禁音 ${member.username}` : `已禁视频 ${member.username}`);
      onSuccess?.();
      onClose();
    } catch (err) {
      Toast.error(friendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      className="rp-modal"
      title={`${kind === 'audio' ? '禁音' : '禁视频'} · ${member.username}`}
      visible={visible}
      onCancel={onClose}
      onOk={() => void handleSave()}
      okText={kind === 'audio' ? '禁音' : '禁视频'}
      cancelText="取消"
      confirmLoading={saving}
      width={480}
      maskClosable={!saving}
    >
      <div className="rp-form">
        <div className="rp-field">
          <span className="rp-field-label">时长</span>
          <Select
            id="rp-mute-duration"
            className="rp-field-select"
            value={seconds}
            onChange={(value) => setSeconds(Number(value))}
          >
            {MUTE_DURATION_OPTIONS.map((option) => (
              <Select.Option key={option.value} value={option.value}>
                {option.label}
              </Select.Option>
            ))}
          </Select>
        </div>
        <p className="rp-help">
          将{kind === 'audio' ? '禁音' : '禁止发布视频'} {member.username}（#{member.userId}）。
        </p>
      </div>
    </Modal>
  );
}
