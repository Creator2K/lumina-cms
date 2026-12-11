import { addDays, addMinutes, format, parseISO } from 'date-fns';
import { hashPassword } from './auth.js';
import { all, at, get, id, initDb, now, run, transaction } from './db.js';

function addMinutesStr(start: string, minutes: number) {
  return format(addMinutes(parseISO(start.replace(' ', 'T')), minutes), 'yyyy-MM-dd HH:mm:ss');
}

function json(value: unknown) {
  return JSON.stringify(value);
}

export function seed() {
  initDb();
  const existing = get<{ n: number }>('SELECT COUNT(*) AS n FROM users');
  if (existing && existing.n > 0) {
    console.log('Database already seeded.');
    return;
  }

  transaction(() => {
    const stamp = now();
    const todayStr = format(new Date(), 'yyyy-MM-dd');

    // ---------- studio settings ----------
    const settings: Record<string, unknown> = {
      studio: {
        name: 'LUMINA 鹿鸣影像',
        shortName: 'LUMINA',
        slogan: '把每一次相遇，都留在光里。',
        phone: '021-6288 0618',
        address: '上海市静安区愚园路 1088 号 3F',
        businessHours: '10:00 – 20:00',
        depositRate: 30,
        wechat: 'lumina_studio',
      },
      backup: {
        enabled: true,
        lastBackupAt: format(addDays(new Date(), -1), 'yyyy-MM-dd') + ' 03:00:00',
        target: '对象存储 · 每日加密快照',
      },
    };
    for (const [key, value] of Object.entries(settings)) {
      run('INSERT INTO settings (key, value) VALUES (?, ?)', key, json(value));
    }

    // ---------- users ----------
    const users: Record<string, string> = {};
    const userRows = [
      { key: 'owner', username: 'owner', name: '林鹿', role: 'owner', phone: '138 0000 0618', color: '#B2603C' },
      { key: 'front', username: 'front', name: '苏晚', role: 'receptionist', phone: '138 0000 1024', color: '#6F7E6A' },
      { key: 'photo', username: 'photo', name: '陈野', role: 'photographer', phone: '138 0000 2048', color: '#657A8C' },
    ];
    for (const u of userRows) {
      users[u.key] = id();
      run(
        `INSERT INTO users (id, username, password_hash, name, role, phone, avatar_color, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
        users[u.key],
        u.username,
        hashPassword('studio123'),
        u.name,
        u.role,
        u.phone,
        u.color,
        stamp,
        stamp,
      );
    }

    // ---------- resources ----------
    const resources: Record<string, string> = {};
    const resourceRows = [
      { key: 'chen', name: '陈野', type: 'photographer', color: '#657A8C', userId: users.photo, sort: 1 },
      { key: 'lin', name: '林鹿', type: 'photographer', color: '#B2603C', userId: users.owner, sort: 2 },
      { key: 'makeup', name: '小满', type: 'makeup', color: '#B76E79', userId: null, sort: 3 },
      { key: 'roomA', name: 'A 厅 · 自然光', type: 'studio', color: '#C3A268', userId: null, sort: 4 },
      { key: 'roomB', name: 'B 厅 · 暗调', type: 'studio', color: '#6F7E6A', userId: null, sort: 5 },
      { key: 'outdoor', name: '外景基地', type: 'studio', color: '#8C7B6B', userId: null, sort: 6 },
    ];
    const resourceNames: Record<string, string> = {};
    for (const r of resourceRows) {
      resources[r.key] = id();
      resourceNames[r.key] = r.name;
      run(
        `INSERT INTO resources (id, name, type, color, user_id, active, sort_order)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
        resources[r.key],
        r.name,
        r.type,
        r.color,
        r.userId,
        r.sort,
      );
    }

    // ---------- customers ----------
    const customerSeeds = [
      { name: '沈知夏', phone: '138 1762 9031', wechat: 'zhixia_s', gender: '女', birthday: '1994-06-18', source: '小红书', level: 'vip', tags: ['婚纱', '复购'], daysAgo: 220, lastVisit: -2, notes: '喜欢自然光与胶片质感，怕冷。' },
      { name: '陆予安', phone: '139 0183 4420', wechat: 'yuan_0921', gender: '男', birthday: '1992-09-21', source: '朋友介绍', level: 'vip', tags: ['情侣写真'], daysAgo: 160, lastVisit: -9, notes: '婚礼定在 12 月，酒店待确认。' },
      { name: '江晚晴', phone: '136 5521 8876', wechat: 'wanqing_j', gender: '女', birthday: '1989-03-07', source: '大众点评', level: 'normal', tags: ['全家福'], daysAgo: 95, lastVisit: -7, notes: '一家四口，小朋友 5 岁。' },
      { name: '顾南枝', phone: '137 8890 2145', wechat: 'nanzhi_g', gender: '女', birthday: '1996-11-30', source: '小红书', level: 'vip', tags: ['婚纱', '高定'], daysAgo: 120, lastVisit: -5, notes: '婚纱主纱已定，希望成片有电影感。' },
      { name: '宋听澜', phone: '135 6632 7710', wechat: 'tinglan_s', gender: '女', birthday: '1998-01-12', source: '微信', level: 'normal', tags: ['写真'], daysAgo: 78, lastVisit: -3, notes: '第一次拍个人写真，镜头感很好。' },
      { name: '许星野', phone: '186 2177 3098', wechat: 'xingye_x', gender: '男', birthday: '1993-08-26', source: '路过', level: 'normal', tags: ['职业照'], daysAgo: 20, lastVisit: -1, notes: '需要一张商务头像，急用。' },
      { name: '温以宁', phone: '158 0033 9216', wechat: 'yining_w', gender: '女', birthday: '1990-05-04', source: '朋友介绍', level: 'vip', tags: ['亲子', '复购'], daysAgo: 310, lastVisit: -2, notes: '每年给女儿拍一组生日照。' },
      { name: '周聿白', phone: '139 7712 5560', wechat: 'yubai_z', gender: '男', birthday: '1995-12-09', source: '小红书', level: 'normal', tags: ['写真'], daysAgo: 15, lastVisit: null, notes: '想拍一组黑白肖像。' },
      { name: '苏念', phone: '137 2208 6413', wechat: 'nian_su', gender: '女', birthday: '1997-07-19', source: '大众点评', level: 'normal', tags: ['闺蜜照'], daysAgo: 40, lastVisit: null, notes: '和闺蜜一起，希望活泼一点。' },
      { name: '程屿', phone: '188 0192 3345', wechat: 'yu_cheng', gender: '男', birthday: '1991-02-14', source: '朋友介绍', level: 'vip', tags: ['婚纱'], daysAgo: 55, lastVisit: null, notes: '婚礼 1 月，档期比较紧。' },
      { name: '林见月', phone: '136 8891 7024', wechat: 'jianyue_l', gender: '女', birthday: '1987-10-23', source: '微信', level: 'normal', tags: ['全家福'], daysAgo: 30, lastVisit: null, notes: '父母结婚 40 周年，想拍全家福。' },
      { name: '叶青禾', phone: '159 0044 8127', wechat: 'qinghe_y', gender: '女', birthday: '1999-04-02', source: '小红书', level: 'normal', tags: ['写真'], daysAgo: 10, lastVisit: null, notes: '喜欢复古色调。' },
      { name: '唐予', phone: '138 7731 0955', wechat: 'yu_tang', gender: '女', birthday: '1992-06-28', source: '复购', level: 'vip', tags: ['亲子'], daysAgo: 400, lastVisit: null, notes: '老客户，注重服务细节。' },
      { name: '夏眠', phone: '135 6678 2231', wechat: 'mian_xia', gender: '女', birthday: '2000-08-15', source: '大众点评', level: 'normal', tags: ['写真'], daysAgo: 0, lastVisit: null, notes: '生日写真，想要暖色系。' },
    ];

    const customers: string[] = [];
    customerSeeds.forEach((c, index) => {
      const cid = id();
      customers.push(cid);
      const createdAt = format(addDays(new Date(), -c.daysAgo), 'yyyy-MM-dd HH:mm:ss');
      const lastVisit = c.lastVisit === null ? null : at(c.lastVisit, 12, 0);
      run(
        `INSERT INTO customers (id, name, phone, wechat, gender, birthday, source, level, tags, notes, last_visit_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        cid,
        c.name,
        c.phone,
        c.wechat,
        c.gender,
        c.birthday,
        c.source,
        c.level,
        json(c.tags),
        c.notes,
        lastVisit,
        createdAt,
        stamp,
      );
    });

    // ---------- card types ----------
    const cardTypes: Record<string, string> = {};
    const cardTypeRows = [
      { key: 'gold', name: '鎏金储值卡', kind: 'stored_value', price: 500000, face: 560000, count: 0, days: 730, color: '#B2603C', desc: '充值 5,000 得 5,600，全店通用，可转让。' },
      { key: 'light', name: '轻享储值卡', kind: 'stored_value', price: 200000, face: 220000, count: 0, days: 365, color: '#C3A268', desc: '充值 2,000 得 2,200，适合初次到店。' },
      { key: 'ten', name: '十次光影片', kind: 'count', price: 398000, face: 0, count: 10, days: 365, color: '#6F7E6A', desc: '10 次个人写真，含基础妆造，可共享。' },
    ];
    for (const t of cardTypeRows) {
      cardTypes[t.key] = id();
      run(
        `INSERT INTO card_types (id, name, kind, price_cents, face_value_cents, count_total, validity_days, description, color, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        cardTypes[t.key],
        t.name,
        t.kind,
        t.price,
        t.face,
        t.count,
        t.days,
        t.desc,
        t.color,
        stamp,
      );
    }

    // ---------- packages ----------
    const packageRows = [
      { name: '「初见」轻奢写真', category: '个人写真', price: 129900, color: '#C3A268', desc: '为第一次认真拍照的你，留一组经得起时间的肖像。', items: [{ name: '精修成片', qty: 12 }, { name: '服装造型', qty: 2 }, { name: '妆造', qty: 1 }, { name: '8 寸相册', qty: 1 }] },
      { name: '「合拍」情侣写真', category: '情侣', price: 219900, color: '#B76E79', desc: '不摆拍，只记录你们看向彼此的样子。', items: [{ name: '精修成片', qty: 20 }, { name: '服装造型', qty: 2 }, { name: '妆造', qty: 2 }, { name: '双人相框', qty: 1 }] },
      { name: '「家书」全家福', category: '家庭', price: 259900, color: '#6F7E6A', desc: '一家人整整齐齐，就是最好的照片。', items: [{ name: '精修成片', qty: 24 }, { name: '全家服装', qty: 1 }, { name: '妆造', qty: 3 }, { name: '12 寸全家福', qty: 1 }] },
      { name: '「白昼」婚纱套系', category: '婚纱', price: 899900, color: '#657A8C', desc: '从晨光到日落，完整记录婚礼前的浪漫。', items: [{ name: '精修成片', qty: 45 }, { name: '婚纱礼服', qty: 3 }, { name: '妆造跟妆', qty: 1 }, { name: '双外景', qty: 1 }, { name: '定制相册', qty: 1 }] },
      { name: '「留白」职业形象照', category: '商务', price: 89900, color: '#8C7B6B', desc: '干净、专业、有辨识度的一张职业名片。', items: [{ name: '精修成片', qty: 6 }, { name: '服装造型', qty: 1 }, { name: '妆造', qty: 1 }] },
      { name: '「四季」亲子年卡', category: '亲子', price: 498000, color: '#B2603C', desc: '春、夏、秋、冬，各拍一次，记录成长。', items: [{ name: '四季拍摄', qty: 4 }, { name: '精修成片', qty: 48 }, { name: '成长相册', qty: 1 }] },
    ];
    for (const p of packageRows) {
      run(
        `INSERT INTO packages (id, name, category, price_cents, description, items, color, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
        id(),
        p.name,
        p.category,
        p.price,
        p.desc,
        json(p.items),
        p.color,
        stamp,
      );
    }

    // ---------- bookings ----------
    type BookingSeed = {
      day: number; hour: number; minute?: number; duration: number; customer: number; title: string;
      type: string; status: string; resources: string[]; total: number; deposit: number; notes?: string;
    };
    const bookingSeeds: BookingSeed[] = [
      { day: -12, hour: 10, duration: 180, customer: 0, title: '婚纱内景 · 主纱', type: 'wedding', status: 'completed', resources: ['lin', 'roomA', 'makeup'], total: 899900, deposit: 300000, notes: '主纱 + 秀禾，两套造型。' },
      { day: -9, hour: 14, duration: 120, customer: 1, title: '情侣写真 · 城市漫步', type: 'couple', status: 'completed', resources: ['chen', 'roomB'], total: 219900, deposit: 60000 },
      { day: -7, hour: 10, duration: 150, customer: 2, title: '全家福 · 四口之家', type: 'family', status: 'completed', resources: ['chen', 'roomA', 'makeup'], total: 259900, deposit: 80000 },
      { day: -5, hour: 15, duration: 90, customer: 3, title: '婚纱试纱 · 主纱确认', type: 'wedding', status: 'completed', resources: ['lin', 'roomB'], total: 0, deposit: 0 },
      { day: -3, hour: 13, duration: 120, customer: 4, title: '个人写真 · 胶片日记', type: 'portrait', status: 'completed', resources: ['chen', 'roomA'], total: 129900, deposit: 50000 },
      { day: -2, hour: 10, duration: 150, customer: 6, title: '亲子写真 · 三岁生日', type: 'family', status: 'completed', resources: ['lin', 'roomB', 'makeup'], total: 259900, deposit: 80000 },
      { day: -1, hour: 16, duration: 60, customer: 5, title: '职业形象照 · 商务头像', type: 'commercial', status: 'completed', resources: ['chen', 'roomA'], total: 89900, deposit: 89900 },
      { day: 0, hour: 10, duration: 120, customer: 0, title: '秋日肖像 · 复拍', type: 'portrait', status: 'deposit_paid', resources: ['chen', 'roomA', 'makeup'], total: 129900, deposit: 50000, notes: '上次没拍够，补一组秋日暖调。' },
      { day: 0, hour: 13, minute: 30, duration: 150, customer: 2, title: '全家福 · 加拍', type: 'family', status: 'confirmed', resources: ['lin', 'roomB', 'makeup'], total: 259900, deposit: 80000 },
      { day: 0, hour: 15, minute: 30, duration: 60, customer: 1, title: '婚礼流程沟通', type: 'wedding', status: 'confirmed', resources: ['chen'], total: 0, deposit: 0, notes: '确认婚礼当天动线与拍摄清单。' },
      { day: 0, hour: 17, duration: 90, customer: 3, title: '婚纱外景 · 试妆', type: 'wedding', status: 'confirmed', resources: ['lin', 'outdoor'], total: 899900, deposit: 300000 },
      { day: 1, hour: 10, duration: 120, customer: 4, title: '闺蜜写真 · 双人', type: 'portrait', status: 'confirmed', resources: ['chen', 'roomA'], total: 189900, deposit: 50000 },
      { day: 1, hour: 14, duration: 150, customer: 6, title: '亲子年卡 · 秋季场', type: 'family', status: 'deposit_paid', resources: ['lin', 'roomB', 'makeup'], total: 498000, deposit: 150000 },
      { day: 2, hour: 9, minute: 30, duration: 180, customer: 9, title: '婚纱内景 · 晨光', type: 'wedding', status: 'confirmed', resources: ['lin', 'roomA', 'makeup'], total: 899900, deposit: 300000 },
      { day: 3, hour: 13, duration: 120, customer: 11, title: '个人写真 · 复古暖调', type: 'portrait', status: 'pending', resources: ['chen', 'roomB'], total: 129900, deposit: 0 },
      { day: 4, hour: 10, duration: 60, customer: 7, title: '黑白肖像 · 个人', type: 'portrait', status: 'confirmed', resources: ['chen', 'roomA'], total: 129900, deposit: 50000 },
      { day: 5, hour: 15, duration: 150, customer: 12, title: '亲子写真 · 兄妹', type: 'family', status: 'confirmed', resources: ['lin', 'roomB', 'makeup'], total: 259900, deposit: 80000 },
      { day: 6, hour: 11, duration: 120, customer: 8, title: '闺蜜写真 · 生日场', type: 'portrait', status: 'pending', resources: ['chen', 'roomA'], total: 189900, deposit: 0 },
      { day: 8, hour: 10, duration: 120, customer: 13, title: '生日写真 · 暖色系', type: 'portrait', status: 'confirmed', resources: ['lin', 'roomB'], total: 129900, deposit: 50000 },
      { day: 10, hour: 14, duration: 150, customer: 10, title: '全家福 · 四十周年', type: 'family', status: 'pending', resources: ['chen', 'roomA', 'makeup'], total: 259900, deposit: 0 },
      { day: 12, hour: 10, duration: 90, customer: 3, title: '婚纱成片 · 选片', type: 'wedding', status: 'confirmed', resources: ['lin', 'roomB'], total: 0, deposit: 0 },
      { day: 14, hour: 13, minute: 30, duration: 180, customer: 0, title: '婚纱外景 · 日落', type: 'wedding', status: 'confirmed', resources: ['chen', 'outdoor', 'makeup'], total: 899900, deposit: 300000 },
    ];

    const bookings: string[] = [];
    bookingSeeds.forEach((b, index) => {
      const bid = id();
      bookings.push(bid);
      const start = at(b.day, b.hour, b.minute || 0);
      const end = addMinutesStr(start, b.duration);
      const no = `BK${format(new Date(), 'yyyy')}${String(index + 1).padStart(4, '0')}`;
      run(
        `INSERT INTO bookings (id, booking_no, customer_id, title, type, status, start_at, end_at, location, notes, total_cents, deposit_cents, source, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        bid,
        no,
        customers[b.customer],
        b.title,
        b.type,
        b.status,
        start,
        end,
        (() => {
          const roomKey = b.resources.find((r) => r.startsWith('room') || r === 'outdoor');
          return roomKey ? resourceNames[roomKey] : null;
        })(),
        b.notes || null,
        b.total,
        b.deposit,
        index % 3 === 0 ? '小红书' : index % 3 === 1 ? '微信' : '朋友介绍',
        users.front,
        stamp,
        stamp,
      );
      for (const key of b.resources) {
        run(
          'INSERT INTO booking_resources (booking_id, resource_id, role) VALUES (?, ?, ?)',
          bid,
          resources[key],
          key.startsWith('room') || key === 'outdoor' ? 'studio' : key === 'makeup' ? 'makeup' : 'photographer',
        );
      }
    });

    // ---------- orders + payments for past and today ----------
    const orderSeeds: { booking: number; total: number; paid: number; status: string; method: string; kind: string; day: number; note: string }[] = [
      { booking: 0, total: 899900, paid: 899900, status: 'paid', method: 'wechat', kind: 'balance', day: -12, note: '婚纱套系全款' },
      { booking: 1, total: 219900, paid: 219900, status: 'paid', method: 'alipay', kind: 'balance', day: -9, note: '情侣写真全款' },
      { booking: 2, total: 259900, paid: 259900, status: 'paid', method: 'wechat', kind: 'balance', day: -7, note: '全家福全款' },
      { booking: 4, total: 129900, paid: 129900, status: 'paid', method: 'cash', kind: 'balance', day: -3, note: '个人写真全款' },
      { booking: 5, total: 259900, paid: 259900, status: 'paid', method: 'wechat', kind: 'balance', day: -2, note: '亲子写真全款' },
      { booking: 6, total: 89900, paid: 89900, status: 'paid', method: 'alipay', kind: 'balance', day: -1, note: '职业形象照全款' },
      { booking: 7, total: 129900, paid: 50000, status: 'partial', method: 'wechat', kind: 'deposit', day: 0, note: '秋日肖像定金' },
      { booking: 8, total: 259900, paid: 80000, status: 'partial', method: 'alipay', kind: 'deposit', day: -3, note: '全家福定金' },
      { booking: 10, total: 899900, paid: 300000, status: 'partial', method: 'wechat', kind: 'deposit', day: -6, note: '婚纱外景定金' },
      { booking: 12, total: 498000, paid: 150000, status: 'partial', method: 'bank', kind: 'deposit', day: -2, note: '亲子年卡定金' },
    ];
    const orderIds: string[] = [];
    orderSeeds.forEach((o, index) => {
      const oid = id();
      orderIds.push(oid);
      const no = `ORD${format(new Date(), 'yyyy')}${String(index + 1).padStart(4, '0')}`;
      run(
        `INSERT INTO orders (id, order_no, customer_id, booking_id, type, status, total_cents, discount_cents, paid_cents, note, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
        oid,
        no,
        customers[bookingSeeds[o.booking].customer],
        bookings[o.booking],
        'package',
        o.status,
        o.total,
        o.paid,
        o.note,
        users.front,
        at(o.day, 11, 0),
        at(o.day, 11, 0),
      );
      const itemName = bookingSeeds[o.booking].title.split(' · ')[0];
      run(
        `INSERT INTO order_items (id, order_id, name, qty, unit_price_cents, total_cents, kind)
         VALUES (?, ?, ?, 1, ?, ?, 'package')`,
        id(),
        oid,
        itemName,
        o.total,
        o.total,
      );
      const payId = id();
      run(
        `INSERT INTO payments (id, payment_no, order_id, customer_id, amount_cents, method, kind, status, paid_at, received_by, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?)`,
        payId,
        `PAY${format(new Date(), 'yyyy')}${String(index + 1).padStart(4, '0')}`,
        oid,
        customers[bookingSeeds[o.booking].customer],
        o.paid,
        o.method,
        o.kind,
        at(o.day, 11, 15),
        users.front,
        o.note,
        at(o.day, 11, 15),
      );
    });

    // ---------- member cards + ledger ----------
    const cardSeeds = [
      { customer: 0, type: 'gold', balance: 328000, count: 0, issued: -200, expires: 530 },
      { customer: 1, type: 'light', balance: 220000, count: 0, issued: -120, expires: 245 },
      { customer: 3, type: 'ten', balance: 0, count: 7, issued: -150, expires: 215 },
      { customer: 6, type: 'ten', balance: 0, count: 3, issued: -300, expires: 65 },
      { customer: 9, type: 'gold', balance: 560000, count: 0, issued: -60, expires: 670 },
      { customer: 12, type: 'light', balance: 220000, count: 0, issued: -80, expires: 285 },
    ];
    cardSeeds.forEach((c, index) => {
      const cid = id();
      const cardNo = `${c.type === 'ten' ? 'CNT' : 'VIP'}-${String(index + 1).padStart(4, '0')}`;
      run(
        `INSERT INTO member_cards (id, card_no, customer_id, card_type_id, balance_cents, remaining_count, status, issued_at, expires_at, note, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)`,
        cid,
        cardNo,
        customers[c.customer],
        cardTypes[c.type],
        c.balance,
        c.count,
        at(c.issued, 10, 0),
        c.expires ? at(c.expires, 23, 59) : null,
        '开业活动赠卡',
        at(c.issued, 10, 0),
        stamp,
      );
      const face = c.type === 'gold' ? 560000 : c.type === 'light' ? 220000 : 0;
      if (c.type !== 'ten') {
        run(
          `INSERT INTO ledger_entries (id, customer_id, card_id, order_id, payment_id, entry_type, amount_cents, balance_after_cents, count_delta, count_after, note, created_by, created_at)
           VALUES (?, ?, ?, NULL, NULL, 'recharge', ?, ?, 0, 0, ?, ?, ?)`,
          id(),
          customers[c.customer],
          cid,
          face,
          face,
          '开卡充值',
          users.front,
          at(c.issued, 10, 5),
        );
        if (c.balance < face) {
          run(
            `INSERT INTO ledger_entries (id, customer_id, card_id, order_id, payment_id, entry_type, amount_cents, balance_after_cents, count_delta, count_after, note, created_by, created_at)
             VALUES (?, ?, ?, NULL, NULL, 'consume', ?, ?, 0, 0, ?, ?, ?)`,
            id(),
            customers[c.customer],
            cid,
            c.balance - face,
            c.balance,
            '套系消费',
            users.front,
            at(-20, 16, 0),
          );
        }
      } else {
        run(
          `INSERT INTO ledger_entries (id, customer_id, card_id, order_id, payment_id, entry_type, amount_cents, balance_after_cents, count_delta, count_after, note, created_by, created_at)
           VALUES (?, ?, ?, NULL, NULL, 'issue', 0, 0, ?, ?, ?, ?, ?)`,
          id(),
          customers[c.customer],
          cid,
          10,
          10,
          '次卡开卡',
          users.front,
          at(c.issued, 10, 5),
        );
        const used = 10 - c.count;
        if (used > 0) {
          run(
            `INSERT INTO ledger_entries (id, customer_id, card_id, order_id, payment_id, entry_type, amount_cents, balance_after_cents, count_delta, count_after, note, created_by, created_at)
             VALUES (?, ?, ?, NULL, NULL, 'consume', 0, 0, ?, ?, ?, ?, ?)`,
            id(),
            customers[c.customer],
            cid,
            -used,
            c.count,
            '已使用次数',
            users.front,
            at(-10, 15, 0),
          );
        }
      }
    });

    // ---------- tasks ----------
    const taskSeeds = [
      { title: '拍摄前沟通 · 沈知夏', type: 'followup', status: 'done', priority: 'normal', assignee: users.front, due: at(0, 9, 0), customer: 0, booking: 7, notes: '确认服装与妆造偏好。' },
      { title: '准备秋日肖像服装', type: 'shoot', status: 'doing', priority: 'high', assignee: users.photo, due: at(0, 9, 30), customer: 0, booking: 7, notes: '米色针织 + 焦糖色大衣。' },
      { title: '精修 · 宋听澜 12 张', type: 'edit', status: 'todo', priority: 'high', assignee: users.photo, due: at(2, 18, 0), customer: 4, booking: 4, notes: '保留胶片颗粒，肤色不要过度磨皮。' },
      { title: '交付选片 · 江晚晴', type: 'deliver', status: 'todo', priority: 'normal', assignee: users.front, due: at(1, 15, 0), customer: 2, booking: 2, notes: '发送选片链接，提醒 7 天内确认。' },
      { title: '婚纱外景踩点 · 顾南枝', type: 'shoot', status: 'doing', priority: 'high', assignee: users.photo, due: at(3, 11, 0), customer: 3, booking: 10, notes: '确认日落地标与人流。' },
      { title: '回访 · 许星野', type: 'followup', status: 'todo', priority: 'low', assignee: users.front, due: at(0, 18, 0), customer: 5, booking: null, notes: '询问头像是否满意，是否需要加印。' },
      { title: '整理 10 月客片归档', type: 'other', status: 'todo', priority: 'low', assignee: users.photo, due: at(5, 20, 0), customer: null, booking: null, notes: '按客户名 + 日期归档到 NAS。' },
      { title: '采购相册耗材', type: 'other', status: 'todo', priority: 'normal', assignee: users.front, due: at(4, 12, 0), customer: null, booking: null, notes: '8 寸相册内页、包装纸。' },
      { title: '确认明日档期', type: 'other', status: 'done', priority: 'normal', assignee: users.front, due: at(0, 8, 30), customer: null, booking: null, notes: '已与两位摄影师确认。' },
    ];
    for (const t of taskSeeds) {
      run(
        `INSERT INTO tasks (id, booking_id, customer_id, title, type, status, priority, assignee_id, due_at, notes, created_at, updated_at, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id(),
        t.booking !== null ? bookings[t.booking] : null,
        t.customer !== null ? customers[t.customer] : null,
        t.title,
        t.type,
        t.status,
        t.priority,
        t.assignee,
        t.due,
        t.notes,
        stamp,
        stamp,
        t.status === 'done' ? at(-1, 18, 0) : null,
      );
    }

    // ---------- followups ----------
    const followupSeeds = [
      { customer: 0, type: 'wechat', content: '已确认周六外景天气，提醒带高跟鞋和暖宝宝。', next: at(2, 10, 0), daysAgo: 1 },
      { customer: 1, type: 'call', content: '婚礼流程已沟通，等酒店确认入场时间。', next: at(1, 15, 0), daysAgo: 2 },
      { customer: 2, type: 'note', content: '喜欢自然光，避免浓妆；小朋友对闪光灯敏感。', next: null, daysAgo: 7 },
      { customer: 3, type: 'wechat', content: '主纱已确认，外景想拍日落，已发参考图。', next: at(3, 11, 0), daysAgo: 5 },
      { customer: 5, type: 'wechat', content: '头像已交付，客户反馈很满意，已邀请写评价。', next: null, daysAgo: 1 },
      { customer: 6, type: 'call', content: '年卡还剩 3 次，提醒秋季场可以预约了。', next: at(1, 14, 0), daysAgo: 3 },
    ];
    for (const f of followupSeeds) {
      run(
        `INSERT INTO followups (id, customer_id, type, content, next_at, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        id(),
        customers[f.customer],
        f.type,
        f.content,
        f.next,
        users.front,
        at(-f.daysAgo, 16, 0),
      );
    }

    // ---------- cash sessions ----------
    for (let d = -3; d <= -1; d++) {
      run(
        `INSERT INTO cash_sessions (id, session_date, opening_cents, closing_cents, note, closed_by, closed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        id(),
        format(addDays(new Date(), d), 'yyyy-MM-dd'),
        50000,
        50000 + (d === -1 ? 89900 : d === -2 ? 259900 : 129900),
        '日结完成，账实相符。',
        users.front,
        at(d, 20, 30),
      );
    }

    // ---------- audit ----------
    run(
      'INSERT INTO audit_logs (id, user_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id(),
      users.owner,
      'seed',
      'system',
      null,
      json({ message: '初始化演示数据' }),
      stamp,
    );

    console.log(`Seeded ${customers.length} customers, ${bookings.length} bookings. Today is ${todayStr}.`);
  });
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/server/seed.ts')) {
  seed();
}
