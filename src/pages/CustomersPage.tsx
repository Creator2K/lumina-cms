import { useCompact } from '@/lib/device';
import { Pager } from '@/components/Pager';
import { Phone } from 'lucide-react';
import { useAuth } from '@/contexts/auth';
import { statement } from '@/lib/export';
import { PAYMENT_METHOD } from '@/lib/format';
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, Plus, Search, UserPlus, Users } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, Modal, PageLoader, Select, Textarea } from '@/components/ui';
import { avatarColor, formatDate, money } from '@/lib/format';
import type { Customer, MemberCard } from '@shared/types';

type CustomerPage = {
  customers: Customer[];
  total: number;
  vipCount: number;
  totalSpent: number;
  page: number;
  size: number;
};

export function CustomersPage() {
  const compact = useCompact();
  const a = useAuth().user?.access;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = React.useState(searchParams.get('search') || '');
  const [level, setLevel] = React.useState<'all' | 'vip' | 'normal'>('all');
  const [target, setTarget] = React.useState<Customer | null>(null);
  const [newOpen, setNewOpen] = React.useState(searchParams.get('new') === '1');

  React.useEffect(() => {
    setSearch(searchParams.get('search') || '');
  }, [searchParams]);

  React.useEffect(() => {
    if (searchParams.get('new') === '1') setNewOpen(true);
  }, [searchParams]);

  const [filter, setFilter] = React.useState({ search: search.trim(), page: 1, size: 20 });
  React.useEffect(() => {
    const text = search.trim();
    if (text === filter.search) return;
    const timer = window.setTimeout(() => setFilter((prev) => ({ ...prev, search: text, page: 1 })), text ? 180 : 0);
    return () => clearTimeout(timer);
  }, [search, filter.search]);

  const { data, isLoading, isError, refetch } = useQuery<CustomerPage>({
    queryKey: ['customers', filter.search, level, filter.page, filter.size],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ page: String(filter.page), size: String(filter.size) });
      if (filter.search) params.set('search', filter.search);
      if (level !== 'all') params.set('level', level);
      return api.get('/customers?' + params, signal);
    },
    placeholderData: (prev, query) =>
      query?.queryKey[1] === filter.search && query.queryKey[2] === level ? prev : undefined,
  });
  const { customers = [], total = 0, vipCount = 0, totalSpent = 0 } = data || {};
  const list = React.useRef<HTMLDivElement>(null);

  const closeNew = (open: boolean) => {
    setNewOpen(open);
    if (!open) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  };

  return (
    <div className="page customer-page">
      <div className="page-header">
        <div>
          <div className="eyebrow">Client Book</div>
          <h1 className="page-title">客户会员</h1>
          <p className="page-subtitle">从第一次咨询到每一次复购，把关系留在同一本册子里。</p>
        </div>
        <div className="page-actions">
          {a?.export && <Button onClick={() => statement()}>导出会员流水</Button>}
          {a?.editClients && (
            <Button variant="primary" icon={<Plus size={15} />} onClick={() => setNewOpen(true)}>
              新增客户
            </Button>
          )}
        </div>
      </div>

      <div className="kpi-grid kpi-grid-3" style={{ marginTop: 0, marginBottom: 16 }}>
        <Card className="stat-card card-hover" style={{ minHeight: 112 }}>
          <div className="stat-top">
            <div>
              <div className="stat-label">客户总数</div>
              <div className="stat-value">
                {total}
                <small> 位</small>
              </div>
            </div>
            <span className="stat-icon">
              <Users size={18} />
            </span>
          </div>
        </Card>
        <Card className="stat-card card-hover" style={{ minHeight: 112 }}>
          <div className="stat-top">
            <div>
              <div className="stat-label">VIP 会员</div>
              <div className="stat-value">
                {vipCount}
                <small> 位</small>
              </div>
            </div>
            <span className="stat-icon gold">
              <Users size={18} />
            </span>
          </div>
        </Card>
        <Card className="stat-card card-hover" style={{ minHeight: 112 }}>
          <div className="stat-top">
            <div>
              <div className="stat-label">累计消费</div>
              <div className="stat-value">{money(totalSpent, { compact: true })}</div>
            </div>
            <span className="stat-icon sage">
              <Users size={18} />
            </span>
          </div>
        </Card>
      </div>

      <Card>
        <div
          ref={list}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '16px 18px',
            flexWrap: 'wrap',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <div className="topbar-search" style={{ width: 280, background: 'var(--surface)' }}>
            <Search size={15} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索姓名、手机号或微信" />
          </div>
          <div className="filter-row">
            {[
              { value: 'all', label: '全部' },
              { value: 'vip', label: 'VIP' },
              { value: 'normal', label: '普通客户' },
            ].map((item) => (
              <button
                key={item.value}
                className={`filter-chip ${level === item.value ? 'active' : ''}`}
                onClick={() => {
                  setLevel(item.value as typeof level);
                  setFilter((prev) => ({ ...prev, page: 1 }));
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span style={{ marginLeft: 'auto', fontSize: 10.5, color: 'var(--muted)' }}>共 {total} 位客户</span>
        </div>

        {isError ? (
          <Button onClick={() => void refetch()}>客户加载失败，重试</Button>
        ) : isLoading ? (
          <PageLoader />
        ) : customers.length && compact ? (
          <ul className="contacts">
            {customers.map((c) => (
              <li key={c.id}>
                <button className="contact-main" onClick={() => navigate('/customers/' + c.id)}>
                  <Avatar name={c.name} color={avatarColor(c.name)} size="sm" />
                  <span>
                    <strong>{c.name}</strong>{' '}
                    {c.level === 'vip' && (
                      <Badge tone="gold" dot={false}>
                        VIP
                      </Badge>
                    )}
                    <small>{c.phone || c.wechat || '暂无联系方式'}</small>
                    <small>
                      余额 {money(c.stats?.cardBalanceCents || 0)} · 消费 {money(c.stats?.totalSpentCents || 0)}
                    </small>
                  </span>
                </button>
                {c.phone && (
                  <a href={'tel:' + c.phone} aria-label={'致电' + c.name}>
                    <Phone size={17} />
                  </a>
                )}
                {a?.cards && (
                  <Button size="sm" onClick={() => setTarget(c)}>
                    充值
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : customers.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>客户</th>
                  <th>联系方式</th>
                  <th>等级</th>
                  <th>来源</th>
                  <th>最近到店</th>
                  <th>会员卡余额</th>
                  <th>累计消费</th>
                  <th style={{ textAlign: 'right' }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id} onClick={() => navigate(`/customers/${customer.id}`)} style={{ cursor: 'pointer' }}>
                    <td>
                      <div className="cell-person">
                        <Avatar name={customer.name} color={avatarColor(customer.name)} />
                        <div>
                          <div className="name">{customer.name}</div>
                          <div className="sub">{customer.tags.slice(0, 2).join(' · ') || '暂无标签'}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div style={{ color: 'var(--ink-2)' }}>{customer.phone}</div>
                      <div style={{ fontSize: 10, color: 'var(--muted)' }}>{customer.wechat || '未添加微信'}</div>
                    </td>
                    <td>
                      {customer.level === 'vip' ? (
                        <Badge tone="gold">VIP</Badge>
                      ) : (
                        <Badge tone="neutral" dot={false}>
                          普通
                        </Badge>
                      )}
                    </td>
                    <td>{customer.source || '—'}</td>
                    <td>{customer.lastVisitAt ? formatDate(customer.lastVisitAt, 'M月d日') : '—'}</td>
                    <td>{money(customer.stats?.cardBalanceCents || 0)}</td>
                    <td className="cell-main">{money(customer.stats?.totalSpentCents || 0)}</td>
                    <td>
                      <div className="cell-actions">
                        {a?.cards && (
                          <Button
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTarget(customer);
                            }}
                          >
                            充值
                          </Button>
                        )}
                        <button className="icon-btn" style={{ width: 30, height: 30 }} aria-label="查看">
                          <ChevronRight size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<UserPlus size={20} />}
            title="还没有找到客户"
            description="换个关键词，或者先建档一位新客户。"
            action={
              a?.editClients && (
                <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setNewOpen(true)}>
                  新增客户
                </Button>
              )
            }
          />
        )}
        {data && (total > data.size || data.size !== 20) && (
          <Pager
            page={data.page}
            size={data.size}
            total={total}
            sizes={[10, 20, 50, 100]}
            change={(page, size) => {
              setFilter((prev) => ({ ...prev, page, size }));
              list.current?.scrollIntoView({ block: 'start' });
            }}
          />
        )}
      </Card>

      {target && <TopUp customer={target} close={() => setTarget(null)} />}
      <NewCustomerModal
        open={!!a?.editClients && newOpen}
        onOpenChange={closeNew}
        onCreated={() => {
          queryClient.invalidateQueries();
          setFilter((prev) => ({ ...prev, page: 1 }));
          closeNew(false);
        }}
      />
    </div>
  );
}

function NewCustomerModal({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const a = useAuth().user?.access;
  const [initial, setInitial] = React.useState('');
  const [method, setMethod] = React.useState('wechat');
  const { data: sources = [] } = useQuery<string[]>({
    queryKey: ['customers', 'sources'],
    queryFn: () => api.get('/customers/sources'),
    enabled: open,
  });
  const [form, setForm] = React.useState({
    name: '',
    phone: '',
    wechat: '',
    gender: '女',
    source: '小红书',
    level: 'normal',
    tags: '',
    notes: '',
  });
  const [saving, setSaving] = React.useState(false);
  const submit = async () => {
    if (!form.name || !form.phone) {
      toast.error('请填写姓名和手机号');
      return;
    }
    setSaving(true);
    try {
      await api.post('/customers', {
        ...form,
        initialCents: Math.round(Number(initial) * 100),
        method,
        tags: form.tags.split(/[,，\s]+/).filter(Boolean),
      });
      setInitial('');
      toast.success('客户已建档');
      setForm({ name: '', phone: '', wechat: '', gender: '女', source: '小红书', level: 'normal', tags: '', notes: '' });
      onCreated();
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
      title="新增客户"
      subtitle="先留下联系方式，后面的故事慢慢写。"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" onClick={submit} disabled={saving}>
            {saving ? '保存中…' : '建立档案'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="姓名" required>
          <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="客户姓名" />
        </Field>
        <Field label="手机号" required>
          <Input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="138 0000 0000"
          />
        </Field>
        <Field label="微信号">
          <Input value={form.wechat} onChange={(e) => setForm({ ...form, wechat: e.target.value })} placeholder="选填" />
        </Field>
        <Field label="性别">
          <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
            <option>女</option>
            <option>男</option>
            <option>其他</option>
          </Select>
        </Field>
        <Field label="来源">
          <Input list="sources" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />
          <datalist id="sources">
            {[
              ...new Set([
                '小红书',
                '大众点评',
                '朋友介绍',
                '微信',
                '路过',
                '复购',
                ...sources,
              ]),
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </datalist>
        </Field>
        <Field label="等级">
          <Select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}>
            <option value="normal">普通客户</option>
            <option value="vip">VIP 会员</option>
          </Select>
        </Field>
        {a?.cards && (
          <>
            <Field label="首次充值金额（元）" hint="充值时自动开通储值账户">
              <Input type="number" min="0" value={initial} onChange={(e) => setInitial(e.target.value)} placeholder="0.00" />
            </Field>
            <Field label="充值方式">
              <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                {Object.entries(PAYMENT_METHOD).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        <Field label="标签" className="span-2" hint="用逗号或空格分隔，例如：婚纱 复购 高定">
          <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="婚纱 复购" />
        </Field>
        <Field label="备注" className="span-2">
          <Textarea
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="偏好、禁忌、拍摄需求…"
          />
        </Field>
      </div>
    </Modal>
  );
}

function TopUp({ customer, close }: { customer: Customer; close: () => void }) {
  const cache = useQueryClient();
  const [cardId, choose] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [method, setMethod] = React.useState('wechat');
  const { data, error } = useQuery<MemberCard[]>({
    queryKey: ['wallet', customer.id],
    queryFn: () => api.get('/catalog/member-cards?customerId=' + customer.id),
  });
  const cards = data?.filter((c) => c.cardType?.kind === 'stored_value') || [];
  const target = cardId || cards[0]?.id;
  const save = useMutation({
    mutationFn: () =>
      api.post(target ? '/catalog/member-cards/' + target + '/recharge' : '/customers/' + customer.id + '/wallet', {
        amountCents: Math.round(+amount * 100),
        method,
      }),
    onSuccess: () => {
      void cache.invalidateQueries();
      toast.success('充值已入账');
      close();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Modal
      open
      onOpenChange={close}
      title={'会员充值 · ' + customer.name}
      subtitle="充值会同时记入收款和会员流水。"
      footer={
        <>
          <Button onClick={close}>取消</Button>
          <Button variant="primary" disabled={!data || !(+amount > 0) || save.isPending} onClick={() => save.mutate()}>
            确认充值
          </Button>
        </>
      }
    >
      {error ? (
        <p>{error.message}</p>
      ) : !data ? (
        <PageLoader />
      ) : (
        <div className="form-grid">
          {cards.length ? (
            <Field label="储值账户" className="span-2">
              <Select value={target} onChange={(e) => choose(e.target.value)}>
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.cardType?.name} · {c.cardNo} · {money(c.balanceCents)}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <p className="span-2">首次充值将自动开通会员储值账户。</p>
          )}
          <Field label="金额（元）">
            <Input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Field label="收款方式">
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(PAYMENT_METHOD).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      )}
    </Modal>
  );
}
