import { useEffect, useState } from 'react';
import './member.css';

// Full-screen leaderboard for the gym TV: /tv?key=<key from admin panel>. Refreshes every 30 s.
export default function TvBoard() {
  const key = new URLSearchParams(window.location.search).get('key') || '';
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    document.title = '718 MMA Leaderboard';
    let stop = false;
    const load = async () => {
      try {
        const r = await fetch(`/api/tv/leaderboard?key=${encodeURIComponent(key)}`);
        if (r.status === 401) { setErr('This screen link is not valid. Copy the TV link again from the admin panel.'); return; }
        if (r.ok && !stop) { setData(await r.json()); setErr(''); }
      } catch { /* keep the last board on screen if the Wi-Fi blips */ }
    };
    load();
    const t = setInterval(load, 30000);
    return () => { stop = true; clearInterval(t); };
  }, [key]);

  const month = new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  return (
    <div className="tvb">
      <div className="tvb-head">
        <img src="/app-icons/logo-wide.png" alt="718 MMA Club" />
        <h1>Leader<span className="text-red">board</span></h1>
        <div style={{ textAlign: 'right' }}>
          <div className="tvb-sub" style={{ margin: 0 }}>Checked in today</div>
          <div style={{ fontFamily: 'var(--display)', fontSize: '7vh', lineHeight: 1, color: 'var(--red)' }}>{data ? data.today : '–'}</div>
        </div>
      </div>
      {err ? <p style={{ fontSize: '3vh', color: 'var(--grey)' }}>{err}</p> : (
        <div className="tvb-cols">
          <section>
            <div className="tvb-sub">{month} · Top 10</div>
            <Board rows={data ? data.month : []} empty="First check-in of the month takes the top spot!" />
          </section>
          <section>
            <div className="tvb-sub">All-time legends</div>
            <Board rows={data ? data.all : []} empty="—" />
          </section>
        </div>
      )}
      <p style={{ position: 'fixed', bottom: '2vh', left: '4vw', color: 'var(--grey)', fontFamily: 'var(--cond)', letterSpacing: '.3vh', fontSize: '2vh', textTransform: 'uppercase' }}>
        Scan your finger · Log your meals · Climb the board
      </p>
    </div>
  );
}

function Board({ rows, empty }) {
  if (!rows.length) return <p style={{ color: 'var(--grey)', fontSize: '2.6vh' }}>{empty}</p>;
  return rows.map((r) => (
    <div key={r.rank} className={`tvb-row ${r.rank <= 3 ? 'top' + r.rank : ''}`}>
      <span className="r">{r.rank}</span><span className="n">{r.name}</span><span className="p">{r.points}</span>
    </div>
  ));
}
