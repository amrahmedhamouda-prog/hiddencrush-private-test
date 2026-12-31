// HiddenCrush backend: zero-dependency Node (Whisper pattern).
// 18+ dating: alias + recovery code (scrypt-hashed), profile, discover,
// like/match, matched chat (text/voice/photo/GIF/video/file/sticker/location,
// reactions, replies, delete-for-me/everyone), 24h stories,
// report/block, Google-Play-limit content filter. Billing LOCKED
// (PLAY_BILLING_ENABLED=0) — pricing is a placeholder, no payment taken.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const crypto = require('crypto');
const { createD1Store } = require('./d1-store');

const PORT = process.env.PORT || 8788;
const DATA_FILE = process.env.HIDDENCRUSH_DATA || path.join(__dirname, 'data.json');
const BILLING_ENABLED = process.env.PLAY_BILLING_ENABLED === '1';
const VERSION = '0.4.0';

// FCM HTTP v1 (Firebase project whisper-da51f, app app.hiddencrush.dating —
// app must be added in the Firebase console, see android/fcm/README.md).
// Credentials, in order: FIREBASE_SERVICE_ACCOUNT_JSON env (raw JSON or
// base64), else Render secret file /etc/secrets/firebase-service-account.json
// (override: FIREBASE_SERVICE_ACCOUNT_FILE). Project: FIREBASE_PROJECT_ID
// env, else the service account's project_id. No credential is ever
// logged/returned; GET /health reports only fcmConfigured/fcmProjectId.
function loadFcmConfig(env = process.env) {
  let sa = null;
  const raw = env.FIREBASE_SERVICE_ACCOUNT_JSON || '';
  try {
    if (raw) sa = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    else sa = JSON.parse(fs.readFileSync(env.FIREBASE_SERVICE_ACCOUNT_FILE || '/etc/secrets/firebase-service-account.json', 'utf8'));
  } catch { sa = null; }
  const projectId = env.FIREBASE_PROJECT_ID || (sa && sa.project_id) || '';
  return { projectId, serviceAccount: sa,
    configured: Boolean(projectId && sa && sa.client_email && sa.private_key) };
}
const FCM = loadFcmConfig();
let _fcmTok = null;
async function fcmAccessToken() {
  if (_fcmTok && _fcmTok.exp > Date.now() + 60000) return _fcmTok.t;
  const sa = FCM.serviceAccount;
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const nowS = Math.floor(Date.now() / 1000);
  const unsigned = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: nowS, exp: nowS + 3600 });
  const sig = crypto.sign('RSA-SHA256', Buffer.from(unsigned), sa.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: unsigned + '.' + sig }) });
  if (!r.ok) throw new Error('oauth ' + r.status);
  const j = await r.json();
  _fcmTok = { t: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return j.access_token;
}
// Discreet push: lock screen never shows who/what (dating app) — generic
// text only, details stay inside the app. No-op until FCM is configured.
async function sendFcm(userId, type) {
  const u = db.users[userId];
  if (!FCM.configured || !u || !u.fcmToken) return;
  try {
    const token = await fcmAccessToken();
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${FCM.projectId}/messages:send`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { token: u.fcmToken,
        notification: { title: 'HiddenCrush', body: 'لديك إشعار جديد ❤ افتح التطبيق لعرضه.' },
        data: { type: String(type || 'info') },
        android: { priority: 'HIGH',
          notification: { channel_id: 'hiddencrush' } } } }),
    });
    if (r.status === 404 || r.status === 400) { u.fcmToken = null; save(); }
    else if (!r.ok) { const j = await r.json().catch(() => ({}));
      if (j && j.error && (j.error.status === 'UNREGISTERED' || j.error.status === 'INVALID_ARGUMENT')) { u.fcmToken = null; save(); } }
  } catch {}
}

// Placeholder pricing, close to market / HiGhost-Whisper range (SAR).
// Not live: Play products do not exist yet, billing endpoint stays locked.
// Plus is NOT available: no prices, no feature promises, no payment.
// Only a notify-me interest flag exists until billing + features ship.
const PLANS = { currency: 'SAR', available: false, placeholder: true,
  plus: null, shuffleBoost: null, storyPromote: null,
  note: 'Plus غير متاح بعد. لا دفع ولا اشتراك الآن.' };
const GENDERS = ['male', 'female', 'other'];
const INTENTS = ['any','serious','friendship','chat'];
const NOTIF_TYPES = ['like','super_like','match','message','intro','story_reaction','reaction','view','swipes_exhausted','swipes_renewed'];
const DAILY_QUESTIONS=['ما خطتك المثالية لعطلة نهاية الأسبوع؟','ما الشيء الصغير الذي يجعل يومك أفضل؟','أين تريد السفر قريبًا؟','ما هوايتك التي لا تمل منها؟','قهوة أم شاي، ولماذا؟','ما الأغنية التي تعبر عنك هذه الأيام؟','ما أفضل نصيحة سمعتها عن العلاقات؟'];
const dailyQuestion=()=>{const d=new Date(Date.now()+3*3600e3);const key=d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0');let h=0;for(const c of key)h=(h*31+c.charCodeAt(0))>>>0;return {key,question:DAILY_QUESTIONS[h%DAILY_QUESTIONS.length]};};
const ICEBREAKERS=['لو فزت برحلة غدًا، أين تذهب؟','ما الشيء الذي تفتخر به مؤخرًا؟','ما فيلمك أو مسلسلك المفضل ولماذا؟','ما ألذ أكلة جربتها؟','لو كان لديك يوم حر تمامًا، كيف تقضيه؟','ما مهارة تتمنى تعلمها؟','ما المكان الذي تشعر فيه بالراحة؟'];
const validId = v => typeof v === 'string' && /^[a-f0-9]{18}$/.test(v);
const getUser = v => (validId(v) && Object.hasOwn(db.users, v)) ? db.users[v] : null;
// Swipe quota (Amr 2026-12-30): 50 swipes, window renews 24h after it starts.
const SWIPE_LIMIT = 50, SWIPE_WINDOW_MS = 864e5;
const INTERESTS = ['music','cinema','travel','sport','books','gaming','food','tech','art','nature','fitness','cooking','photography','poetry'];
// Space UI interests are AR/EN labels; legacy clients used codes. Both are
// accepted and compared canonically so old saved profiles still match.
const INTEREST_LABELS = ['قهوة مختصة','سفر','قراءة','سينما','موسيقى','طبخ','رياضة','تصوير','شعر','تقنية','طبيعة','فن','ألعاب','يوغا','تاريخ','لغات',
  'Specialty coffee','Travel','Reading','Cinema','Music','Cooking','Sport','Photography','Poetry','Tech','Nature','Art','Games','Yoga','History','Languages'];
const INTEREST_CANON = { 'سفر':'travel','Travel':'travel','قراءة':'books','Reading':'books','سينما':'cinema','Cinema':'cinema',
  'موسيقى':'music','Music':'music','طبخ':'cooking','Cooking':'cooking','رياضة':'sport','Sport':'sport','تصوير':'photography',
  'Photography':'photography','شعر':'poetry','Poetry':'poetry','تقنية':'tech','Tech':'tech','طبيعة':'nature','Nature':'nature',
  'فن':'art','Art':'art','ألعاب':'gaming','Games':'gaming' };
const canonInterest = i => INTEREST_CANON[i] || i;
const MEDIA = {
  // Caps are data-URL chars (~4/3 of file bytes); client limits match these:
  // image ~1.35MB, gif ~3.1MB, voice ~1.5MB, video/file ~6.7MB.
  image: { re: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, max: 1800000 },
  gif:   { re: /^data:image\/gif;base64,[A-Za-z0-9+/=]+$/, max: 4200000 },
  voice: { re: /^data:audio\/(webm|ogg|mp4|mpeg|wav|x-m4a|aac)(;codecs=[a-z0-9]+)?;base64,[A-Za-z0-9+/=]+$/i, max: 2000000 },
  video: { re: /^data:video\/(mp4|webm|quicktime);base64,[A-Za-z0-9+/=]+$/, max: 9000000 },
  // Documents only (no HTML/SVG/scripts/executables); download-only in client.
  file:  { re: /^data:(application\/pdf|text\/plain|text\/csv|application\/rtf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|application\/vnd\.ms-excel|application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|application\/vnd\.ms-powerpoint|application\/vnd\.openxmlformats-officedocument\.presentationml\.presentation|application\/zip);base64,[A-Za-z0-9+/=]+$/, max: 9000000 },
};
// MIME -> allowed extensions; the stored name must match the declared type.
const FILE_EXTS = {
  'application/pdf': ['pdf'], 'text/plain': ['txt'], 'text/csv': ['csv'],
  'application/rtf': ['rtf'], 'application/msword': ['doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'application/vnd.ms-excel': ['xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
  'application/vnd.ms-powerpoint': ['ppt'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['pptx'],
  'application/zip': ['zip'],
};
const cleanFileName = (name, media) => {
  const mime = String(media || '').slice(5).split(';')[0].toLowerCase();
  const exts = FILE_EXTS[mime]; if (!exts) return null;
  let n = String(name || '').split(/[\\/]/).pop()
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').trim().slice(0, 80);
  const ext = (n.match(/\.([a-z0-9]+)$/i) || [])[1];
  if (!ext || !exts.includes(ext.toLowerCase()) || n.length <= ext.length + 1) return null;
  return n;
};
const validMedia = (kind, data) => {
  const m = MEDIA[kind];
  if (!(m && typeof data === 'string' && data.length <= m.max && m.re.test(data))) return false;
  // Magic-byte check: declared MIME must match actual bytes (anti-spoof).
  try {
    const head = Buffer.from(data.slice(data.indexOf(',') + 1, data.indexOf(',') + 25), 'base64');
    const mime = data.slice(5).split(';')[0].toLowerCase();
    const sig = {
      'image/png': [0x89,0x50,0x4e,0x47], 'image/jpeg': [0xff,0xd8,0xff],
      'image/gif': [0x47,0x49,0x46,0x38], 'application/pdf': [0x25,0x50,0x44,0x46],
    }[mime];
    if (sig && !sig.every((v, i) => head[i] === v)) return false;
    if (mime === 'image/webp' && !(head.toString('ascii',0,4) === 'RIFF' && head.toString('ascii',8,12) === 'WEBP')) return false;
    if (mime.endsWith('zip') || mime.includes('openxmlformats')) {
      if (!(head[0] === 0x50 && head[1] === 0x4b)) return false; }
  } catch { return false; }
  return true;
};
// Moderation hook: optional webhook (metadata only, never media bytes).
// Reports always land in the admin queue regardless of the hook.
const mediaHash = data => data ? crypto.createHash('sha256').update(String(data)).digest('hex').slice(0, 32) : null;
function moderationHook(event, meta) {
  const url = process.env.MODERATION_WEBHOOK_URL || '';
  if (!/^https:\/\//.test(url)) return;
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json',
    ...(process.env.MODERATION_WEBHOOK_SECRET ? { 'X-Moderation-Secret': process.env.MODERATION_WEBHOOK_SECRET } : {}) },
    body: JSON.stringify({ event, at: Date.now(), ...meta }) }).catch(() => {});
}
// GIFs picked from the in-chat GifSnap picker are sent by URL reference
// (no base64 copy). Only https media hosts we actually serve from the
// picker are allowed, image path only, no credentials/query tricks.
const validGifUrl = v => {
  if (typeof v !== 'string' || v.length > 500) return false;
  let u; try { u = new URL(v); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const hostOk = u.hostname === 'media.gifsnap.com' ||
    /^media\d*\.giphy\.com$/.test(u.hostname);
  return hostOk && /\.(gif|webp)$/i.test(u.pathname);
};
// Curated sticker pack: clients send only the id, never arbitrary media/text.
const STICKERS = [
  ['heart','❤️','قلب','Heart'],['love','😍','إعجاب','Love'],['laugh','😂','ضحك','Laugh'],
  ['wink','😉','غمزة','Wink'],['kiss','😘','قبلة','Kiss'],['blush','☺️','خجل','Blush'],
  ['hug','🤗','حضن','Hug'],['think','🤔','تفكير','Thinking'],['wow','😮','دهشة','Wow'],
  ['sad','😢','حزن','Sad'],['thumbs','👍','أحسنت','Thumbs up'],['clap','👏','تصفيق','Clap'],
  ['fire','🔥','رائع','Fire'],['rose','🌹','وردة','Rose'],['coffee','☕','قهوة','Coffee'],
  ['cake','🎂','كعكة','Cake'],['party','🎉','احتفال','Party'],['star','⭐','نجمة','Star'],
  ['moon','🌙','قمر','Moon'],['sun','☀️','شمس','Sun'],['cat','🐱','قطة','Cat'],
  ['bear','🧸','دب','Bear'],['wave','👋','مرحبًا','Wave'],['ok','👌','تمام','OK'],
  ['applause','👏','تصفيق','Applause'],['flower','🌹','وردة','Flower'],['gift','🎁','هدية','Gift'],
].map(([id,emoji,ar,en]) => ({ id, emoji, ar, en }));
const stickerById = id => STICKERS.find(x => x.id === id) || null;
const REACTIONS = ['❤️','😂','😮','😢','👍','👏','🔥'];
// Location is explicit-share only (client confirms first; never automatic).
// Numbers only, strict ranges; stored rounded to 5 decimals.
const validLocation = loc => !!(loc && typeof loc === 'object' &&
  typeof loc.lat === 'number' && typeof loc.lng === 'number' &&
  Number.isFinite(loc.lat) && Number.isFinite(loc.lng) &&
  loc.lat >= -90 && loc.lat <= 90 && loc.lng >= -180 && loc.lng <= 180);
const round5 = n => Math.round(n * 1e5) / 1e5;
// Approximate = snapped to a 0.01-degree grid (~1.1 km) on the server, so
// the precise coordinates are never stored or returned.
const snapApprox = n => Math.round(n * 100) / 100;

// --- Content filter: Google Play UGC limit only (threats, hate, explicit
// minors, personal data/phone, scam, explicit sexual solicitation). ---
const BLOCK = [
  { re: /(\+?\d[\s-]?){9,}\d/, msg: 'لا يُسمح بنشر أرقام الهاتف أو البيانات الشخصية.' },
  { re: /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|me|ly|co|site|online)\b)/i, msg: 'لا يُسمح بنشر الروابط.' },
  { re: /(سأقتلك|اقتلك|أقتلك|سأذبحك|سأضربك|kill you|i will kill|i'll kill|hurt you badly)/i, msg: 'لا يُسمح بالتهديد.' },
  { re: /((قاصر|قاصرة|طفل|طفلة|underage|minor|teen girl|teen boy).{0,30}(جنس|صور|لقاء|sex|photo|meet))|((جنس|صور|لقاء|sex|photo|meet).{0,30}(قاصر|قاصرة|طفل|طفلة|underage|minor))/i, msg: 'محتوى غير مسموح.' },
  { re: /(جنس صريح|اباحي|إباحي|porn|xxx|nudes for|send nudes|صور عارية)/i, msg: 'لا يُسمح بالمحتوى الجنسي الصريح.' },
  { re: /(حوّل لي|حول لي|أرسل المال|western union|moneygram|gift card|بطاقة هدية|استثمار مضمون|اربح بسرعة|crypto investment|double your money|send me money|قرض فوري)/i, msg: 'لا يُسمح بطلب المال أو الاحتيال.' },
  { re: /(مخدرات للبيع|بيع حشيش|sell drugs|buy cocaine)/i, msg: 'لا يُسمح بالنشاط غير القانوني.' },
  { re: /\b(nigger|faggot|kike|spic)\b|(يا كافر.{0,10}اقتل|اقتلوا كل)/i, msg: 'لا يُسمح بخطاب الكراهية.' },
];
function filterText(t) {
  let x = String(t || '').normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u0640\u064B-\u0652]/g, '');
  // Map common Unicode decimal-digit blocks to ASCII.
  const DIGITS = [[0x660,0x669],[0x6F0,0x6F9],[0x7C0,0x7C9],[0x966,0x96F],[0x9E6,0x9EF],
    [0xA66,0xA6F],[0xAE6,0xAEF],[0xB66,0xB6F],[0xBE6,0xBEF],[0xC66,0xC6F],[0xCE6,0xCEF],
    [0xD66,0xD6F],[0xDE6,0xDEF],[0xE50,0xE59],[0xED0,0xED9],[0xF20,0xF29],[0x1040,0x1049],
    [0x17E0,0x17E9],[0x1810,0x1819],[0x1946,0x194F],[0x19D0,0x19D9],[0x1A80,0x1A89],
    [0x1A90,0x1A99],[0x1B50,0x1B59],[0x1BB0,0x1BB9],[0x1C40,0x1C49],[0x1C50,0x1C59],
    [0xA620,0xA629],[0xA8D0,0xA8D9],[0xA900,0xA909],[0xA9D0,0xA9D9],[0xA9F0,0xA9F9],
    [0xAA50,0xAA59],[0xABF0,0xABF9],[0xFF10,0xFF19]];
  x = x.replace(/\p{Nd}/gu, d => { const c = d.codePointAt(0);
    for (const [a,b] of DIGITS) if (c >= a && c <= b) return String(c - a); return d; });
  const squashed = x.replace(/(\d)[\s.\-()\/_ ,]+(?=\d)/g, '$1').replace(/\s+/g, ' ');
  for (const b of BLOCK) if (b.re.test(x) || b.re.test(squashed)) return b.msg;
  if (/(whatsapp|واتساب|instagram|انستغرام|snapchat|snap|سناب|telegram|تيليغرام)\s*[:@]/i.test(x) ||
      /@[a-z0-9_.]{3,}/i.test(x)) return 'لا يُسمح بمشاركة حسابات التواصل.';
  if (/(whatsapp|واتساب|instagram|انستغرام|snapchat|snap|سناب|telegram|تيليغرام)\s+[@]?[a-z0-9_.]{3,}/i.test(x))
    return 'لا يُسمح بمشاركة حسابات التواصل.';
  if (/\b[a-z0-9-]+\s*(\.|\[dot\]|\(dot\)|dot|نقطة)\s*(com|net|org|io|me|app|ly)\b/i.test(x) ||
      /\bwww\s+[a-z0-9-]+\s+(com|net|org)\b/i.test(x) ||
      /\b[a-z0-9-]+\s+\.\s*(com|net|org|io|me|app|ly)\b/i.test(x) ||
      /\b[a-z0-9-]+\.(app|xyz|top|click|link|live|chat|dating)\b/i.test(x))
    return 'لا يُسمح بنشر الروابط.';
  if (/((عمري|عمرها|عمره|i am|i'm|age)\s*[:=]?\s*(1[0-7]|١[٠-٧])\b)/i.test(x) || /\b1[0-7]\s*(yo|y\/o)\b/i.test(x) ||
      /\b(1[0-7])\s*(years old|سنة|عامًا|اعوام|أعوام)\b/i.test(squashed) ||
      /(child|kid|teen)\s+(sex|photo|nude|meet)/i.test(x) ||
      /send\s+nude/i.test(x) || /nude\s+(pics?|photos?)/i.test(x) || /(حوّل|حول|ارسل|أرسل)\s+\d+\s*(ريال|دولار|جنيه)/.test(squashed) || /سوف\s+أذبحك|ساذبحك/.test(x))
    return 'محتوى غير مسموح.';
  return null;
}
const CITY_ALIASES={'riyadh':'الرياض','jeddah':'جدة','makkah':'مكة','mecca':'مكة','madinah':'المدينة','medina':'المدينة','dammam':'الدمام','khobar':'الخبر','cairo':'القاهرة','alexandria':'الإسكندرية','dubai':'دبي','abu dhabi':'أبوظبي','doha':'الدوحة','kuwait city':'مدينة الكويت','manama':'المنامة','muscat':'مسقط','رياض':'الرياض','جده':'جدة','مكة المكرمة':'مكة','المدينة المنورة':'المدينة'};
const canonCity=v=>{const x=String(v||'').trim().replace(/\s+/g,' ');return CITY_ALIASES[x.toLowerCase()]||x;};
const normAlias = a => String(a || '').normalize('NFKC')
  .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, '').trim().replace(/\s+/g, ' ');
const aliasKey = a => normAlias(a).toLowerCase();

let db = { users: {}, stories: [], threads: {}, reports: [], notifs: {}, intros: [], tombstones: [] };
try { db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
catch (e) { if (fs.existsSync(DATA_FILE)) {
  const bak = DATA_FILE + '.corrupt-' + Date.now();
  try { fs.renameSync(DATA_FILE, bak); console.error('Corrupt data file backed up to', bak); } catch {}
} }
function normalizeDb() {
  for (const k of ['users','threads','notifs']) if (!db[k] || typeof db[k] !== 'object') db[k] = {};
  for (const k of ['stories','reports','intros','tombstones']) if (!Array.isArray(db[k])) db[k] = [];
}
normalizeDb();
// Cloudflare D1 persistence: HIDDENCRUSH_CLOUDFLARE_ACCOUNT_ID /
// HIDDENCRUSH_CLOUDFLARE_API_TOKEN / HIDDENCRUSH_D1_DATABASE_ID (shared
// CLOUDFLARE_* / D1_DATABASE_ID names accepted as fallback). Whole db
// JSON in kv_store['db'], debounced; local file stays as fallback.
const d1 = createD1Store({ prefix: 'HIDDENCRUSH' });
const save = () => { db._savedAt = Date.now();
  const t = DATA_FILE + '.tmp'; fs.writeFileSync(t, JSON.stringify(db)); fs.renameSync(t, DATA_FILE);
  d1.scheduleSave(() => db); };
const id = () => crypto.randomBytes(9).toString('hex');
const now = () => Date.now();
const hash = (s, salt) => crypto.scryptSync(s, salt, 32).toString('hex');
const tokenHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const isPlus = u => u && u.tier === 'plus' && (!u.tierUntil || u.tierUntil > now());
const blockedEither = (a, b) => { const A = db.users[a], B = db.users[b];
  return !!((A && A.blocked.includes(b)) || (B && B.blocked.includes(a))); };

function issueToken(u) { const t = crypto.randomBytes(24).toString('hex'); u.tokenHash = tokenHash(t); u.tokenExp = now() + 90 * 864e5; return t; }
function auth(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!t || t.length > 200) return null;
  const h = tokenHash(t);
  return Object.values(db.users).find(x => !x.suspended && x.tokenHash && (!x.tokenExp || x.tokenExp > now()) && x.tokenHash.length === h.length &&
    crypto.timingSafeEqual(Buffer.from(x.tokenHash), Buffer.from(h))) || null;
}
function findByRecovery(alias, code) {
  const u = Object.values(db.users).find(x => aliasKey(x.alias) === aliasKey(alias));
  const got = Buffer.from(hash(String(code || '').toUpperCase(), u ? u.salt : '0000000000000000'));
  const want = Buffer.from(u ? u.recoveryHash : '0'.repeat(64));
  return (u && got.length === want.length && crypto.timingSafeEqual(got, want)) ? u : null;
}
function notify(userId, text, type, fromId) {
  const target = db.users[userId]; if (!target) return;
  if (target.notifPrefs && target.notifPrefs[type] === false) return;
  const arr = (db.notifs[userId] = db.notifs[userId] || []);
  // Dedupe flip-flop spam: same type+sender within 24h (like/match/intro/
  // story_reaction), message coalesced per sender per 5 minutes unread.
  const win = (type === 'message' || type === 'reaction') ? 5 * 60000 : 864e5;
  if (fromId && ['like','super_like','match','intro','story_reaction','message','reaction'].includes(type) &&
      arr.some(n => n.type === type && n.fromId === fromId && now() - n.at < win &&
        ((type !== 'message' && type !== 'reaction') || !n.read))) return;
  arr.push({ id: id(), text, type: type || 'info', fromId: fromId || null, at: now(), read: false });
  if (arr.length > 100) arr.splice(0, arr.length - 100);
  sendFcm(userId, type); // respects prefs + dedupe above; no-op unconfigured
}
const cleanList = (v, max, len) => [...new Set((Array.isArray(v) ? v : String(v || '').split(','))
  .map(s => String(s).trim().replace(/^#/, '').slice(0, len)).filter(Boolean))].slice(0, max);

function superState(u){
  if(!u.superWindow||typeof u.superWindow.start!=='number')u.superWindow={start:0,count:0};
  const w=u.superWindow;
  if(w.start&&now()-w.start>=SWIPE_WINDOW_MS){w.start=0;w.count=0;}
  return {limit:1,remaining:Math.max(0,1-w.count),resetsAt:w.start?w.start+SWIPE_WINDOW_MS:null};
}
function consumeSuper(u,targetId){
  const prev=(u.superLikes||{})[targetId];
  if(prev&&now()-prev<SWIPE_WINDOW_MS)return superState(u);
  if(prev)delete u.superLikes[targetId];
  const st=superState(u);
  if(st.remaining<=0)throw [429,'استخدمت Super Like اليوم. يتجدد بعد 24 ساعة.',{superLike:st}];
  if(!u.superWindow.start)u.superWindow.start=now();
  u.superWindow.count++;u.superLikes=u.superLikes||{};u.superLikes[targetId]=now();
  return superState(u);
}
const maskWords=(text,viewer,mine)=>{
  if(mine||!viewer||!(viewer.blockedWords||[]).length||!text)return {text:text||'',filtered:false};
  const low=String(text).toLowerCase();
  return viewer.blockedWords.some(w=>w&&low.includes(String(w).toLowerCase()))
    ? {text:'رسالة مخفية بفلتر كلماتك',filtered:true,original:text}:{text,filtered:false};
};
function validateProfile(b, partial) {
  const out = {};
  if (!partial || b.age !== undefined) {
    const age = parseInt(b.age, 10);
    if (!Number.isInteger(age) || age < 18 || age > 99) throw [400, 'يجب أن يكون العمر 18 عامًا أو أكثر.'];
    out.age = age;
  }
  if (!partial || b.gender !== undefined) {
    if (!GENDERS.includes(b.gender)) throw [400, 'اختر الجنس.'];
    out.gender = b.gender;
  }
  if (b.bio !== undefined) {
    const bad = filterText(b.bio); if (bad) throw [400, bad];
    out.bio = String(b.bio).trim().slice(0, 300);
  }
  if (b.tags !== undefined) {
    out.tags = cleanList(b.tags, 8, 24);
    for (const t of out.tags) { const bad = filterText(t); if (bad) throw [400, bad]; }
  }
  if (b.interests !== undefined) {
    out.interests = cleanList(b.interests, 12, 24);
    for (const i of out.interests) { const bad = filterText(i); if (bad) throw [400, bad]; }
  }
  if (b.seeking !== undefined)
    out.seeking = GENDERS.includes(b.seeking) || b.seeking === 'any' ? b.seeking : 'any';
  if (b.intent !== undefined) out.intent = INTENTS.includes(b.intent) ? b.intent : 'any';
  if (b.city !== undefined) {
    const bad = filterText(b.city); if (bad) throw [400, bad];
    out.city = canonCity(b.city).slice(0, 40);
  }
  if (b.prompt !== undefined) {
    const bad = filterText(b.prompt); if (bad) throw [400, bad];
    out.prompt = String(b.prompt).trim().slice(0, 160);
  }
  if (b.photoBlur !== undefined) out.photoBlur = b.photoBlur === true;
  if (b.paused !== undefined) out.paused = b.paused === true;
  if (b.visible !== undefined) out.visible = b.visible !== false;
  // Explore 'Free Tonight': opt-in availability, auto-expires after 12h.
  if (b.freeTonight !== undefined) out.freeUntil = b.freeTonight === true ? now() + 12 * 3600e3 : 0;
  if (b.height !== undefined) { const h=parseInt(b.height,10); out.height=(h>=120&&h<=230)?h:null; }
  if (b.languages !== undefined){out.languages=cleanList(b.languages,6,24);
    for(const l of out.languages){const bad=filterText(l);if(bad)throw [400,bad];}}
  for (const k of ['education','job','exercise','smoking']) if (b[k]!==undefined) {
    const bad=filterText(b[k]); if(bad) throw [400,bad]; out[k]=String(b[k]).trim().slice(0,60); }
  if (b.openingQuestion !== undefined) { const bad=filterText(b.openingQuestion); if(bad) throw [400,bad];
    out.openingQuestion=String(b.openingQuestion).trim().slice(0,160); }
  if (b.introsEnabled !== undefined) out.introsEnabled=b.introsEnabled!==false;
  if (b.introsCompleteOnly !== undefined) out.introsCompleteOnly=b.introsCompleteOnly===true;
  if (b.storyAudience !== undefined) out.storyAudience=['all','matches'].includes(b.storyAudience)?b.storyAudience:'all';
  if (b.showActive !== undefined) out.showActive=b.showActive!==false;
  if (b.voiceIntro !== undefined) { if(b.voiceIntro&&!validMedia('voice',b.voiceIntro)) throw [400,'تسجيل صوتي غير صالح أو كبير.']; out.voiceIntro=b.voiceIntro||null; }
  if (b.photos !== undefined) {
    if(!Array.isArray(b.photos)||b.photos.length>6||b.photos.some(x=>!validMedia('image',x))) throw [400,'صور غير صالحة أو أكثر من 6.'];
    out.photos=b.photos; out.photo=b.photos[0]||null;
  }
  if (b.photo !== undefined) {
    if (b.photo && !validMedia('image', b.photo)) throw [400, 'صورة غير صالحة أو كبيرة.'];
    out.photo = b.photo || null;
  }
  if (out.photos) out.photo=out.photos[0]||null;
  return out;
}
function compatibility(viewer,u){
  if(!viewer||viewer.id===u.id)return null;
  let score=20;const reasons=[];
  const mineCanon=new Set((viewer.interests||[]).map(canonInterest));
  const shared=(u.interests||[]).filter(i=>mineCanon.has(canonInterest(i)));
  if(shared.length){score+=Math.min(30,shared.length*10);reasons.push(shared.length+' اهتمامات مشتركة');}
  if(viewer.intent&&viewer.intent!=='any'&&viewer.intent===u.intent){score+=15;reasons.push('النية نفسها');}
  if(viewer.city&&u.city&&canonCity(viewer.city)===canonCity(u.city)){score+=10;reasons.push('المدينة نفسها');}
  if(completeProfile(u)){score+=10;reasons.push('ملف مكتمل');}
  const dq=dailyQuestion();
  if(viewer.dailyAnswer&&u.dailyAnswer&&viewer.dailyAnswer.key===dq.key&&u.dailyAnswer.key===dq.key){score+=5;reasons.push('أجبتما عن سؤال اليوم');}
  return {score:Math.min(99,score),reasons:reasons.map(r=>r.endsWith('اهتمامات مشتركة')?'shared_interests:'+shared.length:r==='النية نفسها'?'same_intent':r==='المدينة نفسها'?'same_city':r==='ملف مكتمل'?'complete_profile':r==='أجبتما عن سؤال اليوم'?'daily_question':r),sharedInterests:shared};
}
const pubProfile = (u, viewer) => {
  const photos=(Array.isArray(u.photos)&&u.photos.length?u.photos:(u.photo?[u.photo]:[]));
  const blurred = !!(u.photoBlur && photos.length && viewer && viewer.id !== u.id && !matched(viewer.id, u.id));
  const dq=dailyQuestion();
  return { id: u.id, alias: u.alias, age: u.age, gender: u.gender,
    bio: maskWords(u.bio||'',viewer,viewer&&viewer.id===u.id).text, tags: u.tags || [], interests: u.interests || [],
    intent: u.intent || 'any', city: u.city || '', prompt: maskWords(u.prompt||'',viewer,viewer&&viewer.id===u.id).text,
    openingQuestion:maskWords(u.openingQuestion||'',viewer,viewer&&viewer.id===u.id).text,height:u.height||null,languages:u.languages||[],
    education:u.education||'',job:u.job||'',exercise:u.exercise||'',smoking:u.smoking||'',
    voiceIntro:u.voiceIntro||null,
    dailyAnswer:(u.dailyAnswer&&u.dailyAnswer.key===dq.key)?maskWords(u.dailyAnswer.text,viewer,viewer&&viewer.id===u.id).text:'',
    activeRecently:u.showActive!==false&&!!(u.lastActiveAt&&now()-u.lastActiveAt<15*60000),
    compatibility:compatibility(viewer,u),
    superLikedMe:!!(viewer&&((u.superLikes||{})[viewer.id])&&now()-(u.superLikes[viewer.id])<SWIPE_WINDOW_MS),
    photo: blurred ? null : (photos[0] || null), photos: blurred?[]:photos, photoBlurred: blurred, plus: isPlus(u),
    freeTonight: !!(u.freeUntil && u.freeUntil > now()),
    visible: u.visible !== false, paused: !!u.paused, photoBlur: !!u.photoBlur,
    seeking: u.seeking || 'any', introsEnabled: u.introsEnabled !== false,
    introsCompleteOnly: !!u.introsCompleteOnly, storyAudience: u.storyAudience || 'all',
    showActive: u.showActive !== false };
};
const selfView = u => ({ ...pubProfile(u, u), seeking: u.seeking || 'any',
  photoBlur: !!u.photoBlur, paused: !!u.paused, freeTonight: !!(u.freeUntil && u.freeUntil > now()),
  notifPrefs: u.notifPrefs || {}, blockedWords:u.blockedWords||[], showActive:u.showActive!==false,introsEnabled:u.introsEnabled!==false,introsCompleteOnly:!!u.introsCompleteOnly,storyAudience:u.storyAudience||'all', dailyAnswer:u.dailyAnswer||null, superLike:superState(u),
  tier: isPlus(u) ? 'plus' : 'free', tierUntil: u.tierUntil || 0 });

function deleteUser(u) {
  db.stories = db.stories.filter(s => s.authorId !== u.id);
  Object.keys(db.threads).forEach(k => { if (db.threads[k].members.includes(u.id)) delete db.threads[k]; });
  db.stories.forEach(s => { s.views = s.views.filter(x => x !== u.id);
    s.reactions = s.reactions.filter(r => r.by !== u.id); });
    db.intros = db.intros.filter(x => x.from !== u.id && x.to !== u.id);
  Object.values(db.users).forEach(x => { x.blocked = x.blocked.filter(y => y !== u.id);
    x.likes = (x.likes || []).filter(y => y !== u.id); x.passes = (x.passes || []).filter(y => y !== u.id);
    x.unmatched = (x.unmatched || []).filter(y => y !== u.id);
    x.reportedTargets = (x.reportedTargets || []).filter(y => y !== u.id);
    if(x.superLikes)delete x.superLikes[u.id]; if(x.lastPass===u.id)x.lastPass=null; });
  Object.keys(db.notifs).forEach(k => { db.notifs[k] = db.notifs[k].filter(n => n.fromId !== u.id); });
    db.tombstones.push({ aliasHash: tokenHash(aliasKey(u.alias)), at: now() });
  db.tombstones = db.tombstones.filter(t => now() - t.at < 30 * 864e5);
  delete db.notifs[u.id]; delete db.users[u.id]; save();
}
const msgPreview = (m, u) => {
  if (!m || m.deletedEveryone || (m.deletedFor || []).includes(u.id)) return 'رسالة محذوفة';
  if (m.kind === 'sticker') { const st = stickerById(m.stickerId); return 'ملصق ' + (st ? st.emoji : '🧸'); }
  if (m.kind === 'location') { const lb = m.location && m.location.label ? maskWords(m.location.label, u, m.from === u.id).text : ''; return '📍 موقع' + (lb ? ': ' + lb : ''); }
  if (m.kind === 'image') return '📷 صورة';
  if (m.kind === 'gif') return 'GIF';
  if (m.kind === 'video') return '🎬 فيديو';
  if (m.kind === 'voice') return '🎙 صوت';
  if (m.kind === 'file') return '📎 ملف' + (m.fileName ? ': ' + maskWords(m.fileName, u, m.from === u.id).text : '');
  return maskWords(m.text || '', u, m.from === u.id).text.slice(0, 120);
};
function threadView(t, u) {
  const other = db.users[t.members.find(m => m !== u.id)] || {};
  t.reads=t.reads||{};t.typing=t.typing||{};
  const byId = {}; for (const m of t.messages) byId[m.id] = m;
  return { id: t.id, other: other.id ? pubProfile(other, u) : null,
    otherReadAt:t.reads[other.id]||0,myReadAt:t.reads[u.id]||0,
    otherTyping:!!(t.typing[other.id]&&now()-t.typing[other.id]<8000),
    messages: t.messages.filter(m => !(m.deletedFor || []).includes(u.id)).slice(-200).map(m => {
      const mine = m.from === u.id;
      const read = mine ? !!(t.reads[other.id] && t.reads[other.id] >= m.at) : undefined;
      if (m.deletedEveryone) return { id: m.id, from: m.from, kind: 'deleted', text: '', media: null,
        stickerId: null, location: null, fileName: null, fileSize: null,
        at: m.at, mine, read, deletedEveryone: true,
        reactions: [], replyTo: null };
      const masked = maskWords(m.text, u, mine);
      const src = m.replyToId ? byId[m.replyToId] : null;
      return { ...m, text: masked.text, filtered: masked.filtered,
        original: masked.filtered ? masked.original : undefined, mine, read,
        deletedFor: undefined, deletedEveryone: false,
        location: m.location ? { ...m.location,
          label: maskWords(m.location.label || '', u, mine).text } : null,
        reactions: (m.reactions || []).map(r => ({ by: r.by, r: r.r, mine: r.by === u.id })),
        replyTo: m.replyToId ? { id: m.replyToId, from: src ? src.from : null,
          mine: !!(src && src.from === u.id), preview: msgPreview(src, u) } : null };
    }) };
}
// Shared guard for chat mutations (send/react/delete): matched, not blocked.
function chatThread(b, u) {
  const t = db.threads[b.threadId];
  if (!t || !t.members.includes(u.id)) throw [404, 'غير موجود.'];
  const otherId = t.members.find(m => m !== u.id);
  if (!matched(u.id, otherId) || db.users[otherId]?.suspended) throw [403, 'المحادثة غير متاحة.'];
  if (blockedEither(u.id, otherId)) throw [403, 'لا يمكنك مراسلة هذا المستخدم.'];
  return { t, otherId };
}
function ensureThread(a, b) {
  let t = Object.values(db.threads).find(x => x.members.includes(a) && x.members.includes(b));
  if (!t) { t = { id: id(), members: [a, b], messages: [], at: now() }; db.threads[t.id] = t; }
  // Seed any pre-match intro message(s) as the first chat message(s), once.
  for (const x of db.intros) {
    if (!x.seeded && ((x.from === a && x.to === b) || (x.from === b && x.to === a))) {
      t.messages.push({ id: x.id, from: x.from, kind: x.kind === 'gif' ? 'gif' : 'text', text: x.text, media: x.media || null, gifUrl: x.gifUrl || null, at: x.at, intro: true });
      x.seeded = true;
    }
  }
  t.messages.sort((m, n) => m.at - n.at);
  return t;
}
const matched = (a, b) => { const A = db.users[a], B = db.users[b];
  return !!(A && B && A.likes.includes(b) && B.likes.includes(a)); };

// --- Swipe quota: fixed 24h window from the first swipe after a reset. ---
function swipeState(u) {
  if (!u.swipeWindow || typeof u.swipeWindow.start !== 'number')
    u.swipeWindow = { start: 0, count: 0, renewedNotified: true, targets: [] };
  const w = u.swipeWindow;
  if (!Array.isArray(w.targets)) w.targets = [];
  if (w.start && now() - w.start >= SWIPE_WINDOW_MS) {
    const hadUsed = w.count > 0;
    w.start = 0; w.count = 0; w.targets = [];
    if (hadUsed && !w.renewedNotified) {
      notify(u.id, 'تجددت سوايباتك ❤ لديك ' + SWIPE_LIMIT + ' سوايب جديدة في HiddenCrush.', 'swipes_renewed');
      w.renewedNotified = true; save();
    }
  }
  return { limit: SWIPE_LIMIT, used: w.count,
    remaining: Math.max(0, SWIPE_LIMIT - w.count),
    resetsAt: w.start ? w.start + SWIPE_WINDOW_MS : null };
}
// Consume one swipe or throw 429 with the quota state attached.
function consumeSwipe(u, targetId) {
  const st = swipeState(u);
  // One charge per profile per window: re-deciding the same card is free.
  if (targetId && u.swipeWindow.targets.includes(targetId)) return st;
  if (st.remaining <= 0)
    throw [429, 'انتهت سوايباتك اليوم (' + SWIPE_LIMIT + '). تتجدد بعد 24 ساعة من بدايتها.', { swipe: st }];
  const w = u.swipeWindow;
  if (!w.start) { w.start = now(); w.renewedNotified = false; }
  w.count++;
  if (targetId) w.targets.push(targetId);
  if (w.count >= SWIPE_LIMIT)
    notify(u.id, 'استخدمت سوايباتك الـ' + SWIPE_LIMIT + ' ❤ تتجدد بعد 24 ساعة من بدايتها، وسنعلمك عند التجدد 🔔', 'swipes_exhausted');
  return swipeState(u);
}

// --- Explore (Tinder-style tiles): curated decks by intent / availability /
// shared interests. Tile ids are a whitelist; counts use the same eligible
// pool as Discover so a tile never promises profiles Discover would hide.
const completeProfile = x => !!((x.bio||'').trim() && x.photo && !x.photoBlur && (x.prompt||'').trim());
function discoverPool(u) {
  return Object.values(db.users).filter(x => x.id !== u.id && x.age >= 18 && !x.paused && x.visible !== false && !x.suspended &&
    (!x.seeking || x.seeking === 'any' || x.seeking === u.gender) &&
    !u.blocked.includes(x.id) && !x.blocked.includes(u.id) &&
    !u.likes.includes(x.id) && !u.passes.includes(x.id) && !(u.unmatched||[]).includes(x.id) && !(x.unmatched||[]).includes(u.id) && !(u.reportedTargets || []).includes(x.id) &&
    (!u.seeking || u.seeking === 'any' || x.gender === u.seeking));
}
function exploreFilter(u, tile) {
  if (tile === 'serious') return x => x.intent === 'serious' && completeProfile(x);
  if (tile === 'friendship') return x => x.intent === 'friendship';
  if (tile === 'chat') return x => x.intent === 'chat';
  if (tile === 'free_tonight') return x => !!(x.freeUntil && x.freeUntil > now());
  if (tile === 'same_city') return x => !!(u.city && x.city &&
    canonCity(x.city)===canonCity(u.city));
  if (tile === 'new_here') return x => now() - (x.createdAt || 0) < 7 * 864e5;
  if (tile === 'with_photo') return x => !!(x.photo && !x.photoBlur);
  if (tile === 'shared') { const mine = new Set((u.interests || []).map(canonInterest));
    return x => (x.interests || []).some(i => mine.has(canonInterest(i))); }
  if (tile === 'complete') return x => completeProfile(x);
  if (tile === 'blind') return () => true;
  if (tile === 'same_answer') { const dq = todayPrompt();
    return x => !!(u.promptAnswer && u.promptAnswer.key === dq.key && x.promptAnswer &&
      x.promptAnswer.key === dq.key && x.promptAnswer.choice === u.promptAnswer.choice); }
  if (typeof tile === 'string' && tile.startsWith('interest:')) {
    const i = tile.slice(9);
    if (i && i.length <= 24 && !filterText(i))
      return x => (x.interests || []).some(v => canonInterest(v) === canonInterest(i));
  }
  return null;
}
const EXPLORE_TILES = [
  ['serious','intent'], ['friendship','intent'], ['chat','intent'],
  ['free_tonight','now'], ['same_city','now'], ['new_here','now'], ['with_photo','now'],
  ['complete','now'], ['shared','interest'],
];
const todayPrompt = () => { const d = new Date(); const days = Math.floor(
  Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 864e5);
  return { key: d.toISOString().slice(0, 10), index: ((days % 7) + 7) % 7 }; };
const adminOk=(b,req)=>{const t=String((req&&req.headers['x-admin-token'])||'');
  const want=process.env.ADMIN_TOKEN||'';
  return want.length>=24&&t.length===want.length&&crypto.timingSafeEqual(Buffer.from(t),Buffer.from(want));};
const routes = {
  'GET /health': () => ({ ok: true, service: 'hiddencrush', version: VERSION, billingEnabled: BILLING_ENABLED, adultOnly: true, fcmConfigured: FCM.configured, fcmProjectId: FCM.projectId || null,
    persistence: d1.configured ? 'cloudflare-d1' : process.env.HIDDENCRUSH_PERSISTENT === '1' ? 'persistent' : 'ephemeral-free-tier',
    moderationQueue: true, moderationWebhook: /^https:\/\//.test(process.env.MODERATION_WEBHOOK_URL || ''),
    translation: 'simplytranslate+mymemory-free', d1Error: d1.lastError }),
  'GET /plans': () => PLANS,

  'POST /auth/register': (b) => {
    if (b.adult !== true) throw [400, 'يجب تأكيد أن عمرك 18 عامًا أو أكثر.'];
    const prof = validateProfile(b, false);
    let alias = normAlias(b.alias).slice(0, 24);
    if (alias) {
      const bad = filterText(alias); if (bad) throw [400, bad];
      if (/^hiddencrush\s*#/i.test(alias)) throw [400, 'اختر اسمًا آخر.'];
      if (Object.values(db.users).some(x => aliasKey(x.alias) === aliasKey(alias)) ||
          db.tombstones.some(t => t.aliasHash === tokenHash(aliasKey(alias)) && now() - t.at < 30 * 864e5))
        throw [409, 'هذا الاسم مستخدم. اختر اسمًا آخر.'];
    } else {
      do { alias = 'HiddenCrush #' + (1000 + Math.floor(Math.random() * 90000)); }
      while (Object.values(db.users).some(x => x.alias === alias));
    }
    const recovery = crypto.randomBytes(9).toString('hex').toUpperCase();
    const salt = crypto.randomBytes(8).toString('hex');
    const u = { id: id(), alias, salt, recoveryHash: hash(recovery, salt),
      ...prof, bio: prof.bio || '', tags: prof.tags || [], interests: prof.interests || [],
      seeking: prof.seeking || 'any', photo: prof.photo || null,
      intent: prof.intent || 'any', city: prof.city || '', prompt: prof.prompt || '',
      photoBlur: !!prof.photoBlur, paused: false, freeUntil: prof.freeUntil || 0, notifPrefs: {},
      tier: 'free', tierUntil: 0, blocked: [], likes: [], passes: [], superLikes:{}, superWindow:{start:0,count:0}, blockedWords:[], showActive:true, lastActiveAt:now(), datePlans:[], photos:prof.photos||(prof.photo?[prof.photo]:[]), height:prof.height||null,languages:prof.languages||[],education:prof.education||'',job:prof.job||'',exercise:prof.exercise||'',smoking:prof.smoking||'',openingQuestion:prof.openingQuestion||'',voiceIntro:prof.voiceIntro||null,
      swipeWindow: { start: 0, count: 0, renewedNotified: true, targets: [] },
      fcmToken: null, createdAt: now() };
    const tok = issueToken(u);
    db.users[u.id] = u; save();
    return { user: selfView(u), token: tok, recoveryCode: recovery,
      note: 'احفظ رمز الاسترداد. لن يظهر مرة أخرى.' };
  },
  'POST /auth/login': (b) => {
    const u = findByRecovery(b.alias, b.recoveryCode);
    if (!u) throw [401, 'الاسم أو رمز الاسترداد غير صحيح.'];
    if (u.suspended) throw [403, 'هذا الحساب موقوف. تواصل مع الدعم.'];
    const tok = issueToken(u); save();
    return { user: selfView(u), token: tok };
  },
  'POST /auth/logout': (b, u) => { u.tokenHash = null; u.tokenExp = 0; save(); return { ok: true }; },
  'POST /fcm-token': (b, u) => {
    if (b.remove === true || b.token === null) { u.fcmToken = null; save(); return { ok: true, removed: true }; }
    if (typeof b.token !== 'string' || b.token.length < 20 || b.token.length > 4096 || /\s/.test(b.token))
      throw [400, 'رمز إشعارات غير صالح.'];
    u.fcmToken = b.token; save(); return { ok: true, configured: FCM.configured };
  },

  'GET /profile': (b, u) => ({ user: selfView(u), swipe: swipeState(u),
    viewedMeCount: Object.values(db.users).filter(x => (u.viewsFrom || []).includes(x.id)).length,
    canUndoPass: !!(u.lastPass && (u.passes || []).includes(u.lastPass)),
    plusInterest: !!u.plusInterest }),
  'POST /profile': (b, u) => { const keepFree = b.freeTonight === true && u.freeUntil && u.freeUntil > now()
      ? u.freeUntil : null;
    if (b.alias !== undefined && normAlias(b.alias) !== u.alias) {
      const alias = normAlias(b.alias).slice(0, 24);
      if (alias.length < 2) throw [400, 'اختر اسمًا مستعارًا أطول.'];
      const bad = filterText(alias); if (bad) throw [400, bad];
      if (/^hiddencrush\s*#/i.test(alias)) throw [400, 'اختر اسمًا آخر.'];
      if (Object.values(db.users).some(x => x.id !== u.id && aliasKey(x.alias) === aliasKey(alias)) ||
          db.tombstones.some(t => t.aliasHash === tokenHash(aliasKey(alias)) && now() - t.at < 30 * 864e5))
        throw [409, 'هذا الاسم مستخدم. اختر اسمًا آخر.'];
      u.alias = alias;
    }
    Object.assign(u, validateProfile(b, true));
    if (keepFree) u.freeUntil = keepFree; // unrelated saves don't extend availability
    save(); return { user: selfView(u) }; },

  'GET /explore': (b, u) => {
    const pool = discoverPool(u);
    const tiles = EXPLORE_TILES
      .filter(([id]) => id !== 'same_city' || u.city)
      .map(([id, group]) => ({ id, group, count: pool.filter(exploreFilter(u, id)).length }));
    // Personalized interest tiles: the viewer's interests first, then the rest.
    const seenCanon = new Set(); const ordered = [];
    for (const i of [...(u.interests || []), ...pool.flatMap(x => x.interests || [])]) {
      const c = canonInterest(i); if (seenCanon.has(c)) continue; seenCanon.add(c); ordered.push(i); }
    for (const i of ordered) {
      const count = pool.filter(exploreFilter(u, 'interest:' + i)).length;
      const mine = (u.interests || []).some(v => canonInterest(v) === canonInterest(i));
      if (count > 0 || mine)
        tiles.push({ id: 'interest:' + i, group: 'interest', interest: i, mine, count }); }
    tiles.push({ id: 'blind', group: 'experience', interest: null, mine: false, count: pool.length });
    tiles.push({ id: 'same_answer', group: 'experience', interest: null, mine: false,
      count: pool.filter(exploreFilter(u, 'same_answer')).length });
    const ranked=pool.map(x=>({x,c:compatibility(u,x)})).sort((a,b)=>b.c.score-a.c.score||b.x.createdAt-a.x.createdAt);
    const tp = todayPrompt(); const counts = [0, 0];
    for (const x of Object.values(db.users)) if (x.id !== u.id && x.promptAnswer && x.promptAnswer.key === tp.key &&
      x.visible !== false && !x.paused && !u.blocked.includes(x.id)) counts[x.promptAnswer.choice === 1 ? 1 : 0]++;
    return { tiles, swipe: swipeState(u), hasCity: !!String(u.city || '').trim(),
      dailyPrompt: { index: tp.index, counts,
        myChoice: (u.promptAnswer && u.promptAnswer.key === tp.key) ? u.promptAnswer.choice : null },
      dailyQuestion:{...dailyQuestion(),myAnswer:(u.dailyAnswer&&u.dailyAnswer.key===dailyQuestion().key)?u.dailyAnswer.text:''},
      topPick:ranked.length?pubProfile(ranked[0].x,u):null };
  },
  'GET /discover': (b, u) => {
    const minAge = Math.max(18, parseInt(b.minAge, 10) || 18);
    const maxAge = Math.min(99, parseInt(b.maxAge, 10) || 99);
    let list = discoverPool(u).filter(x => x.age >= minAge && x.age <= maxAge);
    if (b.explore) {
      const f = exploreFilter(u, b.explore);
      if (!f) throw [400, 'قسم استكشاف غير معروف.'];
      list = list.filter(f);
    }
    const gender = b.gender || (u.seeking !== 'any' ? u.seeking : '');
    if (gender && GENDERS.includes(gender)) list = list.filter(x => x.gender === gender);
    if (b.interest) list = list.filter(x => (x.interests || []).some(v => canonInterest(v) === canonInterest(b.interest)));
    if (b.tag) list = list.filter(x => (x.tags || []).includes(String(b.tag).replace(/^#/, '')));
    if (b.intent&&INTENTS.includes(b.intent)&&b.intent!=='any') list=list.filter(x=>x.intent===b.intent);
    if (b.city) list=list.filter(x=>canonCity(x.city)===canonCity(b.city));
    if (b.complete==='1') list=list.filter(completeProfile);
    if (b.withPhoto==='1') list=list.filter(x=>x.photo&&!x.photoBlur);
    list.sort((a, c) => compatibility(u,c).score-compatibility(u,a).score || c.createdAt - a.createdAt);
    const blind = b.explore === 'blind';
    return { profiles: list.slice(0, 20).map(x => { const p = pubProfile(x, u);
      // Blind deck is blind on the SERVER: no photo/voice bytes leave it.
      if (blind) { p.photo = null; p.photos = []; p.photoBlurred = true; p.voiceIntro = null; }
      return p; }), swipe: swipeState(u) };
  },
  'POST /like': (b, u) => {
    const other = getUser(b.userId);
    if (!other || other.id === u.id) throw [400, 'مستخدم غير صالح.'];
    if (blockedEither(u.id, other.id)) throw [403, 'غير متاح.'];
    if (other.paused || other.suspended || (other.passes || []).includes(u.id) || (u.unmatched||[]).includes(other.id) || (other.unmatched||[]).includes(u.id)) throw [403, 'غير متاح حاليًا.'];
    const isNew = !u.likes.includes(other.id);
    const wantsSuper=b.super===true;
    if(wantsSuper&&matched(u.id,other.id))throw [409,'أنتما متطابقان بالفعل.'];
    // Accepting an incoming like (like-back) is not a discover swipe: free.
    if(wantsSuper){const prev=(u.superLikes||{})[other.id];
      if((!prev||now()-prev>=SWIPE_WINDOW_MS)&&superState(u).remaining<=0)
        throw [429,'استخدمت Super Like اليوم. يتجدد بعد 24 ساعة.',{superLike:superState(u)}];}
    const swipe = isNew && !other.likes.includes(u.id) ? consumeSwipe(u, other.id) : swipeState(u);
    const superLike=wantsSuper?consumeSuper(u,other.id):superState(u);
    if (isNew) u.likes.push(other.id);
    u.passes = u.passes.filter(x => x !== other.id);
    let match = false, thread = null;
    if (matched(u.id, other.id)) {
      match = true; thread = ensureThread(u.id, other.id);
      if (isNew) {
        notify(other.id, 'تطابق جديد ❤ أنت و' + u.alias + ' أعجبتما ببعضكما. افتح المحادثة!', 'match', u.id);
        notify(u.id, 'تطابق جديد ❤ أنت و' + other.alias + ' أعجبتما ببعضكما. افتح المحادثة!', 'match', other.id);
      }
    } else if (isNew||wantsSuper) {
      if(wantsSuper)notify(other.id, u.alias + ' أرسل لك Super Like ⭐', 'super_like', u.id);
      else notify(other.id, 'أعجب بك ' + u.alias + ' ❤', 'like', u.id);
    }
    save();
    return { ok: true, match, threadId: thread ? thread.id : null, swipe, superLike, super:wantsSuper };
  },
  'POST /pass': (b, u) => {
    if (!getUser(b.userId) || b.userId === u.id) throw [400, 'مستخدم غير صالح.'];
    const isNew = !u.passes.includes(b.userId);
    const dismissing = b.dismiss === true &&
      (db.intros.some(x => x.from === b.userId && x.to === u.id) ||
       (db.users[b.userId].likes || []).includes(u.id));
    const wasMatched = matched(u.id, b.userId);
    const swipe = isNew && !dismissing ? consumeSwipe(u, b.userId) : swipeState(u);
    u.lastPass = b.userId;
    if (wasMatched) { // unmatch severs chat/intros; re-like starts fresh
      db.intros = db.intros.filter(x => !((x.from === u.id && x.to === b.userId) || (x.from === b.userId && x.to === u.id)));
      Object.keys(db.threads).forEach(k => { const t = db.threads[k];
        if (t.members.includes(u.id) && t.members.includes(b.userId)) delete db.threads[k]; });
    }
    if (isNew) u.passes.push(b.userId);
    u.likes = u.likes.filter(x => x !== b.userId); if(u.superLikes)delete u.superLikes[b.userId]; // pass un-likes
    // Passing dismisses a received intro from that person (see /matches).
    save(); return { ok: true, swipe };
  },
  'POST /undo-pass': (b, u) => {
    if (!u.lastPass || !u.passes.includes(u.lastPass)) throw [409, 'لا شيء للتراجع عنه.'];
    const lp = getUser(u.lastPass);
    if (blockedEither(u.id, u.lastPass) || !lp || lp.paused || lp.suspended || (u.unmatched||[]).includes(u.lastPass) ||
        (u.reportedTargets || []).includes(u.lastPass)) {
      u.lastPass = null; save(); throw [409, 'غير متاح.']; }
    const target = getUser(u.lastPass);
    u.passes = u.passes.filter(x => x !== u.lastPass); u.lastPass = null; save();
    return { ok: true, profile: target ? pubProfile(target, u) : null, swipe: swipeState(u) };
  },
  'GET /likes-you': (b, u) => ({ profiles: Object.values(db.users)
    .filter(x => (x.likes || []).includes(u.id) && !matched(u.id, x.id) &&
      !db.intros.some(i => i.from === x.id && i.to === u.id) &&
      !blockedEither(u.id, x.id) && !u.passes.includes(x.id) && !x.paused && !x.suspended)
    .sort((a,b)=>((((b.superLikes||{})[u.id]&&now()-b.superLikes[u.id]<SWIPE_WINDOW_MS)?1:0)-(((a.superLikes||{})[u.id]&&now()-a.superLikes[u.id]<SWIPE_WINDOW_MS)?1:0)))
    .slice(0, 50).map(x => ({...pubProfile(x, u),superLikedMe:!!((x.superLikes||{})[u.id]&&now()-x.superLikes[u.id]<SWIPE_WINDOW_MS)})) }),
  // One intro message before match: counts as a like; a second one is refused.
  'POST /intro': (b, u) => {
    const other = getUser(b.userId);
    if (!other || other.id === u.id) throw [400, 'مستخدم غير صالح.'];
    if (blockedEither(u.id, other.id)) throw [403, 'غير متاح.'];
    if (other.paused || other.suspended || (other.passes || []).includes(u.id) || (u.unmatched||[]).includes(other.id) || (other.unmatched||[]).includes(u.id)) throw [403, 'غير متاح حاليًا.'];
    if (matched(u.id, other.id)) throw [409, 'أنتما متطابقان بالفعل. افتح المحادثة.'];
    if (other.introsEnabled===false) throw [403,'هذا المستخدم لا يستقبل رسائل تعارف.'];
    if (other.introsCompleteOnly && !completeProfile(u)) throw [403,'هذا المستخدم يستقبل رسائل التعارف من الملفات المكتملة فقط. أكمل صورتك ونبذتك وسؤال المحادثة.'];
    const isGif = b.kind === 'gif';
    const gifUrl = isGif && validGifUrl(b.gifUrl) ? b.gifUrl : null;
    if (isGif && !gifUrl && !validMedia('gif', b.media)) throw [400, 'GIF غير صالح أو كبير.'];
    const text = String(b.text || '').trim();
    if (!text && !isGif) throw [400, 'اكتب الرسالة أولًا.'];
    const bad = filterText(text); if (bad) throw [400, bad];
    const badCtx=filterText(b.context||''); if(badCtx)throw [400,badCtx];
    if(b.storyId){const st=db.stories.find(x=>x.id===b.storyId);
      if(!st||st.authorId!==other.id||st.at<=now()-864e5||(st.audience==='matches'&&!matched(u.id,other.id)))
        throw [404,'القصة غير متاحة.'];}
    if (db.intros.some(x => x.from === u.id && x.to === other.id))
      throw [409, 'أرسلت رسالتك الوحيدة قبل التطابق بالفعل.'];
    const swipe = consumeSwipe(u, other.id); // 💬 intro counts as one swipe (free if already swiped on them)
    const intro = { id: id(), from: u.id, to: other.id, text: text.slice(0, 500), kind: isGif ? 'gif' : 'text', media: isGif && !gifUrl ? b.media : null, gifUrl, storyId: b.storyId || null, context:String(b.context||'').slice(0,160), at: now(), seeded: false };
    db.intros.push(intro);
    if (!u.likes.includes(other.id)) u.likes.push(other.id);
    u.passes = u.passes.filter(x => x !== other.id);
    let match = false, thread = null;
    if (matched(u.id, other.id)) {
      match = true; thread = ensureThread(u.id, other.id);
      notify(other.id, 'تطابق جديد ❤ أنت و' + u.alias + ' أعجبتما ببعضكما. افتح المحادثة!', 'match', u.id);
      notify(u.id, 'تطابق جديد ❤ أنت و' + other.alias + ' أعجبتما ببعضكما. افتح المحادثة!', 'match', other.id);
    } else notify(other.id, 'رسالة تعارف من ' + u.alias + ' 💬', 'intro', u.id);
    save();
    return { ok: true, intro: true, match, threadId: thread ? thread.id : null, swipe };
  },
  'POST /intro/reply': (b, u) => {
    const intro = db.intros.find(x => x.id === b.introId && x.to === u.id);
    if (!intro || !db.users[intro.from]) throw [404, 'غير موجود.'];
    if (matched(u.id, intro.from)) throw [409, 'أنتما متطابقان بالفعل. افتح المحادثة.'];
    if (blockedEither(u.id, intro.from)||db.users[intro.from]?.suspended) throw [403, 'غير متاح.'];
    const text = String(b.text || '').trim();
    if (!text) throw [400, 'اكتب الرسالة أولًا.'];
    const bad = filterText(text); if (bad) throw [400, bad];
    const swipe = swipeState(u); // accepting an intro is not a discover swipe
    if (!u.likes.includes(intro.from)) u.likes.push(intro.from);
    u.passes = u.passes.filter(x => x !== intro.from);
    const thread = ensureThread(u.id, intro.from);
    thread.messages.push({ id: id(), from: u.id, kind: 'text', text: text.slice(0, 1000), media: null, at: now() });
    notify(intro.from, 'تطابق جديد ❤ ردّ عليك ' + u.alias + '. افتح المحادثة!', 'match', u.id);
    notify(u.id, 'تطابق جديد ❤ أنت و' + db.users[intro.from].alias + ' أعجبتما ببعضكما. افتح المحادثة!', 'match', intro.from);
    save();
    return { ok: true, match: true, threadId: thread.id, swipe };
  },
  'GET /matches': (b, u) => ({ matches: Object.values(db.users)
    .filter(x => matched(u.id, x.id) && !x.suspended && !blockedEither(u.id, x.id))
    .map(x => {const t=ensureThread(u.id,x.id);const vis=t.messages.filter(m=>!(m.deletedFor||[]).includes(u.id));const last=vis[vis.length-1];return { profile: pubProfile(x, u), threadId:t.id,lastMessage:last?{text:msgPreview(last,u),at:last.at,mine:last.from===u.id}:null,unread:vis.filter(m=>!m.deletedEveryone&&m.from!==u.id&&m.at>((t.reads||{})[u.id]||0)).length };}),
    intros: db.intros.filter(x => x.to === u.id && db.users[x.from] &&
      !matched(u.id, x.from) && !blockedEither(u.id, x.from) && !u.passes.includes(x.from) && !db.users[x.from].suspended)
      .map(x => {const m=maskWords(x.text,u,false);return { id: x.id, profile: pubProfile(db.users[x.from], u), text:m.text,kind:x.kind||'text',media:x.media||null,gifUrl:x.gifUrl||null,storyId:x.storyId||null,filtered:m.filtered,original:m.filtered?m.original:undefined,context:x.context||'', at: x.at };}) }),

  'GET /threads': (b, u) => ({ threads: Object.values(db.threads)
    .filter(t => t.members.includes(u.id) && matched(t.members[0], t.members[1]) && !db.users[t.members.find(m=>m!==u.id)]?.suspended &&
      !blockedEither(t.members[0], t.members[1]))
    .map(t => threadView(t, u)) }),
  'GET /stickers': () => ({ stickers: STICKERS, reactions: REACTIONS }),
  'POST /threads/message': (b, u) => {
    const { t, otherId } = chatThread(b, u);
    const kind = b.kind && b.kind !== 'text' ? b.kind : 'text';
    if (!['text','voice','image','gif','video','file','sticker','location'].includes(kind))
      throw [400, 'نوع رسالة غير صالح.'];
    const gifUrl = kind === 'gif' && validGifUrl(b.gifUrl) ? b.gifUrl : null;
    if (kind === 'gif' && b.gifUrl && !gifUrl) throw [400, 'GIF غير صالح.'];
    if (MEDIA[kind] && !gifUrl && !validMedia(kind, b.media)) throw [400, 'وسائط غير صالحة أو كبيرة جدًا.'];
    if (kind === 'text' && !String(b.text || '').trim()) throw [400, 'اكتب الرسالة أولًا.'];
    const bad = filterText(b.text); if (bad) throw [400, bad];
    let stickerId = null, location = null, fileName = null, fileSize = null;
    if (kind === 'file') {
      fileName = cleanFileName(b.fileName, b.media);
      if (!fileName) throw [400, 'ملف غير صالح. الأنواع المسموحة: PDF وWord وExcel وPowerPoint وTXT وCSV وRTF وZIP.'];
      const badName = filterText(fileName); if (badName) throw [400, badName];
      fileSize = Math.floor((b.media.length - b.media.indexOf(',') - 1) * 3 / 4);
    }
    if (kind === 'sticker') {
      if (!stickerById(b.stickerId)) throw [400, 'ملصق غير صالح.'];
      stickerId = b.stickerId;
    }
    if (kind === 'location') {
      if (!validLocation(b.location)) throw [400, 'موقع غير صالح.'];
      const label = String(b.location.label || '').trim().slice(0, 80);
      const badLabel = filterText(label); if (badLabel) throw [400, badLabel];
      const precision = b.location.precision === 'precise' ? 'precise' : 'approximate';
      location = precision === 'precise'
        ? { lat: round5(b.location.lat), lng: round5(b.location.lng), label, precision }
        : { lat: snapApprox(b.location.lat), lng: snapApprox(b.location.lng), label, precision };
    }
    let replyToId = null;
    if (b.replyToId !== undefined && b.replyToId !== null && b.replyToId !== '') {
      const src = validId(b.replyToId) ? t.messages.find(m => m.id === b.replyToId) : null;
      if (!src || src.deletedEveryone || (src.deletedFor || []).includes(u.id))
        throw [400, 'الرسالة المردود عليها غير متاحة.'];
      replyToId = src.id;
    }
    const msg = { id: id(), from: u.id, kind,
      text: String(b.text || '').slice(0, 1000),
      media: MEDIA[kind] && !gifUrl ? b.media : null, gifUrl, stickerId, location, fileName, fileSize, replyToId,
      reactions: [], deletedFor: [], at: now() };
    t.messages.push(msg); if (msg.media || msg.gifUrl) moderationHook('media_message', { messageId: msg.id, from: u.id, kind, mediaHash: mediaHash(msg.media), gifUrl: msg.gifUrl || null });
    if (t.messages.length > 1000) t.messages = t.messages.slice(-1000);
    const what = kind === 'sticker' ? 'ملصق جديد من ' : kind === 'location' ? 'موقع جديد من '
      : kind === 'file' ? 'ملف جديد من '
      : kind === 'text' ? 'رسالة جديدة من ' : 'وسائط جديدة من ';
    notify(otherId, what + u.alias + ' 💬', 'message', u.id);
    save(); return { thread: threadView(t, u), messageId: msg.id };
  },
  // One reaction per user per message; same reaction again toggles it off.
  'POST /threads/react': (b, u) => {
    const { t } = chatThread(b, u);
    const m = t.messages.find(x => x.id === b.messageId);
    if (!m) throw [404, 'غير موجود.'];
    if (m.deletedEveryone || (m.deletedFor || []).includes(u.id))
      throw [400, 'لا يمكن التفاعل مع رسالة محذوفة.'];
    if (!REACTIONS.includes(b.reaction)) throw [400, 'تفاعل غير صالح.'];
    m.reactions = m.reactions || [];
    const prev = m.reactions.find(r => r.by === u.id);
    m.reactions = m.reactions.filter(r => r.by !== u.id);
    let reacted = null;
    if (!prev || prev.r !== b.reaction) {
      m.reactions.push({ by: u.id, r: b.reaction }); reacted = b.reaction;
      if (m.from !== u.id)
        notify(m.from, 'تفاعل ' + u.alias + ' مع رسالتك ' + b.reaction, 'reaction', u.id);
    }
    save(); return { ok: true, reacted, thread: threadView(t, u) };
  },
  // Delete for me (hide mine) or for everyone (own messages only, tombstone).
  'POST /threads/delete-message': (b, u) => {
    const { t } = chatThread(b, u);
    if (!['me','everyone'].includes(b.scope)) throw [400, 'نطاق حذف غير صالح.'];
    const m = t.messages.find(x => x.id === b.messageId);
    if (!m) throw [404, 'غير موجود.'];
    if (b.scope === 'everyone') {
      if (m.from !== u.id) throw [403, 'يمكنك حذف رسائلك أنت فقط للجميع.'];
      m.deletedEveryone = true; m.text = ''; m.media = null; m.gifUrl = null;
      m.stickerId = null; m.location = null; m.fileName = null; m.fileSize = null; m.reactions = [];
    } else {
      m.deletedFor = m.deletedFor || [];
      if (!m.deletedFor.includes(u.id)) m.deletedFor.push(u.id);
    }
    save(); return { ok: true, thread: threadView(t, u) };
  },

  'POST /daily-question': (b,u) => { const text=String(b.text||'').trim(); if(!text)throw [400,'اكتب إجابتك أولًا.'];
    const bad=filterText(text); if(bad)throw [400,bad];
    u.dailyAnswer={key:dailyQuestion().key,text:text.slice(0,160),at:now()};save();
    return {ok:true,dailyQuestion:{...dailyQuestion(),myAnswer:u.dailyAnswer.text}}; },
  'POST /threads/read': (b,u) => { const t=db.threads[b.threadId];
    if(!t||!t.members.includes(u.id))throw [404,'غير موجود.']; t.reads=t.reads||{};t.reads[u.id]=now();save();return {ok:true,readAt:t.reads[u.id]}; },
  'POST /threads/typing': (b,u) => { const t=db.threads[b.threadId];
    if(!t||!t.members.includes(u.id))throw [404,'غير موجود.']; t.typing=t.typing||{};t.typing[u.id]=b.typing===false?0:now();save();return {ok:true}; },
  'POST /threads/icebreaker': (b,u) => { const t=db.threads[b.threadId];
    if(!t||!t.members.includes(u.id))throw [404,'غير موجود.'];
    const otherId=t.members.find(m=>m!==u.id);
    if(!matched(u.id,otherId)||blockedEither(u.id,otherId)||db.users[otherId]?.suspended)throw [403,'غير متاح.'];
    const q=ICEBREAKERS[Math.floor(Math.random()*ICEBREAKERS.length)];
    t.messages.push({id:id(),from:u.id,kind:'text',text:'🎲 '+q,media:null,at:now(),icebreaker:true});
    notify(otherId,'سؤال جديد من '+u.alias+' 🎲','message',u.id);save();return {thread:threadView(t,u),question:q}; },
  'POST /threads/unmatch': (b,u) => { const t=db.threads[b.threadId];
    if(!t||!t.members.includes(u.id))throw [404,'غير موجود.'];
    const otherId=t.members.find(m=>m!==u.id);
    u.likes=u.likes.filter(x=>x!==otherId); if(db.users[otherId])db.users[otherId].likes=(db.users[otherId].likes||[]).filter(x=>x!==u.id);
    if(u.superLikes)delete u.superLikes[otherId]; if(db.users[otherId]&&db.users[otherId].superLikes)delete db.users[otherId].superLikes[u.id];
    db.intros=db.intros.filter(x=>!((x.from===u.id&&x.to===otherId)||(x.from===otherId&&x.to===u.id)));
if(!u.passes.includes(otherId))u.passes.push(otherId);
    const other=db.users[otherId];
    if(other&&!other.passes.includes(u.id))other.passes.push(u.id);
    u.unmatched=u.unmatched||[];if(!u.unmatched.includes(otherId))u.unmatched.push(otherId);
    if(other){other.unmatched=other.unmatched||[];if(!other.unmatched.includes(u.id))other.unmatched.push(u.id);}
    if(db.notifs[u.id])db.notifs[u.id]=db.notifs[u.id].filter(n=>n.fromId!==otherId);
    delete db.threads[t.id];save();return {ok:true}; },
  'POST /safety/date-plan': (b,u) => { const plan={id:id(),withAlias:String(b.withAlias||'').slice(0,40),
      when:String(b.when||'').slice(0,40),place:String(b.place||'').slice(0,80),note:String(b.note||'').slice(0,160),at:now(),checkedIn:false};
    for(const v of [plan.withAlias,plan.when,plan.place,plan.note]){const bad=filterText(v);if(bad)throw [400,bad];}
    if(!plan.when||!plan.place)throw [400,'أضف الوقت والمكان العام.'];
    u.datePlans=u.datePlans||[];u.datePlans.unshift(plan);u.datePlans=u.datePlans.slice(0,20);save();
    return {ok:true,plan,shareText:'خطة لقائي: مع '+plan.withAlias+'، '+plan.when+'، في '+plan.place+(plan.note?'. '+plan.note:'')+'. سأتواصل معك بعد اللقاء.'}; },
  'POST /safety/date-plan/checkin': (b,u) => { const plan=(u.datePlans||[]).find(x=>x.id===b.planId);
    if(!plan)throw [404,'غير موجود.']; plan.checkedIn=true;plan.checkedInAt=now();save();return {ok:true,plan}; },
  'GET /safety': (b,u) => ({datePlans:u.datePlans||[],blockedWords:u.blockedWords||[],
    tips:['قابل في مكان عام أول مرة','أخبر صديقًا بخطتك وشاركها معه','لا تشارك عنوانك أو بياناتك المالية','يمكنك الحظر والإبلاغ في أي وقت مجانًا']}),
  'POST /settings/word-filter': (b,u) => { u.blockedWords=cleanList(b.words,30,30);save();return {ok:true,blockedWords:u.blockedWords}; },
  'GET /stories': (b, u) => {
    const before = db.stories.length;
    db.stories = db.stories.filter(x => x.at > now() - 864e5);
    if (db.stories.length !== before) save();
    return { stories: db.stories
      .filter(s => (s.audience!=='matches'||s.authorId===u.id||matched(u.id,s.authorId)) && !(db.users[s.authorId]||{}).suspended && !u.blocked.includes(s.authorId) && !(db.users[s.authorId] || { blocked: [] }).blocked.includes(u.id)
        && (s.authorId===u.id||!(db.users[s.authorId] || {}).paused) && !(u.reportedTargets || []).includes(s.id)
        && !(u.reportedTargets || []).includes(s.authorId))
      .slice(0, 100).map(s => { const m = maskWords(s.text,u,s.authorId===u.id);
        return { id: s.id, authorId: s.authorId, alias: s.alias, text: m.text,
        author: db.users[s.authorId] ? pubProfile(db.users[s.authorId], u) : null,
        image: s.image, views: s.views.length, textMasked: m.filtered,
        originalText: m.filtered ? s.text : null,
        reactions: s.reactions.map(r => ({ r: r.r, by: r.by })),
        mine: s.authorId === u.id, audience:s.audience||'all',
        at: s.at, expiresAt: s.expiresAt || (s.at + 864e5) }; }) };
  },
  'POST /stories': (b, u) => {
    if (db.stories.filter(x => x.authorId === u.id && x.at > now() - 864e5).length >= 5)
      throw [429, 'لديك 5 قصص نشطة. احذف واحدة أولًا.'];
    const bad = filterText(b.text); if (bad) throw [400, bad];
    if (b.image && !validMedia('image', b.image)) throw [400, 'صورة غير صالحة أو كبيرة.'];
    if (!String(b.text || '').trim() && !b.image) throw [400, 'أضف نصًا أو صورة.'];
    const s = { id: id(), authorId: u.id, alias: u.alias,
      text: String(b.text || '').slice(0, 300), image: b.image || null,
      views: [], reactions: [], audience:['all','matches'].includes(b.audience)?b.audience:(u.storyAudience||'all'), at: now(), expiresAt: now() + 864e5 };
    db.stories.unshift(s); save(); moderationHook('story_created', { storyId: s.id, authorId: u.id, hasImage: !!s.image, imageHash: mediaHash(s.image) });
    return { story: { id: s.id, authorId: u.id, alias: s.alias, text: s.text, image: s.image,
      views: 0, reactions: [], mine: true, at: s.at, expiresAt: s.expiresAt } };
  },
  'POST /stories/view': (b, u) => {
    const s = db.stories.find(x => x.id === b.storyId); if (!s) throw [404, 'غير موجود.'];
    if (s.at <= now() - 864e5) throw [400, 'انتهت القصة.'];
    const author=db.users[s.authorId]; if(!author||author.suspended||author.paused&&s.authorId!==u.id||blockedEither(u.id, s.authorId)||(s.audience==='matches'&&s.authorId!==u.id&&!matched(u.id,s.authorId))) throw [403, 'غير متاح.'];
    if (s.authorId!==u.id&&!s.views.includes(u.id)) s.views.push(u.id);
    save(); return { views: s.views.length };
  },
  'POST /stories/react': (b, u) => {
    const s = db.stories.find(x => x.id === b.storyId); if (!s) throw [404, 'غير موجود.'];
    if (s.at <= now() - 864e5) throw [400, 'انتهت القصة.'];
    const author=db.users[s.authorId]; if(!author||author.suspended||author.paused&&s.authorId!==u.id||blockedEither(u.id, s.authorId)||(s.audience==='matches'&&s.authorId!==u.id&&!matched(u.id,s.authorId))) throw [403, 'غير متاح.'];
    if (!['❤️','😂','😮','👏'].includes(b.reaction)) throw [400, 'تفاعل غير صالح.'];
    const prev = s.reactions.find(r => r.by === u.id);
    s.reactions = s.reactions.filter(r => r.by !== u.id);
    s.reactions.push({ by: u.id, r: b.reaction });
    if (s.authorId !== u.id && (!prev || prev.r !== b.reaction))
      notify(s.authorId, 'تفاعل ' + u.alias + ' مع قصتك ❤', 'story_reaction', u.id);
    save(); return { ok: true };
  },
  'POST /stories/delete': (b, u) => {
    db.stories = db.stories.filter(s => !(s.id === b.storyId && s.authorId === u.id));
    save(); return { ok: true };
  },

  'POST /report': (b, u) => {
    if (!['story','message','user','thread'].includes(b.kind)) throw [400, 'إبلاغ غير صالح.'];
    if (!validId(b.targetId)) throw [404, 'غير موجود.'];
    const story = b.kind === 'story' ? db.stories.find(x => x.id === b.targetId) : null;
    const thread = b.kind === 'thread' ? db.threads[b.targetId] : null;
    const msgThread = b.kind === 'message'
      ? Object.values(db.threads).find(t => t.messages.some(m => m.id === b.targetId)) : null;
    const visible = b.kind === 'story' ? !!(story && !blockedEither(u.id, story.authorId))
      : b.kind === 'user' ? !!getUser(b.targetId)
      : b.kind === 'thread' ? !!(thread && thread.members.includes(u.id))
      : !!(msgThread && msgThread.members.includes(u.id));
    if (!visible) throw [404, 'غير موجود.'];
    if (b.kind === 'user' && b.targetId === u.id) throw [400, 'لا يمكنك الإبلاغ عن نفسك.'];
    u.reportedTargets = u.reportedTargets || [];
    if (!u.reportedTargets.includes(b.targetId)) u.reportedTargets.push(b.targetId);
    if (!db.reports.some(r => r.by === u.id && r.targetId === b.targetId)){
      const snap=b.kind==='story'&&story?{alias:story.alias,text:story.text,authorId:story.authorId,hasImage:!!story.image,imageHash:mediaHash(story.image)}
        :b.kind==='user'?{alias:(getUser(b.targetId)||{}).alias}
        :b.kind==='message'?(()=>{const mm=msgThread.messages.find(m=>m.id===b.targetId)||{};
          return {text:mm.text||'',fromId:mm.from,kind:mm.kind,stickerId:mm.stickerId||null,fileName:mm.fileName||null,gifUrl:mm.gifUrl||null,hasMedia:!!mm.media,mediaHash:mediaHash(mm.media)};})()
        :{members:(thread?thread.members:[])};
      db.reports.push({ id: id(), by: u.id, kind: b.kind, targetId: b.targetId, snapshot:snap,
        reason: String(b.reason || '').slice(0, 300), at: now(), status:'open' });
      moderationHook('report_created', { kind: b.kind, targetId: b.targetId, by: u.id });}
    // No auto-delete: reports queue for human review (brigading-proof).
    save(); return { ok: true, message: 'تم الإبلاغ. شكرًا لك.' };
  },
  'POST /block': (b, u) => {
    const other = getUser(b.userId);
    if (!other || b.userId === u.id) throw [400, 'مستخدم غير صالح.'];
    if (!u.blocked.includes(b.userId)) u.blocked.push(b.userId);
    // Sever: unblock must not resurrect likes/intros/chat/notifications.
    u.likes = u.likes.filter(x => x !== b.userId);
    other.likes = (other.likes || []).filter(x => x !== u.id); if(u.superLikes)delete u.superLikes[b.userId]; if(other.superLikes)delete other.superLikes[u.id];
    db.intros = db.intros.filter(x => !((x.from === u.id && x.to === b.userId) || (x.from === b.userId && x.to === u.id)));
    Object.keys(db.threads).forEach(k => { const t = db.threads[k];
      if (t.members.includes(u.id) && t.members.includes(b.userId)) delete db.threads[k]; });
    if (db.notifs[u.id]) db.notifs[u.id] = db.notifs[u.id].filter(n => n.fromId !== b.userId);
    if (db.notifs[b.userId]) db.notifs[b.userId] = db.notifs[b.userId].filter(n => n.fromId !== u.id);
    save(); return { ok: true };
  },
  'POST /unblock': (b, u) => { u.blocked = u.blocked.filter(x => x !== b.userId); save(); return { ok: true }; },
  'GET /settings': (b, u) => ({ user: selfView(u), notifPrefs: u.notifPrefs || {},
    blockedWords:u.blockedWords||[], datePlans:u.datePlans||[], blocked: u.blocked.filter(x => db.users[x]).map(x => pubProfile(db.users[x], u)) }),
  'POST /settings/notifications': (b, u) => {
    u.notifPrefs = u.notifPrefs || {};
    for (const t of NOTIF_TYPES) if (typeof b[t] === 'boolean') u.notifPrefs[t] = b[t];
    save(); return { ok: true, notifPrefs: u.notifPrefs };
  },
  'GET /notifications': (b, u) => {
    const swipe = swipeState(u); // lazily fires the renewal notification
    const list = (db.notifs[u.id] || []).slice().reverse().map(n => {
      const actor = n.fromId && db.users[n.fromId] ? pubProfile(db.users[n.fromId], u) : null;
      const thread = n.fromId ? Object.values(db.threads).find(t => t.members.includes(u.id) && t.members.includes(n.fromId)) : null;
      return { ...n, actor, threadId: thread && matched(u.id, n.fromId) ? thread.id : null }; });
    return { notifications: list, unread: list.filter(n => !n.read).length, swipe };
  },
  'POST /notifications/read': (b, u) => {
    (db.notifs[u.id] || []).forEach(n => n.read = true); save(); return { ok: true };
  },
  'POST /delete-account-web': (b) => {
    const u = findByRecovery(b.alias, b.recoveryCode);
    if (!u) throw [401, 'الاسم أو رمز الاسترداد غير صحيح.'];
    deleteUser(u); return { ok: true, message: 'تم حذف حسابك وبياناتك.' };
  },
  'POST /delete-my-data': (b, u) => { deleteUser(u); return { ok: true, message: 'تم حذف بياناتك.' }; },

  'GET /admin/reports': (b,u,req) => { if(!adminOk(b,req))throw [403,'غير مصرح.'];
    const open = db.reports.filter(r => r.status === 'open');
    return { queue: { open: open.length, total: db.reports.length,
      byKind: open.reduce((a, r) => (a[r.kind] = (a[r.kind] || 0) + 1, a), {}) },
      reports: db.reports.slice().reverse().slice(0,200) }; },
  'POST /admin/action': (b,u,req) => { if(!adminOk(b,req))throw [403,'غير مصرح.'];
    const r=db.reports.find(x=>x.id===b.reportId); if(!r)throw [404,'غير موجود.'];
    if(b.action==='dismiss'){r.status='dismissed';}
    else if(b.action==='hide_story'){if(r.kind!=='story')throw [400,'هذا الإبلاغ ليس عن قصة.'];
      db.stories=db.stories.filter(x=>x.id!==r.targetId);r.status='story_hidden';}
    else if(b.action==='hide_message'){if(r.kind!=='message')throw [400,'هذا الإبلاغ ليس عن رسالة.'];
      Object.values(db.threads).forEach(t=>{t.messages=t.messages.filter(m=>m.id!==r.targetId);});r.status='message_hidden';}
    else if(b.action==='unsuspend_user'){const target=db.users[b.userId||r.targetId];
      if(!target)throw [404,'المستخدم غير موجود.'];target.suspended=false;r.status='user_unsuspended';}
    else if(b.action==='suspend_user'){
      let tid=r.kind==='user'?r.targetId:r.kind==='story'?((db.stories.find(x=>x.id===r.targetId)||{}).authorId||(r.snapshot||{}).authorId):null;
      if(r.kind==='message'){const th=Object.values(db.threads).find(t=>t.messages.some(m=>m.id===r.targetId));
        const msg=th&&th.messages.find(m=>m.id===r.targetId);tid=(msg&&msg.from)||(r.snapshot||{}).fromId;}
      if(r.kind==='thread'){const th=db.threads[r.targetId];tid=th&&th.members.find(m=>m!==r.by);}
      const target=db.users[tid];
      if(!target)throw [404,'المستخدم غير موجود.'];target.suspended=true;target.tokenHash=null;r.status='user_suspended';}
    else throw [400,'إجراء غير معروف.'];
    r.reviewedAt=now();save();return {ok:true,report:r}; },
  'POST /profile/view': (b, u) => { const other = getUser(b.userId);
    if (!other || other.id === u.id) return { ok: true };
    other.viewsFrom = other.viewsFrom || [];
    if (!other.viewsFrom.includes(u.id)) { other.viewsFrom.push(u.id);
      notify(other.id, 'شاهد أحدهم ملفك في HiddenCrush 👀', 'view', u.id); }
    save(); return { ok: true }; },
  'POST /passes/clear': (b, u) => { u.passes = []; u.lastPass = null; save(); return { ok: true }; },
  'POST /auth/recovery/regenerate': (b, u) => {
    const recovery = crypto.randomBytes(9).toString('hex').toUpperCase();
    u.salt = crypto.randomBytes(8).toString('hex');
    u.recoveryHash = hash(recovery, u.salt); save();
    return { ok: true, recoveryCode: recovery }; },
  'POST /auth/recovery/verify': (b, u) => {
    const got = Buffer.from(hash(String(b.code || '').toUpperCase(), u.salt));
    const want = Buffer.from(u.recoveryHash || '0'.repeat(64));
    return { ok: true, valid: got.length === want.length && crypto.timingSafeEqual(got, want) }; },
  'POST /translate': async (b, u) => {
    const text = String(b.text || '').trim().slice(0, 500);
    const target = /^[a-z]{2,3}(-[a-z]{2})?$/i.test(String(b.target || '')) ? String(b.target).toLowerCase() : 'ar';
    if (!text) throw [400, 'لا نص للترجمة.'];
    const key = target + ':' + text;
    global.__tr = global.__tr || new Map();
    if (global.__tr.has(key)) return { translated: global.__tr.get(key), cached: true };
    // Free providers, chained: SimplyTranslate (Iciba engine) first —
    // verified working 2026-12-31 — MyMemory as fallback (its anonymous
    // quota is per-IP and often exhausted on shared hosting).
    let out = null;
    try {
      const r = await fetch('https://simplytranslate.org/api/translate/?engine=iciba&from=auto&to=' +
        encodeURIComponent(target) + '&text=' + encodeURIComponent(text),
        { signal: AbortSignal.timeout(10000) });
      const j = await r.json().catch(() => null);
      if (j && j.translated_text) out = j.translated_text;
    } catch {}
    if (!out) {
      const email = process.env.TRANSLATE_EMAIL ? '&de=' + encodeURIComponent(process.env.TRANSLATE_EMAIL) : '';
      try {
        const r = await fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) +
          '&langpair=' + encodeURIComponent('autodetect|' + target) + email,
          { signal: AbortSignal.timeout(10000) });
        const j = await r.json().catch(() => null);
        const t = j && j.responseData && j.responseData.translatedText;
        if (t && !/MYMEMORY WARNING|INVALID|QUERY LENGTH/i.test(t)) out = t;
      } catch {}
    }
    if (!out) throw [503, 'الترجمة غير متاحة الآن (حد الخدمة المجانية). حاول لاحقًا.'];
    if (global.__tr.size > 500) global.__tr.clear();
    global.__tr.set(key, out);
    return { translated: out, provider: 'free' };
  },
  'POST /plus-interest': (b, u) => { u.plusInterest = true;
    u.plusPlan = String(b.plan || '').slice(0, 40); save(); return { ok: true }; },
  'POST /daily-prompt': (b, u) => { const choice = b.choice === 1 ? 1 : b.choice === 0 ? 0 : null;
    if (choice === null) throw [400, 'اختيار غير صالح.'];
    u.promptAnswer = { key: todayPrompt().key, choice, at: now() }; save(); return { ok: true }; },
  'POST /safety/date-plan/delete': (b, u) => {
    u.datePlans = (u.datePlans || []).filter(x => x.id !== b.planId); save(); return { ok: true }; },
  // Locked placeholder: no Play products, no payment is taken or verified.
  'POST /billing/verify': () => { throw [503, 'الاشتراكات قريبًا.']; },
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const key = req.method + ' ' + url.pathname;
  const SEC = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://media.gifsnap.com https://*.giphy.com; media-src 'self' data: blob: https://media.gifsnap.com https://*.giphy.com; connect-src 'self' https:; frame-ancestors 'none'; base-uri 'none'" };
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...SEC,
      'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization,Content-Type,X-Admin-Token' });
    res.end(JSON.stringify(obj));
  };
  if (req.method === 'OPTIONS') { res.writeHead(204, { ...SEC,
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization,Content-Type,X-Admin-Token',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); return res.end(); }
  const PAGES = { '/privacy': 'privacy.html', '/terms': 'terms.html',
    '/delete-account': 'delete-account.html', '/child-safety': 'child-safety.html' };
  if (url.pathname.startsWith('/assets/')) {
    const name = path.basename(url.pathname);
    const f = path.join(__dirname, '..', 'public', 'assets', name);
    const types = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
      '.gif': 'image/gif', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
    if (fs.existsSync(f) && types[path.extname(name)]) {
      res.writeHead(200, { 'Content-Type': types[path.extname(name)], ...SEC });
      return res.end(fs.readFileSync(f)); }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SEC });
    return res.end('not found');
  }
  if (PAGES[url.pathname] || url.pathname === '/' || url.pathname === '/index.html') {
    const f = path.join(__dirname, '..', 'public', PAGES[url.pathname] || 'index.html');
    if (fs.existsSync(f)) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...SEC });
      return res.end(fs.readFileSync(f)); }
  }
  // Only trust X-Forwarded-For behind a known proxy (TRUST_PROXY=1 on Render).
  const xff = process.env.TRUST_PROXY === '1'
    ? String(req.headers['x-forwarded-for'] || '').split(',').map(v => v.trim()).filter(Boolean) : [];
  const ip = (xff.length && /^[0-9a-fA-F.:]{3,45}$/.test(xff[0]))
    ? xff[xff.length-1] : (req.socket.remoteAddress || 'x');
  global.__rl = global.__rl || {};
  const bucket = key.includes('/admin/') ? 'admin' : key==='POST /auth/register' ? 'register' : (key.includes('/auth/') || key.includes('/delete-account-web')) ? 'auth' : 'all';
  const rk = ip + ':' + bucket, tnow = Date.now();
  global.__rl[rk] = (global.__rl[rk] || []).filter(t => tnow - t < 60000);
  if (global.__rl[rk].length >= (bucket === 'admin' ? 20 : bucket === 'register' ? 30 : bucket === 'auth' ? 20 : 240))
    return send(429, { error: 'محاولات كثيرة. حاول بعد قليل.' });
  global.__rl[rk].push(tnow);
  if (Object.keys(global.__rl).length > 10000)
    for (const k of Object.keys(global.__rl))
      if (!global.__rl[k].some(t => tnow - t < 60000)) delete global.__rl[k];
  let body = '', size = 0, tooBig = false;
  req.on('data', c => { size += c.length;
    if (size > 10000000) { if (!tooBig) { tooBig = true; send(413, { error: 'الطلب كبير جدًا.' }); } }
    else body += c; });
  req.on('end', () => {
    if (tooBig) return;
    try {
      const b = { ...Object.fromEntries(url.searchParams),
        ...(body ? (() => { try { return JSON.parse(body); } catch { throw [400, 'طلب غير صالح.']; } })() : {}) };
      const fn = routes[key];
      if (!fn) return send(404, { error: 'غير موجود.' });
      const open = ['GET /health', 'GET /plans', 'POST /auth/register', 'POST /auth/login', 'POST /delete-account-web','GET /admin/reports','POST /admin/action'];
      const u = open.includes(key) ? null : auth(req);
      if (!open.includes(key) && !u) return send(401, { error: 'سجّل الدخول أولًا.' });
      if(u&&key!=='GET /notifications'&&(!u.lastActiveAt||now()-u.lastActiveAt>60000)){u.lastActiveAt=now();save();}
      Promise.resolve(fn(b, u, req)).then(r => send(200, r))
        .catch(e => { if (Array.isArray(e)) send(e[0], { error: e[1], ...(e[2] || {}) }); else send(500, { error: 'حدث خطأ. حاول مرة أخرى.' }); });
    } catch (e) {
      if (Array.isArray(e)) send(e[0], { error: e[1], ...(e[2] || {}) });
      else send(500, { error: 'حدث خطأ. حاول مرة أخرى.' });
    }
  });
});
async function restoreDb() {
  const fromD1 = await d1.load();
  if (fromD1 && fromD1.users && (fromD1._savedAt || 0) >= (db._savedAt || 0)) {
    db = fromD1; normalizeDb();
    console.log('HiddenCrush DB restored from Cloudflare D1');
    return true;
  }
  // First D1 enable / local newer: migrate the current snapshot up.
  if (d1.configured && Object.keys(db.users).length) d1.scheduleSave(() => db);
  return false;
}
if (require.main === module) restoreDb().then(() => {
  server.listen(PORT, () => console.log('HiddenCrush on :' + PORT +
    (d1.configured ? ' (persistent Cloudflare D1 on)' : ' (local file DB — ephemeral on Render)')));
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () =>
    Promise.race([d1.flush(), new Promise(r => setTimeout(r, 5000))])
      .finally(() => process.exit(0)));
});
module.exports = { server, d1, filterText, PLANS, validMedia, validGifUrl, validLocation, cleanFileName, FILE_EXTS, STICKERS, REACTIONS, SWIPE_LIMIT, SWIPE_WINDOW_MS, loadFcmConfig };
