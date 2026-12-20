/**
 * 718 MMA — Points, loyalty, fingerprint check-ins, AI food scan and health assistant.
 *
 * Registered from server.js via require('./gamify').register(app, deps).
 *
 *  Member API   /api/me/points, /api/leaderboard, /api/me/attendance, /api/food/*, /api/me/targets,
 *               /api/me/weighin, /api/assistant, /api/rewards
 *  Admin API    /api/admin/points/*, /api/admin/attendance/*, /api/admin/device-map, /api/admin/rewards,
 *               /api/admin/redemptions, /api/admin/ai/usage
 *  Device       /iclock/*  (ZKTeco / eSSL "ADMS" push protocol — fingerprint machine sends punches here)
 *  TV screen    /api/tv/leaderboard?key=...
 */
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { FOODS, BY_ID } = require('./foods');

const MAX_FOOD_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB hard limit on food photos
const foodUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FOOD_IMAGE_BYTES, files: 1 } });

const OPENROUTER_URL = process.env.OPENROUTER_URL || 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || '';
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || 'anthropic/claude-haiku-5.5';

// Every number here can be changed from the admin panel (stored in app_settings.points_rules).
const DEFAULT_RULES = {
  checkin: 10,
  early_bird: 5, early_bird_before_hour: 8,
  streak7: 25, streak30: 100,
  visits25: 50, visits50: 150, visits100: 400,
  class_attended: 5,
  meals3: 5, protein_target: 10, weigh_in: 5,
  belt_promotion: 200, event: 50, coach_award: 50, referral: 300, renewal_on_time: 100,
  tiers: { silver: 1000, gold: 3000, black: 7000 },
  scans_per_day: 4, assistant_per_day: 5,
  ai_monthly_budget_inr: 500, usd_to_inr: 88,
  ai_price_in_per_m_usd: 0.10, ai_price_out_per_m_usd: 0.50,
  default_calories: 2200, default_protein: 120,
  food_photo_keep_days: 30,
};
const MANUAL_CATEGORIES = ['coach_award', 'belt_promotion', 'event', 'referral', 'renewal_on_time', 'bonus', 'adjustment'];
const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];

// ---------- time helpers (gym runs on India time) ----------
const IST_OFFSET_MS = 330 * 60 * 1000;
const istDay = (d = new Date()) => new Date(new Date(d).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
const istHour = (d = new Date()) => new Date(new Date(d).getTime() + IST_OFFSET_MS).getUTCHours();
const isoWeek = (d = new Date()) => {
  const t = new Date(new Date(d).getTime() + IST_OFFSET_MS); t.setUTCHours(0, 0, 0, 0);
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t - y) / 86400000 + 1) / 7)).padStart(2, '0')}`;
};
// Device timestamps are local India time, e.g. "2026-12-08 06:42:10".
const parseDeviceTime = (s) => {
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(:\d{2})?)$/.exec(String(s || '').trim());
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}${m[3] ? '' : ':00'}+05:30`);
  return isNaN(d) ? null : d;
};
const displayName = (name, member_id) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return String(member_id || 'Member').split('@')[0];
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
};

