// Member-app fetch helpers. Same origin, cookie auth. Never throws: returns { ok, status, data }.
async function send(method, url, body, isForm) {
  try {
    const opts = { method, credentials: 'include', headers: {} };
    if (isForm) opts.body = body;
    else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    const r = await fetch(url, opts);
    let data = {};
    try { data = await r.json(); } catch { data = {}; }
    return { ok: r.ok, status: r.status, data };
  } catch {
    return { ok: false, status: 0, data: { message: "You're offline. Check your internet and try again." } };
  }
}
export const m = {
  get: (u) => send('GET', u),
  post: (u, b) => send('POST', u, b ?? {}),
  del: (u) => send('DELETE', u),
  form: (u, fd) => send('POST', u, fd, true),
};
export const errMsg = (r, fallback = 'Something went wrong. Try again.') =>
  (r && r.data && (r.data.message || r.data.error)) || fallback;

// Shrink a camera photo in the browser so it is always well under the 2 MB upload limit.
export async function shrinkPhoto(file, maxSide = 1280, quality = 0.82) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    let blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', quality));
    if (blob && blob.size > 1.9 * 1024 * 1024) blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.6));
    return blob;
  } catch {
    return file.size <= 2 * 1024 * 1024 ? file : null;
  } finally { URL.revokeObjectURL(url); }
}

export const firstName = (n, email) => (String(n || '').trim().split(/\s+/)[0]) || String(email || 'Fighter').split('@')[0];
export const fmtDate = (d, opts = { day: 'numeric', month: 'short' }) => (d ? new Date(d).toLocaleDateString('en-IN', opts) : '');
export const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
export const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
export const CATEGORY_LABEL = {
  checkin: 'Gym check-in', early_bird: 'Early bird', streak: 'Streak bonus', milestone: 'Visit milestone',
  class_attended: 'Attended class', meals3: 'Logged 3 meals', protein_target: 'Protein target', weigh_in: 'Weekly weigh-in',
  coach_award: 'Coach award', belt_promotion: 'Belt promotion', event: 'Event', referral: 'Referral',
  renewal_on_time: 'On-time renewal', bonus: 'Bonus', adjustment: 'Adjustment', redeem: 'Reward redeemed', refund: 'Points refunded',
};
