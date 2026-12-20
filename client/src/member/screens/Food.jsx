import { useEffect, useRef, useState } from 'react';
import { m, errMsg, shrinkPhoto, fmtTime } from '../mapi.js';
import { Top, useApp } from '../MemberApp.jsx';
import Icon from '../Icon.jsx';
import AddFood from './AddFood.jsx';

const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack']];
const guessMeal = () => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 22 ? 'dinner' : 'snack'; };

export default function Food() {
  const { showToast } = useApp();
  const [day, setDay] = useState(null);
  const [meal, setMeal] = useState(guessMeal());
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState(null);
  const [editTargets, setEditTargets] = useState(false);
  const [plans, setPlans] = useState([]);
  const [viewPlan, setViewPlan] = useState(null);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef(null);

  const load = () => m.get('/api/food/today').then((r) => r.ok && setDay(r.data));
  useEffect(() => { load(); m.get('/api/diet').then((r) => r.ok && setPlans(r.data)); }, []);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  const pick = () => { setErr(''); fileRef.current && fileRef.current.click(); };
  const onFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setErr(''); setResult(null);
    const blob = await shrinkPhoto(file);
    if (!blob) return setErr('Photo is too big. Max size is 2 MB.');
    if (blob.size > 2 * 1024 * 1024) return setErr('Photo is too big. Max size is 2 MB.');
    setPreview(URL.createObjectURL(blob));
    setBusy(true);
    const fd = new FormData();
    fd.append('meal', meal);
    fd.append('image', blob, 'meal.jpg');
    const r = await m.form('/api/food/scan', fd);
    setBusy(false);
    if (!r.ok) { setErr(errMsg(r, 'Could not analyse that photo.')); return; }
    setResult(r.data);
    if (r.data.awarded) showToast(`+${r.data.awarded} points!`, 'pts');
    load();
  };
  const remove = async (id) => {
    if (!window.confirm('Remove this meal from today?')) return;
    await m.del(`/api/food/${id}`);
    load();
  };

  const t = day && day.totals, g = day && day.targets;
  return (
    <div className="mapp-wrap">
      <Top title="Fuel" right={day && <button className="m-pill" onClick={() => setEditTargets(true)} style={{ border: '1px solid var(--line)' }}>Targets</button>} />

      {!day ? <div className="m-skel" style={{ height: 120 }} /> : (
        <div className="m-card">
          <div className="m-macros">
            <Macro label="Calories" v={t.calories} goal={g.calories} unit="kcal" />
            <Macro label="Protein" v={t.protein_g} goal={g.protein_g} unit="g" green />
          </div>
          <div className="m-small" style={{ marginTop: 10 }}>Carbs {t.carbs_g} g · Fat {t.fat_g} g</div>
        </div>
      )}

      <div className="m-label">Log a meal {day && <span style={{ color: 'var(--grey-light)', letterSpacing: 1 }}>{day.scans_left}/{day.scans_per_day} scans left</span>}</div>
      <div className="m-chips" style={{ marginBottom: 10 }}>
        {MEALS.map(([k, label]) => <button key={k} className={`m-chip ${meal === k ? 'on' : ''}`} onClick={() => setMeal(k)}>{label}</button>)}
      </div>

      <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={onFile} hidden />
      {busy ? (
        <div className="m-card" style={{ padding: 0 }}>
          {preview && <img className="m-result-img" src={preview} alt="Your meal" style={{ opacity: .5 }} />}
          <div style={{ padding: 16, textAlign: 'center' }} className="m-muted">Reading your plate… (5–10 seconds)</div>
        </div>
      ) : result ? (
        <div className="m-card" style={{ padding: 0 }}>
          {preview && <img className="m-result-img" src={preview} alt="Your meal" />}
          <div style={{ padding: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
              <h3 className="m-h" style={{ fontSize: 24 }}>{result.title}</h3>
              {result.awarded > 0 && <span className="m-pts">+{result.awarded}</span>}
            </div>
            <div style={{ display: 'flex', gap: 14, margin: '10px 0', fontFamily: 'var(--display)', fontSize: 20 }}>
              <span>{result.total.calories}<span className="m-small"> kcal</span></span>
              <span style={{ color: 'var(--green)' }}>{result.total.protein_g}g<span className="m-small"> protein</span></span>
              <span>{result.total.carbs_g}g<span className="m-small"> carbs</span></span>
            </div>
            <div className="m-items">
              {result.items.map((i, k) => <div key={k}><span>{i.name}{i.portion ? ` · ${i.portion}` : ''}</span><span>{i.calories} kcal</span></div>)}
            </div>
            {result.tip && <p className="m-small" style={{ marginTop: 10, color: 'var(--grey-light)' }}>💡 {result.tip}</p>}
            {result.confidence === 'low' && <p className="m-small" style={{ marginTop: 6 }}>Low confidence: this is a rough estimate.</p>}
            <button className="m-btn ghost" style={{ marginTop: 12 }} onClick={() => { setResult(null); setPreview(null); }} disabled={!day || day.scans_left <= 0}>
              {day && day.scans_left > 0 ? 'Scan another meal' : 'No scans left today'}
            </button>
          </div>
        </div>
      ) : (
        <button className="m-scan-drop" style={{ width: '100%', color: 'inherit' }} onClick={pick} disabled={day && day.scans_left <= 0}>
          <Icon name="camera" size={40} />
          <span className="m-h" style={{ fontSize: 22 }}>{day && day.scans_left <= 0 ? 'Done for today' : 'Take a photo'}</span>
          <span className="m-small">{day && day.scans_left <= 0 ? 'You used all your scans. You can still add food by searching below.' : 'Whole plate in frame, good light. AI estimates calories & protein.'}</span>
        </button>
      )}
      {err && <div className="m-error">{err}</div>}
      <button className="m-btn ghost" style={{ marginTop: 10 }} onClick={() => setAdding(true)}><Icon name="search" size={18} />Search &amp; add food</button>
      <p className="m-small" style={{ marginTop: 6, textAlign: 'center' }}>Forgot the photo? Pick what you ate from the list.</p>

      <div className="m-label">Today's meals</div>
      <div className="m-card">
        {!day || day.logs.length === 0 ? <div className="m-empty">Nothing logged yet. Log breakfast, lunch and dinner for bonus points.</div> :
          day.logs.map((l) => (
            <div className="m-row" key={l.id}>
              {l.thumb_url ? <img className="m-meal-img" src={l.thumb_url} alt="" /> : <div className="m-meal-img"><Icon name={l.confidence === 'manual' ? 'check' : 'camera'} /></div>}
              <div className="grow">
                <div className="t">{l.title}</div>
                <div className="s" style={{ textTransform: 'capitalize' }}>{l.meal} · {fmtTime(l.created_at)} · {l.calories} kcal · {Math.round(l.protein_g)}g protein</div>
              </div>
              <button onClick={() => remove(l.id)} aria-label="Remove meal" style={{ background: 'none', border: 0, color: 'var(--grey)', padding: 6 }}><Icon name="trash" size={18} /></button>
            </div>
          ))}
      </div>

      {plans.length > 0 && (
        <>
          <div className="m-label">Diet plans from coaches</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {plans.map((p) => (
              <button key={p.id} onClick={() => setViewPlan(p)} className="m-card" style={{ padding: 0, textAlign: 'left', color: 'inherit' }}>
                <img src={p.image_url} alt="" style={{ width: '100%', height: 110, objectFit: 'cover', display: 'block' }} loading="lazy" />
                <div style={{ padding: 10, fontWeight: 600, fontSize: 14 }}>{p.title || 'Diet plan'}</div>
              </button>
            ))}
          </div>
        </>
      )}

      {adding && <AddFood meal={meal} onClose={() => setAdding(false)} onAdded={(d) => { setAdding(false); load(); showToast(d.awarded ? `Added. +${d.awarded} points!` : 'Added to ' + d.meal, d.awarded ? 'pts' : undefined); }} />}
      {editTargets && day && <TargetsSheet targets={day.targets} onClose={() => setEditTargets(false)} onSaved={() => { setEditTargets(false); load(); showToast('Targets saved'); }} />}
      {viewPlan && (
        <div className="m-sheet-bg" onClick={() => setViewPlan(null)}>
          <div className="m-sheet" onClick={(e) => e.stopPropagation()}>
            <h2>{viewPlan.title || 'Diet plan'}</h2>
            <img src={viewPlan.image_url} alt={viewPlan.title || 'Diet plan'} style={{ width: '100%', display: 'block' }} />
            {viewPlan.note && <p className="m-muted" style={{ marginTop: 10 }}>{viewPlan.note}</p>}
            <button className="m-btn ghost" style={{ marginTop: 12 }} onClick={() => setViewPlan(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Macro({ label, v, goal, unit, green }) {
  const pct = goal ? Math.min(100, Math.round((v / goal) * 100)) : 0;
  return (
    <div className="m-macro">
      <div className="top"><b>{v}</b><span>/ {goal} {unit}</span></div>
      <div className={`m-bar ${green ? 'green' : ''}`}><i style={{ width: `${pct}%` }} /></div>
      <div className="m-small" style={{ marginTop: 5, fontFamily: 'var(--cond)', letterSpacing: 1.5, textTransform: 'uppercase', fontWeight: 700 }}>{label}</div>
    </div>
  );
}

function TargetsSheet({ targets, onClose, onSaved }) {
  const [f, setF] = useState({ calories: targets.calories, protein_g: targets.protein_g, goal: targets.goal || '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    const r = await m.post('/api/me/targets', { ...f, weight_kg: targets.weight_kg });
    setBusy(false);
    if (!r.ok) return setErr(errMsg(r));
    onSaved();
  };
  return (
    <div className="m-sheet-bg" onClick={onClose}>
      <form className="m-sheet" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h2>Daily targets</h2>
        <p className="m-small" style={{ marginBottom: 12 }}>Not sure? Ask your coach, or ask Coach 718 in the chat. A common protein target is about 1.6 g per kg of body weight.</p>
        <div className="m-field"><label htmlFor="t-goal">Goal</label>
          <select id="t-goal" className="m-input" value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })}>
            <option value="">Stay fit</option><option>Lose fat</option><option>Build muscle</option><option>Make weight for a fight</option>
          </select>
        </div>
        <div className="m-field"><label htmlFor="t-cal">Calories per day</label><input id="t-cal" className="m-input" type="number" inputMode="numeric" min="800" max="6000" value={f.calories} onChange={(e) => setF({ ...f, calories: e.target.value })} /></div>
        <div className="m-field"><label htmlFor="t-pro">Protein per day (g)</label><input id="t-pro" className="m-input" type="number" inputMode="numeric" min="20" max="400" value={f.protein_g} onChange={(e) => setF({ ...f, protein_g: e.target.value })} /></div>
        {err && <div className="m-error">{err}</div>}
        <button className="m-btn" disabled={busy}>{busy ? 'Saving…' : 'Save targets'}</button>
        <button type="button" className="m-btn ghost" style={{ marginTop: 8 }} onClick={onClose}>Cancel</button>
      </form>
    </div>
  );
}
