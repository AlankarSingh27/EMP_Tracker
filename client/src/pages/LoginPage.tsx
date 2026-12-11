import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, CheckCircle2, Lock, ShieldCheck } from 'lucide-react';
import { useLoginMutation } from '../api/endpoints';
import { tokenStore } from '../api/baseApi';
import { useAppDispatch } from '../app/hooks';
import { setSession } from '../features/auth/authSlice';
import { pushToast } from '../features/ui/uiSlice';
import { connectSocket } from '../lib/socket';
import { Spinner } from '../components/ui';
import type { ApiError } from '../api/types';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@flowmetrics.io', password: 'Admin@123' },
  { role: 'Manager · Design Team', email: 'manager@flowmetrics.io', password: 'Manager@123' },
  { role: 'Employee · Sarah Mitchell', email: 'sarah.mitchell@flowmetrics.io', password: 'Employee@123' },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [login, { isLoading }] = useLoginMutation();
  const [email, setEmail] = useState('admin@flowmetrics.io');
  const [password, setPassword] = useState('Admin@123');
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      const session = await login({ email: email.trim(), password }).unwrap();
      tokenStore.save(session.accessToken, session.refreshToken);
      dispatch(setSession(session));
      connectSocket();
      dispatch(pushToast({ tone: 'success', message: `Welcome back, ${session.user.name}` }));
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError.error?.message ?? 'Unable to sign in. Check your email and password.');
    }
  };

  return (
    <div className="login-page">
      <aside className="login-aside">
        <div className="row">
          <div className="brand-mark">
            <Activity size={20} />
          </div>
          <div>
            <div className="brand-name">
              SUGMYA <span>METRICS</span>
            </div>
            <div className="brand-tag">AI-driven workforce intelligence</div>
          </div>
        </div>

        <div className="stack">
          <h1 className="login-headline">See how every hour of the workday is really spent.</h1>
          <div className="login-features">
            <div className="login-feature">
              <CheckCircle2 size={17} /> Active, idle, break and distraction time per employee
            </div>
            <div className="login-feature">
              <CheckCircle2 size={17} /> Application and website usage with productivity classification
            </div>
            <div className="login-feature">
              <CheckCircle2 size={17} /> Screenshot capture with per-employee retention control
            </div>
            <div className="login-feature">
              <CheckCircle2 size={17} /> Real-time agent heartbeat and live device status
            </div>
          </div>
        </div>

        <div className="row muted" style={{ color: '#8fb5b1', fontSize: 12 }}>
          <ShieldCheck size={16} /> Role-based access · JWT auth · Swagger documented API
        </div>
      </aside>

      <div className="login-form-wrap">
        <div className="login-card">
          <div>
            <h2 style={{ fontSize: 24 }}>Sign in</h2>
            <div className="muted">Use your Sugmya Metrics account to open the dashboard.</div>
          </div>

          <form className="stack" onSubmit={submit}>
            <label className="field">
              <span className="field-label">Work email</span>
              <input
                className="input"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>

            <label className="field">
              <span className="field-label">Password</span>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>

            {error ? <div className="field-error">{error}</div> : null}

            <button className="btn primary" type="submit" disabled={isLoading}>
              {isLoading ? <Spinner /> : <Lock size={15} />}
              {isLoading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="demo-accounts">
            <div className="field-label">Demo accounts — click to fill</div>
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.email}
                type="button"
                className="demo-account"
                onClick={() => {
                  setEmail(account.email);
                  setPassword(account.password);
                }}
              >
                <span>
                  <span className="strong">{account.role}</span>
                  <br />
                  <span className="muted">{account.email}</span>
                </span>
                <span className="tabular muted">{account.password}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
