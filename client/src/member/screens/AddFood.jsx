import { useEffect, useMemo, useState } from 'react';
import { m, errMsg } from '../mapi.js';
import Icon from '../Icon.jsx';

const MEALS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack']];
const QTY_STEP = 0.5;
const fmtQty = (q) => (q % 1 ? q.toFixed(q * 4 % 2 ? 2 : 1).replace(/0$/, '') : String(q));
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ');

let catalogCache = null; // the list hardly changes; keep it for this visit

// Full-screen "search and add" for logging food by hand: pick foods, set how many servings, add to a meal.
export default function AddFood({ meal: meal0, onClose, onAdded }) {
  const [cat, setCat] = useState(catalogCache);
  const [q, setQ] = useState('');
  const [meal, setMeal] = useState(meal0);
  const [tray, setTray] = useState([]); // [{ key, id?, name, serving, kcal, protein_g, carbs_g, fat_g, qty }]
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    m.get('/api/food/catalog').then((r) => { if (r.ok) { catalogCache = r.data; setCat(r.data); } else setErr(errMsg(r, 'Could not load the food list.')); });
  }, []);

  const byId = useMemo(() => new Map((cat ? cat.foods : []).map((f) => [f.id, f])), [cat]);
  const results = useMemo(() => {
    if (!cat) return [];
    const words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const scored = [];
    for (const f of cat.foods) {
      const name = norm(f.name); const hay = `${name} ${norm(f.also)} ${norm(f.cat)}`;
      if (!words.every((w) => hay.includes(w))) continue;
      scored.push([name.startsWith(words[0]) ? 0 : name.includes(words[0]) ? 1 : 2, f]);
    }
    return scored.sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).slice(0, 40).map((x) => x[1]);
  }, [cat, q]);
  const recent = cat ? cat.recent.map((id) => byId.get(id)).filter(Boolean) : [];

  const add = (f) => {
    setErr('');
    setTray((t) => {
      const i = t.findIndex((x) => x.id && x.id === f.id);
      if (i >= 0) return t.map((x, k) => (k === i ? { ...x, qty: Math.min(10, x.qty + 1) } : x));
      return [...t, { ...f, key: f.id || `c${Date.now()}`, qty: 1 }];
    });
  };
  const setQty = (key, d) => setTray((t) => t.map((x) => (x.key === key ? { ...x, qty: Math.max(0, Math.min(10, x.qty + d)) } : x)).filter((x) => x.qty > 0));
  const total = (k) => Math.round(tray.reduce((a, x) => a + x[k] * x.qty, 0));

  const save = async () => {
    setBusy(true); setErr('');
    const items = tray.map((x) => (x.id ? { id: x.id, qty: x.qty }
      : { name: x.name, serving: x.serving, kcal: x.kcal, protein_g: x.protein_g, carbs_g: x.carbs_g, fat_g: x.fat_g, qty: x.qty }));
    const r = await m.post('/api/food/add', { meal, items });
    setBusy(false);
    if (!r.ok) return setErr(errMsg(r, 'Could not add that. Try again.'));
    catalogCache = null; // refresh "recent" next time
    onAdded(r.data);
  };

  const inTray = (id) => tray.some((x) => x.id === id);
  const Row = ({ f }) => (
    <button className="m-row m-food-row" onClick={() => add(f)} aria-label={`Add ${f.name}`}>
      <div className="grow">
        <div className="t">{f.name}</div>
        <div className="s">{f.serving} · {f.kcal} kcal · {f.protein_g}g protein</div>
      </div>
      <span className={`m-food-add ${inTray(f.id) ? 'on' : ''}`}><Icon name={inTray(f.id) ? 'check' : 'plus'} size={18} /></span>
    </button>
  );

  return (
    <div className="m-full" role="dialog" aria-label="Add food">
      <div className="m-full-head">
        <button onClick={onClose} aria-label="Close" className="m-icon-btn"><Icon name="x" /></button>
        <h2 className="m-h" style={{ fontSize: 24, margin: 0 }}>Add food</h2>
      </div>

      <div className="m-chips" style={{ marginBottom: 10 }}>
        {MEALS.map(([k, label]) => <button key={k} className={`m-chip ${meal === k ? 'on' : ''}`} onClick={() => setMeal(k)}>{label}</button>)}
      </div>
      <div className="m-search">
        <Icon name="search" size={18} />
        <input className="m-input" type="search" placeholder="Search: idli, biryani, egg, whey…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus aria-label="Search foods" />
      </div>

      <div className="m-full-body">
        {!cat ? (err ? <div className="m-error">{err}</div> : <div className="m-skel" style={{ height: 200 }} />)
          : q.trim() ? (
            <div className="m-card" style={{ padding: '0 16px' }}>
              {results.length ? results.map((f) => <Row key={f.id} f={f} />)
                : <div className="m-empty">No match for “{q}”. Try another word, or add it yourself below.</div>}
            </div>
          ) : (
            <>
              {recent.length > 0 && (<><div className="m-label">Your usual</div>
                <div className="m-card" style={{ padding: '0 16px' }}>{recent.map((f) => <Row key={f.id} f={f} />)}</div></>)}
              <div className="m-label">Popular</div>
              <div className="m-card" style={{ padding: '0 16px' }}>
                {['idli', 'plain-dosa', 'chapati-roti', 'white-rice-cooked', 'dal-toor-tadka', 'chicken-biryani', 'boiled-egg', 'chicken-breast-grilled-boiled', 'whey-protein-in-water', 'banana', 'milk-toned', 'tea-with-milk-sugar']
                  .map((id) => byId.get(id)).filter(Boolean).map((f) => <Row key={f.id} f={f} />)}
              </div>
            </>
          )}
        <button className="m-btn ghost" style={{ marginTop: 12 }} onClick={() => setCustom(true)}>Can't find it? Add your own</button>
        <p className="m-small" style={{ marginTop: 8 }}>Values are approximate for a typical portion. Home cooking with more oil or ghee adds calories.</p>
      </div>

      {tray.length > 0 && (
        <div className="m-tray">
          {tray.map((x) => (
            <div className="m-tray-row" key={x.key}>
              <div className="grow">
                <div className="t">{x.name}</div>
                <div className="s">{fmtQty(x.qty)} × {x.serving} · {Math.round(x.kcal * x.qty)} kcal</div>
              </div>
              <button className="m-icon-btn" onClick={() => setQty(x.key, -QTY_STEP)} aria-label={`Less ${x.name}`}><Icon name="minus" size={18} /></button>
              <b className="m-qty">{fmtQty(x.qty)}</b>
              <button className="m-icon-btn" onClick={() => setQty(x.key, QTY_STEP)} aria-label={`More ${x.name}`}><Icon name="plus" size={18} /></button>
            </div>
          ))}
          <div className="m-small" style={{ margin: '8px 0' }}>
            Total <b style={{ color: '#fff' }}>{total('kcal')} kcal</b> · <b style={{ color: 'var(--green)' }}>{total('protein_g')}g protein</b> · {total('carbs_g')}g carbs · {total('fat_g')}g fat
          </div>
          {err && <div className="m-error">{err}</div>}
          <button className="m-btn" onClick={save} disabled={busy}>{busy ? 'Adding…' : `Add to ${MEALS.find((x) => x[0] === meal)[1]}`}</button>
        </div>
      )}
      {!tray.length && err && cat && <div className="m-error">{err}</div>}

      {custom && <CustomFood onClose={() => setCustom(false)} onSave={(f) => { add(f); setCustom(false); setQ(''); }} />}
    </div>
  );
}

