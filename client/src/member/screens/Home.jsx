import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth.jsx';
import { m, firstName, fmtDate, CATEGORY_LABEL } from '../mapi.js';
import Icon from '../Icon.jsx';
import { Top } from '../MemberApp.jsx';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Home() {
  const { user, membership } = useAuth();
  const [pts, setPts] = useState(null);
  const [food, setFood] = useState(null);
  const [classes, setClasses] = useState([]);
  const [status, setStatus] = useState(null);

  const [ptsErr, setPtsErr] = useState(false);
  const loadPts = () => { setPtsErr(false); m.get('/api/me/points').then((r) => (r.ok ? setPts(r.data) : setPtsErr(true))); };

  useEffect(() => {
    loadPts();
    m.get('/api/food/today').then((r) => r.ok && setFood(r.data));
    m.get('/api/classes').then((r) => r.ok && setClasses(r.data));
    m.get('/api/status').then((r) => r.ok && setStatus(r.data));
  }, []);

  const today = new Date().getDay();
  const todays = classes.filter((c) => c.day_of_week === today);
  const daysLeft = membership ? Math.max(0, Math.ceil((new Date(membership.expires_at) - Date.now()) / 86400000)) : 0;
  const next = pts && pts.next_tier;
  const tierPct = next ? Math.min(100, Math.round(((pts.lifetime) / next.at) * 100)) : 100;

  return (
    <div className="mapp-wrap">
      <Top logo right={<span className="m-pill"><Icon name="bolt" size={15} /><span className="num">{pts ? pts.balance : '–'}</span> pts</span>} />

      {status?.closedToday && <div className="m-banner"><b>Gym closed today</b>{status.message}</div>}

      <h2 className="m-h" style={{ fontSize: 34, marginBottom: 14 }}>Hey {firstName(user.name, user.email)}, <span className="text-red">let's work.</span></h2>

      {!pts ? (ptsErr
        ? <div className="m-card m-empty">Couldn't load your points right now. <button className="m-link" onClick={loadPts}>Try again</button></div>
        : <div className="m-skel" style={{ height: 210 }} />) : (
        <section className="m-hero" aria-label="Your points">
          <div className="m-hero-row">
            <div>
              <div className="m-small" style={{ letterSpacing: 2, fontFamily: 'var(--cond)', fontWeight: 700, textTransform: 'uppercase' }}>This month</div>
              <div className="m-big">{pts.month}<small>PTS</small></div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span className={`m-tier ${pts.tier}`}><Icon name="medal" size={14} />{pts.tier}</span>
              <div className="m-small" style={{ marginTop: 8 }}>{pts.month_rank ? <>Rank <b style={{ color: '#fff', fontSize: 16 }}>#{pts.month_rank}</b></> : 'Not ranked yet'}</div>
            </div>
          </div>
          {next && (
            <div style={{ marginTop: 14, position: 'relative', zIndex: 1 }}>
              <div className="m-bar"><i style={{ width: `${tierPct}%` }} /></div>
              <div className="m-small" style={{ marginTop: 6 }}>{next.remaining} pts to <b style={{ color: '#fff' }}>{next.name}</b></div>
            </div>
          )}
          <div className="m-stats">
            <div className="m-stat"><b>{pts.streak}</b><span>Streak</span></div>
            <div className="m-stat"><b>{pts.visits}</b><span>Visits</span></div>
            <div className="m-stat"><b>{daysLeft}</b><span>Days left</span></div>
          </div>
        </section>
      )}

      <div className="m-label">Quick actions</div>
      <div className="m-tiles">
        <Link className="m-tile" to="/app/food"><Icon name="camera" />Scan meal</Link>
        <Link className="m-tile" to="/app/schedule"><Icon name="calendar" />Classes</Link>
        <Link className="m-tile" to="/app/rewards"><Icon name="gift" />Rewards</Link>
        <Link className="m-tile" to="/app/videos"><Icon name="play" />Videos</Link>
      </div>

      {food && (
        <>
          <div className="m-label">Today's fuel <Link to="/app/food">Log meal</Link></div>
          <Link to="/app/food" className="m-card" style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}>
            <div className="m-macros">
              <Macro label="Calories" val={food.totals.calories} goal={food.targets.calories} unit="kcal" />
              <Macro label="Protein" val={food.totals.protein_g} goal={food.targets.protein_g} unit="g" green />
            </div>
            <div className="m-small" style={{ marginTop: 10 }}>{food.logs.length} meal{food.logs.length === 1 ? '' : 's'} logged · {food.scans_left} scan{food.scans_left === 1 ? '' : 's'} left today</div>
          </Link>
        </>
      )}

      <div className="m-label">{DAYS[today]}'s classes <Link to="/app/schedule">Book</Link></div>
      {todays.length === 0 ? <div className="m-card m-muted">No classes scheduled today.</div> : (
        <div className="m-card">
          {todays.map((c) => (
            <div className="m-row" key={c.id}>
              <div className="grow"><div className="t">{c.title}</div><div className="s">{c.coach || c.discipline}</div></div>
              <div className="m-small" style={{ color: '#fff' }}>{c.start_time}–{c.end_time}</div>
            </div>
          ))}
        </div>
      )}

      {pts && (
        <>
          <div className="m-label">Recent points <Link to="/app/rewards">How to earn</Link></div>
          <div className="m-card">
            {pts.recent.length === 0 ? <div className="m-empty">Scan your fingerprint at the gym to earn your first points.</div> :
              pts.recent.slice(0, 6).map((p, i) => (
                <div className="m-row" key={i}>
                  <div className="grow"><div className="t">{p.note || CATEGORY_LABEL[p.category] || p.category}</div><div className="s">{fmtDate(p.created_at, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div></div>
                  <div className={`m-pts ${p.points < 0 ? 'neg' : ''}`}>{p.points > 0 ? '+' : ''}{p.points}</div>
                </div>
              ))}
          </div>
        </>
      )}

      <div className="m-label">More</div>
      <Link to="/app/events" className="m-card accent" style={{ display: 'flex', alignItems: 'center', gap: 12, color: 'inherit', textDecoration: 'none' }}>
        <Icon name="flag" style={{ color: 'var(--red)' }} />
        <div className="grow" style={{ flex: 1 }}><div style={{ fontWeight: 600 }}>Events & fight nights</div><div className="m-small">Compete and earn bonus points</div></div>
        <Icon name="chevron" size={18} />
      </Link>
    </div>
  );
}

function Macro({ label, val, goal, unit, green }) {
  const pct = goal ? Math.min(100, Math.round((val / goal) * 100)) : 0;
  return (
    <div className="m-macro">
      <div className="top"><b>{val}</b><span>/ {goal} {unit}</span></div>
      <div className={`m-bar ${green ? 'green' : ''}`}><i style={{ width: `${pct}%` }} /></div>
      <div className="m-small" style={{ marginTop: 5, fontFamily: 'var(--cond)', letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 700 }}>{label}</div>
    </div>
  );
}
