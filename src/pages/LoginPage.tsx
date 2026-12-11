import * as React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Aperture, ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, UserRound } from 'lucide-react';
import { useAuth } from '@/contexts/auth';
import { Button, Input } from '@/components/ui';
import { ApiError } from '@/lib/api';

const demoAccounts = [
  { label: '主理人', username: 'owner' },
  { label: '前台', username: 'front' },
  { label: '摄影师', username: 'photo' },
];

// 演示账号只在开发环境（pnpm dev）显示；生产构建不预填账号密码，也不展示演示入口。
const SHOW_DEMO = import.meta.env.DEV || import.meta.env.VITE_DEMO_LOGIN === '1';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = React.useState(SHOW_DEMO ? 'owner' : '');
  const [password, setPassword] = React.useState(SHOW_DEMO ? 'studio123' : '');
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!username || !password) {
      setError('请输入账号和密码');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await login(username, password);
      const from = (location.state as any)?.from;
      navigate(from && from !== '/login' ? from : '/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '登录失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-shell">
      <section className="login-art">
        <div className="login-brand">
          <span className="brand-mark">
            <Aperture size={23} strokeWidth={1.4} />
          </span>
          <div>
            <div className="brand-name">LUMINA</div>
            <div className="brand-sub">鹿鸣影像 · Studio OS</div>
          </div>
        </div>
        <div className="login-quote">
          <div className="eyebrow">Photography Studio Management</div>
          <h1>把每一次相遇，<br />都留在光里。</h1>
          <p>客户、档期、套餐与收款，在一处安静地流动。云端同步，随时打开，随时营业。</p>
        </div>
        <div className="login-foot">
          <span>Shanghai · Since 2018</span>
          <span>Cloud Edition · v0.1</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-card">
          <div className="login-kicker">Welcome back</div>
          <h2 className="login-title">登录工作室</h2>
          <p className="login-sub">使用你的员工账号进入 LUMINA 管理后台。</p>

          <form className="login-form" onSubmit={submit}>
            {error ? <div className="login-error">{error}</div> : null}
            <label className="field">
              <span className="label">账号</span>
              <div style={{ position: 'relative' }}>
                <UserRound
                  size={16}
                  style={{ position: 'absolute', left: 14, top: 13, color: 'var(--muted)' }}
                />
                <Input
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder={SHOW_DEMO ? 'owner' : '请输入账号'}
                  autoComplete="username"
                  style={{ paddingLeft: 40 }}
                />
              </div>
            </label>
            <label className="field">
              <span className="label">密码</span>
              <div style={{ position: 'relative' }}>
                <LockKeyhole
                  size={16}
                  style={{ position: 'absolute', left: 14, top: 13, color: 'var(--muted)' }}
                />
                <Input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={SHOW_DEMO ? 'studio123' : '请输入密码'}
                  autoComplete="current-password"
                  style={{ paddingLeft: 40, paddingRight: 42 }}
                />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setShowPassword((value) => !value)}
                  style={{ position: 'absolute', right: 4, top: 3, width: 34, height: 34 }}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </label>
            <Button type="submit" variant="primary" block disabled={loading} style={{ marginTop: 4 }}>
              {loading ? <Loader2 size={16} className="animate-spin" /> : <ArrowRight size={16} />}
              {loading ? '正在登录…' : '进入工作室'}
            </Button>
          </form>

          {SHOW_DEMO ? (
            <div className="login-demo">
              <div className="k">演示账号 · 密码均为 studio123</div>
              <div className="accounts">
                {demoAccounts.map((account) => (
                  <button
                    key={account.username}
                    type="button"
                    className="demo-chip"
                    onClick={() => {
                      setUsername(account.username);
                      setPassword('studio123');
                      setError('');
                    }}
                  >
                    {account.label} · {account.username}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <p style={{ marginTop: 22, fontSize: 10, color: 'var(--muted)', lineHeight: 1.6 }}>
            云端部署版 · 所有业务数据保存在你的云服务器，建议开启每日加密备份。
          </p>
        </div>
      </section>
    </div>
  );
}
