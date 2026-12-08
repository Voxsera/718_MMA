import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Routes, Route, NavLink, Navigate, useNavigate, Link } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import { useAuth } from '../auth.jsx';
import Icon from './Icon.jsx';
import './member.css';
import Home from './screens/Home.jsx';
import Leaderboard from './screens/Leaderboard.jsx';
import Food from './screens/Food.jsx';
import Coach from './screens/Coach.jsx';
import Profile from './screens/Profile.jsx';
import Rewards from './screens/Rewards.jsx';
import Schedule from './screens/Schedule.jsx';
import Videos from './screens/Videos.jsx';
import Events from './screens/Events.jsx';

// ---------- shared UI context: toast + install prompt ----------
const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

function useInstall() {
  const [deferred, setDeferred] = useState(null);
  const [installed, setInstalled] = useState(
    typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true));
  useEffect(() => {
    const onPrompt = (e) => { e.preventDefault(); setDeferred(e); };
    const onInstalled = () => { setInstalled(true); setDeferred(null); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  }, []);
  const ios = typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent);
  const install = async () => {
    if (!deferred) return false;
    deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === 'accepted') setInstalled(true);
    return true;
  };
  return { canPrompt: !!deferred, installed, ios, install };
}

export function Top({ title, back, right, logo }) {
  const nav = useNavigate();
  return (
    <header className="m-top">
      <div className="m-top-left">
        {back && <button className="m-back" onClick={() => (window.history.length > 1 ? nav(-1) : nav('/app'))} aria-label="Back"><Icon name="back" size={24} /></button>}
        {logo ? <img className="m-logo" src="/fevicon.png" alt="718 MMA" style={{ height: 30 }} /> : <h1>{title}</h1>}
      </div>
      {right}
    </header>
  );
}

