import { m } from 'motion/react';
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgePlus, CreditCard, Plus, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Badge, Button, Card, Field, Input, Modal, PageLoader, Select, Tabs, Textarea } from '@/components/ui';
import { money } from '@/lib/format';
import type { CardType, Package } from '@shared/types';

type TabKey = 'packages' | 'cards';

export function CatalogPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = React.useState<TabKey>('packages');
  const [packageOpen, setPackageOpen] = React.useState(false);
  const [cardOpen, setCardOpen] = React.useState(false);
  const [editingPackage, setEditingPackage] = React.useState<Package | null>(null);
  const [editingCard, setEditingCard] = React.useState<CardType | null>(null);

  const { data: packages = [], isLoading: packagesLoading } = useQuery<Package[]>({
    queryKey: ['packages'],
    queryFn: () => api.get('/catalog/packages'),
  });
  const { data: cardTypes = [], isLoading: cardsLoading } = useQuery<CardType[]>({
    queryKey: ['card-types'],
    queryFn: () => api.get('/catalog/card-types'),
  });

  const savePackage = useMutation({
    mutationFn: ({ id, body }: { id?: string; body: any }) =>
      id ? api.patch(`/catalog/packages/${id}`, body) : api.post('/catalog/packages', body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['packages'] });
      setPackageOpen(false);
      toast.success(editingPackage ? '套餐已更新' : '套餐已创建');
      setEditingPackage(null);
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const saveCard = useMutation({
    mutationFn: ({ id, body }: { id?: string; body: any }) =>
      id ? api.patch(`/catalog/card-types/${id}`, body) : api.post('/catalog/card-types', body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['card-types'] });
      setCardOpen(false);
      toast.success(editingCard ? '卡种已更新' : '卡种已创建');
      setEditingCard(null);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <div className="eyebrow">Offerings</div>
          <h1 className="page-title">套餐与卡种</h1>
          <p className="page-subtitle">把服务整理成清晰的产品，让前台报价不再靠记忆。</p>
        </div>
        <div className="page-actions">
          <Tabs<TabKey>
            value={tab}
            onChange={setTab}
            items={[
              { value: 'packages', label: '拍摄套餐' },
              { value: 'cards', label: '会员卡种' },
            ]}
          />
          <Button
            variant="primary"
            icon={<Plus size={15} />}
            onClick={() => {
              if (tab === 'packages') {
                setEditingPackage(null);
                setPackageOpen(true);
              } else {
                setEditingCard(null);
                setCardOpen(true);
              }
            }}
          >
            新增{tab === 'packages' ? '套餐' : '卡种'}
          </Button>
        </div>
      </div>

      {tab === 'packages' ? (
        packagesLoading ? (
          <PageLoader />
        ) : (
          <m.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="catalog-grid">
            {packages.map((item) => (
              <Card className="package-card card-hover" key={item.id}>
                <div className="package-top" style={{ '--package-color': item.color } as React.CSSProperties}>
                  <div className="package-category">{item.category || 'STUDIO PACKAGE'}</div>
                  <h3 className="package-name">{item.name}</h3>
                  <div className="package-price">
                    {money(item.priceCents)} <small>/ 套</small>
                  </div>
                </div>
                <div className="package-body">
                  <p className="package-desc">{item.description}</p>
                  <div className="package-items">
                    {item.items.map((sub) => (
                      <span className="package-item" key={sub.name}>
                        {sub.name} × {sub.qty}
                      </span>
                    ))}
                  </div>
                  <div className="package-foot">
                    <Badge tone={item.active ? 'green' : 'neutral'}>{item.active ? '在售' : '已下架'}</Badge>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Sparkles size={13} />}
                      onClick={() => {
                        setEditingPackage(item);
                        setPackageOpen(true);
                      }}
                    >
                      编辑
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
            <button
              className="card card-pad card-hover"
              style={{ borderStyle: 'dashed', minHeight: 300, display: 'grid', placeItems: 'center', color: 'var(--muted)' }}
              onClick={() => {
                setEditingPackage(null);
                setPackageOpen(true);
              }}
            >
              <div style={{ textAlign: 'center' }}>
                <BadgePlus size={24} style={{ margin: '0 auto 8px' }} />
                <div style={{ fontSize: 11.5 }}>新增套餐</div>
              </div>
            </button>
          </m.div>
        )
      ) : cardsLoading ? (
        <PageLoader />
      ) : (
        <m.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="catalog-grid">
          {cardTypes
            .filter((c) => c.id !== 'studio-wallet')
            .map((card) => (
              <Card
                className="card-pad card-hover"
                key={card.id}
                style={{ minHeight: 210, display: 'flex', flexDirection: 'column' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontSize: 12, letterSpacing: '0.16em', color: 'var(--muted)' }}>
                      {card.kind === 'count' ? '计次卡' : '储值卡'}
                    </div>
                    <h3 style={{ margin: '6px 0 0', fontFamily: 'var(--font-display)', fontSize: 21, fontWeight: 500 }}>
                      {card.name}
                    </h3>
                  </div>
                  <span
                    style={{
                      display: 'grid',
                      placeItems: 'center',
                      width: 38,
                      height: 38,
                      borderRadius: 12,
                      background: `${card.color}18`,
                      color: card.color,
                    }}
                  >
                    <CreditCard size={19} />
                  </span>
                </div>
                <div style={{ marginTop: 18, fontFamily: 'var(--font-display)', fontSize: 28 }}>
                  {card.kind === 'count' ? `${card.countTotal} 次` : money(card.faceValueCents)}
                  <span style={{ fontFamily: 'var(--font-sans)', fontSize: 12, color: 'var(--muted)', marginLeft: 7 }}>
                    售价 {money(card.priceCents)}
                  </span>
                </div>
                <p style={{ margin: '8px 0 14px', fontSize: 13, color: 'var(--muted)', lineHeight: 1.6 }}>
                  {card.description}
                </p>
                <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Badge tone={card.active ? 'green' : 'neutral'}>{card.active ? '在售' : '已下架'}</Badge>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>有效期 {card.validityDays} 天</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingCard(card);
                        setCardOpen(true);
                      }}
                    >
                      编辑
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          <button
            className="card card-pad card-hover"
            style={{ borderStyle: 'dashed', minHeight: 210, display: 'grid', placeItems: 'center', color: 'var(--muted)' }}
            onClick={() => {
              setEditingCard(null);
              setCardOpen(true);
            }}
          >
            <div style={{ textAlign: 'center' }}>
              <BadgePlus size={24} style={{ margin: '0 auto 8px' }} />
              <div style={{ fontSize: 11.5 }}>新增卡种</div>
            </div>
          </button>
        </m.div>
      )}

      <NewPackageModal
        open={packageOpen}
        onOpenChange={(open) => {
          setPackageOpen(open);
          if (!open) setEditingPackage(null);
        }}
        initial={editingPackage}
        onSubmit={(body) => savePackage.mutate({ id: editingPackage?.id, body })}
        saving={savePackage.isPending}
      />
      <NewCardTypeModal
        open={cardOpen}
        onOpenChange={(open) => {
          setCardOpen(open);
          if (!open) setEditingCard(null);
        }}
        initial={editingCard}
        onSubmit={(body) => saveCard.mutate({ id: editingCard?.id, body })}
        saving={saveCard.isPending}
      />
    </div>
  );
}

function NewPackageModal({
  open,
  onOpenChange,
  onSubmit,
  saving,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (body: any) => void;
  saving: boolean;
  initial?: Package | null;
}) {
  const emptyForm = {
    name: '',
    category: '个人写真',
    price: '1299',
    description: '',
    items: '精修成片 × 12\n服装造型 × 2\n妆造 × 1',
    color: '#B2603C',
  };
  const [form, setForm] = React.useState(emptyForm);
  React.useEffect(() => {
    if (!open) return;
    setForm(
      initial
        ? {
            name: initial.name,
            category: initial.category || '个人写真',
            price: String(initial.priceCents / 100),
            description: initial.description || '',
            items: initial.items.map((item) => `${item.name} × ${item.qty}`).join('\n'),
            color: initial.color,
          }
        : emptyForm,
    );
  }, [open, initial]);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={initial ? '编辑拍摄套餐' : '新增拍摄套餐'}
      subtitle="一个套餐就是一次完整服务的承诺。"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="primary"
            disabled={saving}
            onClick={() =>
              onSubmit({
                name: form.name,
                category: form.category,
                priceCents: Math.round(Number(form.price || 0) * 100),
                description: form.description,
                color: form.color,
                items: form.items
                  .split('\n')
                  .filter(Boolean)
                  .map((line) => ({ name: line.split(/[×x]/)[0].trim(), qty: Number(line.split(/[×x]/)[1] || 1) })),
              })
            }
          >
            {saving ? '保存中…' : initial ? '保存修改' : '创建套餐'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="套餐名称" required>
          <Input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="例如：「初见」轻奢写真"
          />
        </Field>
        <Field label="分类">
          <Input
            list="package-categories"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          />
          <datalist id="package-categories">
            {['个人写真', '情侣', '家庭', '婚纱', '商务', '亲子'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </datalist>
        </Field>
        <Field label="价格（元）">
          <Input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        </Field>
        <Field label="主题色">
          <Input
            type="color"
            value={form.color}
            onChange={(e) => setForm({ ...form, color: e.target.value })}
            style={{ padding: 5 }}
          />
        </Field>
        <Field label="套餐说明" className="span-2">
          <Textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="一句话说清楚这个套餐适合谁。"
          />
        </Field>
        <Field label="包含项目" className="span-2" hint="每行一项，格式：项目名 × 数量">
          <Textarea value={form.items} onChange={(e) => setForm({ ...form, items: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

function NewCardTypeModal({
  open,
  onOpenChange,
  onSubmit,
  saving,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (body: any) => void;
  saving: boolean;
  initial?: CardType | null;
}) {
  const emptyForm = {
    name: '',
    kind: 'stored_value',
    price: '2000',
    face: '2200',
    count: '10',
    days: '365',
    description: '',
    color: '#C3A268',
  };
  const [form, setForm] = React.useState(emptyForm);
  React.useEffect(() => {
    if (!open) return;
    setForm(
      initial
        ? {
            name: initial.name,
            kind: initial.kind,
            price: String(initial.priceCents / 100),
            face: String(initial.faceValueCents / 100),
            count: String(initial.countTotal),
            days: String(initial.validityDays),
            description: initial.description || '',
            color: initial.color,
          }
        : emptyForm,
    );
  }, [open, initial]);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={initial ? '编辑会员卡种' : '新增会员卡种'}
      subtitle="储值卡沉淀余额，次卡锁定复购。"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            variant="primary"
            disabled={saving}
            onClick={() =>
              onSubmit({
                name: form.name,
                kind: form.kind,
                priceCents: Math.round(Number(form.price || 0) * 100),
                faceValueCents: Math.round(Number(form.face || 0) * 100),
                countTotal: Number(form.count || 0),
                validityDays: Number(form.days || 365),
                description: form.description,
                color: form.color,
              })
            }
          >
            {saving ? '保存中…' : initial ? '保存修改' : '创建卡种'}
          </Button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="卡种名称" required>
          <Input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="例如：鎏金储值卡"
          />
        </Field>
        <Field label="类型">
          <Select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            <option value="stored_value">储值卡</option>
            <option value="count">次卡</option>
          </Select>
        </Field>
        <Field label="售价（元）">
          <Input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
        </Field>
        {form.kind === 'stored_value' ? (
          <Field label="面值（元）">
            <Input type="number" value={form.face} onChange={(e) => setForm({ ...form, face: e.target.value })} />
          </Field>
        ) : (
          <Field label="次数">
            <Input type="number" value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} />
          </Field>
        )}
        <Field label="有效期（天）">
          <Input type="number" value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} />
        </Field>
        <Field label="主题色">
          <Input
            type="color"
            value={form.color}
            onChange={(e) => setForm({ ...form, color: e.target.value })}
            style={{ padding: 5 }}
          />
        </Field>
        <Field label="说明" className="span-2">
          <Textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="例如：充值 2,000 得 2,200，全店通用。"
          />
        </Field>
      </div>
    </Modal>
  );
}
