import { Hono } from 'hono';
import { all, get, id, now, run, transaction } from '../db.js';
import { check } from '../work.js';
import { today } from '../db.js';
import { allow, type AppEnv } from '../auth.js';
import { mapCardType, mapMemberCard, mapResource } from '../mappers.js';
import { cardWithType, insertLedger } from '../repo.js';
import type { Package } from '../../shared/types.js';

export const catalogRoute = new Hono<AppEnv>();

catalogRoute.get('/card-types', (c) => {
  return c.json(all<any>('SELECT * FROM card_types ORDER BY created_at ASC').map(mapCardType));
});

catalogRoute.post('/card-types', allow('catalog'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.name) return c.json({ error: '卡种名称不能为空' }, 400);
  const cid = id();
  run(
    `INSERT INTO card_types (id, name, kind, price_cents, face_value_cents, count_total, validity_days, description, color, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    cid,
    String(body.name).trim(),
    body.kind === 'count' ? 'count' : 'stored_value',
    Number(body.priceCents || 0),
    Number(body.faceValueCents || 0),
    Number(body.countTotal || 0),
    Number(body.validityDays || 365),
    body.description || null,
    body.color || '#B2603C',
    now(),
  );
  return c.json(mapCardType(get<any>('SELECT * FROM card_types WHERE id = ?', cid)), 201);
});

catalogRoute.patch('/card-types/:id', allow('catalog'), async (c) => {
  const typeId = c.req.param('id');
  check(typeId !== 'studio-wallet', '系统储值账户不支持编辑');
  if (!get('SELECT id FROM card_types WHERE id = ?', typeId)) return c.json({ error: '卡种不存在' }, 404);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: '请求内容无效' }, 400);
  const fields: string[] = [];
  const params: any[] = [];
  const set = (column: string, value: any) => {
    fields.push(`${column} = ?`);
    params.push(value);
  };
  if (body.name !== undefined) set('name', String(body.name).trim());
  if (
    body.kind !== undefined &&
    get(
      'SELECT 1 FROM member_cards m JOIN card_types t ON t.id=m.card_type_id WHERE t.id=? AND t.kind<>?',
      typeId,
      body.kind,
    )
  )
    return c.json({ error: '已有会员卡，不可更改卡种类型' }, 400);
  if (body.kind !== undefined) set('kind', body.kind === 'count' ? 'count' : 'stored_value');
  if (body.priceCents !== undefined) set('price_cents', Number(body.priceCents));
  if (body.faceValueCents !== undefined) set('face_value_cents', Number(body.faceValueCents));
  if (body.countTotal !== undefined) set('count_total', Number(body.countTotal));
  if (body.validityDays !== undefined) set('validity_days', Number(body.validityDays));
  if (body.description !== undefined) set('description', body.description || null);
  if (body.color !== undefined) set('color', body.color);
  if (body.active !== undefined) set('active', body.active ? 1 : 0);
  if (fields.length) {
    params.push(typeId);
    run(`UPDATE card_types SET ${fields.join(', ')} WHERE id = ?`, ...params);
  }
  return c.json(mapCardType(get<any>('SELECT * FROM card_types WHERE id = ?', typeId)));
});

catalogRoute.get('/packages', (c) => {
  const rows = all<any>('SELECT * FROM packages ORDER BY created_at ASC');
  return c.json(
    rows.map((row): Package => ({
      id: row.id,
      name: row.name,
      category: row.category,
      priceCents: row.price_cents,
      description: row.description,
      items: JSON.parse(row.items || '[]'),
      color: row.color,
      active: row.active === 1,
      createdAt: row.created_at,
    })),
  );
});

catalogRoute.post('/packages', allow('catalog'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.name) return c.json({ error: '套餐名称不能为空' }, 400);
  const pid = id();
  run(
    `INSERT INTO packages (id, name, category, price_cents, description, items, color, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    pid,
    String(body.name).trim(),
    body.category || null,
    Number(body.priceCents || 0),
    body.description || null,
    JSON.stringify(Array.isArray(body.items) ? body.items : []),
    body.color || '#C3A268',
    now(),
  );
  return c.json({ id: pid }, 201);
});

