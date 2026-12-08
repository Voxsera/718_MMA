import { useEffect, useRef, useState } from 'react';
import { m, errMsg } from '../mapi.js';
import { Top } from '../MemberApp.jsx';
import Icon from '../Icon.jsx';

const STARTERS = [
  'How much protein do I need?',
  'What should I eat before training?',
  'Cheap high-protein Indian foods?',
  'How do I recover faster after sparring?',
];

export default function Coach() {
  const [msgs, setMsgs] = useState(null);
  const [left, setLeft] = useState(null);
  const [perDay, setPerDay] = useState(5);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    m.get('/api/assistant/history').then((r) => {
      if (r.ok) { setMsgs(r.data.messages); setLeft(r.data.left_today); setPerDay(r.data.per_day); } else setMsgs([]);
    });
  }, []);
  useEffect(() => { endRef.current && endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, busy]);

  const send = async (q) => {
    const message = String(q ?? text).trim();
    if (!message || busy) return;
    setErr(''); setText(''); setBusy(true);
    setMsgs((x) => [...(x || []), { role: 'user', content: message }]);
    const r = await m.post('/api/assistant', { message });
    setBusy(false);
    if (!r.ok) {
      setErr(errMsg(r));
      setMsgs((x) => x.slice(0, -1));
      setText(message);
      return;
    }
    setMsgs((x) => [...x, { role: 'assistant', content: r.data.reply }]);
    setLeft(r.data.left_today);
  };

  const out = left !== null && left <= 0;
  return (
    <div className="mapp-wrap" style={{ paddingBottom: 'calc(var(--nav-h) + var(--safe-b) + 96px)' }}>
      <Top title="Coach 718" right={left !== null && <span className="m-pill"><span className="num">{left}</span>/{perDay} today</span>} />

      <div className="m-chat" aria-live="polite">
        <div className="m-msg assistant">
          Hey fighter 👊 I'm Coach 718. Ask me about food, protein, recovery, sleep or making weight. For injuries or anything medical, talk to your coach or a doctor.
        </div>
        {msgs === null && <div className="m-skel" style={{ height: 60 }} />}
        {msgs && msgs.map((x, i) => <div key={i} className={`m-msg ${x.role === 'user' ? 'user' : 'assistant'}`}>{x.content}</div>)}
        {busy && <div className="m-msg assistant typing">Coach 718 is typing…</div>}
        <div ref={endRef} />
      </div>

      {msgs && msgs.length === 0 && !busy && (
        <div style={{ marginTop: 16, display: 'grid', gap: 8 }}>
          {STARTERS.map((s) => <button key={s} className="m-chip" style={{ textAlign: 'left', textTransform: 'none', letterSpacing: 0, fontFamily: 'var(--body)', fontWeight: 500, fontSize: 14 }} onClick={() => send(s)} disabled={out}>{s}</button>)}
        </div>
      )}
      {err && <div className="m-error">{err}</div>}

      <form className="m-composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <div className="m-composer-in">
          <input className="m-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={800}
            placeholder={out ? 'No questions left today, back tomorrow' : 'Ask about food, protein, recovery…'} disabled={out} aria-label="Your question" />
          <button type="submit" disabled={busy || out || !text.trim()} aria-label="Send"><Icon name="send" /></button>
        </div>
      </form>
    </div>
  );
}
