import { useEffect, useState } from 'react';
import { m, fmtDate } from '../mapi.js';
import { Top } from '../MemberApp.jsx';
import Icon from '../Icon.jsx';

// Admins type the date freely: a real date (2026-11-29) is formatted, anything else ("To be announced") is shown as typed.
const eventDate = (d) => {
  const s = String(d || '').trim();
  if (!s) return 'Date TBA';
  return /^\d{4}-\d{2}-\d{2}/.test(s) && !isNaN(new Date(s))
    ? fmtDate(s, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : s;
};

export default function Events() {
  const [events, setEvents] = useState(null);
  const [tab, setTab] = useState('upcoming');
  useEffect(() => { m.get('/api/events').then((r) => setEvents(r.ok ? r.data : [])); }, []);

  const upcoming = (events || []).filter((e) => e.status !== 'past');
  const past = (events || []).filter((e) => e.status === 'past').reverse();
  const list = tab === 'upcoming' ? upcoming : past;

  return (
    <div className="mapp-wrap">
      <Top title="Events" back />
      <div className="m-seg" style={{ marginBottom: 14 }}>
        <button className={tab === 'upcoming' ? 'on' : ''} onClick={() => setTab('upcoming')}>Upcoming</button>
        <button className={tab === 'past' ? 'on' : ''} onClick={() => setTab('past')}>Past</button>
      </div>
      <p className="m-small" style={{ marginBottom: 12 }}>Take part in an event and the coaches add bonus points to your account.</p>
      {events === null ? <div className="m-skel" /> : list.length === 0 ? <div className="m-card m-empty">No {tab} events right now.</div> : list.map((e) => (
        <div className="m-card" key={e.id} style={{ overflow: 'hidden' }}>
          {e.image && <img className="m-ev-img" src={e.image} alt="" loading="lazy" />}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--red)', fontFamily: 'var(--cond)', fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase', fontSize: 13 }}>
            <Icon name="calendar" size={15} />{eventDate(e.event_date)}
          </div>
          <h3 className="m-h" style={{ fontSize: 24, margin: '6px 0' }}>{e.title}</h3>
          {e.location && <div className="m-small">{e.location}</div>}
          {e.description && <p className="m-muted" style={{ marginTop: 8 }}>{e.description}</p>}
        </div>
      ))}
    </div>
  );
}