catalogRoute.patch('/packages/:id', allow('catalog'), async (c) => {
  const packageId = c.req.param('id');
  if (!get('SELECT id FROM packages WHERE id = ?', packageId)) return c.json({ error: '套餐不存在' }, 404);
  const body = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: '请求内容无效' }, 400);
  const fields: string[] = [];
  const params: any[] = [];
  const set = (column: string, value: any) => {
    fields.push(`${column} = ?`);
    params.push(value);
  };
  if (body.name !== undefined) set('name', String(body.name).trim());
  if (body.category !== undefined) set('category', body.category || null);
  if (body.priceCents !== undefined) set('price_cents', Number(body.priceCents));
  if (body.description !== undefined) set('description', body.description || null);
  if (body.items !== undefined) set('items', JSON.stringify(Array.isArray(body.items) ? body.items : []));
  if (body.color !== undefined) set('color', body.color);
  if (body.active !== undefined) set('active', body.active ? 1 : 0);
  if (fields.length) {
    params.push(packageId);
    run(`UPDATE packages SET ${fields.join(', ')} WHERE id = ?`, ...params);
  }
  return c.json({ ok: true });
});

catalogRoute.get('/resources', (c) => {
  return c.json(all<any>('SELECT * FROM resources WHERE active = 1 ORDER BY sort_order ASC').map(mapResource));
});

catalogRoute.post('/resources', allow('schedule'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.name || !body?.type) return c.json({ error: '名称和类型不能为空' }, 400);
  check(!body.userId && ['photographer', 'studio', 'makeup'].includes(body.type), '请从员工列表选择在职员工');
  const rid = id();
  run(
    `INSERT INTO resources (id, name, type, color, user_id, active, sort_order)
     VALUES (?, ?, ?, ?, ?, 1, ?)`,
    rid,
    String(body.name).trim(),
    body.type,
    body.color || '#B2603C',
    body.userId || null,
    Number(body.sortOrder || 99),
  );
  return c.json(mapResource(get<any>('SELECT * FROM resources WHERE id = ?', rid)), 201);
});

catalogRoute.get('/member-cards', allow('cards'), (c) => {
  const customerId = c.req.query('customerId');
  const rows = customerId
    ? all<any>(
        `SELECT mc.*, ct.name AS type_name, ct.kind AS type_kind, ct.price_cents AS type_price_cents,
           ct.face_value_cents AS type_face_value_cents, ct.count_total AS type_count_total,
           ct.validity_days AS type_validity_days, ct.description AS type_description, ct.color AS type_color
         FROM member_cards mc JOIN card_types ct ON ct.id = mc.card_type_id
         WHERE mc.customer_id = ? ORDER BY mc.created_at DESC`,
        customerId,
      )
    : all<any>(
        `SELECT mc.*, ct.name AS type_name, ct.kind AS type_kind, ct.price_cents AS type_price_cents,
           ct.face_value_cents AS type_face_value_cents, ct.count_total AS type_count_total,
           ct.validity_days AS type_validity_days, ct.description AS type_description, ct.color AS type_color
         FROM member_cards mc JOIN card_types ct ON ct.id = mc.card_type_id
         ORDER BY mc.created_at DESC LIMIT 100`,
      );
  return c.json(rows.map(mapMemberCard));
});

catalogRoute.post('/member-cards', allow('cards'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body?.customerId || !body?.cardTypeId) return c.json({ error: '请选择客户和卡种' }, 400);
  const type = get<any>('SELECT * FROM card_types WHERE id = ? AND active = 1', body.cardTypeId);
  if (!type || type.id === 'studio-wallet') return c.json({ error: '卡种不存在' }, 404);
  const user = c.get('user');
  const cid = id();
  const stamp = now();
  const cardNo = `${type.kind === 'count' ? 'CNT' : 'VIP'}-${cid.slice(0, 12)}`;
  const balance = type.kind === 'stored_value' ? Number(body.balanceCents ?? type.face_value_cents) : 0;
  const count = type.kind === 'count' ? Number(body.remainingCount ?? type.count_total) : 0;
  check(Number.isSafeInteger(balance) && Number.isSafeInteger(count) && balance >= 0 && count >= 0, '余额和次数必须非负');
  transaction(() => {
    run(
      `INSERT INTO member_cards (id, card_no, customer_id, card_type_id, balance_cents, remaining_count, status, issued_at, expires_at, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`,
      cid,
      cardNo,
      body.customerId,
      body.cardTypeId,
      balance,
      count,
      stamp,
      body.expiresAt || null,
      body.note || null,
      stamp,
      stamp,
    );
    insertLedger({
      customerId: body.customerId,
      cardId: cid,
      entryType: 'issue',
      amountCents: balance,
      balanceAfterCents: balance,
      countDelta: count,
      countAfter: count,
      note: `开卡 · ${type.name}`,
      createdBy: user.id,
    });
  });
  return c.json(mapMemberCard(cardWithType(cid)), 201);
});

