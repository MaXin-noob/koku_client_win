import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Button, Input, Modal, Tag, TextArea, Toast } from '@douyinfe/semi-ui';
import type { AdminChannel, KukoUser, StorageFile } from '../api';
import {
  cleanupAdminStorage,
  createAdminChannel,
  deleteAdminChannel,
  deleteAdminStorageFile,
  friendlyError,
  getServerSettings,
  listAdminChannels,
  listAdminStorageFiles,
  listAdminUsers,
  reorderAdminChannels,
  setUserAdmin,
  setUserTag,
  updateAdminChannel,
  updateServerAnnouncement,
  updateServerNotice,
  updateServerName,
  uploadChannelIcon,
} from '../api';
import './admin-page.css';

interface AdminPageProps {
  user: KukoUser;
  sessionToken: string;
  onBack: () => void;
  onAnnouncementChange?: (announcement: string) => void;
  onServerNameChange?: (serverName: string) => void;
  onUserTagChange?: (userId: number, tag: string) => void;
}

type AdminTab = 'channels' | 'users' | 'announcement' | 'storage';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

export default function AdminPage({
  user,
  sessionToken,
  onBack,
  onAnnouncementChange,
  onServerNameChange,
  onUserTagChange,
}: AdminPageProps) {
  const [tab, setTab] = useState<AdminTab>('channels');

  const [channels, setChannels] = useState<AdminChannel[]>([]);
  const [channelsLoading, setChannelsLoading] = useState(true);
  const [channelsError, setChannelsError] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [settingsChannelId, setSettingsChannelId] = useState<string | null>(null);
  const [settingsName, setSettingsName] = useState('');
  const [settingsIcon, setSettingsIcon] = useState('');
  const [settingsDescription, setSettingsDescription] = useState('');
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsIconUploading, setSettingsIconUploading] = useState(false);
  const [reordering, setReordering] = useState(false);
  const settingsIconFileRef = useRef<HTMLInputElement | null>(null);

  const [users, setUsers] = useState<KukoUser[]>([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState('');
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [tagEditingId, setTagEditingId] = useState<number | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const [tagSavingId, setTagSavingId] = useState<number | null>(null);

  const [announcement, setAnnouncement] = useState('');
  const [notice, setNotice] = useState('');
  const [serverName, setServerName] = useState('KUKO');
  const [announcementLoading, setAnnouncementLoading] = useState(true);
  const [announcementError, setAnnouncementError] = useState('');
  const [announcementSaving, setAnnouncementSaving] = useState(false);
  const savedServerSettingsRef = useRef({ serverName: 'KUKO', announcement: '', notice: '' });

  const [storageItems, setStorageItems] = useState<StorageFile[]>([]);
  const [storageTotal, setStorageTotal] = useState(0);
  const [storageTotalSize, setStorageTotalSize] = useState(0);
  const [storageOldCount, setStorageOldCount] = useState(0);
  const [storageOldSize, setStorageOldSize] = useState(0);
  const [storageOldDays, setStorageOldDays] = useState(60);
  const [storageLoading, setStorageLoading] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [storageCleaning, setStorageCleaning] = useState(false);
  const [storageDeletingKey, setStorageDeletingKey] = useState<string | null>(null);

  const loadChannels = async () => {
    setChannelsLoading(true);
    setChannelsError('');
    try {
      const result = await listAdminChannels(sessionToken);
      setChannels(result.items ?? []);
    } catch (error) {
      setChannelsError(friendlyError(error));
    } finally {
      setChannelsLoading(false);
    }
  };

  const loadUsers = async () => {
    setUsersLoading(true);
    setUsersError('');
    try {
      const result = await listAdminUsers(sessionToken);
      setUsers(result.items ?? []);
    } catch (error) {
      setUsersError(friendlyError(error));
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    void loadChannels();
    void loadUsers();
  }, []);

  const loadAnnouncement = async () => {
    setAnnouncementLoading(true);
    setAnnouncementError('');
    try {
      const result = await getServerSettings(sessionToken);
      setServerName(result.serverName ?? '');
      setAnnouncement(result.announcement ?? '');
      setNotice(result.notice ?? '');
      savedServerSettingsRef.current = {
        serverName: result.serverName ?? '',
        announcement: result.announcement ?? '',
        notice: result.notice ?? '',
      };
    } catch (error) {
      setAnnouncementError(friendlyError(error));
    } finally {
      setAnnouncementLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'announcement') void loadAnnouncement();
    if (tab === 'storage') void loadStorage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const loadStorage = async () => {
    setStorageLoading(true);
    setStorageError('');
    try {
      const result = await listAdminStorageFiles(sessionToken);
      setStorageItems(result.items ?? []);
      setStorageTotal(result.total ?? 0);
      setStorageTotalSize(result.totalSize ?? 0);
      setStorageOldCount(result.oldCount ?? 0);
      setStorageOldSize(result.oldSize ?? 0);
      setStorageOldDays(result.oldDays ?? 60);
    } catch (error) {
      setStorageError(friendlyError(error));
    } finally {
      setStorageLoading(false);
    }
  };

  const handleCleanupStorage = () => {
    Modal.confirm({
      title: '清理 60 天前的文件',
      content: `将清理 ${storageOldCount} 个文件，释放 ${formatBytes(storageOldSize)}。此操作不可撤销。`,
      okText: '确认清理',
      cancelText: '取消',
      onOk: async () => {
        setStorageCleaning(true);
        try {
          const result = await cleanupAdminStorage(sessionToken);
          Toast.success(`已清理 ${result.deleted} 个文件，释放 ${formatBytes(result.freedBytes)}`);
          await loadStorage();
        } catch (error) {
          Toast.error(friendlyError(error));
        } finally {
          setStorageCleaning(false);
        }
      },
    });
  };

  const handleDeleteStorageFile = (file: StorageFile) => {
    Modal.confirm({
      title: '删除文件',
      content: `确定删除「${file.key}」吗？此操作不可撤销。`,
      okText: '确认删除',
      cancelText: '取消',
      onOk: async () => {
        setStorageDeletingKey(file.key);
        try {
          await deleteAdminStorageFile(sessionToken, file.key);
          Toast.success('文件已删除');
          await loadStorage();
        } catch (error) {
          Toast.error(friendlyError(error));
        } finally {
          setStorageDeletingKey(null);
        }
      },
    });
  };

  const handleSaveServerSettings = async () => {
    const name = serverName.trim();
    if (!name) {
      Toast.warning('请输入服务器名称');
      return;
    }
    if (Array.from(name).length > 30) {
      Toast.warning('服务器名称不能超过 30 个字');
      return;
    }
    if (announcement.length > 200) {
      Toast.warning('服务器介绍不能超过 200 字');
      return;
    }
    if (notice.length > 200) {
      Toast.warning('服务器公告不能超过 200 字');
      return;
    }
    setAnnouncementSaving(true);
    const previous = savedServerSettingsRef.current;
    const succeeded: Array<'name' | 'announcement' | 'notice'> = [];
    let rollbackFailed = false;
    try {
      const nameResult = await updateServerName(sessionToken, name);
      const savedServerName = nameResult.serverName ?? name;
      succeeded.push('name');
      setServerName(savedServerName);
      const announcementResult = await updateServerAnnouncement(sessionToken, announcement);
      const savedAnnouncement = announcementResult.announcement ?? '';
      succeeded.push('announcement');
      setAnnouncement(savedAnnouncement);
      const noticeResult = await updateServerNotice(sessionToken, notice);
      const savedNotice = noticeResult.notice ?? '';
      succeeded.push('notice');
      setNotice(savedNotice);
      savedServerSettingsRef.current = {
        serverName: savedServerName,
        announcement: savedAnnouncement,
        notice: savedNotice,
      };
      onServerNameChange?.(savedServerName);
      onAnnouncementChange?.(savedAnnouncement);
      Toast.success('服务器设置已保存');
    } catch (error) {
      // 三个 PATCH 串行执行，失败时按逆序尽力回滚已成功的修改，避免只改了一半。
      if (succeeded.includes('notice')) {
        try {
          await updateServerNotice(sessionToken, previous.notice);
        } catch (rollbackError) {
          rollbackFailed = true;
          console.error('回滚服务器公告失败：', rollbackError);
        }
      }
      if (succeeded.includes('announcement')) {
        try {
          await updateServerAnnouncement(sessionToken, previous.announcement);
        } catch (rollbackError) {
          rollbackFailed = true;
          console.error('回滚服务器介绍失败：', rollbackError);
        }
      }
      if (succeeded.includes('name')) {
        try {
          await updateServerName(sessionToken, previous.serverName);
        } catch (rollbackError) {
          rollbackFailed = true;
          console.error('回滚服务器名称失败：', rollbackError);
        }
      }
      setServerName(previous.serverName);
      setAnnouncement(previous.announcement);
      setNotice(previous.notice);
      onServerNameChange?.(previous.serverName);
      onAnnouncementChange?.(previous.announcement);
      const rollbackMessage =
        succeeded.length === 0
          ? '（未保存任何修改）'
          : rollbackFailed
            ? '（部分修改回滚失败，请刷新后确认设置）'
            : `（已回滚 ${succeeded.length} 项已保存的修改）`;
      Toast.error(`${friendlyError(error)}${rollbackMessage}`);
    } finally {
      setAnnouncementSaving(false);
    }
  };

  const handleCreate = async () => {
    const name = newChannelName.trim();
    if (!name) {
      Toast.warning('请输入频道名称');
      return;
    }
    setCreating(true);
    try {
      await createAdminChannel(sessionToken, { name });
      setNewChannelName('');
      Toast.success('频道已创建');
      await loadChannels();
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setCreating(false);
    }
  };

  const startRename = (channel: AdminChannel) => {
    setEditingId(channel.id);
    setEditingName(channel.name);
  };

  const cancelRename = () => {
    setEditingId(null);
    setEditingName('');
  };

  const handleRename = async () => {
    if (editingId === null) return;
    const name = editingName.trim();
    if (!name) {
      Toast.warning('请输入频道名称');
      return;
    }
    setRenamingId(editingId);
    try {
      await updateAdminChannel(sessionToken, editingId, { name });
      setEditingId(null);
      setEditingName('');
      Toast.success('频道已重命名');
      await loadChannels();
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setRenamingId(null);
    }
  };

  const startChannelSettings = (channel: AdminChannel) => {
    setSettingsChannelId(channel.id);
    setSettingsName(channel.name);
    setSettingsIcon(channel.icon ?? '');
    setSettingsDescription(channel.description ?? '');
  };

  const closeChannelSettings = () => {
    if (settingsSaving) return;
    setSettingsChannelId(null);
  };

  const handleSaveChannelSettings = async () => {
    if (settingsChannelId === null) return;
    const name = settingsName.trim();
    const description = settingsDescription.trim();
    if (!name) {
      Toast.warning('请输入频道名称');
      return;
    }
    if (description.length > 200) {
      Toast.warning('频道介绍不能超过 200 字');
      return;
    }
    setSettingsSaving(true);
    try {
      await updateAdminChannel(sessionToken, settingsChannelId, {
        name,
        icon: settingsIcon.trim(),
        description,
      });
      Toast.success('频道设置已保存');
      setSettingsChannelId(null);
      await loadChannels();
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleUploadChannelIcon = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || settingsChannelId === null) return;
    if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type)) {
      Toast.warning('仅支持 JPEG、PNG、GIF、WebP 图片');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      Toast.warning('图标文件不能超过 5 MiB');
      return;
    }
    setSettingsIconUploading(true);
    try {
      const result = await uploadChannelIcon(sessionToken, settingsChannelId, file);
      setSettingsIcon(result.iconUrl ?? result.channel.icon ?? '');
      Toast.success('频道图标已上传');
      await loadChannels();
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setSettingsIconUploading(false);
    }
  };

  const handleMoveChannel = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= channels.length || reordering) return;
    const reordered = [...channels];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setReordering(true);
    try {
      const result = await reorderAdminChannels(sessionToken, reordered.map((channel) => channel.id));
      setChannels(result.items ?? []);
      Toast.success('频道顺序已保存');
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setReordering(false);
    }
  };

  const handleDelete = (channel: AdminChannel) => {
    Modal.confirm({
      title: '删除频道',
      content: `确定要删除频道「${channel.name}」吗？此操作不可恢复。`,
      okText: '删除',
      cancelText: '取消',
      onOk: async () => {
        setDeletingId(channel.id);
        try {
          await deleteAdminChannel(sessionToken, channel.id);
          Toast.success('频道已删除');
          await loadChannels();
        } catch (error) {
          Toast.error(friendlyError(error));
        } finally {
          setDeletingId(null);
        }
      },
    });
  };

  const handleToggleAdmin = async (target: KukoUser) => {
    if (target.id === user.id) {
      Toast.warning('不能修改自己的管理员权限');
      return;
    }
    const next = !target.isAdmin;
    setTogglingId(target.id);
    try {
      await setUserAdmin(sessionToken, target.id, next);
      Toast.success(next ? '已设为管理员' : '已取消管理员');
      await loadUsers();
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setTogglingId(null);
    }
  };

  const handleSaveTag = async (target: KukoUser) => {
    setTagSavingId(target.id);
    try {
      const nextTag = tagDraft.trim();
      await setUserTag(sessionToken, target.id, nextTag);
      onUserTagChange?.(target.id, nextTag);
      Toast.success('已更新用户标签');
      setTagEditingId(null);
      await loadUsers();
    } catch (error) {
      Toast.error(friendlyError(error));
    } finally {
      setTagSavingId(null);
    }
  };

  return (
    <div className="mp-shell ad-page-shell">
      <div className="ad-page">
        <div className="ad-head">
          <Button className="ad-back" theme="borderless" type="tertiary" onClick={onBack}>
            ← 返回
          </Button>
          <h1 className="ad-title">服务器设置</h1>
          <span className="ad-who">当前管理员：{user.email}</span>
        </div>

        <div className="ad-tabs" role="tablist" aria-label="管理后台功能">
          <Button
            htmlType="button"
            role="tab"
            aria-selected={tab === 'channels'}
            className={`ad-tab${tab === 'channels' ? ' is-active' : ''}`}
            theme="borderless"
            type="tertiary"
            onClick={() => setTab('channels')}
          >
            频道管理
          </Button>
          <Button
            htmlType="button"
            role="tab"
            aria-selected={tab === 'users'}
            className={`ad-tab${tab === 'users' ? ' is-active' : ''}`}
            theme="borderless"
            type="tertiary"
            onClick={() => setTab('users')}
          >
            用户管理
          </Button>
          <Button
            htmlType="button"
            role="tab"
            aria-selected={tab === 'announcement'}
            className={`ad-tab${tab === 'announcement' ? ' is-active' : ''}`}
            theme="borderless"
            type="tertiary"
            onClick={() => setTab('announcement')}
          >
            服务器设置
          </Button>
          <Button
            htmlType="button"
            role="tab"
            aria-selected={tab === 'storage'}
            className={`ad-tab${tab === 'storage' ? ' is-active' : ''}`}
            theme="borderless"
            type="tertiary"
            onClick={() => setTab('storage')}
          >
            存储设置
          </Button>
        </div>

        {tab === 'channels' ? (
          <section className="ad-panel" aria-label="频道管理">
            <div className="ad-toolbar">
              <Input
                aria-label="新频道名称"
                placeholder="输入新频道名称"
                value={newChannelName}
                onChange={setNewChannelName}
                maxLength={64}
                composition
                onEnterPress={(e) => {
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  void handleCreate();
                }}
              />
              <Button theme="solid" type="primary" loading={creating} onClick={() => void handleCreate()}>
                新建频道
              </Button>
              <Button
                theme="borderless"
                type="tertiary"
                disabled={channelsLoading}
                onClick={() => void loadChannels()}
              >
                刷新
              </Button>
            </div>

            {channelsError && <div className="ad-error">{channelsError}</div>}
            {channelsLoading ? (
              <div className="ad-muted">加载中…</div>
            ) : channels.length === 0 ? (
              <div className="ad-muted">暂无频道</div>
            ) : (
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>频道名称</th>
                    <th>ID</th>
                    <th>成员数</th>
                    <th className="ad-col-actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {channels.map((channel, index) => (
                    <tr key={channel.id}>
                      <td>
                        {editingId === channel.id ? (
                          <Input
                            aria-label="修改频道名称"
                            value={editingName}
                            onChange={setEditingName}
                            size="small"
                            composition
                            onEnterPress={(e) => {
                              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                              void handleRename();
                            }}
                          />
                        ) : (
                          channel.name
                        )}
                      </td>
                      <td className="ad-id">{channel.id}</td>
                      <td>{channel.memberCount ?? 0}</td>
                      <td className="ad-col-actions">
                        <Button
                          size="small"
                          theme="borderless"
                          type="tertiary"
                          disabled={index === 0 || reordering}
                          onClick={() => void handleMoveChannel(index, -1)}
                          aria-label={`上移 ${channel.name}`}
                        >
                          上移
                        </Button>
                        <Button
                          size="small"
                          theme="borderless"
                          type="tertiary"
                          disabled={index === channels.length - 1 || reordering}
                          onClick={() => void handleMoveChannel(index, 1)}
                          aria-label={`下移 ${channel.name}`}
                        >
                          下移
                        </Button>
                        {editingId === channel.id ? (
                          <>
                            <Button
                              size="small"
                              theme="solid"
                              type="primary"
                              loading={renamingId === channel.id}
                              onClick={() => void handleRename()}
                            >
                              保存
                            </Button>
                            <Button size="small" theme="borderless" type="tertiary" onClick={cancelRename}>
                              取消
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button size="small" onClick={() => startChannelSettings(channel)}>
                              频道设置
                            </Button>
                            <Button size="small" onClick={() => startRename(channel)}>
                              重命名
                            </Button>
                            <Button
                              size="small"
                              type="danger"
                              loading={deletingId === channel.id}
                              onClick={() => handleDelete(channel)}
                            >
                              删除
                            </Button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ) : tab === 'users' ? (
          <section className="ad-panel" aria-label="用户管理">
            <div className="ad-toolbar">
              <span className="ad-hint">共 {users.length} 位用户</span>
              <Button
                theme="borderless"
                type="tertiary"
                disabled={usersLoading}
                onClick={() => void loadUsers()}
              >
                刷新
              </Button>
            </div>

            {usersError && <div className="ad-error">{usersError}</div>}
            {usersLoading ? (
              <div className="ad-muted">加载中…</div>
            ) : users.length === 0 ? (
              <div className="ad-muted">暂无用户</div>
            ) : (
              <table className="ad-table">
                <thead>
                  <tr>
                    <th>邮箱</th>
                    <th>用户名</th>
                    <th>用户标签</th>
                    <th>是否管理员</th>
                    <th className="ad-col-actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((item) => (
                    <tr key={item.id}>
                      <td>{item.email}</td>
                      <td>{item.username || '—'}</td>
                      <td>
                        {tagEditingId === item.id ? (
                          <div className="ad-tag-editor">
                            <Input
                              size="small"
                              value={tagDraft}
                              onChange={setTagDraft}
                              maxLength={30}
                              composition
                              getValueLength={(v) => Array.from(v).length}
                              placeholder="输入用户标签"
                              aria-label="用户标签"
                              onEnterPress={(e) => {
                                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                void handleSaveTag(item);
                              }}
                            />
                            <Button
                              size="small"
                              theme="solid"
                              type="primary"
                              loading={tagSavingId === item.id}
                              onClick={() => void handleSaveTag(item)}
                            >
                              保存
                            </Button>
                            <Button
                              size="small"
                              theme="borderless"
                              type="tertiary"
                              onClick={() => setTagEditingId(null)}
                            >
                              取消
                            </Button>
                          </div>
                        ) : (
                          <div className="ad-tag-view">
                            <span className="ad-tag-text">{item.tag?.trim() || '—'}</span>
                            <Button
                              size="small"
                              theme="borderless"
                              type="tertiary"
                              onClick={() => {
                                setTagEditingId(item.id);
                                setTagDraft(item.tag ?? '');
                              }}
                            >
                              编辑
                            </Button>
                          </div>
                        )}
                      </td>
                      <td>
                        <Tag color={item.isAdmin ? 'green' : 'grey'} size="small" type="light">
                          {item.isAdmin ? '管理员' : '普通用户'}
                        </Tag>
                      </td>
                      <td className="ad-col-actions">
                        <Button
                          size="small"
                          theme={item.isAdmin ? 'borderless' : 'solid'}
                          type={item.isAdmin ? 'danger' : 'primary'}
                          loading={togglingId === item.id}
                          disabled={item.id === user.id}
                          onClick={() => void handleToggleAdmin(item)}
                        >
                          {item.isAdmin ? '取消管理员' : '设为管理员'}
                        </Button>
                        {item.id === user.id && <span className="ad-self">当前账号</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        ) : tab === 'announcement' ? (
          <section className="ad-panel" aria-label="服务器设置">
            <div className="ad-hint">服务器名称显示在左上角；服务器介绍会一直显示在左侧服务器连接卡上，留空则显示“暂无公告”。</div>
            {announcementError && <div className="ad-error">{announcementError}</div>}
            {announcementLoading ? (
              <div className="ad-muted">加载中…</div>
            ) : (
              <>
                <label className="ad-channel-field">
                  <span className="ad-channel-label">服务器名称</span>
                  <Input
                    aria-label="服务器名称"
                    placeholder="请输入服务器名称"
                    value={serverName}
                    onChange={setServerName}
                    maxLength={30}
                    composition
                  />
                </label>
                <div className="ad-announcement-meta">
                  <span className="ad-hint">最多 30 字，必填</span>
                  <span>{serverName.length} / 30</span>
                </div>
                <div className="ad-channel-field">
                  <span className="ad-channel-label">服务器介绍</span>
                  <TextArea
                    className="ad-announcement-input"
                    aria-label="服务器介绍"
                    composition
                    placeholder="输入服务器介绍（最多 200 字，支持 Markdown 语法）"
                    value={announcement}
                    onChange={setAnnouncement}
                    maxLength={200}
                    autosize={{ minRows: 4, maxRows: 8 }}
                  />
                </div>
                <div className="ad-announcement-meta">
                  <span className="ad-hint">最多 200 字，可留空</span>
                  <span>{announcement.length} / 200</span>
                </div>
                <div className="ad-channel-field">
                  <span className="ad-channel-label">服务器公告</span>
                  <TextArea
                    className="ad-announcement-input"
                    aria-label="服务器公告"
                    composition
                    placeholder="输入服务器公告（最多 200 字，支持 Markdown 语法）"
                    value={notice}
                    onChange={setNotice}
                    maxLength={200}
                    autosize={{ minRows: 4, maxRows: 8 }}
                  />
                </div>
                <div className="ad-announcement-meta">
                  <span className="ad-hint">服务器公告会显示在右下角，5 秒后自动关闭</span>
                  <span>{notice.length} / 200</span>
                </div>
                <div className="ad-announcement-actions">
                  <Button
                    theme="borderless"
                    type="tertiary"
                    disabled={announcementLoading}
                    onClick={() => void loadAnnouncement()}
                  >
                    重新加载
                  </Button>
                  <Button
                    theme="solid"
                    type="primary"
                    loading={announcementSaving}
                    onClick={() => void handleSaveServerSettings()}
                  >
                    保存服务器设置
                  </Button>
                </div>
              </>
            )}
          </section>
        ) : (
          <section className="ad-panel" aria-label="存储设置">
            <div className="ad-storage-summary">
              <div className="ad-storage-counts">
                <span className="ad-storage-total">
                  共 {storageTotal} 个文件 · {formatBytes(storageTotalSize)}
                </span>
                <span className="ad-storage-old">
                  {storageOldDays} 天前：{storageOldCount} 个 / {formatBytes(storageOldSize)}
                </span>
              </div>
              <div className="ad-storage-actions">
                <Button
                  theme="borderless"
                  type="tertiary"
                  disabled={storageLoading}
                  onClick={() => void loadStorage()}
                >
                  刷新
                </Button>
                <Button
                  theme="solid"
                  type="danger"
                  loading={storageCleaning}
                  disabled={storageLoading || storageOldCount === 0 || storageCleaning}
                  onClick={handleCleanupStorage}
                >
                  一键清理 60 天前文件
                </Button>
              </div>
            </div>
            {storageError && <div className="ad-error">{storageError}</div>}
            {storageLoading ? (
              <div className="ad-muted">加载中…</div>
            ) : storageItems.length === 0 ? (
              <div className="ad-muted">暂无文件</div>
            ) : (
              <table className="ad-table ad-storage-table">
                <thead>
                  <tr>
                    <th>文件</th>
                    <th>大小</th>
                    <th>最后修改时间</th>
                    <th className="ad-col-actions">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {storageItems.map((file) => (
                    <tr key={file.key}>
                      <td>
                        {file.url ? (
                          <a
                            className="ad-storage-key"
                            href={file.url}
                            target="_blank"
                            rel="noreferrer"
                            title={file.key}
                          >
                            {file.key}
                          </a>
                        ) : (
                          <span className="ad-storage-key" title={file.key}>
                            {file.key}
                          </span>
                        )}
                      </td>
                      <td>{formatBytes(file.size)}</td>
                      <td>{new Date(file.lastModified * 1000).toLocaleString()}</td>
                      <td className="ad-col-actions">
                        <Button
                          size="small"
                          theme="borderless"
                          type="danger"
                          loading={storageDeletingKey === file.key}
                          disabled={storageDeletingKey !== null || storageCleaning}
                          onClick={() => handleDeleteStorageFile(file)}
                        >
                          删除
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}
      </div>
      <Modal
        className="ad-channel-settings-modal"
        title="频道设置"
        visible={settingsChannelId !== null}
        onCancel={closeChannelSettings}
        onOk={() => void handleSaveChannelSettings()}
        okText="保存"
        cancelText="取消"
        confirmLoading={settingsSaving}
        maskClosable={!settingsSaving}
      >
        <div className="ad-channel-form">
          <label className="ad-channel-field">
            <span className="ad-channel-label">频道名称</span>
            <Input
              aria-label="频道名称"
              value={settingsName}
              onChange={setSettingsName}
              maxLength={64}
              composition
              placeholder="请输入频道名称"
            />
          </label>
          <label className="ad-channel-field">
            <span className="ad-channel-label">频道图标</span>
            <Input
              aria-label="频道图标"
              value={settingsIcon}
              onChange={setSettingsIcon}
              composition
              placeholder="emoji 或图片 URL（留空为无）"
            />
            <div className="ad-channel-icon-upload">
              <input
                ref={settingsIconFileRef}
                className="ad-channel-icon-file"
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                onChange={(event) => void handleUploadChannelIcon(event)}
              />
              <Button
                size="small"
                loading={settingsIconUploading}
                disabled={settingsSaving || settingsIconUploading}
                onClick={() => settingsIconFileRef.current?.click()}
              >
                上传图标
              </Button>
            </div>
            <span className="ad-channel-help">支持 emoji 或图片 URL，留空则不显示</span>
          </label>
          <label className="ad-channel-field">
            <span className="ad-channel-label">频道介绍</span>
            <TextArea
              aria-label="频道介绍"
              composition
              value={settingsDescription}
              onChange={setSettingsDescription}
              placeholder="请输入频道介绍（最多 200 字，支持 Markdown 语法）"
              maxLength={200}
              autosize={{ minRows: 3, maxRows: 6 }}
            />
            <span className="ad-channel-help ad-channel-counter">{settingsDescription.length} / 200</span>
          </label>
        </div>
      </Modal>
    </div>
  );
}
