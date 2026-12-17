import { defaults, defaultWidgets, modules, rights } from '@shared/options';
import type { Access } from '@shared/types';
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CloudUpload, Database, Download, HardDrive, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/contexts/auth';
import { Avatar, Badge, Button, Card, CardHead, Field, Input, Modal, PageLoader, Select } from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import type { User } from '@shared/types';

type TabKey = 'studio' | 'team' | 'backup' | 'permissions';

type StudioSettings = {
  name?: string;
  shortName?: string;
  slogan?: string;
  phone?: string;
  address?: string;
  businessHours?: string;
  depositRate?: number;
  wechat?: string;
};
type BackupInfo = { enabled?: boolean; lastBackupAt?: string; target?: string };
type BackupFile = { name: string; size: number; createdAt: string; deletable: boolean };

export function SettingsPage() {
  const { user, refresh } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = React.useState<TabKey>('studio');
  const [userOpen, setUserOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<User | null>(null);

  const { data, isLoading } = useQuery<{ studio: StudioSettings; backup: BackupInfo }>({
    queryKey: ['settings'],
    queryFn: () => api.get('/settings'),
  });
  const { data: users = [] } = useQuery<User[]>({ queryKey: ['users'], queryFn: () => api.get('/users') });
  const [removing, setRemoving] = React.useState<BackupFile | null>(null);
  const {
    data: backups,
    isError: backupError,
    refetch: retryBackups,
  } = useQuery<{ backup: BackupInfo; files: BackupFile[] }>({
    queryKey: ['backups'],
    queryFn: () => api.get('/settings/backups'),
    enabled: user?.role === 'owner' && tab === 'backup',
  });

  const [studio, setStudio] = React.useState<StudioSettings>({});
  React.useEffect(() => {
    if (data?.studio) setStudio(data.studio);
  }, [data]);

  const saveStudio = useMutation({
    mutationFn: (body: StudioSettings) => api.patch('/settings/studio', body),
    onSuccess: () => {
      toast.success('工作室信息已保存');
      queryClient.invalidateQueries({ queryKey: ['settings'] });
      queryClient.invalidateQueries({ queryKey: ['brand'] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const refreshBackups = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['backups'] }),
      queryClient.invalidateQueries({ queryKey: ['settings'] }),
    ]);
  const deleteBackup = useMutation({
    mutationFn: (file: BackupFile) => api.delete('/settings/backups/' + encodeURIComponent(file.name)),
    onSuccess: () => {
      setRemoving(null);
      toast.success('备份已删除');
      return refreshBackups();
    },
    onError: (error: Error) => {
      toast.error(error.message);
      if (error instanceof ApiError && error.status === 404) {
        setRemoving(null);
        void refreshBackups();
      }
    },
  });
  const runBackup = useMutation({
    mutationFn: () => api.post('/settings/backup'),
    onSuccess: () => {
      toast.success('备份已生成');
      return refreshBackups();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (user?.role !== 'owner') {
    return (
      <div className="page">
        <Card className="card-pad">
          <CardHead title="仅主理人可访问" subtitle="员工与备份设置需要主理人权限。" />
          <p style={{ fontSize: 11.5, color: 'var(--muted)' }}>如需修改权限，请联系工作室主理人。</p>
        </Card>
      </div>
    );
  }

  if (isLoading || !data)
    return (
      <div className="page">
        <PageLoader />
      </div>
    );

  const downloadExport = async () => {
    const payload = await api.get<any>('/settings/export');
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lumina-export-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="eyebrow">Studio Settings</div>
          <h1 className="page-title">工作室设置</h1>
          <p className="page-subtitle">品牌、员工、权限与数据安全，都在这里安顿好。</p>
        </div>
      </div>

      <div className="settings-grid">
        <div className="settings-nav">
          {[
            { key: 'studio', label: '工作室信息', icon: CloudUpload },
            { key: 'team', label: '员工与角色', icon: Users },
            { key: 'backup', label: '数据与备份', icon: Database },
            { key: 'permissions', label: '权限与总览', icon: ShieldCheck },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button key={item.key} className={tab === item.key ? 'active' : ''} onClick={() => setTab(item.key as TabKey)}>
                <Icon size={15} /> {item.label}
              </button>
            );
          })}
        </div>

        <div>
          {tab === 'studio' ? (
            <Card className="card-pad">
              <CardHead title="工作室信息" subtitle="品牌简称显示在登录页与侧栏。" />
              <div className="form-grid">
                <Field label="工作室名称">
                  <Input value={studio.name || ''} onChange={(e) => setStudio({ ...studio, name: e.target.value })} />
                </Field>
                <Field label="品牌简称">
                  <Input
                    value={studio.shortName || ''}
                    onChange={(e) => setStudio({ ...studio, shortName: e.target.value })}
                  />
                </Field>
                <Field label="联系电话">
                  <Input value={studio.phone || ''} onChange={(e) => setStudio({ ...studio, phone: e.target.value })} />
                </Field>
                <Field label="营业时间">
                  <Input
                    value={studio.businessHours || ''}
                    onChange={(e) => setStudio({ ...studio, businessHours: e.target.value })}
                  />
                </Field>
                <Field label="地址" className="span-2">
                  <Input value={studio.address || ''} onChange={(e) => setStudio({ ...studio, address: e.target.value })} />
                </Field>
                <Field label="品牌标语" className="span-2">
                  <Input value={studio.slogan || ''} onChange={(e) => setStudio({ ...studio, slogan: e.target.value })} />
                </Field>
                <Field label="默认定金比例（%）">
                  <Input
                    type="number"
                    value={studio.depositRate ?? 30}
                    onChange={(e) => setStudio({ ...studio, depositRate: Number(e.target.value) })}
                  />
                </Field>
                <Field label="客服微信">
                  <Input value={studio.wechat || ''} onChange={(e) => setStudio({ ...studio, wechat: e.target.value })} />
                </Field>
              </div>
              <div className="form-actions">
                <Button variant="primary" onClick={() => saveStudio.mutate(studio)} disabled={saveStudio.isPending}>
                  {saveStudio.isPending ? '保存中…' : '保存修改'}
                </Button>
              </div>
            </Card>
          ) : null}

          {tab === 'team' ? (
            <Card className="card-pad">
              <CardHead
                title="员工与角色"
                subtitle={`${users.filter((u) => u.active).length} 位在职员工`}
                action={
                  <Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={() => setUserOpen(true)}>
                    新增员工
                  </Button>
                }
              />
              <JobRate users={users} />
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>员工</th>
                      <th>账号</th>
                      <th>角色</th>
                      <th>工种 / 分成</th>
                      <th>手机号</th>
                      <th>状态</th>
                      <th style={{ textAlign: 'right' }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((item) => (
                      <tr key={item.id}>
                        <td data-label="员工">
                          <div className="cell-person">
                            <Avatar name={item.name} color={item.avatarColor} size="sm" />
                            <div>
                              <div className="name">{item.name}</div>
                              <div className="sub">{item.id.slice(0, 6)}</div>
                            </div>
                          </div>
                        </td>
                        <td data-label="账号">@{item.username}</td>
                        <td data-label="角色">
                          <Badge tone={item.role === 'owner' ? 'gold' : item.role === 'receptionist' ? 'blue' : 'neutral'}>
                            {item.role === 'owner' ? '主理人' : item.role === 'receptionist' ? '前台' : '摄影师'}
                          </Badge>
                        </td>
                        <td data-label="工种 / 分成">
                          {item.job} · {item.rate}%
                        </td>
                        <td data-label="手机号">{item.phone || '—'}</td>
                        <td data-label="状态">
                          <Badge tone={item.active ? 'green' : 'neutral'}>{item.active ? '在职' : '停用'}</Badge>
                        </td>
                        <td data-label="操作">
                          <div className="cell-actions">
                            <Button variant="ghost" size="sm" onClick={() => setEditingUser(item)}>
                              编辑
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}

          {tab === 'backup' ? (
            <div className="backup-panel">
              <Card className="card-pad">
                <CardHead
                  title="数据备份"
                  subtitle="快照保存在服务器本地，建议定期异地保存。"
                  action={
                    backups && (
                      <Badge tone={backups.files.length ? 'green' : 'amber'}>
                        {backups.files.length ? '已有本地快照' : '暂无本地快照'}
                      </Badge>
                    )
                  }
                />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
                  <div style={{ padding: 16, borderRadius: 14, background: 'var(--surface-2)' }}>
                    <div className="eyebrow">上次备份</div>
                    <div style={{ marginTop: 5, fontSize: 12, fontWeight: 600 }}>
                      {backups?.files[0] ? formatDateTime(backups.files[0].createdAt) : backups ? '尚未备份' : '—'}
                    </div>
                  </div>
                  <div style={{ padding: 16, borderRadius: 14, background: 'var(--surface-2)' }}>
                    <div className="eyebrow">备份目标</div>
                    <div style={{ marginTop: 5, fontSize: 12, fontWeight: 600 }}>{'本地快照 · data/backups'}</div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
                  <Button
                    variant="primary"
                    icon={<HardDrive size={15} />}
                    onClick={() => runBackup.mutate()}
                    disabled={runBackup.isPending || deleteBackup.isPending}
                  >
                    {runBackup.isPending ? '备份中…' : '立即生成备份'}
                  </Button>
                  <Button variant="secondary" icon={<Download size={15} />} onClick={downloadExport}>
                    导出业务数据
                  </Button>
                </div>
              </Card>
              <Card className="card-pad">
                <CardHead
                  title="备份记录"
                  subtitle={backups ? `${backups.files.length} 个本地快照` : backupError ? '加载失败' : '加载中'}
                />
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>文件名</th>
                        <th>大小</th>
                        <th>生成时间</th>
                        <th>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(backups?.files || []).map((file) => (
                        <tr key={file.name}>
                          <td data-label="文件名" className="cell-main">
                            {file.name}
                          </td>
                          <td data-label="大小">{(file.size / 1024).toFixed(1)} KB</td>
                          <td data-label="生成时间">{formatDateTime(file.createdAt)}</td>
                          <td data-label="操作">
                            {file.deletable ? (
                              <Button
                                size="sm"
                                variant="danger"
                                icon={<Trash2 size={15} />}
                                disabled={runBackup.isPending || deleteBackup.isPending}
                                onClick={() => setRemoving(file)}
                              >
                                删除
                              </Button>
                            ) : (
                              <span className="hint">只读</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {backupError ? (
                  <Button onClick={() => void retryBackups()}>重新加载备份</Button>
                ) : backups && !backups.files.length ? (
                  <div className="empty" style={{ padding: 24 }}>
                    <h4>还没有快照</h4>
                    <p>点击“立即生成备份”创建第一份。</p>
                  </div>
                ) : null}
              </Card>
            </div>
          ) : null}

          {tab === 'permissions' && <Permissions users={users} />}
        </div>
      </div>

      <Modal
        open={!!removing}
        onOpenChange={(open) => {
          if (!open && !deleteBackup.isPending) setRemoving(null);
        }}
        title="删除这份备份？"
        subtitle="删除后无法恢复此快照，当前业务数据不受影响。"
        footer={
          <>
            <Button disabled={deleteBackup.isPending} onClick={() => setRemoving(null)}>
              取消
            </Button>
            <Button
              variant="danger"
              disabled={deleteBackup.isPending}
              onClick={() => removing && deleteBackup.mutate(removing)}
            >
              {deleteBackup.isPending ? '删除中…' : '确认删除'}
            </Button>
          </>
        }
      >
        {removing && (
          <div className="detail-stack backup-info">
            <strong>{removing.name}</strong>
            <span>
              {formatDateTime(removing.createdAt)} · {(removing.size / 1024).toFixed(1)} KB
            </span>
            {backups?.files.length === 1 && <strong>这是最后一份本地备份。</strong>}
          </div>
        )}
      </Modal>

      <NewUserModal
        open={userOpen}
        onOpenChange={setUserOpen}
        onDone={() => {
          queryClient.invalidateQueries();
          setUserOpen(false);
        }}
      />
      <EditUserModal
        user={editingUser}
        onClose={() => setEditingUser(null)}
        onDone={() => {
          queryClient.invalidateQueries();
          setEditingUser(null);
          void refresh();
        }}
      />
    </div>
  );
}

function EditUserModal({ user, onClose, onDone }: { user: User | null; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = React.useState({
    job: '',
    rate: '0',
    name: '',
    role: 'receptionist',
    phone: '',
    password: '',
    active: true,
  });
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (user)
      setForm({
        job: user.job || '',
        rate: String(user.rate || 0),
        name: user.name,
        role: user.role,
        phone: user.phone || '',
        password: '',
        active: user.active,
      });
  }, [user]);
  const submit = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await api.patch(`/users/${user.id}`, {
        name: form.name,
        role: form.role,
        job: form.job,
        rate: form.rate,
        phone: form.phone,
        active: form.active,
        ...(form.password ? { password: form.password } : {}),
      });
      toast.success('员工信息已更新');
      onDone();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={!!user}
      onOpenChange={(open) => !open && onClose()}
      title="编辑员工"
      subtitle={user ? `@${user.username}` : ''}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" disabled={saving} onClick={submit}>
            {saving ? '保存中…' : '保存修改'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="姓名">
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <JobFields job={form.job} rate={form.rate} change={(v) => setForm({ ...form, ...v })} />
        <Field label="角色">
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="receptionist">前台</option>
            <option value="photographer">摄影师</option>
            <option value="owner">主理人</option>
          </Select>
        </Field>
        <Field label="手机号">
          <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
        <Field label="重设密码" hint="留空则不修改">
          <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <Field label="状态" className="span-2">
          <Select value={form.active ? '1' : '0'} onChange={(e) => setForm({ ...form, active: e.target.value === '1' })}>
            <option value="1">在职</option>
            <option value="0">停用</option>
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

function NewUserModal({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const [form, setForm] = React.useState({
    job: '',
    rate: '0',
    name: '',
    username: '',
    password: '',
    role: 'receptionist',
    phone: '',
  });
  const [saving, setSaving] = React.useState(false);
  const submit = async () => {
    if (!form.name || !form.username || !form.password) {
      toast.error('请填写姓名、账号和密码');
      return;
    }
    setSaving(true);
    try {
      await api.post('/users', form);
      toast.success('员工已创建');
      setForm({ job: '', rate: '0', name: '', username: '', password: '', role: 'receptionist', phone: '' });
      onDone();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="新增员工"
      subtitle="为团队开一个账号，并分配角色。"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" disabled={saving} onClick={submit}>
            {saving ? '保存中…' : '创建员工'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="姓名" required>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label="登录账号" required>
          <Input
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            placeholder="例如：front2"
          />
        </Field>
        <Field label="初始密码" required>
          <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        <JobFields job={form.job} rate={form.rate} change={(v) => setForm({ ...form, ...v })} />
        <Field label="角色">
          <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="receptionist">前台</option>
            <option value="photographer">摄影师</option>
            <option value="owner">主理人</option>
          </Select>
        </Field>
        <Field label="手机号" className="span-2">
          <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function JobFields({
  job,
  rate,
  change,
}: {
  job: string;
  rate: string;
  change: (v: Partial<{ job: string; rate: string }>) => void;
}) {
  const { data = [] } = useQuery<User[]>({ queryKey: ['users'], queryFn: () => api.get('/users') });
  return (
    <>
      <Field label="工种" hint="同工种默认沿用已有比例，可单独覆盖">
        <Input
          list="jobs"
          value={job}
          placeholder="留空随角色"
          onChange={(e) => {
            const job = e.target.value;
            const existing = data.find((u) => u.job === job);
            change({ job, ...(existing ? { rate: String(existing.rate) } : {}) });
          }}
        />
        <datalist id="jobs">
          {[...new Set(['摄影师', '造型师', '修图师', '前台', '制作', ...data.map((u) => u.job)])].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </datalist>
      </Field>
      <Field label="项目分成（%）" hint="只影响后续开单">
        <Input type="number" min="0" max="100" step="0.01" value={rate} onChange={(e) => change({ rate: e.target.value })} />
      </Field>
    </>
  );
}
type Config = { roles: Record<string, Access>; widgets: Record<string, string[]> };
function Permissions({ users }: { users: User[] }) {
  const { refresh } = useAuth(),
    client = useQueryClient();
  const { data, error } = useQuery<Config>({ queryKey: ['permissions'], queryFn: () => api.get('/permissions') });
  const [draft, set] = React.useState<Config>();
  const save = useMutation({
    mutationFn: () => api.patch('/permissions', draft),
    onSuccess: async () => {
      await refresh();
      void client.invalidateQueries();
      toast.success('权限与总览已保存');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const roles = ['receptionist', 'photographer'] as const;
  React.useEffect(() => {
    if (data && users.length && !draft) {
      const widgets = { ...data.widgets };
      for (const u of users) if (u.job && !Object.hasOwn(widgets, u.job)) widgets[u.job] = defaultWidgets(u.role);
      set({
        roles: { receptionist: defaults('receptionist'), photographer: defaults('photographer'), ...data.roles },
        widgets,
      });
    }
  }, [data, users, draft]);
  if (error) return <p>{error.message}</p>;
  if (!draft) return <PageLoader />;
  return (
    <Card className="card-pad">
      <CardHead
        title="角色权限"
        subtitle="主理人保留完整管理权限。员工管理、备份和版本更新仅对主理人开放。"
        action={
          <Button disabled={save.isPending} variant="primary" onClick={() => save.mutate()}>
            保存设置
          </Button>
        }
      />
      <div className="table-wrap">
        <table className="table permission-table">
          <thead>
            <tr>
              <th>功能</th>
              <th>前台</th>
              <th>摄影师</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(rights) as (keyof Access)[]).map((k) => (
              <tr key={k}>
                <td>{rights[k]}</td>
                {roles.map((r) => (
                  <td key={r}>
                    <input
                      type="checkbox"
                      aria-label={(r === 'photographer' ? '摄影师' : '前台') + rights[k]}
                      checked={draft.roles[r][k]}
                      onChange={(e) => {
                        const next = { ...draft.roles[r], [k]: e.target.checked };
                        if (k === 'clients' && !next.clients) next.editClients = next.cards = false;
                        if (next.editClients || next.cards) next.clients = true;
                        set({ ...draft, roles: { ...draft.roles, [r]: next } });
                      }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 24 }}>
        <CardHead title="按工种设置总览" subtitle="仅展示角色有权限的模块。项目进度和日常任务合并在「接下来要做」中。" />
      </div>
      {Object.entries(draft.widgets).map(([job, keys]) => (
        <div key={job} className="project">
          <b>{job}</b>
          <div className="flexline">
            {Object.entries(modules).map(([k, v]) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={keys.includes(k)}
                  onChange={(e) =>
                    set({
                      ...draft,
                      widgets: { ...draft.widgets, [job]: e.target.checked ? [...keys, k] : keys.filter((t) => t !== k) },
                    })
                  }
                />{' '}
                {v}
              </label>
            ))}
          </div>
        </div>
      ))}
    </Card>
  );
}

function JobRate({ users }: { users: User[] }) {
  const [job, choose] = React.useState(''),
    [rate, setRate] = React.useState('');
  const people = users.filter((u) => u.active && u.job === job);
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () => api.patch('/job-rate', { job, rate }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['users'] });
      toast.success('分成比例已更新');
      choose('');
      setRate('');
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <div className="flexline" style={{ marginBottom: 18 }}>
      <Select aria-label="批量设置工种分成" value={job} style={{ maxWidth: 180 }} onChange={(e) => choose(e.target.value)}>
        <option value="">按工种设置分成</option>
        {[...new Set(users.filter((u) => u.active).map((u) => u.job))].map((j) => (
          <option key={j}>{j}</option>
        ))}
      </Select>
      <Input
        type="number"
        min="0"
        max="100"
        step="0.01"
        style={{ maxWidth: 105 }}
        placeholder="比例 %"
        aria-label="工种分成比例"
        value={rate}
        onChange={(e) => setRate(e.target.value)}
      />
      <Button
        size="sm"
        disabled={!people.length || !rate || save.isPending}
        onClick={() => {
          if (window.confirm('将 ' + people.map((p) => p.name).join('、') + ' 的分成统一改为 ' + rate + '%？只影响新订单。'))
            save.mutate();
        }}
      >
        应用到在职员工
      </Button>
    </div>
  );
}
