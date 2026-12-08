import { useEffect, useState } from 'react';
import { m, errMsg, fmtDate } from '../mapi.js';
import { Top, useApp } from '../MemberApp.jsx';
import Icon from '../Icon.jsx';

export default function Rewards() {
  const { showToast } = useApp();
  const [data, setData] = useState(null);
  const [rules, setRules] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = () => m.get('/api/rewards').then((r) => r.ok && setData(r.data));
  useEffect(() => { load(); m.get('/api/points/rules').then((r) => r.ok && setRules(r.data)); }, []);

  const redeem = async () => {
    setBusy(true); setErr('');
    const r = await m.post(`/api/rewards/${confirm.id}/redeem`);
    setBusy(false);
    if (!r.ok) return setErr(errMsg(r));
    setConfirm(null);
    showToast('Redeemed! Collect it at the front desk.');
    load();
  };

  const earn = rules ? [
    ['Gym check-in (fingerprint)', `+${rules.checkin}`, 'once a day'],
    [`Early bird (before ${rules.early_bird_before_hour} am)`, `+${rules.early_bird}`, ''],
    ['7-visit streak', `+${rules.streak7}`, 'one rest day allowed'],
    ['30-visit streak', `+${rules.streak30}`, ''],
    ['25 / 50 / 100 visits', `+${rules.visits25} / ${rules.visits50} / ${rules.visits100}`, ''],
    ['Attend a class you booked', `+${rules.class_attended}`, ''],
    ['Log all 3 meals', `+${rules.meals3}`, 'per day'],
    ['Hit your protein target', `+${rules.protein_target}`, 'per day'],
    ['Weekly weigh-in', `+${rules.weigh_in}`, 'per week'],
    ['Belt / grading promotion', `+${rules.belt_promotion}`, ''],
    ['Compete in an event', `+${rules.event}`, ''],
    ['Coach award', `+${rules.coach_award}`, 'Fighter of the Week, effort, discipline'],
    ['Refer a friend who joins', `+${rules.referral}`, ''],
    ['Renew on time', `+${rules.renewal_on_time}`, ''],
  ] : [];

  return (
    <div className="mapp-wrap">
      <Top title="Rewards" back right={data && <span className="m-pill"><span className="num">{data.balance}</span> pts</span>} />

      <div className="m-label" style={{ marginTop: 4 }}>Redeem</div>
      {!data ? <div className="m-skel" /> : data.rewards.length === 0 ? (
        <div className="m-card m-empty">Rewards are coming soon. Keep stacking points!</div>
      ) : data.rewards.map((rw) => {
        const short = rw.cost - data.balance;
        const out = rw.stock !== null && rw.stock <= 0;
        return (
          <div className="m-card" key={rw.id} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Icon name="gift" size={26} style={{ color: 'var(--red)', flex: '0 0 auto' }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{rw.name}</div>
              {rw.description && <div className="m-small">{rw.description}</div>}
              <div style={{ fontFamily: 'var(--display)', fontSize: 18, marginTop: 2 }}>{rw.cost} <span className="m-small">pts</span></div>
            </div>
            <button className="m-btn sm" disabled={short > 0 || out} onClick={() => { setErr(''); setConfirm(rw); }}>
              {out ? 'Out' : short > 0 ? `${short} more` : 'Redeem'}
            </button>
          </div>
        );
      })}

      {data && data.redemptions.length > 0 && (
        <>
          <div className="m-label">Your redemptions</div>
          <div className="m-card">
            {data.redemptions.map((r) => (
              <div className="m-row" key={r.id}>
                <div className="grow"><div className="t">{r.reward_name}</div><div className="s">{fmtDate(r.created_at)} · {r.cost} pts</div></div>
                <span className="m-small" style={{ color: r.status === 'fulfilled' ? 'var(--green)' : r.status === 'rejected' ? 'var(--grey)' : 'var(--gold)', fontFamily: 'var(--cond)', fontWeight: 700, letterSpacing: 1.5, textTransform: 'uppercase' }}>
                  {r.status === 'pending' ? 'Collect at desk' : r.status === 'fulfilled' ? 'Collected' : 'Refunded'}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="m-label">How to earn points</div>
      <div className="m-card">
        {earn.map(([what, pts, note]) => (
          <div className="m-row" key={what}>
            <div className="grow"><div className="t" style={{ whiteSpace: 'normal' }}>{what}</div>{note && <div className="s">{note}</div>}</div>
            <div className="m-pts">{pts}</div>
          </div>
        ))}
      </div>
      {rules && (
        <>
          <div className="m-label">Tiers (lifetime points)</div>
          <div className="m-card" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <span className="m-tier Bronze">Bronze 0+</span>
            <span className="m-tier Silver">Silver {rules.tiers.silver}+</span>
            <span className="m-tier Gold">Gold {rules.tiers.gold}+</span>
            <span className="m-tier Black">Black {rules.tiers.black}+</span>
          </div>
        </>
      )}

      {confirm && (
        <div className="m-sheet-bg" onClick={() => !busy && setConfirm(null)}>
          <div className="m-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <h2>Redeem {confirm.name}?</h2>
            <p className="m-muted">This uses <b style={{ color: '#fff' }}>{confirm.cost} points</b>. Your monthly rank won't drop. Collect it from the front desk.</p>
            {err && <div className="m-error">{err}</div>}
            <button className="m-btn" style={{ marginTop: 14 }} disabled={busy} onClick={redeem}>{busy ? 'Redeeming…' : 'Confirm'}</button>
            <button className="m-btn ghost" style={{ marginTop: 8 }} disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