function Nav() {
  const items = [
    { to: '/app', icon: 'home', label: 'Home', end: true },
    { to: '/app/leaderboard', icon: 'trophy', label: 'Board' },
    { to: '/app/food', icon: 'camera', label: 'Scan', scan: true },
    { to: '/app/coach', icon: 'chat', label: 'Coach' },
    { to: '/app/profile', icon: 'user', label: 'Me' },
  ];
  return (
    <nav className="m-nav" aria-label="Main">
      <div className="m-nav-in">
        {items.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} className={({ isActive }) => `${isActive ? 'active' : ''} ${it.scan ? 'scan' : ''}`}>
            {it.scan ? <span className="ring"><Icon name={it.icon} size={26} /></span> : <Icon name={it.icon} size={23} />}
            <span>{it.label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function Gate() {
  const { register, login, loginWithGoogle } = useAuth();
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleOn, setGoogleOn] = useState(false);
  useEffect(() => { fetch('/api/config').then((r) => r.json()).then((c) => setGoogleOn(!!c.googleClientId)).catch(() => {}); }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    const r = mode === 'login' ? await login(f.email, f.password) : await register(f.name, f.email, f.password);
    setBusy(false);
    if (!r.ok) setErr(r.error);
  };
  return (
    <div className="m-gate">
      <div className="brand"><img src="/app-icons/logo-wide.png" alt="718 MMA Club" /></div>
      <h1>{mode === 'login' ? <>Member <span className="text-red">Login</span></> : <>Create <span className="text-red">Account</span></>}</h1>
      <p className="m-muted" style={{ textAlign: 'center', marginBottom: 22 }}>New here? Create an account, then link it with your Member ID.</p>
      <div className="m-seg" style={{ marginBottom: 16 }}>
        <button className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setErr(''); }}>Sign in</button>
        <button className={mode === 'register' ? 'on' : ''} onClick={() => { setMode('register'); setErr(''); }}>New account</button>
      </div>
      <form onSubmit={submit}>
        {mode === 'register' && <div className="m-field"><label htmlFor="g-name">Full name</label><input id="g-name" className="m-input" value={f.name} onChange={set('name')} autoComplete="name" required /></div>}
        <div className="m-field"><label htmlFor="g-email">Email</label><input id="g-email" className="m-input" type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></div>
        <div className="m-field"><label htmlFor="g-pw">Password</label><input id="g-pw" className="m-input" type="password" value={f.password} onChange={set('password')} minLength={6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required /></div>
        {err && <div className="m-error">{err}</div>}
        <button className="m-btn" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
      </form>
      {googleOn && (
        <>
          <div className="m-or">OR</div>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <GoogleLogin theme="filled_black" shape="rectangular" text="continue_with" width="300"
              onSuccess={async (c) => { const r = await loginWithGoogle(c.credential); if (!r.ok) setErr(r.error); }}
              onError={() => setErr('Google sign-in failed.')} />
          </div>
        </>
      )}
      <p className="m-small" style={{ textAlign: 'center', marginTop: 22 }}><Link to="/" style={{ color: 'var(--grey)' }}>← Back to website</Link></p>
    </div>
  );
}

function Locked() {
  const { user, refresh, logout } = useAuth();
  const [checking, setChecking] = useState(false);
  const [f, setF] = useState({ memberId: '', proof: '' });
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const link = async (e) => {
    e.preventDefault(); setErr(''); setNote(''); setBusy(true);
    try {
      const r = await fetch('/api/me/link-membership', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setErr(d.error || 'Could not link. Please try again.');
      else if (d.expired) setNote(`Linked to ${d.memberId}, but the membership has expired. Renew at the front desk to unlock the app.`);
      else await refresh();
    } catch { setErr('No connection. Please try again.'); }
    setBusy(false);
  };
  return (
    <div className="m-gate">
      <div className="brand"><img src="/app-icons/logo-wide.png" alt="718 MMA Club" /></div>
      <h1 style={{ textAlign: 'center' }}>Link your <span className="text-red">Membership</span></h1>
      <p className="m-muted" style={{ textAlign: 'center', margin: '10px 0 20px' }}>
        Signed in as <b style={{ color: '#fff' }}>{user.email}</b>. Enter your Member ID (on your receipt, or ask the front desk) to unlock the app.
      </p>
      <form onSubmit={link}>
        <div className="m-field"><label htmlFor="l-id">Member ID</label>
          <input id="l-id" className="m-input" placeholder="718MMA123" value={f.memberId} autoCapitalize="characters" required
            onChange={(e) => setF({ ...f, memberId: e.target.value })} /></div>
        <div className="m-field"><label htmlFor="l-proof">Mobile number on file, or app code</label>
          <input id="l-proof" className="m-input" inputMode="numeric" placeholder="98xxxxxxxx or 6-digit code" value={f.proof} required
            onChange={(e) => setF({ ...f, proof: e.target.value })} /></div>
        {err && <div className="m-error">{err}</div>}
        {note && <div className="m-error" style={{ color: '#fff' }}>{note}</div>}
        <button className="m-btn" disabled={busy}>{busy ? 'Checking…' : 'Link membership'}</button>
      </form>
      <div className="m-or">NOT A MEMBER YET?</div>
      <a className="m-btn ghost" href="/memberships">See memberships</a>
      <button className="m-btn ghost" style={{ marginTop: 10, border: 0 }} disabled={checking}
        onClick={async () => { setChecking(true); await refresh(); setChecking(false); }}>{checking ? 'Checking…' : 'I just paid, check again'}</button>
      <button className="m-btn ghost" style={{ marginTop: 4, border: 0 }} onClick={logout}>Use another account</button>
    </div>
  );
}

export default function MemberApp() {
  const { user, membership, ready } = useAuth();
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const install = useInstall();
  const showToast = useCallback((text, kind) => {
    clearTimeout(timer.current);
    setToast({ text, kind });
    timer.current = setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    document.title = '718 MMA';
    if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);

  let body;
  if (!ready) body = <div className="m-gate"><div className="m-skel" style={{ height: 160 }} /></div>;
  else if (!user) body = <Gate />;
  else if (!membership) body = <Locked />;
  else body = (
    <>
      <Routes>
        <Route index element={<Home />} />
        <Route path="leaderboard" element={<Leaderboard />} />
        <Route path="food" element={<Food />} />
        <Route path="coach" element={<Coach />} />
        <Route path="profile" element={<Profile />} />
        <Route path="rewards" element={<Rewards />} />
        <Route path="schedule" element={<Schedule />} />
        <Route path="videos" element={<Videos />} />
        <Route path="events" element={<Events />} />
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
      <Nav />
    </>
  );

  return (
    <Ctx.Provider value={{ showToast, install }}>
      <div className="mapp">
        {body}
        {toast && <div className={`m-toast ${toast.kind === 'pts' ? 'pts' : ''}`} role="status">{toast.text}</div>}
      </div>
    </Ctx.Provider>
  );
}