function CustomFood({ onClose, onSave }) {
  const [f, setF] = useState({ name: '', serving: '1 serving', kcal: '', protein_g: '', carbs_g: '', fat_g: '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    if (!f.name.trim()) return setErr('Give your food a name.');
    if (!(Number(f.kcal) > 0)) return setErr('Enter the calories (check the pack label, or a rough guess).');
    onSave({ name: f.name.trim().slice(0, 60), serving: f.serving.trim().slice(0, 30) || '1 serving', kcal: Math.round(Number(f.kcal)),
      protein_g: Number(f.protein_g) || 0, carbs_g: Number(f.carbs_g) || 0, fat_g: Number(f.fat_g) || 0 });
  };
  const numField = (k, label) => (
    <div className="m-field" style={{ flex: 1 }}><label htmlFor={`cf-${k}`}>{label}</label>
      <input id={`cf-${k}`} className="m-input" type="number" inputMode="decimal" min="0" value={f[k]} onChange={set(k)} /></div>
  );
  return (
    <div className="m-sheet-bg" onClick={onClose}>
      <form className="m-sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>Add your own food</h2>
        <div className="m-field"><label htmlFor="cf-name">Food name</label><input id="cf-name" className="m-input" value={f.name} onChange={set('name')} placeholder="e.g. Mom's chicken pulao" /></div>
        <div className="m-field"><label htmlFor="cf-serving">Serving</label><input id="cf-serving" className="m-input" value={f.serving} onChange={set('serving')} /></div>
        <div style={{ display: 'flex', gap: 8 }}>{numField('kcal', 'Calories')}{numField('protein_g', 'Protein g')}</div>
        <div style={{ display: 'flex', gap: 8 }}>{numField('carbs_g', 'Carbs g')}{numField('fat_g', 'Fat g')}</div>
        {err && <div className="m-error">{err}</div>}
        <button className="m-btn">Add</button>
        <button type="button" className="m-btn ghost" style={{ marginTop: 8 }} onClick={onClose}>Cancel</button>
      </form>
    </div>
  );
}
