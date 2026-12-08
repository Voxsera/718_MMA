import { useEffect, useState } from 'react';
import { m } from '../mapi.js';
import { Top } from '../MemberApp.jsx';
import Icon from '../Icon.jsx';

const initials = (n) => String(n || '?').split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();

export default function Leaderboard() {
  const [period, setPeriod] = useState('month');
  const [data, setData] = useState(null);

  useEffect(() => {
    setData(null);
    m.get(`/api/leaderboard?period=${period}`).then((r) => setData(r.ok ? r.data : { rows: [], me: null }));
  }, [period]);

  const rows = data ? data.rows : [];
  const podium = [rows[1], rows[0], rows[2]];
  const meInTop = rows.some((r) => r.me);
  const monthName = new Date().toLocaleDateString('en-IN', { month: 'long' });

  return (
    <div className="mapp-wrap">
      <Top title="Leaderboard" />
      <div className="m-seg" style={{ marginBottom: 18 }}>
        <button className={period === 'month' ? 'on' : ''} onClick={() => setPeriod('month')}>{monthName}</button>
        <button className={period === 'all' ? 'on' : ''} onClick={() => setPeriod('all')}>All time</button>
      </div>

      {!data ? <div className="m-skel" style={{ height: 300 }} /> : rows.length === 0 ? (
        <div className="m-card m-empty">No points yet this {period === 'month' ? 'month' : 'season'}. Be the first: check in at the gym!</div>
      ) : (
        <>
          <div className="m-podium">
            {podium.map((r, i) => {
              const place = [2, 1, 3][i];
              return r ? (
                <div className={`m-pod p${place}`} key={place}>
                  <div className="av" style={r.me ? { borderColor: 'var(--red)' } : undefined}>{initials(r.name)}</div>
                  <div className="nm">{r.me ? 'You' : r.name}</div>
                  <div className="pt">{r.points}</div>
                  <div className="step">{place}</div>
                </div>
              ) : <div key={place} />;
            })}
          </div>

          <div className="m-card" style={{ paddingTop: 4, paddingBottom: 4 }}>
            {rows.slice(3).map((r) => (
              <div className={`m-row ${r.me ? 'me' : ''}`} key={r.rank}>
                <div className="m-rank">{r.rank}</div>
                <div className="grow"><div className="t">{r.me ? `${r.name} (you)` : r.name}</div><div className="s"><span className={`m-tier ${r.tier}`} style={{ padding: '1px 6px', fontSize: 10 }}>{r.tier}</span></div></div>
                <div className="m-pts" style={{ color: '#fff' }}>{r.points}</div>
              </div>
            ))}
            {rows.length <= 3 && <div className="m-empty" style={{ padding: 14 }}>Only {rows.length} on the board so far.</div>}
          </div>

          {!meInTop && data.me && (
            <div className="m-card accent" style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
              <Icon name="bolt" style={{ color: 'var(--red)' }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600 }}>{period === 'month' ? (data.me.month_rank ? `You're #${data.me.month_rank} this month` : "You're not on the board yet") : `${data.me.lifetime} lifetime points`}</div>
                <div className="m-small">{period === 'month' ? `${data.me.month} pts · keep checking in to climb` : `${data.me.tier} tier`}</div>
              </div>
            </div>
          )}
          <p className="m-small" style={{ textAlign: 'center', marginTop: 16 }}>Monthly board resets on the 1st. Top 3 win prizes.</p>
        </>
      )}
    </div>
  );
}