function register(app, deps) {
  const { db, h, requireMember, requireAdmin, requireOwner, uploadToStorage, deleteFromStorage, sharp, getSetting, setSetting } = deps;

  // ---------------------------------------------------------------- schema
  async function initSchema() {
    // Check-ins used to live in a table called "checkins". That name can clash with a table another app made in the
    // same database, so they now live in "member_checkins". Move our old table over (only if it is ours); never touch theirs.
    const colsOf = async (t) => (await db.all(
      'SELECT column_name AS c FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1', [t])).map((r) => r.c);
    const oldCols = await colsOf('checkins');
    if (!(await colsOf('member_checkins')).length && ['member_id', 'day', 'first_at', 'source'].every((c) => oldCols.includes(c))) {
      await db.run('ALTER TABLE checkins RENAME TO member_checkins');
    }
    await db.run(`
      CREATE TABLE IF NOT EXISTS points_ledger (
        id SERIAL PRIMARY KEY, member_id TEXT NOT NULL, category TEXT NOT NULL, points INTEGER NOT NULL,
        note TEXT, ref_key TEXT UNIQUE, created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS points_ledger_email_idx ON points_ledger(member_id);
      CREATE INDEX IF NOT EXISTS points_ledger_created_idx ON points_ledger(created_at);
      CREATE TABLE IF NOT EXISTS member_checkins (
        id SERIAL PRIMARY KEY, member_id TEXT NOT NULL, day DATE NOT NULL, first_at TIMESTAMPTZ NOT NULL,
        source TEXT, UNIQUE(member_id, day)
      );
      CREATE TABLE IF NOT EXISTS device_punches (
        id SERIAL PRIMARY KEY, device_sn TEXT, device_user_id TEXT NOT NULL, punched_at TIMESTAMPTZ NOT NULL,
        member_id TEXT, matched BOOLEAN DEFAULT false, raw TEXT, created_at TIMESTAMPTZ DEFAULT now(),
        UNIQUE(device_sn, device_user_id, punched_at)
      );
      CREATE TABLE IF NOT EXISTS device_user_map (
        device_user_id TEXT PRIMARY KEY, member_id TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS devices (
        sn TEXT PRIMARY KEY, last_seen TIMESTAMPTZ, last_ip TEXT, approved BOOLEAN DEFAULT false
      );
      CREATE TABLE IF NOT EXISTS food_logs (
        id SERIAL PRIMARY KEY, member_id TEXT NOT NULL, day DATE NOT NULL, meal TEXT NOT NULL, title TEXT,
        calories INTEGER DEFAULT 0, protein_g REAL DEFAULT 0, carbs_g REAL DEFAULT 0, fat_g REAL DEFAULT 0,
        items JSONB, confidence TEXT, thumb_url TEXT, thumb_path TEXT, image_hash TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS food_logs_email_day_idx ON food_logs(member_id, day);
      CREATE TABLE IF NOT EXISTS nutrition_targets (
        member_id TEXT PRIMARY KEY, calories INTEGER, protein_g INTEGER, weight_kg REAL, goal TEXT, updated_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS weigh_ins (
        id SERIAL PRIMARY KEY, member_id TEXT NOT NULL, weight_kg REAL NOT NULL, created_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS assistant_messages (
        id SERIAL PRIMARY KEY, member_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS assistant_messages_email_idx ON assistant_messages(member_id, created_at);
      CREATE TABLE IF NOT EXISTS ai_usage (
        id SERIAL PRIMARY KEY, member_id TEXT, kind TEXT NOT NULL, model TEXT, input_tokens INTEGER DEFAULT 0,
        output_tokens INTEGER DEFAULT 0, cost_usd NUMERIC(12,6) DEFAULT 0, created_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS ai_usage_created_idx ON ai_usage(created_at);
      CREATE TABLE IF NOT EXISTS rewards (
        id SERIAL PRIMARY KEY, name TEXT NOT NULL, description TEXT, cost INTEGER NOT NULL CHECK (cost > 0),
        stock INTEGER, active BOOLEAN DEFAULT true, sort INTEGER DEFAULT 0, created_at TIMESTAMPTZ DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS reward_redemptions (
        id SERIAL PRIMARY KEY, member_id TEXT NOT NULL, reward_id INTEGER NOT NULL, reward_name TEXT, cost INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending', handled_by TEXT, created_at TIMESTAMPTZ DEFAULT now(), handled_at TIMESTAMPTZ
      );
    `);
  }

  // ---------------------------------------------------------------- rules
  let rulesCache = null; let rulesAt = 0;
  async function rules() {
    if (rulesCache && Date.now() - rulesAt < 60000) return rulesCache;
    let saved = {};
    try { saved = JSON.parse((await getSetting('points_rules')) || '{}'); } catch { saved = {}; }
    rulesCache = { ...DEFAULT_RULES, ...saved, tiers: { ...DEFAULT_RULES.tiers, ...(saved.tiers || {}) } };
    rulesAt = Date.now();
    return rulesCache;
  }
  const tierFor = (lifetime, r) => (lifetime >= r.tiers.black ? 'Black' : lifetime >= r.tiers.gold ? 'Gold' : lifetime >= r.tiers.silver ? 'Silver' : 'Bronze');

  // ---------------------------------------------------------------- members
  // Everything in this module is keyed by the Member ID (e.g. "718MMA12"), not email, so members
  // who were added at the front desk without an email still get check-ins, points and a place on the board.
  const NAME_SQL = (col) => `(SELECT COALESCE(NULLIF(um.name,''), u.name) FROM user_memberships um LEFT JOIN users u ON u.email = um.email AND um.email <> ''
      WHERE UPPER(um.membership_id) = ${col} ORDER BY um.expires_at DESC LIMIT 1)`;
  async function memberById(member_id) {
    return db.get(`SELECT UPPER(um.membership_id) AS member_id, COALESCE(NULLIF(um.name,''), u.name) AS name, um.email, um.expires_at
      FROM user_memberships um LEFT JOIN users u ON u.email = um.email AND um.email <> ''
      WHERE UPPER(um.membership_id) = $1 ORDER BY um.expires_at DESC LIMIT 1`, [String(member_id || '').toUpperCase()]);
  }
  const memberOnly = [requireMember, (req, res, next) => {
    const id = String((req.membership && req.membership.membership_id) || '').trim().toUpperCase();
    if (!id) return res.status(409).json({ error: 'no_member_id', message: 'Your membership has no Member ID yet. Please ask the front desk.' });
    req.mid = id; next();
  }];
  // "718MMA12", "12" (scanner number) or an email -> canonical Member ID, or null.
  async function midForMemberRef(ref) {
    const s = String(ref || '').trim();
    if (!s) return null;
    if (s.includes('@')) {
      const r = await db.get("SELECT UPPER(membership_id) m FROM user_memberships WHERE email=$1 AND COALESCE(membership_id,'')<>'' ORDER BY expires_at DESC LIMIT 1", [s.toLowerCase()]);
      return r ? r.m : null;
    }
    const id = /^\d+$/.test(s) ? `718MMA${s}` : s.toUpperCase();
    return (await memberById(id)) ? id : null;
  }
  async function isActive(member_id) {
    return !!(await db.get('SELECT 1 FROM user_memberships WHERE UPPER(membership_id)=$1 AND expires_at > now() LIMIT 1', [member_id]));
  }

  // ---------------------------------------------------------------- points engine
  // ref_key makes every award idempotent (same check-in twice never double-counts).
  async function award(member_id, category, points, refKey, note, by) {
    if (!member_id || !points) return 0;
    const r = await db.get(
      'INSERT INTO points_ledger (member_id, category, points, ref_key, note, created_by) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (ref_key) DO NOTHING RETURNING points',
      [member_id, category, Math.round(points), refKey || null, note || null, by || 'system']);
    return r ? r.points : 0;
  }

  async function summaryFor(member_id) {
    const r = await rules();
    const s = await db.get(`SELECT
        COALESCE(SUM(points),0)::int AS balance,
        COALESCE(SUM(points) FILTER (WHERE points > 0 AND category <> 'refund'),0)::int AS lifetime,
        COALESCE(SUM(points) FILTER (WHERE points > 0 AND category <> 'refund'
          AND created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'),0)::int AS month
      FROM points_ledger WHERE member_id=$1`, [member_id]);
    const rank = s.month > 0 ? (await db.get(`SELECT COUNT(*)::int + 1 AS n FROM (
        SELECT member_id, SUM(points) p FROM points_ledger
        WHERE points > 0 AND category <> 'refund' AND created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
        GROUP BY member_id) t WHERE t.p > $1`, [s.month])).n : null;
    const next = s.lifetime < r.tiers.silver ? ['Silver', r.tiers.silver] : s.lifetime < r.tiers.gold ? ['Gold', r.tiers.gold]
      : s.lifetime < r.tiers.black ? ['Black', r.tiers.black] : null;
    return {
      balance: s.balance, lifetime: s.lifetime, month: s.month, month_rank: rank,
      tier: tierFor(s.lifetime, r), next_tier: next ? { name: next[0], at: next[1], remaining: next[1] - s.lifetime } : null,
      streak: await streakFor(member_id), visits: (await db.get('SELECT COUNT(*)::int n FROM member_checkins WHERE member_id=$1', [member_id])).n,
    };
  }

  // A streak survives one rest day: visits at most 2 calendar days apart keep it going.
  async function streakFor(member_id) {
    const rows = await db.all("SELECT to_char(day,'YYYY-MM-DD') d FROM member_checkins WHERE member_id=$1 ORDER BY day DESC LIMIT 120", [member_id]);
    if (!rows.length) return 0;
    const dayMs = (d) => Date.parse(d + 'T00:00:00Z');
    if (dayMs(istDay()) - dayMs(rows[0].d) > 2 * 86400000) return 0;
    let n = 1;
    for (let i = 1; i < rows.length; i++) {
      if (dayMs(rows[i - 1].d) - dayMs(rows[i].d) <= 2 * 86400000) n++; else break;
    }
    return n;
  }

  async function leaderboard(period, limit = 10) {
    const monthOnly = period !== 'all';
    const rows = await db.all(`
      SELECT p.member_id, SUM(p.points)::int AS points,
        ${NAME_SQL('p.member_id')} AS name
      FROM points_ledger p
      WHERE p.points > 0 AND p.category <> 'refund'
        ${monthOnly ? "AND p.created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'" : ''}
      GROUP BY p.member_id ORDER BY points DESC, MIN(p.created_at) ASC LIMIT $1`, [limit]);
    const r = await rules();
    const lifetimes = rows.length ? await db.all(
      "SELECT member_id, COALESCE(SUM(points) FILTER (WHERE points>0 AND category<>'refund'),0)::int l FROM points_ledger WHERE member_id = ANY($1) GROUP BY member_id",
      [rows.map((x) => x.member_id)]) : [];
    const lt = Object.fromEntries(lifetimes.map((x) => [x.member_id, x.l]));
    return rows.map((x, i) => ({ rank: i + 1, member_id: x.member_id, name: displayName(x.name, x.member_id), points: x.points, tier: tierFor(lt[x.member_id] || 0, r) }));
  }

  // ---------------------------------------------------------------- check-in
  async function recordCheckin(member_id, at, source) {
    const r = await rules();
    const day = istDay(at);
    const ins = await db.get(
      'INSERT INTO member_checkins (member_id, day, first_at, source) VALUES ($1,$2,$3,$4) ON CONFLICT (member_id, day) DO NOTHING RETURNING id',
      [member_id, day, at, source]);
    if (!ins) return { already: true, awarded: 0 };
    let awarded = await award(member_id, 'checkin', r.checkin, `checkin:${member_id}:${day}`, 'Gym check-in');
    if (istHour(at) < r.early_bird_before_hour) awarded += await award(member_id, 'early_bird', r.early_bird, `early:${member_id}:${day}`, 'Early bird');
    const streak = await streakFor(member_id);
    if (streak > 0 && streak % 30 === 0) awarded += await award(member_id, 'streak', r.streak30, `streak30:${member_id}:${day}`, `${streak}-visit streak`);
    else if (streak > 0 && streak % 7 === 0) awarded += await award(member_id, 'streak', r.streak7, `streak7:${member_id}:${day}`, `${streak}-visit streak`);
    const visits = (await db.get('SELECT COUNT(*)::int n FROM member_checkins WHERE member_id=$1', [member_id])).n;
    const ms = { 25: r.visits25, 50: r.visits50, 100: r.visits100 };
    if (ms[visits]) awarded += await award(member_id, 'milestone', ms[visits], `visits:${member_id}:${visits}`, `${visits} visits`);
    // Attended a class they booked for today.
    const bookings = await db.all(`SELECT id FROM class_bookings WHERE slot_date=$2 AND status='booked' AND email IN
      (SELECT email FROM user_memberships WHERE UPPER(membership_id)=$1 AND email <> '')`, [member_id, day]);
    for (const b of bookings) awarded += await award(member_id, 'class_attended', r.class_attended, `class:${b.id}`, 'Attended booked class');
    return { already: false, awarded, streak, visits };
  }

  // ---------------------------------------------------------------- AI (OpenRouter)
  async function monthSpendUsd() {
    return Number((await db.get(`SELECT COALESCE(SUM(cost_usd),0) s FROM ai_usage
      WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`)).s);
  }
  async function aiBudgetLeft() {
    const r = await rules();
    return r.ai_monthly_budget_inr - (await monthSpendUsd()) * r.usd_to_inr;
  }
  async function callAI(member_id, kind, messages, maxTokens) {
    if (!OPENROUTER_API_KEY) { const e = new Error('ai_not_configured'); e.status = 503; throw e; }
    if ((await aiBudgetLeft()) <= 0) { const e = new Error('ai_budget_reached'); e.status = 429; throw e; }
    const res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${OPENROUTER_API_KEY}`, 'Content-Type': 'application/json',
        'HTTP-Referer': process.env.PUBLIC_BASE_URL || process.env.SITE_URL || 'https://718mma.in', 'X-Title': '718 MMA',
      },
      body: JSON.stringify({ model: OPENROUTER_MODEL, messages, max_tokens: maxTokens, temperature: 0.2, usage: { include: true } }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('[ai] OpenRouter error', res.status, JSON.stringify(data).slice(0, 400));
      const e = new Error('ai_failed'); e.status = 502; throw e;
    }
    const r = await rules();
    const u = data.usage || {};
    const inTok = u.prompt_tokens || 0; const outTok = u.completion_tokens || 0;
    const cost = typeof u.cost === 'number' ? u.cost : (inTok * r.ai_price_in_per_m_usd + outTok * r.ai_price_out_per_m_usd) / 1e6;
    await db.run('INSERT INTO ai_usage (member_id, kind, model, input_tokens, output_tokens, cost_usd) VALUES ($1,$2,$3,$4,$5,$6)',
      [member_id, kind, data.model || OPENROUTER_MODEL, inTok, outTok, cost]);
    return String((data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '').trim();
  }
  const aiError = (res, e) => {
    const msg = {
      ai_not_configured: 'Food scanning is not switched on yet.',
      ai_budget_reached: "This month's AI limit for the gym has been reached. It resets on the 1st.",
      ai_failed: "Couldn't analyse that right now. Please try again in a minute.",
    }[e.message];
    if (!msg) throw e;
    res.status(e.status || 500).json({ error: e.message, message: msg });
  };

  async function targetsFor(member_id) {
    const r = await rules();
    const t = await db.get('SELECT * FROM nutrition_targets WHERE member_id=$1', [member_id]);
    return { calories: (t && t.calories) || r.default_calories, protein_g: (t && t.protein_g) || r.default_protein, weight_kg: t && t.weight_kg, goal: (t && t.goal) || '' };
  }
  async function todayFood(member_id, day = istDay()) {
    const logs = await db.all("SELECT id, meal, title, calories, protein_g, carbs_g, fat_g, items, confidence, thumb_url, created_at FROM food_logs WHERE member_id=$1 AND day=$2 ORDER BY created_at", [member_id, day]);
    const sum = (k) => Math.round(logs.reduce((a, x) => a + Number(x[k] || 0), 0));
    return { day, logs, totals: { calories: sum('calories'), protein_g: sum('protein_g'), carbs_g: sum('carbs_g'), fat_g: sum('fat_g') } };
  }

  // Points for food (scanned or added by hand): all three main meals logged today, and protein target hit. Once a day each.
  async function foodAwards(member_id, day) {
    const r = await rules();
    const food = await todayFood(member_id, day);
    const targets = await targetsFor(member_id);
    let awarded = 0;
    const mainMeals = new Set(food.logs.map((l) => l.meal).filter((x) => x !== 'snack'));
    if (mainMeals.size >= 3) awarded += await award(member_id, 'meals3', r.meals3, `meals3:${member_id}:${day}`, 'Logged all 3 meals');
    if (food.totals.protein_g >= targets.protein_g) awarded += await award(member_id, 'protein_target', r.protein_target, `protein:${member_id}:${day}`, 'Hit protein target');
    return { food, targets, awarded };
  }

  const FOOD_PROMPT =`You estimate nutrition from a single meal photo for gym members in Hyderabad, India.
Indian home food, restaurant food, protein shakes and eggs are common. Estimate realistic portion sizes from the plate.
Reply with ONLY a JSON object, no other text:
{"is_food":true,"title":"short meal name","items":[{"name":"","portion":"","calories":0,"protein_g":0,"carbs_g":0,"fat_g":0}],
 "total":{"calories":0,"protein_g":0,"carbs_g":0,"fat_g":0},"confidence":"low|medium|high","tip":"one short tip for a fighter"}
If the photo is not food, reply {"is_food":false}.`;

  function parseJson(text) {
    const m = String(text || '').match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { return JSON.parse(m[0]); } catch { return null; }
  }
  const num = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));

  // ================================================================ ROUTES

  // ---------- Member: points & leaderboard
  app.get('/api/me/points', memberOnly, h(async (req, res) => {
    const member_id = req.mid;
    const recent = await db.all('SELECT category, points, note, created_at FROM points_ledger WHERE member_id=$1 ORDER BY created_at DESC LIMIT 30', [member_id]);
    res.json({ ...(await summaryFor(member_id)), recent });
  }));
  app.get('/api/leaderboard', memberOnly, h(async (req, res) => {
    const period = req.query.period === 'all' ? 'all' : 'month';
    const rows = await leaderboard(period, 10);
    res.json({ period, rows: rows.map(({ member_id, ...x }) => ({ ...x, me: member_id === req.mid })), me: await summaryFor(req.mid) });
  }));
  app.get('/api/me/attendance', memberOnly, h(async (req, res) => {
    res.json(await db.all("SELECT to_char(day,'YYYY-MM-DD') AS day, first_at, source FROM member_checkins WHERE member_id=$1 ORDER BY day DESC LIMIT 90", [req.mid]));
  }));
  app.get('/api/points/rules', memberOnly, h(async (req, res) => {
    const r = await rules();
    res.json({ checkin: r.checkin, early_bird: r.early_bird, early_bird_before_hour: r.early_bird_before_hour, streak7: r.streak7, streak30: r.streak30,
      visits25: r.visits25, visits50: r.visits50, visits100: r.visits100, class_attended: r.class_attended, meals3: r.meals3,
      protein_target: r.protein_target, weigh_in: r.weigh_in, belt_promotion: r.belt_promotion, event: r.event,
      coach_award: r.coach_award, referral: r.referral, renewal_on_time: r.renewal_on_time, tiers: r.tiers,
      scans_per_day: r.scans_per_day, assistant_per_day: r.assistant_per_day });
  }));

  // ---------- TV leaderboard (front-desk screen). Needs ?key= matching the TV key from admin.
  app.get('/api/tv/leaderboard', h(async (req, res) => {
    const key = await getSetting('tv_key');
    if (!key || req.query.key !== key) return res.status(401).json({ error: 'Invalid screen key.' });
    const [month, all] = await Promise.all([leaderboard('month', 10), leaderboard('all', 10)]);
    const strip = (rows) => rows.map(({ member_id, ...x }) => x);
    res.json({ month: strip(month), all: strip(all), today: (await db.get('SELECT COUNT(*)::int n FROM member_checkins WHERE day=$1', [istDay()])).n });
  }));

  // ---------- Member: nutrition
  app.get('/api/me/targets', memberOnly, h(async (req, res) => res.json(await targetsFor(req.mid))));
  app.post('/api/me/targets', memberOnly, h(async (req, res) => {
    const { calories, protein_g, weight_kg, goal } = req.body || {};
    await db.run(`INSERT INTO nutrition_targets (member_id, calories, protein_g, weight_kg, goal, updated_at) VALUES ($1,$2,$3,$4,$5,now())
      ON CONFLICT (member_id) DO UPDATE SET calories=$2, protein_g=$3, weight_kg=$4, goal=$5, updated_at=now()`,
    [req.mid, num(calories, 6000) || null, num(protein_g, 400) || null, Number(weight_kg) > 0 ? Number(weight_kg) : null, String(goal || '').slice(0, 40)]);
    res.json({ ok: true, targets: await targetsFor(req.mid) });
  }));
  app.post('/api/me/weighin', memberOnly, h(async (req, res) => {
    const w = Number(req.body && req.body.weight_kg);
    if (!(w > 20 && w < 300)) return res.status(400).json({ error: 'Enter a weight between 20 and 300 kg.' });
    await db.run('INSERT INTO weigh_ins (member_id, weight_kg) VALUES ($1,$2)', [req.mid, w]);
    await db.run('UPDATE nutrition_targets SET weight_kg=$2, updated_at=now() WHERE member_id=$1', [req.mid, w]);
    const r = await rules();
    const awarded = await award(req.mid, 'weigh_in', r.weigh_in, `weigh:${req.mid}:${isoWeek()}`, 'Weekly weigh-in');
    res.json({ ok: true, awarded });
  }));
  app.get('/api/me/weighins', memberOnly, h(async (req, res) =>
    res.json(await db.all('SELECT weight_kg, created_at FROM weigh_ins WHERE member_id=$1 ORDER BY created_at DESC LIMIT 52', [req.mid]))));

  app.get('/api/food/today', memberOnly, h(async (req, res) => {
    const r = await rules();
    const day = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : istDay();
    const food = await todayFood(req.mid, day);
    const used = (await db.get("SELECT COUNT(*)::int n FROM ai_usage WHERE member_id=$1 AND kind='food_scan' AND created_at >= $2::date AT TIME ZONE 'Asia/Kolkata'", [req.mid, istDay()])).n;
    res.json({ ...food, targets: await targetsFor(req.mid), scans_left: Math.max(0, r.scans_per_day - used), scans_per_day: r.scans_per_day, max_upload_mb: 2 });
  }));

  // Upload: one photo, max 2 MB. The full photo is never stored — only a ~20 KB thumbnail (auto-deleted later).
  app.post('/api/food/scan', memberOnly, (req, res, next) => {
    foodUpload.single('image')(req, res, (err) => {
      if (err && err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'too_large', message: 'Photo is too big. Max size is 2 MB.' });
      if (err) return res.status(400).json({ error: 'bad_upload', message: 'Could not read that photo.' });
      next();
    });
  }, h(async (req, res) => {
    const member_id = req.mid;
    const r = await rules();
    const meal = MEALS.includes(req.body && req.body.meal) ? req.body.meal : (() => { const hr = istHour(); return hr < 11 ? 'breakfast' : hr < 16 ? 'lunch' : hr < 22 ? 'dinner' : 'snack'; })();
    if (!req.file) return res.status(400).json({ error: 'no_image', message: 'Take a photo of your meal first.' });
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(req.file.mimetype)) return res.status(400).json({ error: 'bad_type', message: 'Please upload a JPG, PNG or WEBP photo.' });
    if (!sharp) return res.status(503).json({ error: 'server_image', message: 'Image processing is not available on the server.' });

    const used = (await db.get("SELECT COUNT(*)::int n FROM ai_usage WHERE member_id=$1 AND kind='food_scan' AND created_at >= $2::date AT TIME ZONE 'Asia/Kolkata'", [member_id, istDay()])).n;
    if (used >= r.scans_per_day) return res.status(429).json({ error: 'daily_limit', message: `You've used all ${r.scans_per_day} food scans for today.` });

    const hash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
    if (await db.get("SELECT 1 FROM food_logs WHERE member_id=$1 AND image_hash=$2 AND created_at > now() - interval '30 days'", [member_id, hash])) {
      return res.status(409).json({ error: 'duplicate', message: 'This photo was already logged. Take a fresh photo of your meal.' });
    }

    let small;
    try {
      small = await sharp(req.file.buffer).rotate().resize({ width: 768, height: 768, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer();
    } catch { return res.status(400).json({ error: 'bad_image', message: 'Could not read that photo.' }); }

    let text;
    try {
      text = await callAI(member_id, 'food_scan', [{ role: 'user', content: [
        { type: 'text', text: FOOD_PROMPT + `\nMeal: ${meal}.` },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${small.toString('base64')}` } },
      ] }], 700);
    } catch (e) { return aiError(res, e); }

    const out = parseJson(text);
    if (!out) return res.status(502).json({ error: 'ai_failed', message: "Couldn't read the meal. Try another photo with better light." });
    if (!out.is_food) return res.status(422).json({ error: 'not_food', message: "That doesn't look like food. Try again with your meal in the frame." });

    const t = out.total || {};
    const items = Array.isArray(out.items) ? out.items.slice(0, 12).map((i) => ({
      name: String(i.name || '').slice(0, 60), portion: String(i.portion || '').slice(0, 40),
      calories: num(i.calories, 3000), protein_g: num(i.protein_g, 300), carbs_g: num(i.carbs_g, 500), fat_g: num(i.fat_g, 300),
    })) : [];

    let thumbUrl = null; let thumbPath = null;
    try {
      const thumb = await sharp(small).resize({ width: 320, height: 320, fit: 'cover' }).jpeg({ quality: 60 }).toBuffer();
      const up = await uploadToStorage(thumb, `${hash.slice(0, 16)}.jpg`, 'image/jpeg', 'food');
      thumbUrl = up.url || up; thumbPath = up.path || null;
    } catch (e) { console.warn('[food] thumbnail not stored:', e.message); }

    const day = istDay();
    const log = await db.get(`INSERT INTO food_logs (member_id, day, meal, title, calories, protein_g, carbs_g, fat_g, items, confidence, thumb_url, thumb_path, image_hash)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [member_id, day, meal, String(out.title || 'Meal').slice(0, 80), num(t.calories, 5000), num(t.protein_g, 400), num(t.carbs_g, 800), num(t.fat_g, 400),
      JSON.stringify(items), ['low', 'medium', 'high'].includes(out.confidence) ? out.confidence : 'medium', thumbUrl, thumbPath, hash]);

    const { food, targets, awarded } = await foodAwards(member_id, day);

    res.json({ ok: true, id: log.id, meal, title: out.title, items, total: { calories: num(t.calories, 5000), protein_g: num(t.protein_g, 400), carbs_g: num(t.carbs_g, 800), fat_g: num(t.fat_g, 400) },
      confidence: out.confidence, tip: String(out.tip || '').slice(0, 200), awarded, today: food.totals, targets, scans_left: Math.max(0, r.scans_per_day - used - 1) });
  }));
  // ---------- Member: add food by hand (search the food list, or type a custom item). No AI, no daily limit.
  app.get('/api/food/catalog', memberOnly, h(async (req, res) => {
    // The member's most-used foods first, for one-tap re-adding.
    const rows = await db.all(`SELECT i->>'food_id' AS id, COUNT(*)::int n, MAX(f.created_at) last
      FROM food_logs f, jsonb_array_elements(COALESCE(f.items, '[]'::jsonb)) i
      WHERE f.member_id=$1 AND f.confidence='manual' AND i ? 'food_id' AND f.created_at > now() - interval '60 days'
      GROUP BY 1 ORDER BY n DESC, last DESC LIMIT 12`, [req.mid]);
    res.json({ foods: FOODS, recent: rows.map((x) => x.id).filter((id) => BY_ID.has(id)) });
  }));
  app.post('/api/food/add', memberOnly, h(async (req, res) => {
    const member_id = req.mid;
    const { meal: m0, items: raw } = req.body || {};
    const meal = MEALS.includes(m0) ? m0 : 'snack';
    if (!Array.isArray(raw) || !raw.length) return res.status(400).json({ error: 'no_items', message: 'Add at least one food.' });
    if (raw.length > 20) return res.status(400).json({ error: 'too_many', message: 'Add up to 20 foods at a time.' });
    const items = [];
    for (const it of raw) {
      const qty = Math.round(Math.min(10, Math.max(0.25, Number(it && it.qty) || 1)) * 4) / 4;
      const f = it && it.id ? BY_ID.get(String(it.id)) : null;
      if (it && it.id && !f) return res.status(400).json({ error: 'bad_food', message: 'One of those foods is no longer in the list.' });
      const base = f || {
        name: String((it && it.name) || '').trim().slice(0, 60), serving: String((it && it.serving) || '1 serving').slice(0, 30),
        kcal: num(it && it.kcal, 3000), protein_g: num(it && it.protein_g, 300), carbs_g: num(it && it.carbs_g, 500), fat_g: num(it && it.fat_g, 300),
      };
      if (!base.name) return res.status(400).json({ error: 'no_name', message: 'Give your food a name.' });
      if (!f && !base.kcal) return res.status(400).json({ error: 'no_calories', message: `Enter the calories for ${base.name}.` });
      const r1 = (v) => Math.round(v * qty * 10) / 10;
      items.push({ ...(f ? { food_id: f.id } : { custom: true }), name: base.name,
        portion: qty === 1 ? base.serving : `${qty} × ${base.serving}`, qty,
        calories: Math.round(base.kcal * qty), protein_g: r1(base.protein_g), carbs_g: r1(base.carbs_g), fat_g: r1(base.fat_g) });
    }
    const sum = (k) => items.reduce((a, x) => a + x[k], 0);
    const title = items.length === 1 ? items[0].name : `${items[0].name} + ${items.length - 1} more`;
    const day = istDay();
    const log = await db.get(`INSERT INTO food_logs (member_id, day, meal, title, calories, protein_g, carbs_g, fat_g, items, confidence)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'manual') RETURNING id`,
    [member_id, day, meal, title.slice(0, 80), Math.round(sum('calories')), Math.round(sum('protein_g')), Math.round(sum('carbs_g')), Math.round(sum('fat_g')), JSON.stringify(items)]);
    const { food, targets, awarded } = await foodAwards(member_id, day);
    res.json({ ok: true, id: log.id, meal, title, items, awarded, today: food.totals, targets });
  }));

  app.delete('/api/food/:id', memberOnly, h(async (req, res) => {
    // Deleting a meal does not take back points already earned for the day (keeps it simple, prevents gaming by re-scanning).
    const row = await db.get('DELETE FROM food_logs WHERE id=$1 AND member_id=$2 RETURNING thumb_path', [req.params.id, req.mid]);
    if (row && row.thumb_path) deleteFromStorage([row.thumb_path]).catch(() => {});
    res.json({ ok: !!row });
  }));

  // ---------- Member: health assistant
  app.get('/api/assistant/history', memberOnly, h(async (req, res) => {
    const r = await rules();
    const msgs = await db.all('SELECT role, content, created_at FROM assistant_messages WHERE member_id=$1 ORDER BY created_at DESC LIMIT 30', [req.mid]);
    const used = (await db.get("SELECT COUNT(*)::int n FROM assistant_messages WHERE member_id=$1 AND role='user' AND created_at >= $2::date AT TIME ZONE 'Asia/Kolkata'", [req.mid, istDay()])).n;
    res.json({ messages: msgs.reverse(), left_today: Math.max(0, r.assistant_per_day - used), per_day: r.assistant_per_day });
  }));
  app.post('/api/assistant', memberOnly, h(async (req, res) => {
    const member_id = req.mid;
    const r = await rules();
    const message = String((req.body && req.body.message) || '').trim().slice(0, 800);
    if (!message) return res.status(400).json({ error: 'empty', message: 'Type a question first.' });
    const used = (await db.get("SELECT COUNT(*)::int n FROM assistant_messages WHERE member_id=$1 AND role='user' AND created_at >= $2::date AT TIME ZONE 'Asia/Kolkata'", [member_id, istDay()])).n;
    if (used >= r.assistant_per_day) return res.status(429).json({ error: 'daily_limit', message: `You've asked ${r.assistant_per_day} questions today. Come back tomorrow!` });

    const [member, targets, food, pts, lastW] = await Promise.all([
      memberById(member_id), targetsFor(member_id), todayFood(member_id), summaryFor(member_id),
      db.get('SELECT weight_kg FROM weigh_ins WHERE member_id=$1 ORDER BY created_at DESC LIMIT 1', [member_id]),
    ]);
    const history = (await db.all('SELECT role, content FROM assistant_messages WHERE member_id=$1 ORDER BY created_at DESC LIMIT 6', [member_id])).reverse();
    const system = `You are "Coach 718", the health and nutrition assistant inside the 718 MMA gym member app (Hyderabad, India).
Help with diet, protein, calories, hydration, recovery, sleep, weight cut basics and training motivation for MMA, boxing, Muay Thai, BJJ and CrossFit members.
Keep answers short (under 120 words), practical, friendly, and use Indian food examples. Use plain text, no markdown tables.
You are not a doctor: for injuries, pain, medical conditions, eating disorders, supplements/drugs for minors, or extreme weight cuts, tell them to speak to their coach or a doctor.
Some members are school students; keep advice age-appropriate and never suggest crash diets.
Member: ${displayName(member && member.name, member_id)}. Tier ${pts.tier}, ${pts.visits} gym visits, current streak ${pts.streak}.
Targets: ${targets.calories} kcal, ${targets.protein_g} g protein/day${targets.goal ? `, goal: ${targets.goal}` : ''}${lastW ? `, weight ${lastW.weight_kg} kg` : ''}.
Logged today: ${food.totals.calories} kcal, ${food.totals.protein_g} g protein (${food.logs.map((l) => `${l.meal}: ${l.title}`).join('; ') || 'nothing yet'}).`;

    let reply;
    try {
      reply = await callAI(member_id, 'assistant', [{ role: 'system', content: system }, ...history, { role: 'user', content: message }], 400);
    } catch (e) { return aiError(res, e); }
    if (!reply) reply = "Sorry, I couldn't come up with an answer. Try asking another way.";
    await db.run('INSERT INTO assistant_messages (member_id, role, content) VALUES ($1,$2,$3), ($1,$4,$5)', [member_id, 'user', message, 'assistant', reply]);
    res.json({ reply, left_today: Math.max(0, r.assistant_per_day - used - 1) });
  }));

  // ---------- Member: rewards
  app.get('/api/rewards', memberOnly, h(async (req, res) => {
    const [items, mine, s] = await Promise.all([
      db.all('SELECT id, name, description, cost, stock FROM rewards WHERE active ORDER BY sort, cost'),
      db.all('SELECT id, reward_name, cost, status, created_at FROM reward_redemptions WHERE member_id=$1 ORDER BY created_at DESC LIMIT 20', [req.mid]),
      summaryFor(req.mid),
    ]);
    res.json({ balance: s.balance, rewards: items, redemptions: mine });
  }));
  app.post('/api/rewards/:id/redeem', memberOnly, h(async (req, res) => {
    const member_id = req.mid;
    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');
      // Lock this member's ledger rows so two taps can't spend the same points twice.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [member_id]);
      const rw = (await client.query('SELECT * FROM rewards WHERE id=$1 AND active FOR UPDATE', [req.params.id])).rows[0];
      if (!rw) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Reward not found.' }); }
      if (rw.stock !== null && rw.stock <= 0) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Out of stock.' }); }
      const bal = (await client.query('SELECT COALESCE(SUM(points),0)::int b FROM points_ledger WHERE member_id=$1', [member_id])).rows[0].b;
      if (bal < rw.cost) { await client.query('ROLLBACK'); return res.status(400).json({ error: `You need ${rw.cost - bal} more points.` }); }
      const red = (await client.query('INSERT INTO reward_redemptions (member_id, reward_id, reward_name, cost) VALUES ($1,$2,$3,$4) RETURNING id', [member_id, rw.id, rw.name, rw.cost])).rows[0];
      await client.query('INSERT INTO points_ledger (member_id, category, points, ref_key, note) VALUES ($1,$2,$3,$4,$5)', [member_id, 'redeem', -rw.cost, `redeem:${red.id}`, `Redeemed: ${rw.name}`]);
      if (rw.stock !== null) await client.query('UPDATE rewards SET stock = stock - 1 WHERE id=$1', [rw.id]);
      await client.query('COMMIT');
      res.json({ ok: true, id: red.id, balance: bal - rw.cost, message: 'Redeemed! Show this at the front desk to collect.' });
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
  }));

  // ---------- Admin: points
  app.get('/api/admin/points/rules', requireAdmin, h(async (req, res) => res.json({ rules: await rules(), defaults: DEFAULT_RULES, manual_categories: MANUAL_CATEGORIES })));
  app.post('/api/admin/points/rules', requireOwner, h(async (req, res) => {
    const body = req.body || {};
    const next = {};
    for (const k of Object.keys(DEFAULT_RULES)) {
      if (k === 'tiers') continue;
      if (body[k] !== undefined && body[k] !== '' && !isNaN(Number(body[k]))) next[k] = Number(body[k]);
    }
    if (body.tiers) next.tiers = Object.fromEntries(['silver', 'gold', 'black'].filter((t) => Number(body.tiers[t]) > 0).map((t) => [t, Number(body.tiers[t])]));
    let saved = {};
    try { saved = JSON.parse((await getSetting('points_rules')) || '{}'); } catch { saved = {}; }
    await setSetting('points_rules', JSON.stringify({ ...saved, ...next, tiers: { ...(saved.tiers || {}), ...(next.tiers || {}) } }));
    rulesCache = null;
    res.json({ ok: true, rules: await rules() });
  }));
  app.get('/api/admin/points/leaderboard', requireAdmin, h(async (req, res) => {
    const period = req.query.period === 'all' ? 'all' : 'month';
    const rows = await leaderboard(period, Math.min(500, parseInt(req.query.limit, 10) || 100));
    res.json(rows.map((r) => ({ ...r, membership_id: r.member_id })));
  }));
  app.get('/api/admin/points/ledger', requireAdmin, h(async (req, res) => {
    const member_id = req.query.member ? await midForMemberRef(req.query.member) : null;
    if (req.query.member && !member_id) return res.status(404).json({ error: 'Member not found.' });
    const rows = member_id
      ? await db.all('SELECT * FROM points_ledger WHERE member_id=$1 ORDER BY created_at DESC LIMIT 200', [member_id])
      : await db.all('SELECT * FROM points_ledger ORDER BY created_at DESC LIMIT 200');
    res.json({ member_id, summary: member_id ? await summaryFor(member_id) : null, rows });
  }));
  // Coach / reception awards: { member: "718MMA12" | member_id, category, points?, note }
  app.post('/api/admin/points/award', requireAdmin, h(async (req, res) => {
    const { member, category, note } = req.body || {};
    const member_id = await midForMemberRef(member);
    if (!member_id) return res.status(404).json({ error: 'Member not found. Use their Member ID (e.g. 718MMA12) or email.' });
    if (!MANUAL_CATEGORIES.includes(category)) return res.status(400).json({ error: 'Unknown category.' });
    const r = await rules();
    let points = req.body.points !== undefined && req.body.points !== '' ? parseInt(req.body.points, 10) : r[category];
    if (!Number.isFinite(points) || points === 0) return res.status(400).json({ error: 'Enter the number of points.' });
    if (req.adminRole !== 'owner' && (points < 0 || points > 500)) return res.status(403).json({ error: 'Only the owner can give more than 500 or remove points.' });
    const got = await award(member_id, category, points, `manual:${crypto.randomUUID()}`, String(note || '').slice(0, 200), req.adminRole);
    res.json({ ok: true, member_id, awarded: got, summary: await summaryFor(member_id) });
  }));
  app.delete('/api/admin/points/:id', requireOwner, h(async (req, res) => {
    await db.run('DELETE FROM points_ledger WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  }));

  // ---------- Admin: attendance & device
  app.get('/api/admin/attendance', requireAdmin, h(async (req, res) => {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : istDay();
    res.json({ day, rows: await db.all(`SELECT c.member_id, c.first_at, c.source,
        ${NAME_SQL('c.member_id')} AS name, c.member_id AS membership_id
      FROM member_checkins c WHERE c.day=$1 ORDER BY c.first_at`, [day]) });
  }));
  // Reception fallback when the scanner is down or a fingerprint won't read.
  app.post('/api/admin/attendance/manual', requireAdmin, h(async (req, res) => {
    const member_id = await midForMemberRef(req.body && req.body.member);
    if (!member_id) return res.status(404).json({ error: 'Member not found.' });
    if (!(await isActive(member_id))) return res.status(400).json({ error: 'Membership has expired.' });
    res.json({ ok: true, member_id, ...(await recordCheckin(member_id, new Date(), `manual:${req.adminRole}`)) });
  }));
  app.get('/api/admin/attendance/unmatched', requireAdmin, h(async (req, res) => {
    res.json(await db.all(`SELECT device_sn, device_user_id, COUNT(*)::int punches, MAX(punched_at) last_punch
      FROM device_punches WHERE NOT matched AND created_at > now() - interval '30 days' GROUP BY device_sn, device_user_id ORDER BY last_punch DESC`));
  }));
  app.get('/api/admin/devices', requireAdmin, h(async (req, res) => res.json(await db.all('SELECT * FROM devices ORDER BY last_seen DESC NULLS LAST'))));
  app.post('/api/admin/devices/:sn/approve', requireOwner, h(async (req, res) => {
    await db.run('INSERT INTO devices (sn, approved) VALUES ($1, $2) ON CONFLICT (sn) DO UPDATE SET approved=$2', [req.params.sn, req.body && req.body.approved !== false]);
    res.json({ ok: true });
  }));
  // Remove a scanner from the list (past check-ins stay). If no approved scanner is left,
  // the next one that connects is approved automatically again.
  app.delete('/api/admin/devices/:sn', requireOwner, h(async (req, res) => {
    const row = await db.get('DELETE FROM devices WHERE sn=$1 RETURNING sn', [req.params.sn]);
    res.json({ ok: !!row });
  }));
  app.get('/api/admin/device-map', requireAdmin, h(async (req, res) => res.json(await db.all('SELECT * FROM device_user_map ORDER BY device_user_id'))));
  // Map a scanner user number to a member when it isn't simply their Member ID number.
  app.post('/api/admin/device-map', requireAdmin, h(async (req, res) => {
    const id = String((req.body && req.body.device_user_id) || '').trim();
    const member_id = await midForMemberRef(req.body && req.body.member);
    if (!id || !member_id) return res.status(400).json({ error: 'Enter the scanner user number and a valid member.' });
    await db.run('INSERT INTO device_user_map (device_user_id, member_id) VALUES ($1,$2) ON CONFLICT (device_user_id) DO UPDATE SET member_id=$2', [id, member_id]);
    // Re-process this user's unmatched punches now that we know who they are.
    const pending = await db.all('SELECT id, punched_at FROM device_punches WHERE device_user_id=$1 AND NOT matched ORDER BY punched_at', [id]);
    for (const p of pending) {
      await db.run('UPDATE device_punches SET matched=true, member_id=$2 WHERE id=$1', [p.id, member_id]);
      await recordCheckin(member_id, new Date(p.punched_at), 'fingerprint');
    }
    res.json({ ok: true, member_id, reprocessed: pending.length });
  }));
  app.delete('/api/admin/device-map/:id', requireAdmin, h(async (req, res) => { await db.run('DELETE FROM device_user_map WHERE device_user_id=$1', [req.params.id]); res.json({ ok: true }); }));
  app.get('/api/admin/tv-key', requireAdmin, h(async (req, res) => {
    let key = await getSetting('tv_key');
    if (!key || req.query.rotate === '1') { key = crypto.randomBytes(12).toString('hex'); await setSetting('tv_key', key); }
    res.json({ key });
  }));

  // ---------- Admin: rewards
  app.get('/api/admin/rewards', requireAdmin, h(async (req, res) => res.json(await db.all('SELECT * FROM rewards ORDER BY sort, cost'))));
  app.post('/api/admin/rewards', requireOwner, h(async (req, res) => {
    const { id, name, description, cost, stock, active, sort } = req.body || {};
    if (!name || !(parseInt(cost, 10) > 0)) return res.status(400).json({ error: 'Name and a points cost are required.' });
    const st = stock === '' || stock === null || stock === undefined ? null : parseInt(stock, 10);
    if (id) await db.run('UPDATE rewards SET name=$2, description=$3, cost=$4, stock=$5, active=$6, sort=$7 WHERE id=$1', [id, name, description || '', parseInt(cost, 10), st, active !== false, parseInt(sort, 10) || 0]);
    else await db.run('INSERT INTO rewards (name, description, cost, stock, active, sort) VALUES ($1,$2,$3,$4,$5,$6)', [name, description || '', parseInt(cost, 10), st, active !== false, parseInt(sort, 10) || 0]);
    res.json({ ok: true });
  }));
  app.delete('/api/admin/rewards/:id', requireOwner, h(async (req, res) => { await db.run('UPDATE rewards SET active=false WHERE id=$1', [req.params.id]); res.json({ ok: true }); }));
  app.get('/api/admin/redemptions', requireAdmin, h(async (req, res) => res.json(await db.all(`SELECT r.*,
      r.member_id AS membership_id, ${NAME_SQL('r.member_id')} AS name
    FROM reward_redemptions r ORDER BY (r.status='pending') DESC, r.created_at DESC LIMIT 200`))));
  app.post('/api/admin/redemptions/:id', requireAdmin, h(async (req, res) => {
    const status = req.body && req.body.status;
    if (!['fulfilled', 'rejected'].includes(status)) return res.status(400).json({ error: 'Status must be fulfilled or rejected.' });
    const red = await db.get("UPDATE reward_redemptions SET status=$2, handled_by=$3, handled_at=now() WHERE id=$1 AND status='pending' RETURNING *", [req.params.id, status, req.adminRole]);
    if (!red) return res.status(404).json({ error: 'Already handled or not found.' });
    if (status === 'rejected') {
      await award(red.member_id, 'refund', red.cost, `refund:${red.id}`, `Refund: ${red.reward_name}`, req.adminRole);
      await db.run('UPDATE rewards SET stock = stock + 1 WHERE id=$1 AND stock IS NOT NULL', [red.reward_id]);
    }
    res.json({ ok: true });
  }));

  // ---------- Admin: AI usage & budget
  app.get('/api/admin/ai/usage', requireAdmin, h(async (req, res) => {
    const r = await rules();
    const spent = await monthSpendUsd();
    const byKind = await db.all(`SELECT kind, COUNT(*)::int calls, COALESCE(SUM(cost_usd),0)::float usd FROM ai_usage
      WHERE created_at >= date_trunc('month', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' GROUP BY kind`);
    res.json({ configured: !!OPENROUTER_API_KEY, model: OPENROUTER_MODEL, month_spent_inr: Math.round(spent * r.usd_to_inr * 100) / 100,
      month_budget_inr: r.ai_monthly_budget_inr, by_kind: byKind.map((k) => ({ ...k, inr: Math.round(k.usd * r.usd_to_inr * 100) / 100 })) });
  }));

  // ================================================================ FINGERPRINT DEVICE (ADMS push)
  // In the scanner menu: Comm → Cloud Server / ADMS → Server address = this site's domain, port 443 (HTTPS) or 80.
  // Enrol each member on the scanner with User ID = the number in their Member ID (718MMA12 → 12).
  const text = express.text({ type: '*/*', limit: '2mb' });
  const deviceSN = (req) => String(req.query.SN || req.query.sn || '').trim().slice(0, 64);
  async function touchDevice(req) {
    const sn = deviceSN(req);
    if (!sn) return null;
    const d = await db.get(`INSERT INTO devices (sn, last_seen, last_ip) VALUES ($1, now(), $2)
      ON CONFLICT (sn) DO UPDATE SET last_seen=now(), last_ip=$2 RETURNING approved`, [sn, req.ip]);
    // The first scanner that ever connects is approved automatically; others need owner approval in the admin panel.
    if (!d.approved && (await db.get('SELECT COUNT(*)::int n FROM devices WHERE approved')).n === 0) {
      await db.run('UPDATE devices SET approved=true WHERE sn=$1', [sn]);
      return { sn, approved: true };
    }
    return { sn, approved: d.approved };
  }
  const plain = (res, body) => res.type('text/plain').send(body);

  async function midForDeviceUser(pin) {
    const mapped = await db.get('SELECT member_id FROM device_user_map WHERE device_user_id=$1', [pin]);
    if (mapped) return mapped.member_id;
    return midForMemberRef(pin);
  }

  async function handleAttLog(sn, body) {
    let n = 0;
    for (const line of String(body || '').split(/\r?\n/)) {
      const f = line.split('\t');
      if (f.length < 2) continue;
      const pin = String(f[0]).trim();
      const at = parseDeviceTime(f[1]);
      if (!pin || !at) continue;
      n++;
      const ins = await db.get(`INSERT INTO device_punches (device_sn, device_user_id, punched_at, raw) VALUES ($1,$2,$3,$4)
        ON CONFLICT (device_sn, device_user_id, punched_at) DO NOTHING RETURNING id`, [sn, pin, at, line.slice(0, 200)]);
      if (!ins) continue; // device re-sent a punch we already have
      const member_id = await midForDeviceUser(pin);
      if (!member_id || !(await isActive(member_id))) continue; // shows up under "unmatched" in admin
      await db.run('UPDATE device_punches SET matched=true, member_id=$2 WHERE id=$1', [ins.id, member_id]);
      await recordCheckin(member_id, at, 'fingerprint');
    }
    return n;
  }

  app.get('/iclock/cdata', h(async (req, res) => {
    const d = await touchDevice(req);
    if (!d) return plain(res, 'OK');
    plain(res, [
      `GET OPTION FROM: ${d.sn}`, 'ATTLOGStamp=None', 'OPERLOGStamp=9999', 'ATTPHOTOStamp=None',
      'ErrorDelay=30', 'Delay=10', 'TransTimes=00:00;14:05', 'TransInterval=1', 'TransFlag=TransData AttLog',
      'Realtime=1', 'Encrypt=None',
    ].join('\n'));
  }));
  app.post('/iclock/cdata', text, h(async (req, res) => {
    const d = await touchDevice(req);
    const table = String(req.query.table || '').toUpperCase();
    if (d && d.approved && table === 'ATTLOG') return plain(res, `OK: ${await handleAttLog(d.sn, req.body)}`);
    if (d && !d.approved && table === 'ATTLOG') console.warn(`[device] punches from unapproved scanner ${d.sn} ignored`);
    plain(res, 'OK');
  }));
  app.get('/iclock/getrequest', h(async (req, res) => { await touchDevice(req); plain(res, 'OK'); }));
  app.post('/iclock/devicecmd', text, h(async (req, res) => { await touchDevice(req); plain(res, 'OK'); }));
  app.all('/iclock/*', (req, res) => plain(res, 'OK'));

  // ================================================================ housekeeping
  // Delete food thumbnails older than food_photo_keep_days (numbers stay; only the picture goes).
  async function cleanupFoodPhotos() {
    const r = await rules();
    const old = await db.all(`SELECT id, thumb_path FROM food_logs WHERE thumb_path IS NOT NULL AND created_at < now() - ($1 || ' days')::interval LIMIT 500`, [String(r.food_photo_keep_days)]);
    if (!old.length) return;
    try { await deleteFromStorage(old.map((o) => o.thumb_path)); } catch (e) { console.warn('[food] cleanup failed:', e.message); return; }
    await db.run('UPDATE food_logs SET thumb_url=NULL, thumb_path=NULL WHERE id = ANY($1)', [old.map((o) => o.id)]);
    console.log(`[food] removed ${old.length} old meal photo(s)`);
  }

  return {
    init: async () => {
      await initSchema();
      setTimeout(() => cleanupFoodPhotos().catch((e) => console.warn('[food]', e.message)), 60000);
      setInterval(() => cleanupFoodPhotos().catch((e) => console.warn('[food]', e.message)), 12 * 3600 * 1000);
    },
    award, recordCheckin, summaryFor,
  };
}

module.exports = { register, DEFAULT_RULES };
