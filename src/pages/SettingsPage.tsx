import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CloudUpload, Database, Download, HardDrive, Plus, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useAuth } from '@/contexts/auth';
import { Avatar, Badge, Button, Card, CardHead, CheckMark, Field, Input, Modal, PageLoader, Select, Tabs } from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import type { User } from '@shared/types';

type TabKey = 'studio' | 'team' | 'backup' | 'permissions';

type StudioSettings = {
  name?: string; shortName?: string; slogan?: string; phone?: string; address?: string; businessHours?: string; depositRate?: number; wechat?: string;
};
type BackupInfo = { enabled?: boolean; lastBackupAt?: string; target?: string };
type BackupFile = { name: string; size: number; createdAt: string };

export function SettingsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = React.useState<TabKey>('studio');
  const [userOpen, setUserOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<User | null>(null);

  const { data, isLoading } = useQuery<{ studio: StudioSettings; backup: BackupInfo }>({
    queryKey: ['settings'],
    queryFn: () => api.get('/settings'),
  });
  const { data: users = [] } = useQuery<User[]>({ queryKey: ['users'], queryFn: () => api.get('/users') });
  const { data: backups } = useQuery<{ backup: BackupInfo; files: BackupFile[] }>({
    queryKey: ['backups'],
    queryFn: () => api.get('/settings/backups'),
    enabled: user?.role === 'owner',
  });

  const [studio, setStudio] = React.useState<StudioSettings>({});
  React.useEffect(() => { if (data?.studio) setStudio(data.studio); }, [data]);

  const saveStudio = useMutation({
    mutationFn: (body: StudioSettings) => api.patch('/settings/studio', body),
    onSuccess: () => { toast.success('工作室信息已保存'); queryClient.invalidateQueries({ queryKey: ['settings'] }); },
    onError: (error: Error) => toast.error(error.message),
  });
  const runBackup = useMutation({
    mutationFn: () => api.post('/settings/backup'),
    onSuccess: () => { toast.success('备份已生成'); queryClient.invalidateQueries({ queryKey: ['backups'] }); },
    onError: (error: Error) => toast.error(error.message),
  });

  if (user?.role !== 'owner') {
    return <div className="page"><Card className="card-pad"><CardHead title="仅主理人可访问" subtitle="员工与备份设置需要主理人权限。" /><p style={{ fontSize: 11.5, color: 'var(--muted)' }}>如需修改权限，请联系工作室主理人。</p></Card></div>;
  }

  if (isLoading || !data) return <div className="page"><PageLoader /></div>;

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
            { key: 'permissions', label: '权限说明', icon: ShieldCheck },
          ].map((item) => {
            const Icon = item.icon;
            return <button key={item.key} className={tab === item.key ? 'active' : ''} onClick={() => setTab(item.key as TabKey)}><Icon size={15} /> {item.label}</button>;
          })}
        </div>

        <div>
          {tab === 'studio' ? (
            <Card className="card-pad">
              <CardHead title="工作室信息" subtitle="会显示在登录页、打印单据与分享页面。" />
              <div className="form-grid">
                <Field label="工作室名称"><Input value={studio.name || ''} onChange={(e) => setStudio({ ...studio, name: e.target.value })} /></Field>
                <Field label="品牌简称"><Input value={studio.shortName || ''} onChange={(e) => setStudio({ ...studio, shortName: e.target.value })} /></Field>
                <Field label="联系电话"><Input value={studio.phone || ''} onChange={(e) => setStudio({ ...studio, phone: e.target.value })} /></Field>
                <Field label="营业时间"><Input value={studio.businessHours || ''} onChange={(e) => setStudio({ ...studio, businessHours: e.target.value })} /></Field>
                <Field label="地址" className="span-2"><Input value={studio.address || ''} onChange={(e) => setStudio({ ...studio, address: e.target.value })} /></Field>
                <Field label="品牌标语" className="span-2"><Input value={studio.slogan || ''} onChange={(e) => setStudio({ ...studio, slogan: e.target.value })} /></Field>
                <Field label="默认定金比例（%）"><Input type="number" value={studio.depositRate || 30} onChange={(e) => setStudio({ ...studio, depositRate: Number(e.target.value) })} /></Field>
                <Field label="客服微信"><Input value={studio.wechat || ''} onChange={(e) => setStudio({ ...studio, wechat: e.target.value })} /></Field>
              </div>
              <div className="form-actions"><Button variant="primary" onClick={() => saveStudio.mutate(studio)} disabled={saveStudio.isPending}>{saveStudio.isPending ? '保存中…' : '保存修改'}</Button></div>
            </Card>
          ) : null}

          {tab === 'team' ? (
            <Card className="card-pad">
              <CardHead title="员工与角色" subtitle={`${users.length} 位在职员工`} action={<Button variant="primary" size="sm" icon={<Plus size={13} />} onClick={() => setUserOpen(true)}>新增员工</Button>} />
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>员工</th><th>账号</th><th>角色</th><th>手机号</th><th>状态</th><th style={{ textAlign: 'right' }}>操作</th></tr></thead>
                  <tbody>
                    {users.map((item) => (
                      <tr key={item.id}>
                        <td><div className="cell-person"><Avatar name={item.name} color={item.avatarColor} size="sm" /><div><div className="name">{item.name}</div><div className="sub">{item.id.slice(0, 6)}</div></div></div></td>
                        <td>@{item.username}</td>
                        <td><Badge tone={item.role === 'owner' ? 'gold' : item.role === 'receptionist' ? 'blue' : 'neutral'}>{item.role === 'owner' ? '主理人' : item.role === 'receptionist' ? '前台' : '摄影师'}</Badge></td>
                        <td>{item.phone || '—'}</td>
                        <td><Badge tone={item.active ? 'green' : 'neutral'}>{item.active ? '在职' : '停用'}</Badge></td>
                        <td><div className="cell-actions"><Button variant="ghost" size="sm" onClick={() => setEditingUser(item)}>编辑</Button></div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}

          {tab === 'backup' ? (
            <div style={{ display: 'grid', gap: 16 }}>
              <Card className="card-pad">
                <CardHead title="数据备份" subtitle="云端数据库快照，建议每日执行并异地保存。" action={<Badge tone={data.backup.enabled ? 'green' : 'amber'}>{data.backup.enabled ? '已开启' : '未开启'}</Badge>} />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 18 }}>
                  <div style={{ padding: 16, borderRadius: 14, background: 'var(--surface-2)' }}><div className="eyebrow">上次备份</div><div style={{ marginTop: 5, fontSize: 12, fontWeight: 600 }}>{data.backup.lastBackupAt ? formatDateTime(data.backup.lastBackupAt) : '尚未备份'}</div></div>
                  <div style={{ padding: 16, borderRadius: 14, background: 'var(--surface-2)' }}><div className="eyebrow">备份目标</div><div style={{ marginTop: 5, fontSize: 12, fontWeight: 600 }}>{data.backup.target || '本地快照'}</div></div>
                </div>
                <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
                  <Button variant="primary" icon={<HardDrive size={15} />} onClick={() => runBackup.mutate()} disabled={runBackup.isPending}>{runBackup.isPending ? '备份中…' : '立即生成备份'}</Button>
                  <Button variant="secondary" icon={<Download size={15} />} onClick={downloadExport}>导出全部数据</Button>
                </div>
              </Card>
              <Card className="card-pad">
                <CardHead title="备份记录" subtitle={backups ? `${backups.files.length} 个本地快照` : '加载中'} />
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>文件名</th><th>大小</th><th>生成时间</th></tr></thead>
                    <tbody>{(backups?.files || []).map((file) => (
                      <tr key={file.name}><td className="cell-main">{file.name}</td><td>{(file.size / 1024).toFixed(1)} KB</td><td>{formatDateTime(file.createdAt.replace('T', ' ').slice(0, 19))}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
                {!backups?.files.length ? <div className="empty" style={{ padding: 24 }}><h4>还没有快照</h4><p>点击“立即生成备份”创建第一份。</p></div> : null}
              </Card>
            </div>
          ) : null}

          {tab === 'permissions' ? (
            <Card className="card-pad">
              <CardHead title="角色权限矩阵" subtitle="角色模板 + 细粒度能力；新增岗位只需勾选能力。" />
              <div className="table-wrap">
                <table className="table permission-table">
                  <thead><tr><th>能力</th><th>主理人</th><th>前台</th><th>摄影师</th></tr></thead>
                  <tbody>
                    {[
                      ['客户查看 / 建档', true, true, true],
                      ['客户编辑 / 跟进', true, true, false],
                      ['充值 / 改余额', true, true, false],
                      ['套餐价目维护', true, false, false],
                      ['预约排期', true, true, false],
                      ['改期 / 取消', true, true, false],
                      ['任务 / 交付', true, true, true],
                      ['财务日结 / 对账', true, true, false],
                      ['员工与权限', true, false, false],
                      ['同步与备份设置', true, false, false],
                      ['导出数据', true, false, false],
                    ].map((row) => (
                      <tr key={String(row[0])}><td className="cell-main">{row[0]}</td><td><CheckMark checked={!!row[1]} /></td><td><CheckMark checked={!!row[2]} /></td><td><CheckMark checked={!!row[3]} /></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}
        </div>
      </div>

      <NewUserModal open={userOpen} onOpenChange={setUserOpen} onDone={() => { queryClient.invalidateQueries({ queryKey: ['users'] }); setUserOpen(false); }} />
      <EditUserModal user={editingUser} onClose={() => setEditingUser(null)} onDone={() => { queryClient.invalidateQueries({ queryKey: ['users'] }); setEditingUser(null); }} />
    </div>
  );
}

function EditUserModal({ user, onClose, onDone }: { user: User | null; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = React.useState({ name: '', role: 'receptionist', phone: '', password: '', active: true });
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    if (user) setForm({ name: user.name, role: user.role, phone: user.phone || '', password: '', active: user.active });
  }, [user]);
  const submit = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await api.patch(`/users/${user.id}`, {
        name: form.name,
        role: form.role,
        phone: form.phone,
        active: form.active,
        ...(form.password ? { password: form.password } : {}),
      });
      toast.success('员工信息已更新');
      onDone();
    } catch (error) { toast.error((error as Error).message); } finally { setSaving(false); }
  };
  return (
    <Modal open={!!user} onOpenChange={(open) => !open && onClose()} title="编辑员工" subtitle={user ? `@${user.username}` : ''} footer={<><Button variant="ghost" onClick={onClose}>取消</Button><Button variant="primary" disabled={saving} onClick={submit}>{saving ? '保存中…' : '保存修改'}</Button></>}>
      <div className="form-grid">
        <Field label="姓名"><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="角色"><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="receptionist">前台</option><option value="photographer">摄影师</option><option value="owner">主理人</option></Select></Field>
        <Field label="手机号"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label="重设密码" hint="留空则不修改"><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Field label="状态" className="span-2"><Select value={form.active ? '1' : '0'} onChange={(e) => setForm({ ...form, active: e.target.value === '1' })}><option value="1">在职</option><option value="0">停用</option></Select></Field>
      </div>
    </Modal>
  );
}

function NewUserModal({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (open: boolean) => void; onDone: () => void }) {
  const [form, setForm] = React.useState({ name: '', username: '', password: '', role: 'receptionist', phone: '' });
  const [saving, setSaving] = React.useState(false);
  const submit = async () => {
    if (!form.name || !form.username || !form.password) { toast.error('请填写姓名、账号和密码'); return; }
    setSaving(true);
    try {
      await api.post('/users', form);
      toast.success('员工已创建');
      setForm({ name: '', username: '', password: '', role: 'receptionist', phone: '' });
      onDone();
    } catch (error) { toast.error((error as Error).message); } finally { setSaving(false); }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="新增员工" subtitle="为团队开一个账号，并分配角色。" footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>取消</Button><Button variant="primary" disabled={saving} onClick={submit}>{saving ? '保存中…' : '创建员工'}</Button></>}>
      <div className="form-grid">
        <Field label="姓名" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="登录账号" required><Input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="例如：front2" /></Field>
        <Field label="初始密码" required><Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Field label="角色"><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="receptionist">前台</option><option value="photographer">摄影师</option><option value="owner">主理人</option></Select></Field>
        <Field label="手机号" className="span-2"><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
