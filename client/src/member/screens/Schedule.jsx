import { useEffect, useState } from 'react';
import { m, errMsg, fmtDate } from '../mapi.js';
import { Top, useApp } from '../MemberApp.jsx';

const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// Next 7 days starting today, as local YYYY-MM-DD.
const week = () => Array.from({ length: 7 }, (_, i) => {
  const d = new Date(); d.setDate(d.getDate() + i);
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { iso, dow: d.getDay(), label: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : SHORT[d.getDay()], date: d.getDate() };
});

export default function Schedule() {
  const { showToast } = useApp();
  const days = week();
  const [sel, setSel] = useState(days[0]);
  const [classes, setClasses] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [err, setErr] = useState('');

  const loadBookings = () => m.get('/api/me/bookings').then((r) => r.ok && setBookings(r.data));
  useEffect(() => { m.get('/api/classes').then((r) => setClasses(r.ok ? r.data : [])); loadBookings(); }, []);

  const list = (classes || []).filter((c) => c.day_of_week === sel.dow);
  const bookingFor = (c) => bookings.find((b) => b.class_id === c.id && b.slot_date === sel.iso);

  const book = async (c) => {
    setErr(''); setBusyId(c.id);
    const r = await m.post(`/api/classes/${c.id}/book`, { slot_date: sel.iso });
    setBusyId(null);
    if (!r.ok) return setErr(errMsg(r));
    showToast(r.data.status === 'waitlist' ? "Class is full: you're on the waitlist" : 'Booked! Attend to earn points.');
    loadBookings();
  };
  const cancel = async (b) => {
    setBusyId(b.class_id);
    await m.post(`/api/bookings/${b.id}/cancel`);
    setBusyId(null);
    showToast('Booking cancelled');
    loadBookings();
  };
  const upcoming = bookings.filter((b) => b.slot_date >= days[0].iso);

  return (
    <div className="mapp-wrap">
      <Top title="Classes" back />
      <div className="m-chips" style={{ marginBottom: 14 }}>
        {days.map((d) => (
          <button key={d.iso} className={`m-chip ${sel.iso === d.iso ? 'on' : ''}`} onClick={() => setSel(d)} style={{ minWidth: 60, textAlign: 'center' }}>
            <div>{d.label}</div><div style={{ fontFamily: 'var(--display)', fontSize: 18 }}>{d.date}</div>
          </button>
        ))}
      </div>
      {err && <div className="m-error">{err}</div>}

      {classes === null ? <div className="m-skel" /> : list.length === 0 ? <div className="m-card m-empty">No classes on this day.</div> : list.map((c) => {
        const b = bookingFor(c);
        return (
          <div className="m-card accent" key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--display)', fontSize: 20 }}>{c.start_time}<span className="m-small"> – {c.end_time}</span></div>
              <div style={{ fontWeight: 600 }}>{c.title}</div>
              <div className="m-small">{[c.discipline, c.coach].filter(Boolean).join(' · ')}</div>
            </div>
            {b ? (
              <button className="m-btn sm ghost" disabled={busyId === c.id} onClick={() => cancel(b)}>{b.status === 'waitlist' ? 'Waitlist ✕' : 'Booked ✕'}</button>
            ) : (
              <button className="m-btn sm" disabled={busyId === c.id} onClick={() => book(c)}>Book</button>
            )}
          </div>
        );
      })}

      <div className="m-label">Your bookings</div>
      <div className="m-card">
        {upcoming.length === 0 ? <div className="m-empty">No upcoming bookings.</div> : upcoming.map((b) => (
          <div className="m-row" key={b.id}>
            <div className="grow"><div className="t">{b.title}</div><div className="s">{fmtDate(b.slot_date + 'T00:00:00', { weekday: 'short', day: 'numeric', month: 'short' })} · {b.start_time}</div></div>
            <span className="m-small" style={{ color: b.status === 'waitlist' ? 'var(--gold)' : 'var(--green)', fontFamily: 'var(--cond)', fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase' }}>{b.status}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
