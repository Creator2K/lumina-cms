const base = process.env.BASE_URL || 'http://localhost:8787/api';

async function call(path, options = {}, cookie = '') {
  const res = await fetch(base + path, {
    ...options,
    headers: {
      ...(options.body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
  });
  const text = await res.text();
  let body; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: res.status, body, cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
}

const health = await call('/health');
if (health.status !== 200) throw new Error('health check failed');

const login = await call('/auth/login', {
  method: 'POST',
  body: JSON.stringify({ username: process.env.SMOKE_USER || 'owner', password: process.env.SMOKE_PASSWORD || 'studio123' }),
});
if (login.status !== 200 || !login.cookie) throw new Error('login failed');

const dashboard = await call('/dashboard', {}, login.cookie);
if (dashboard.status !== 200) throw new Error('dashboard failed');

const customers = await call('/customers', {}, login.cookie);
if (customers.status !== 200 || !Array.isArray(customers.body)) throw new Error('customers failed');

console.log(`Smoke check passed: health / login / dashboard / customers (${customers.body.length} customers)`);