catalogRoute.post('/member-cards/:id/recharge', allow('cards'), async (c) => {
  const cardId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const card = cardWithType(cardId);
  if (!card) return c.json({ error: '会员卡不存在' }, 404);
  check(card.status === 'active' && (!card.expires_at || card.expires_at.slice(0, 10) >= today()), '会员卡不可用');
  const amount = Number(body?.amountCents || 0);
  if (!amount || amount <= 0) return c.json({ error: '充值金额必须大于 0' }, 400);
  const paid = Number(body?.paidCents ?? amount);
  const user = c.get('user');
  const stamp = now();
  const paymentId = id();
  check(
    card.type_kind === 'stored_value' &&
      Number.isSafeInteger(amount) &&
      Number.isSafeInteger(paid) &&
      paid >= 0 &&
      ['wechat', 'alipay', 'cash', 'bank', 'card'].includes(body.method || 'wechat'),
    '请检查卡种、金额与支付方式',
  );
  const nextBalance = card.balance_cents + amount;
  transaction(() => {
    run(
      `INSERT INTO payments (id, payment_no, order_id, customer_id, amount_cents, method, kind, status, paid_at, received_by, note, created_at)
       VALUES (?, ?, NULL, ?, ?, ?, 'recharge', 'completed', ?, ?, ?, ?)`,
      paymentId,
      'PAY-' + paymentId,
      card.customer_id,
      Number(paid),
      body.method || 'wechat',
      stamp,
      user.id,
      body.note || '会员卡充值',
      stamp,
    );
    run(
      'UPDATE member_cards SET balance_cents = ?, status = ?, updated_at = ? WHERE id = ?',
      nextBalance,
      'active',
      stamp,
      cardId,
    );
    insertLedger({
      customerId: card.customer_id,
      cardId,
      paymentId,
      entryType: 'recharge',
      amountCents: amount,
      balanceAfterCents: nextBalance,
      note: body.note || '会员卡充值',
      createdBy: user.id,
    });
  });
  return c.json(mapMemberCard(cardWithType(cardId)));
});

catalogRoute.post('/member-cards/:id/consume', allow('cards'), async (c) => {
  const cardId = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const card = cardWithType(cardId);
  if (!card) return c.json({ error: '会员卡不存在' }, 404);
  check(card.status === 'active' && (!card.expires_at || card.expires_at.slice(0, 10) >= today()), '会员卡不可用');
  const amount = Number(body?.amountCents || 0);
  const count = Number(body?.countDelta || 0);
  check(
    Number.isSafeInteger(amount) &&
      Number.isSafeInteger(count) &&
      amount >= 0 &&
      count >= 0 &&
      (card.type_kind === 'count' ? amount === 0 : count === 0) &&
      !body.orderId,
    '请按卡种扣减，关联订单请到收款页操作',
  );
  if (amount <= 0 && count <= 0) return c.json({ error: '请输入扣减金额或次数' }, 400);
  if (amount > card.balance_cents) return c.json({ error: '卡内余额不足' }, 400);
  if (count > card.remaining_count) return c.json({ error: '卡内次数不足' }, 400);
  const user = c.get('user');
  const stamp = now();
  const nextBalance = card.balance_cents - amount;
  const nextCount = card.remaining_count - count;
  transaction(() => {
    run(
      'UPDATE member_cards SET balance_cents = ?, remaining_count = ?, updated_at = ? WHERE id = ?',
      nextBalance,
      nextCount,
      stamp,
      cardId,
    );
    insertLedger({
      customerId: card.customer_id,
      cardId,
      orderId: body.orderId || null,
      entryType: 'consume',
      amountCents: -amount,
      balanceAfterCents: nextBalance,
      countDelta: -count,
      countAfter: nextCount,
      note: body.note || '会员卡消费',
      createdBy: user.id,
    });
  });
  return c.json(mapMemberCard(cardWithType(cardId)));
});
