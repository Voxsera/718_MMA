import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth.jsx';
import { m, errMsg, fmtDate, inr } from '../mapi.js';
import { Top, useApp } from '../MemberApp.jsx';
import Icon from '../Icon.jsx';

export default function Profile() {
  const { user, membership, logout } = useAuth();
  const { showToast, install } = useApp();
  const [pts, setPts] = useState(null);
  const [att, setAtt] = useState([]);
  const [weights, setWeights] = useState([]);
  const [payments, setPayments] = useState([]);
  const [w, setW] = useState('');
  const [wErr, setWErr] = useState('');
  const [iosHelp, setIosHelp] = useState(false);

  const loadW = () => m.get('/api/me/weighins').then((r) => r.ok && setWeights(r.data));
  useEffect(() => {
    m.get('/api/me/points').then((r) => r.ok && setPts(r.data));
    m.get('/api/me/attendance').then((r) => r.ok && setAtt(r.data));
    m.get('/api/me/payments').then((r) => r.ok && setPayments(r.data));
    loadW();
  }, []);

  const weighIn = async (e) => {
    e.preventDefault(); setWErr('');
    const r = await m.post('/api/me/weighin', { weight_kg: Number(w) });
    if (!r.ok) return setWErr(errMsg(r));
    setW('');
    showToast(r.data.awarded ? `Weight saved · +${r.data.awarded} points` : 'Weight saved', r.data.awarded ? 'pts' : undefined);
    loadW();
  };

  const expires = membership ? new Date(membership.expires_at) : null;
  const daysLeft = expires ? Math.max(0, Math.ceil((expires - Date.now()) / 86400000)) : 0;
  const last30 = att.filter((a) => Date.now() - new Date(a.day + 'T00:00:00') < 30 * 86400000).length;
  const change = weights.length > 1 ? Math.round((weights[0].weight_kg - weights[weights.length - 1].weight_kg) * 10) / 10 : null;

  return (
    <div className="mapp-wrap">
      <Top title="My account" />

      <div className="m-hero">
        <div style={{ position: 'relative', zIndex: 1 }}>
          <div className="m-h" style={{ fontSize: 30 }}>{user.name || user.email.split('@')[0]}</div>
          <div className="m-small" style={{ marginTop: 2 }}>{user.email}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {membership?.membership_id && <span className="m-pill">ID <span className="num">{membership.membership_id}</span></span>}
            {pts && <span className={`m-tier ${pts.tier}`}>{pts.tier}</span>}
          </div>
          <div className="m-small" style={{ marginTop: 12 }}>Use the number in your Member ID when you register your fingerprint at the front desk.</div>
        </div>
      </div>

      <div className="m-label">Membership</div>
      <div className="m-card accent">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
          <div><div style={{ fontWeight: 600 }}>{membership?.plan || 'Membership'}</div><div className="m-small">Valid till {fmtDate(membership?.expires_at, { day: 'numeric', month: 'short', year: 'numeric' })}</div></div>
          <div style={{ textAlign: 'right' }}><div className="m-big" style={{ fontSize: 40, color: daysLeft <= 7 ? 'var(--red)' : '#fff' }}>{daysLeft}</div><div className="m-small">days left</div></div>
        </div>
        {daysLeft <= 15 && <a className="m-btn" href="/memberships" style={{ marginTop: 12 }}>Renew now</a>}
      </div>

      {!install.installed && (
        <>
          <div className="m-label">Get the app</div>
          <div className="m-card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <img src="/app-icons/icon-192.png" alt="" width="48" height="48" />
            <div style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>Add 718 MMA to your home screen</div><div className="m-small">Opens full screen like an app. No app store needed.</div></div>
            <button className="m-btn sm" onClick={async () => { if (!(await install.install())) setIosHelp(true); }}><Icon name="download" size={16} />Install</button>
          </div>
        </>
      )}

      <div className="m-label">Attendance</div>
      <div className="m-card">
        <div className="m-stats" style={{ marginTop: 0 }}>
          <div className="m-stat"><b>{last30}</b><span>Last 30 days</span></div>
          <div className="m-stat"><b>{pts ? pts.visits : '–'}</b><span>All visits</span></div>
          <div className="m-stat"><b>{pts ? pts.streak : '–'}</b><span>Streak</span></div>
        </div>
        {att[0] && <div className="m-small" style={{ marginTop: 10 }}>Last check-in: {fmtDate(att[0].first_at, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>}
      </div>

      <div className="m-label">Weekly weigh-in</div>
      <form className="m-card" onSubmit={weighIn}>
        <div style={{ display: 'flex', gap: 8 }}>
          <input className="m-input" type="number" step="0.1" min="20" max="300" inputMode="decimal" placeholder="Weight in kg" value={w} onChange={(e) => setW(e.target.value)} aria-label="Weight in kg" required />
          <button className="m-btn sm">Save</button>
        </div>
        {wErr && <div className="m-error">{wErr}</div>}
        {weights.length > 0 && (
          <div className="m-small" style={{ marginTop: 10 }}>
            Latest {weights[0].weight_kg} kg on {fmtDate(weights[0].created_at)}
            {change !== null && <> · {change > 0 ? '+' : ''}{change} kg since {fmtDate(weights[weights.length - 1].created_at)}</>}
          </div>
        )}
      </form>

      {payments.length > 0 && (
        <>
          <div className="m-label">Payments</div>
          <div className="m-card">
            {payments.slice(0, 5).map((p, i) => (
              <div className="m-row" key={i}>
                <div className="grow"><div className="t">{p.plan}</div><div className="s">{fmtDate(p.created_at, { day: 'numeric', month: 'short', year: 'numeric' })}</div></div>
                <div style={{ fontFamily: 'var(--display)', fontSize: 18 }}>{inr(p.amount)}</div>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="m-label">More</div>
      <div className="m-card" style={{ padding: '4px 16px' }}>
        {[['/app/rewards', 'gift', 'Rewards & how to earn'], ['/app/schedule', 'calendar', 'Book classes'], ['/app/videos', 'play', 'Video library'], ['/app/events', 'flag', 'Events']].map(([to, icon, label]) => (
          <Link key={to} to={to} className="m-row" style={{ color: 'inherit', textDecoration: 'none' }}>
            <Icon name={icon} style={{ color: 'var(--red)' }} /><div className="grow t">{label}</div><Icon name="chevron" size={18} />
          </Link>
        ))}
        <a href="/" className="m-row" style={{ color: 'inherit', textDecoration: 'none' }}><Icon name="home" style={{ color: 'var(--red)' }} /><div className="grow t">718mma.in website</div><Icon name="chevron" size={18} /></a>
      </div>

      <button className="m-btn ghost" style={{ marginTop: 18 }} onClick={logout}><Icon name="logout" size={18} />Sign out</button>

      {iosHelp && (
        <div className="m-sheet-bg" onClick={() => setIosHelp(false)}>
          <div className="m-sheet" onClick={(e) => e.stopPropagation()}>
            <h2>Install on your phone</h2>
            {install.ios ? (
              <ol className="m-muted" style={{ paddingLeft: 18, lineHeight: 1.9 }}>
                <li>Open this page in <b style={{ color: '#fff' }}>Safari</b>.</li>
                <li>Tap the <b style={{ color: '#fff' }}>Share</b> button (square with an arrow).</li>
                <li>Choose <b style={{ color: '#fff' }}>Add to Home Screen</b>, then <b style={{ color: '#fff' }}>Add</b>.</li>
              </ol>
            ) : (
              <ol className="m-muted" style={{ paddingLeft: 18, lineHeight: 1.9 }}>
                <li>Open this page in <b style={{ color: '#fff' }}>Chrome</b>.</li>
                <li>Tap the <b style={{ color: '#fff' }}>⋮</b> menu at the top right.</li>
                <li>Choose <b style={{ color: '#fff' }}>Install app</b> or <b style={{ color: '#fff' }}>Add to Home screen</b>.</li>
              </ol>
            )}
            <button className="m-btn" style={{ marginTop: 12 }} onClick={() => setIosHelp(false)}>Got it</button>
          </div>
        </div>
      )}
    </div>
  );
}
