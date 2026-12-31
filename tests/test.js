'use strict';
// HiddenCrush tests: spawn real server on ephemeral port with temp data file.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const assert = require('assert');
const { filterText, PLANS, SWIPE_LIMIT, STICKERS, REACTIONS, validLocation, validGifUrl } = require('../server/server.js');
const crypto = require('crypto');

let passed = 0;
const ok = (name, cond) => { assert(cond, name); passed++; console.log('ok -', name); };

// Filter unit checks (Google-limit categories).
ok('filter: phone blocked', !!filterText('call 0555 123 4567'));
ok('filter: arabic-indic phone blocked', !!filterText('٠٥٥٥١٢٣٤٥٦٧'));
ok('filter: threat blocked', !!filterText('سأقتلك'));
ok('filter: explicit minor blocked', !!filterText('minor photo please'));
ok('filter: scam blocked', !!filterText('send me money via western union'));
ok('filter: hate blocked', !!filterText('you nigger'));
ok('filter: link blocked', !!filterText('visit example.com'));
ok('filter: parenthesised phone blocked', !!filterText('(0555)1234567'));
ok('filter: persian digits blocked', !!filterText('۰۵۵۵۱۲۳۴۵۶۷'));
ok('filter: fullwidth digits blocked', !!filterText('０５５５１２３４５６７'));
ok('filter: social handle blocked', !!filterText('whatsapp: abc123'));
ok('filter: dot-spelled domain blocked', !!filterText('example dot com'));
ok('filter: minor age statement blocked', !!filterText('عمري 16 ابحث عن لقاء'));
for(const bad of ['055/309/6253','055_309_6253','example . com','example[dot]com','www example com','snap: abc12345','instagram abc12345','age: 16','17yo','nude pics please','حوّل 100 ريال الآن'])
  ok('filter evasion blocked: '+bad,!!filterText(bad));
ok('filter: normal romance allowed', !filterText('أحب السفر والموسيقى، سعيد بلقائك'));
ok('sticker pack curated >=20 unique', STICKERS.length >= 20 &&
  new Set(STICKERS.map(x => x.id)).size === STICKERS.length && STICKERS.every(x => x.emoji && x.ar && x.en));
ok('reactions whitelist', REACTIONS.length === 7 && REACTIONS.includes('❤️') && REACTIONS.includes('🔥'));
ok('validLocation ranges', validLocation({lat:0,lng:0}) && validLocation({lat:-90,lng:180}) &&
  !validLocation({lat:90.1,lng:0}) && !validLocation({lat:0,lng:-180.1}) &&
  !validLocation({lat:'21',lng:39}) && !validLocation({lat:NaN,lng:0}) && !validLocation(null));
ok('gifUrl allowlist gifsnap+giphy', validGifUrl('https://media.gifsnap.com/gifs/abc.gif') &&
  validGifUrl('https://media.gifsnap.com/gifs/abc.webp') &&
  validGifUrl('https://media1.giphy.com/media/x/200w.webp?cid=abc'));
ok('gifUrl rejects evil hosts/schemes/paths', !validGifUrl('https://evil.com/x.gif') &&
  !validGifUrl('javascript:alert(1)') && !validGifUrl('http://media.gifsnap.com/gifs/a.gif') &&
  !validGifUrl('https://media.gifsnap.com.evil.com/a.gif') &&
  !validGifUrl('https://media.gifsnap.com/page.html') &&
  !validGifUrl('https://user:pass@media.gifsnap.com/a.gif') &&
  !validGifUrl('data:image/gif;base64,R0lGODlh') && !validGifUrl(null) &&
  !validGifUrl('https://media.gifsnap.com/' + 'a'.repeat(600) + '.gif'));
ok('plus truthful: unavailable, no prices/promises', PLANS.available === false && PLANS.plus === null && PLANS.shuffleBoost === null && PLANS.storyPromote === null);

async function main() {
  const data = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hiddencrush-')), 'data.json');
  const port = 18900 + Math.floor(Math.random() * 500);
  // Seed quota users: Q at 49/50 swipes, R with an expired window.
  const th = t => crypto.createHash('sha256').update(t).digest('hex');
  const mkUser = (id, alias, token, swipeWindow) => ({ id, alias, age: 40, gender: 'other',
    seeking: 'any', bio: '', tags: [], interests: [], photo: null, tier: 'free', tierUntil: 0,
    blocked: [], likes: [], passes: [], swipeWindow, tokenHash: th(token),
    salt: '0'.repeat(16), recoveryHash: '0'.repeat(64), fcmToken: null, createdAt: Date.now() });
  const seed = { users: {
      'aaaaaaaaaaaaaaaaaa': mkUser('aaaaaaaaaaaaaaaaaa', 'QuotaQ', 'quota-token-q-123456', { start: Date.now(), count: SWIPE_LIMIT - 1, renewedNotified: false }),
      'bbbbbbbbbbbbbbbbbb': mkUser('bbbbbbbbbbbbbbbbbb', 'QuotaR', 'quota-token-r-123456', { start: Date.now() - 25 * 3600e3, count: SWIPE_LIMIT, renewedNotified: false }),
      'cccccccccccccccccc': mkUser('cccccccccccccccccc', 'Target1', 'target-token-1-12345', { start: 0, count: 0, renewedNotified: true }),
      'dddddddddddddddddd': mkUser('dddddddddddddddddd', 'Target2', 'target-token-2-12345', { start: 0, count: 0, renewedNotified: true }),
    }, stories: [], threads: {}, reports: [], notifs: {}, intros: [] };
  fs.writeFileSync(data, JSON.stringify(seed));
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')],
    { env: { ...process.env, PORT: String(port), HIDDENCRUSH_DATA: data }, stdio: 'pipe' });
  const base = `http://127.0.0.1:${port}`;
  const call = async (p, body, token) => {
    const r = await fetch(base + p, { method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    return [r.status, await r.json().catch(() => ({}))];
  };
  try {
    for (let i = 0; i < 50; i++) { try { const [s] = await call('/health'); if (s === 200) break; } catch {}
      await new Promise(r => setTimeout(r, 100)); }
    let [s, j] = await call('/health'); ok('health', s === 200 && j.service === 'hiddencrush' && j.adultOnly);
    [s] = await call('/discover'); ok('unauthenticated discover 401', s === 401);
    [s, j] = await call('/auth/register', { adult: false, age: 30, gender: 'female' });
    ok('18+ attestation required', s === 400);
    [s, j] = await call('/auth/register', { adult: true, age: 17, gender: 'female' });
    ok('under-18 age rejected', s === 400);
    [s, j] = await call('/auth/register', { adult: true, alias: 'نور', age: 28, gender: 'female',
      seeking: 'male', bio: 'أحب السفر', tags: ['قهوة'], interests: ['travel', 'music', 'bogus'] });
    ok('register A', s === 200 && j.token && j.recoveryCode);
    const A = j; ok('custom interest kept (not deleted)', A.user.interests.length === 3 && A.user.interests.includes('bogus'));
    [s] = await call('/auth/register', { adult: true, alias: 'نور', age: 30, gender: 'male' });
    ok('duplicate alias 409', s === 409);
    [s, j] = await call('/auth/register', { adult: true, alias: 'عمر', age: 31, gender: 'male',
      seeking: 'female', interests: ['travel'] });
    const B = j; ok('register B', s === 200);
    [s, j] = await call('/auth/register', { adult: true, alias: 'سارة', age: 26, gender: 'female' });
    const C = j;
    [s, j] = await call('/discover', null, A.token);
    ok('discover respects seeking', j.profiles.some(p => p.alias === 'عمر') && !j.profiles.some(p => p.alias === 'سارة'));
    ok('discover hides self', !j.profiles.some(p => p.alias === 'نور'));
    [s, j] = await call('/discover?minAge=40', null, A.token);
    ok('discover age filter', j.profiles.length === 0);
    [s, j] = await call('/like', { userId: B.user.id }, A.token);
    ok('one-way like is not a match', s === 200 && j.match === false);
    [s, j] = await call('/threads', null, A.token);
    ok('no thread before match', j.threads.length === 0);
    [s, j] = await call('/like', { userId: A.user.id }, B.token);
    ok('mutual like matches + thread', j.match === true && !!j.threadId);
    const threadId = j.threadId;
    [s, j] = await call('/matches', null, A.token);
    ok('matches list', j.matches.length === 1 && j.matches[0].profile.alias === 'عمر');
    [s, j] = await call('/threads/message', { threadId, kind: 'text', text: 'مرحبًا!' }, A.token);
    ok('chat text', s === 200 && j.thread.messages.length === 1);
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    [s] = await call('/threads/message', { threadId, kind: 'image', media: png }, B.token);
    ok('chat photo', s === 200);
    [s] = await call('/threads/message', { threadId, kind: 'gif', media: 'data:image/gif;base64,R0lGODlh' }, A.token);
    ok('chat gif', s === 200);
    const gifUrl = 'https://media.gifsnap.com/gifs/test-laugh.gif';
    [s, j] = await call('/threads/message', { threadId, kind: 'gif', gifUrl }, B.token);
    ok('chat gif by URL stored', s === 200 && j.thread.messages.some(m => m.kind === 'gif' && m.gifUrl === gifUrl && !m.media));
    [s] = await call('/threads/message', { threadId, kind: 'gif', gifUrl: 'https://evil.com/x.gif' }, A.token);
    ok('chat gif evil URL rejected', s === 400);
    [s] = await call('/threads/message', { threadId, kind: 'gif', gifUrl: 'javascript:alert(1)' }, A.token);
    ok('chat gif javascript: rejected', s === 400);
    [s] = await call('/threads/message', { threadId, kind: 'voice', media: 'data:audio/webm;base64,GkXf' }, B.token);
    ok('chat voice', s === 200);
    [s] = await call('/threads/message', { threadId, kind: 'video', media: 'data:video/mp4;base64,AAAA' }, A.token);
    ok('chat video', s === 200);
    [s] = await call('/threads/message', { threadId, kind: 'image', media: 'data:text/html;base64,PHNjcmlwdD4=' }, A.token);
    ok('bad media rejected', s === 400);
    [s] = await call('/threads/message', { threadId, kind: 'text', text: 'رقمي 05551234567' }, A.token);
    ok('phone in chat blocked', s === 400);
    [s, j] = await call('/stories', { text: 'يوم جميل', image: png }, A.token);
    ok('story text+image', s === 200 && j.story.expiresAt > Date.now());
    const storyId = j.story.id;
    [s, j] = await call('/stories', null, B.token);
    ok('story visible to others', j.stories.some(x => x.id === storyId));
    [s] = await call('/stories/view', { storyId }, B.token); ok('story view', s === 200);
    [s] = await call('/stories/react', { storyId, reaction: '❤️' }, B.token); ok('story react', s === 200);
    [s] = await call('/stories', { text: 'western union send me money' }, A.token);
    ok('scam story blocked', s === 400);
    [s, j] = await call('/report', { kind: 'user', targetId: C.user.id, reason: 'spam' }, A.token);
    ok('report user', s === 200);
    [s] = await call('/pass', { userId: C.user.id }, B.token); ok('pass', s === 200);
    [s, j] = await call('/profile', { bio: 'نبذة جديدة', age: 29 }, A.token);
    ok('profile update', s === 200 && j.user.age === 29);
    [s] = await call('/profile', { age: 16 }, A.token); ok('profile cannot go under 18', s === 400);
    [s] = await call('/billing/verify', { productId: 'plus_monthly', purchaseToken: 'x'.repeat(30) }, A.token);
    ok('billing locked 503 (no payment)', s === 503);
    [s] = await call('/block', { userId: B.user.id }, A.token); ok('block', s === 200);
    [s] = await call('/threads/message', { threadId, kind: 'text', text: 'hi' }, B.token);
    ok('blocked cannot message (thread severed)', s === 404 || s === 403);
    [s, j] = await call('/discover', null, B.token);
    ok('blocked hidden from discover', !j.profiles.some(p => p.alias === 'نور'));
    [s] = await call('/unblock', { userId: B.user.id }, A.token); ok('unblock', s === 200);
    [s, j] = await call('/auth/login', { alias: 'نور', recoveryCode: A.recoveryCode });
    ok('login with recovery code', s === 200 && !!j.token); A.token = j.token; // login reissues token
    [s] = await call('/auth/login', { alias: 'نور', recoveryCode: 'WRONG' });
    ok('wrong recovery rejected', s === 401);
    [s] = await call('/delete-my-data', {}, C.token); ok('delete my data', s === 200);
    [s] = await call('/profile', null, C.token); ok('deleted token dead', s === 401);
    // One intro message before match.
    [s, j] = await call('/auth/register', { adult: true, alias: 'ليان', age: 27, gender: 'female' });
    const D = j;
    [s, j] = await call('/auth/register', { adult: true, alias: 'كريم', age: 30, gender: 'male' });
    const E = j;
    [s, j] = await call('/intro', { userId: E.user.id, text: 'مرحبًا، أعجبني ملفك.' }, D.token);
    ok('intro before match sent, no match yet', s === 200 && j.intro === true && j.match === false);
    [s] = await call('/intro', { userId: E.user.id, text: 'رسالة ثانية' }, D.token);
    ok('second pre-match message refused', s === 409);
    [s, j] = await call('/threads', null, D.token);
    ok('no thread from intro alone', j.threads.length === 0);
    [s, j] = await call('/matches', null, E.token);
    ok('recipient sees intro', (j.intros || []).length === 1 && j.intros[0].text.includes('أعجبني'));
    const introId = j.intros[0].id;
    [s] = await call('/intro/reply', { introId, text: 'رقمي 05551234567' }, E.token);
    ok('intro reply filter applies', s === 400);
    [s, j] = await call('/intro/reply', { introId, text: 'أهلًا بك!' }, E.token);
    ok('intro reply matches + thread', s === 200 && j.match === true && !!j.threadId);
    [s, j] = await call('/threads', null, D.token);
    ok('intro is first chat message', j.threads.length === 1 &&
      j.threads[0].messages[0].text.includes('أعجبني') && j.threads[0].messages[1].text === 'أهلًا بك!');
    [s] = await call('/intro', { userId: E.user.id, text: 'بعد التطابق' }, D.token);
    ok('intro after match refused', s === 409);
    [s, j] = await call('/auth/register', { adult: true, alias: 'سارة2', age: 25, gender: 'female' });
    const F = j;
    [s, j] = await call('/auth/register', { adult: true, alias: 'يوسف', age: 29, gender: 'male' });
    const G = j;
    await call('/intro', { userId: G.user.id, text: 'مرحبًا' }, F.token);
    await call('/pass', { userId: F.user.id }, G.token);
    [s, j] = await call('/matches', null, G.token);
    ok('pass dismisses received intro', (j.intros || []).length === 0);
    // Standard notifications: like / match (both) / message / intro.
    [s, j] = await call('/notifications', null, B.token);
    ok('block purged like notification both sides', !j.notifications.some(n => n.type === 'like' && n.fromId === A.user.id));
    ok('block purged match notification other side', !j.notifications.some(n => n.type === 'match' && n.fromId === A.user.id));
    ok('block purged message notification', !j.notifications.some(n => n.type === 'message' && n.fromId === A.user.id));
    [s, j] = await call('/notifications', null, A.token);
    ok('block purged match notification (severed)', !j.notifications.some(n => n.type === 'match' && n.fromId === B.user.id));
    [s, j] = await call('/notifications', null, E.token);
    ok('intro notification', j.notifications.some(n => n.type === 'intro'));
    [s, j] = await call('/notifications', null, D.token);
    ok('intro-reply match notification', j.notifications.some(n => n.type === 'match'));
    // Swipe quota: 50/day, 429 when exhausted, renewal after 24h + notif.
    ok('swipe limit is 50', SWIPE_LIMIT === 50);
    [s, j] = await call('/like', { userId: 'cccccccccccccccccc' }, 'quota-token-q-123456');
    ok('50th swipe allowed, remaining 0', s === 200 && j.swipe.remaining === 0 && j.swipe.limit === 50 && !!j.swipe.resetsAt);
    [s, j] = await call('/pass', { userId: 'dddddddddddddddddd' }, 'quota-token-q-123456');
    ok('51st swipe refused 429 with state', s === 429 && j.swipe && j.swipe.remaining === 0);
    [s, j] = await call('/intro', { userId: 'dddddddddddddddddd', text: 'مرحبًا' }, 'quota-token-q-123456');
    ok('intro also blocked when exhausted', s === 429);
    [s, j] = await call('/notifications', null, 'quota-token-q-123456');
    ok('exhausted notification', j.notifications.some(n => n.type === 'swipes_exhausted'));
    [s, j] = await call('/notifications', null, 'target-token-1-12345');
    ok('quota like still notifies target', j.notifications.some(n => n.type === 'like'));
    [s, j] = await call('/notifications', null, 'quota-token-r-123456');
    ok('window renews after 24h', j.swipe.remaining === 50 && j.swipe.used === 0);
    ok('renewal notification', j.notifications.some(n => n.type === 'swipes_renewed'));
    [s, j] = await call('/notifications', null, 'quota-token-r-123456');
    ok('renewal notified once', j.notifications.filter(n => n.type === 'swipes_renewed').length === 1);
    [s, j] = await call('/discover', null, 'quota-token-r-123456');
    ok('discover carries swipe state', j.swipe && j.swipe.remaining === 50);
    // Review fixes: no duplicate notifications / double charge.
    [s] = await call('/intro/reply', { introId, text: 'مرة أخرى' }, E.token);
    ok('repeat intro-reply refused 409', s === 409);
    [s, j] = await call('/notifications', null, D.token);
    ok('no duplicate match notification', j.notifications.filter(n => n.type === 'match').length === 1);
    await call('/stories/react', { storyId, reaction: '❤️' }, B.token);
    [s, j] = await call('/notifications', null, A.token);
    ok('story reaction not duplicated', j.notifications.filter(n => n.type === 'story_reaction').length <= 1);
    [s, j] = await call('/like', { userId: 'cccccccccccccccccc' }, 'quota-token-r-123456');
    ok('like charges one swipe', j.swipe.remaining === 49);
    [s, j] = await call('/intro', { userId: 'cccccccccccccccccc', text: 'مرحبًا' }, 'quota-token-r-123456');
    ok('intro after like: no double charge', s === 200 && j.swipe.remaining === 49);
    [s, j] = await call('/pass', { userId: 'cccccccccccccccccc' }, 'quota-token-r-123456');
    ok('pass after like: no double charge', j.swipe.remaining === 49);
    [s, j] = await call('/like', { userId: 'cccccccccccccccccc' }, 'quota-token-r-123456');
    ok('re-like same profile in window: free', j.swipe.remaining === 49 && j.match === false);
    // Competitor-tour fixes: undo, likes-you, pause, blur, prefs, logout, ID guard.
    [s] = await call('/like', { userId: '__proto__' }, A.token);
    ok('proto id rejected', s === 400);
    [s, j] = await call('/likes-you', null, 'target-token-1-12345');
    ok('likes-you lists liker', s === 200 && Array.isArray(j.profiles));
    await call('/pass', { userId: 'cccccccccccccccccc' }, 'quota-token-r-123456');
    [s, j] = await call('/undo-pass', {}, 'quota-token-r-123456');
    ok('undo last pass', s === 200 && j.ok === true);
    [s, j] = await call('/profile', { paused: true, photoBlur: true, intent: 'serious', city: 'الرياض', prompt: 'أحب القهوة' }, F.token);
    ok('profile depth fields', s === 200 && j.user.paused === true && j.user.intent === 'serious');
    [s, j] = await call('/discover', null, G.token);
    ok('paused hidden from discover', !j.profiles.some(p => p.id === F.user.id));
    await call('/profile', { paused: false }, F.token);
    [s, j] = await call('/settings/notifications', { like: false }, F.token);
    ok('notification prefs saved', s === 200 && j.notifPrefs.like === false);
    [s] = await call('/report', { kind: 'thread', targetId: 'eeeeeeeeeeeeeeeeee', reason: 'x' }, F.token);
    ok('report invisible thread 404', s === 404);
    const tmpU = (await call('/auth/register', { adult: true, alias: 'مؤقت', age: 30, gender: 'other' }))[1];
    await call('/auth/logout', {}, tmpU.token);
    [s] = await call('/profile', null, tmpU.token);
    ok('logout revokes token', s === 401);
    // Explore tiles (Tinder-style): intent / free tonight / city / interests.
    const H = (await call('/auth/register', { adult: true, alias: 'هادي', age: 32, gender: 'male',
      seeking: 'female', interests: ['travel'] }))[1];
    await call('/profile', { city: 'الرياض' }, H.token);
    const I = (await call('/auth/register', { adult: true, alias: 'ريم', age: 29, gender: 'female',
      seeking: 'male', interests: ['travel'] }))[1];
    await call('/profile', { intent: 'serious', city: 'الرياض', bio: 'أحب السفر', prompt: 'اسألني عن رحلاتي',
      photo: png, freeTonight: true }, I.token);
    const J = (await call('/auth/register', { adult: true, alias: 'جنى', age: 27, gender: 'female',
      seeking: 'male', interests: ['books'] }))[1];
    await call('/profile', { intent: 'friendship', city: 'جدة' }, J.token);
    const K = (await call('/auth/register', { adult: true, alias: 'كندة', age: 26, gender: 'female',
      seeking: 'male' }))[1];
    await call('/profile', { intent: 'serious' }, K.token); // incomplete: no photo/bio/prompt
    [s, j] = await call('/explore', null, H.token);
    ok('explore tiles returned', s === 200 && j.tiles.some(t => t.id === 'serious') &&
      j.tiles.some(t => t.id === 'free_tonight') && j.tiles.some(t => t.id === 'same_city'));
    ok('explore interest tile personalized first', j.tiles.find(t => t.interest).interest === 'travel' &&
      j.tiles.find(t => t.id === 'interest:travel').mine === true);
    const tileCount = id => j.tiles.find(t => t.id === id).count;
    ok('explore counts match pool', tileCount('free_tonight') >= 1 && tileCount('same_city') >= 1 &&
      tileCount('friendship') >= 1 && tileCount('serious') >= 1);
    [s, j] = await call('/discover?explore=serious', null, H.token);
    ok('explore serious = complete profiles only', j.profiles.some(p => p.alias === 'ريم') &&
      !j.profiles.some(p => p.alias === 'كندة'));
    [s, j] = await call('/discover?explore=free_tonight', null, H.token);
    ok('explore free tonight', j.profiles.some(p => p.alias === 'ريم' && p.freeTonight === true) &&
      !j.profiles.some(p => p.alias === 'جنى'));
    [s, j] = await call('/discover?explore=same_city', null, H.token);
    ok('explore same city', j.profiles.some(p => p.alias === 'ريم') && !j.profiles.some(p => p.alias === 'جنى'));
    [s, j] = await call('/discover?explore=interest:books', null, H.token);
    ok('explore interest tile filters', j.profiles.some(p => p.alias === 'جنى') &&
      !j.profiles.some(p => p.alias === 'ريم'));
    [s] = await call('/discover?explore=bogus', null, H.token);
    ok('explore unknown tile 400', s === 400);
    [s, j] = await call('/discover?explore=interest:bogus', null, H.token);
    ok('explore custom interest deck ok (empty)', s === 200 && Array.isArray(j.profiles));
    await call('/profile', { freeTonight: false }, I.token);
    [s, j] = await call('/discover?explore=free_tonight', null, H.token);
    ok('free tonight opt-out removes from tile', !j.profiles.some(p => p.alias === 'ريم'));
    // Review regressions: counts==deck, blurred photo, undo paused.
    const M = (await call('/auth/register', { adult: true, alias: 'مازن', age: 30, gender: 'male',
      seeking: 'female' }))[1];
    await call('/profile', { intent: 'chat' }, M.token);
    [s, j] = await call('/explore', null, H.token);
    const chatCount = j.tiles.find(t => t.id === 'chat').count;
    [s, j] = await call('/discover?explore=chat', null, H.token);
    ok('explore count equals deck (seeking applied)', chatCount === j.profiles.length &&
      !j.profiles.some(p => p.alias === 'مازن'));
    const N = (await call('/auth/register', { adult: true, alias: 'ندى', age: 28, gender: 'female',
      seeking: 'male' }))[1];
    await call('/profile', { intent: 'serious', bio: '   ', prompt: 'اسألني', photo: png, photoBlur: true }, N.token);
    [s, j] = await call('/discover?explore=serious', null, H.token);
    ok('blurred/blank-bio not in serious deck', !j.profiles.some(p => p.alias === 'ندى'));
    [s, j] = await call('/discover?explore=with_photo', null, H.token);
    ok('blurred not in with_photo deck', !j.profiles.some(p => p.alias === 'ندى'));
    await call('/pass', { userId: N.user.id }, H.token);
    await call('/profile', { paused: true }, N.token);
    [s] = await call('/undo-pass', {}, H.token);
    ok('undo-pass refuses paused profile', s === 409);

    // Strong-competitor bundle.
    const P=(await call('/auth/register',{adult:true,alias:'ليلى',age:27,gender:'female',seeking:'male',interests:['travel','music']}))[1];
    const Q=(await call('/auth/register',{adult:true,alias:'سامي',age:30,gender:'male',seeking:'female',interests:['travel']}))[1];
    const R=(await call('/auth/register',{adult:true,alias:'رامي',age:31,gender:'male',seeking:'female',interests:['books']}))[1];
    [s,j]=await call('/profile',{city:'Riyadh',bio:'أحب السفر',prompt:'اسألني',openingQuestion:'أين سافرت؟',height:170,languages:['العربية','English'],education:'جامعة',job:'مصممة',exercise:'أسبوعيًا',photos:[png,png],voiceIntro:'data:audio/webm;base64,GkXf'},P.token);
    ok('profile depth + gallery + voice',s===200&&j.user.city==='الرياض'&&j.user.photos.length===2&&!!j.user.voiceIntro&&j.user.height===170);
    await call('/profile',{city:'الرياض',intent:'serious'},Q.token);
    await call('/profile',{intent:'serious'},P.token);
    [s,j]=await call('/discover',null,Q.token);
    const pp=j.profiles.find(x=>x.id===P.user.id);
    ok('compatibility score + reasons + gallery',!!pp&&pp.compatibility.score>50&&pp.compatibility.reasons.length>=2&&pp.photos.length===2);
    [s,j]=await call('/explore',null,Q.token);
    ok('top pick + daily question',!!j.topPick&&!!j.dailyQuestion.question);
    [s,j]=await call('/daily-question',{text:'السفر مع الأصدقاء'},Q.token);
    ok('daily answer saved',s===200&&j.dailyQuestion.myAnswer.includes('السفر'));
    [s,j]=await call('/like',{userId:P.user.id,super:true},Q.token);
    ok('super like sent',s===200&&j.super===true&&j.superLike.remaining===0);
    [s]=await call('/like',{userId:R.user.id,super:true},Q.token);
    ok('second super like same window refused',s===429||s===403);
    [s,j]=await call('/likes-you',null,P.token);
    ok('super liker prioritized + flagged',j.profiles[0]&&j.profiles[0].id===Q.user.id&&j.profiles[0].superLikedMe===true);
    [s,j]=await call('/notifications',null,P.token);
    ok('super like notification',j.notifications.some(n=>n.type==='super_like'));
    [s,j]=await call('/like',{userId:Q.user.id},P.token);
    ok('super match opens thread',j.match===true&&!!j.threadId);
    const stid=j.threadId;
    [s,j]=await call('/threads/icebreaker',{threadId:stid},P.token);
    ok('icebreaker question sent',s===200&&!!j.question);
    await call('/threads/typing',{threadId:stid,typing:true},P.token);
    [s,j]=await call('/threads',null,Q.token);
    ok('typing indicator',j.threads.find(t=>t.id===stid).otherTyping===true);
    await call('/settings/word-filter',{words:['سرية']},Q.token);
    await call('/threads/message',{threadId:stid,kind:'text',text:'هذه سرية'},P.token);
    [s,j]=await call('/threads',null,Q.token);
    const masked=j.threads.find(t=>t.id===stid).messages.at(-1);
    ok('personal word filter masks + reveal original',masked.filtered===true&&masked.original.includes('سرية'));
    await call('/threads/read',{threadId:stid},Q.token);
    [s,j]=await call('/threads',null,P.token);
    ok('read receipt',j.threads.find(t=>t.id===stid).messages.at(-1).read===true);
    [s,j]=await call('/safety/date-plan',{withAlias:'سامي',when:'غدًا 7 مساءً',place:'مقهى عام'},P.token);
    ok('share-my-date plan + share text',s===200&&j.shareText.includes('مقهى عام'));
    const planId=j.plan.id;
    [s,j]=await call('/safety/date-plan/checkin',{planId},P.token);
    ok('date check-in',s===200&&j.plan.checkedIn===true);
    // Intro controls + story audience.
    const Sp1=(await call('/auth/register',{adult:true,alias:'هبة',age:26,gender:'female',seeking:'male'}))[1];
    const Sp2=(await call('/auth/register',{adult:true,alias:'طارق',age:29,gender:'male',seeking:'female'}))[1];
    await call('/profile',{introsEnabled:false},Sp1.token);
    [s]=await call('/intro',{userId:Sp1.user.id,text:'مرحبًا'},Sp2.token);
    ok('intros off respected',s===403);
    await call('/profile',{introsEnabled:true,introsCompleteOnly:true},Sp1.token);
    [s]=await call('/intro',{userId:Sp1.user.id,text:'مرحبًا'},Sp2.token);
    ok('complete-only intros respected',s===403);
    await call('/profile',{storyAudience:'matches'},Sp1.token);
    [s,j]=await call('/stories',{text:'قصة للمطابقات'},Sp1.token);
    const msid=j.story.id;
    [s,j]=await call('/stories',null,Sp2.token);
    ok('matches-only story hidden from non-match',!j.stories.some(x=>x.id===msid));
    [s,j]=await call('/threads/unmatch',{threadId:stid},P.token);
    ok('unmatch severs thread',s===200);
    [s,j]=await call('/matches',null,P.token);
    ok('unmatched removed from matches',!j.matches.some(m=>m.profile.id===Q.user.id));

    // Review regressions.
    await call('/profile',{introsCompleteOnly:false},Sp1.token);
    [s]=await call('/intro',{userId:Sp1.user.id,text:'مرحبًا',context:'0551234567'},Sp2.token);
    ok('intro context filtered',s===400);
    [s]=await call('/profile',{languages:['0551234567']},Sp2.token);
    ok('languages filtered',s===400);
    [s]=await call('/safety/date-plan',{withAlias:'x',when:'0551234567',place:'مقهى'},Sp2.token);
    ok('date-plan when filtered',s===400);
    [s,j]=await call('/discover?city=Riyadh',null,R.token);
    ok('city alias filter canonical',j.profiles.some(x=>x.id===P.user.id));
    [s,j]=await call('/discover',null,P.token);
    ok('unmatch durable in discover',!j.profiles.some(x=>x.id===Q.user.id));

    // Standard chat media: stickers, location, emoji-ready text, reactions,
    // reply-to, delete for me/everyone.
    const T1=(await call('/auth/register',{adult:true,alias:'منى',age:28,gender:'female',seeking:'male'}))[1];
    const T2=(await call('/auth/register',{adult:true,alias:'زياد',age:30,gender:'male',seeking:'female'}))[1];
    await call('/like',{userId:T2.user.id},T1.token);
    [s,j]=await call('/like',{userId:T1.user.id},T2.token);
    const ctid=j.threadId; ok('chat-media pair matched',s===200&&!!ctid);
    [s,j]=await call('/stickers',null,T1.token);
    ok('stickers endpoint pack + reactions',s===200&&j.stickers.length>=20&&j.reactions.length===7);
    [s,j]=await call('/threads/message',{threadId:ctid,kind:'sticker',stickerId:'heart',media:png},T1.token);
    const stickerMsg=j.messageId;
    ok('sticker sent, media ignored',s===200&&!!stickerMsg&&
      j.thread.messages.at(-1).kind==='sticker'&&j.thread.messages.at(-1).media===null);
    [s]=await call('/threads/message',{threadId:ctid,kind:'sticker',stickerId:'bogus'},T1.token);
    ok('unknown sticker rejected',s===400);
    [s]=await call('/threads/message',{threadId:ctid,kind:'sticker',stickerId:'heart',text:'رقمي 05551234567'},T1.token);
    ok('sticker caption filtered',s===400);
    [s,j]=await call('/threads/message',{threadId:ctid,kind:'location',
      location:{lat:21.422512345,lng:39.826198765,label:'قرب الحرم',precision:'precise'}},T2.token);
    const locMsg=j.messageId; const loc=j.thread.messages.at(-1);
    ok('location sent + rounded + label',s===200&&loc.kind==='location'&&
      loc.location.lat===21.42251&&loc.location.lng===39.8262&&loc.location.label==='قرب الحرم'&&loc.media===null);
    for(const badLoc of [{lat:91,lng:0},{lat:0,lng:181},{lat:'21',lng:39},{lat:null,lng:0},null])
      { [s]=await call('/threads/message',{threadId:ctid,kind:'location',location:badLoc},T1.token);
        ok('bad location rejected '+JSON.stringify(badLoc),s===400); }
    [s]=await call('/threads/message',{threadId:ctid,kind:'location',
      location:{lat:21,lng:39,label:'example.com'}},T1.token);
    ok('location label link filtered',s===400);
    [s,j]=await call('/matches',null,T1.token);
    ok('matches preview shows location',j.matches.find(m=>m.profile.id===T2.user.id)
      .lastMessage.text.includes('موقع'));
    // Reply-to (sticker + location + text), cross-thread and bogus refused.
    [s,j]=await call('/threads/message',{threadId:ctid,kind:'text',text:'مكان جميل!',replyToId:locMsg},T1.token);
    const replyMsg=j.messageId;
    ok('reply to location with preview',s===200&&j.thread.messages.at(-1).replyTo.id===locMsg&&
      j.thread.messages.at(-1).replyTo.preview.includes('موقع'));
    [s,j]=await call('/threads/message',{threadId:ctid,kind:'sticker',stickerId:'rose',replyToId:stickerMsg},T2.token);
    ok('reply to sticker with preview',s===200&&j.thread.messages.at(-1).replyTo.preview.includes('ملصق'));
    [s]=await call('/threads/message',{threadId:ctid,kind:'text',text:'x',replyToId:'ffffffffffffffffff'},T1.token);
    ok('reply to missing message rejected',s===400);
    const otherThread=(await call('/threads',null,D.token))[1].threads[0];
    [s]=await call('/threads/message',{threadId:ctid,kind:'text',text:'x',
      replyToId:otherThread.messages[0].id},T1.token);
    ok('reply to other-thread message rejected',s===400);
    // Reactions: add, replace (one per user), toggle off, both users, notify.
    [s,j]=await call('/threads/react',{threadId:ctid,messageId:locMsg,reaction:'❤️'},T1.token);
    ok('reaction added',s===200&&j.reacted==='❤️'&&
      j.thread.messages.find(m=>m.id===locMsg).reactions.length===1);
    [s,j]=await call('/threads/react',{threadId:ctid,messageId:locMsg,reaction:'😂'},T1.token);
    ok('reaction replaced, still one per user',j.reacted==='😂'&&
      j.thread.messages.find(m=>m.id===locMsg).reactions.length===1);
    [s,j]=await call('/threads/react',{threadId:ctid,messageId:locMsg,reaction:'👍'},T2.token);
    ok('second user reaction coexists',j.thread.messages.find(m=>m.id===locMsg).reactions.length===2);
    [s]=await call('/threads/react',{threadId:ctid,messageId:locMsg,reaction:'💣'},T1.token);
    ok('non-whitelist reaction rejected',s===400);
    [s,j]=await call('/notifications',null,T2.token);
    ok('reaction notification to author',j.notifications.some(n=>n.type==='reaction'));
    [s,j]=await call('/threads/react',{threadId:ctid,messageId:locMsg,reaction:'😂'},T1.token);
    ok('same reaction toggles off',j.reacted===null&&
      j.thread.messages.find(m=>m.id===locMsg).reactions.length===1);
    // Word-filtered reply preview must not leak the masked word.
    await call('/settings/word-filter',{words:['همسة']},T1.token);
    [s,j]=await call('/threads/message',{threadId:ctid,kind:'text',text:'هذه همسة خاصة'},T2.token);
    const secretMsg=j.messageId;
    [s,j]=await call('/threads/message',{threadId:ctid,kind:'text',text:'وصلت',replyToId:secretMsg},T1.token);
    ok('reply preview respects word filter',s===200&&
      !j.thread.messages.at(-1).replyTo.preview.includes('همسة'));
    [s,j]=await call('/threads/message',{threadId:ctid,kind:'location',
      location:{lat:21,lng:39,label:'همسة هنا'}},T2.token);
    const locLabelMsg=j.messageId;
    [s,j]=await call('/threads',null,T1.token);
    ok('location label respects word filter',
      !j.threads.find(t=>t.id===ctid).messages.find(m=>m.id===locLabelMsg).location.label.includes('همسة'));
    await call('/settings/word-filter',{words:[]},T1.token);
    // Delete for me: hidden for deleter only.
    [s,j]=await call('/threads/delete-message',{threadId:ctid,messageId:secretMsg,scope:'me'},T1.token);
    ok('delete for me hides mine',s===200&&!j.thread.messages.some(m=>m.id===secretMsg));
    [s,j]=await call('/threads',null,T2.token);
    ok('delete for me keeps other copy',j.threads.find(t=>t.id===ctid).messages.some(m=>m.id===secretMsg));
    [s]=await call('/threads/message',{threadId:ctid,kind:'text',text:'x',replyToId:secretMsg},T1.token);
    ok('reply to deleted-for-me rejected',s===400);
    [s]=await call('/threads/react',{threadId:ctid,messageId:secretMsg,reaction:'❤️'},T1.token);
    ok('react to deleted-for-me rejected',s===400);
    // Delete for everyone: author only, tombstone clears content everywhere.
    [s]=await call('/threads/delete-message',{threadId:ctid,messageId:locMsg,scope:'everyone'},T1.token);
    ok('delete everyone by non-author refused',s===403);
    [s]=await call('/threads/delete-message',{threadId:ctid,messageId:locMsg,scope:'bogus'},T2.token);
    ok('bad delete scope rejected',s===400);
    [s,j]=await call('/threads/delete-message',{threadId:ctid,messageId:locMsg,scope:'everyone'},T2.token);
    const tomb=j.thread.messages.find(m=>m.id===locMsg);
    ok('delete everyone tombstone clears location+reactions',s===200&&tomb.deletedEveryone===true&&
      tomb.location===null&&tomb.text===''&&tomb.reactions.length===0);
    [s,j]=await call('/threads',null,T1.token);
    const t1view=j.threads.find(t=>t.id===ctid);
    ok('tombstone visible to other, reply preview deleted',
      t1view.messages.find(m=>m.id===locMsg).deletedEveryone===true&&
      t1view.messages.find(m=>m.id===replyMsg).replyTo.preview==='رسالة محذوفة');
    [s]=await call('/threads/react',{threadId:ctid,messageId:locMsg,reaction:'❤️'},T1.token);
    ok('react to tombstone rejected',s===400);
    [s]=await call('/threads/message',{threadId:ctid,kind:'text',text:'x',replyToId:locMsg},T1.token);
    ok('reply to tombstone rejected',s===400);
    [s,j]=await call('/threads/delete-message',{threadId:ctid,messageId:locMsg,scope:'me'},T1.token);
    ok('delete tombstone for me hides it',s===200&&!j.thread.messages.some(m=>m.id===locMsg));
    // Files: allowlisted documents only, name must match type, download card.
    const pdf='data:application/pdf;base64,JVBERi0xLjQK';
    [s,j]=await call('/threads/message',{threadId:ctid,kind:'file',media:pdf,fileName:'../../سيرة ذاتية.pdf'},T2.token);
    const fileMsg=j.messageId; const fm=j.thread.messages.at(-1);
    ok('file sent, name sanitized + size stored',s===200&&fm.kind==='file'&&
      fm.fileName==='سيرة ذاتية.pdf'&&fm.fileSize>0&&fm.media===pdf);
    [s,j]=await call('/matches',null,T1.token);
    ok('matches preview shows file',j.matches.find(m=>m.profile.id===T2.user.id)
      .lastMessage.text.includes('ملف'));
    [s,j]=await call('/threads/message',{threadId:ctid,kind:'text',text:'وصل الملف',replyToId:fileMsg},T1.token);
    ok('reply to file with preview',s===200&&j.thread.messages.at(-1).replyTo.preview.includes('سيرة ذاتية.pdf'));
    [s]=await call('/threads/message',{threadId:ctid,kind:'file',media:'data:text/html;base64,PHNjcmlwdD4=',fileName:'x.html'},T1.token);
    ok('html file rejected',s===400);
    [s]=await call('/threads/message',{threadId:ctid,kind:'file',media:'data:application/x-msdownload;base64,TVo=',fileName:'x.exe'},T1.token);
    ok('executable file rejected',s===400);
    [s]=await call('/threads/message',{threadId:ctid,kind:'file',media:pdf,fileName:'x.docx'},T1.token);
    ok('file name/type mismatch rejected',s===400);
    [s]=await call('/threads/message',{threadId:ctid,kind:'file',media:pdf,fileName:'05551234567.pdf'},T1.token);
    ok('phone in file name filtered',s===400);
    [s]=await call('/threads/message',{threadId:ctid,kind:'file',media:pdf},T1.token);
    ok('file without name rejected',s===400);
    [s,j]=await call('/threads/message',{threadId:ctid,kind:'file',
      media:'data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,UEsDBA==',fileName:'notes.docx'},T1.token);
    ok('docx file sent',s===200&&j.thread.messages.at(-1).fileName==='notes.docx');
    [s,j]=await call('/report',{kind:'message',targetId:fileMsg,reason:'spam'},T1.token);
    ok('report message (file) accepted',s===200);
    [s,j]=await call('/threads/delete-message',{threadId:ctid,messageId:fileMsg,scope:'everyone'},T2.token);
    const ftomb=j.thread.messages.find(m=>m.id===fileMsg);
    ok('delete everyone clears file name+media',s===200&&ftomb.deletedEveryone===true&&
      ftomb.fileName===null&&ftomb.media===null);
    // Unmatch severs all chat mutations.
    await call('/threads/unmatch',{threadId:ctid},T1.token);
    [s]=await call('/threads/react',{threadId:ctid,messageId:stickerMsg,reaction:'❤️'},T1.token);
    ok('react after unmatch refused',s===404||s===403);
    [s]=await call('/threads/delete-message',{threadId:ctid,messageId:stickerMsg,scope:'me'},T1.token);
    ok('delete after unmatch refused',s===404||s===403);

    // Space-UI adapter support endpoints (2026-12-31 original-UI port).
    const Sx1=(await call('/auth/register',{adult:true,alias:'هند الأصلية',age:26,gender:'female',seeking:'male',interests:['سفر','قهوة مختصة','bogus']}))[1];
    ok('space labels + custom interest accepted',Sx1.user.interests.length===3);
    const Sx2=(await call('/auth/register',{adult:true,alias:'كريم الأصلي',age:31,gender:'male',seeking:'female',interests:['travel']}))[1];
    [s,j]=await call('/discover',null,Sx1.token);
    const sxCard=j.profiles.find(x=>x.id===Sx2.user.id);
    ok('legacy code interest matches space label canonically',!!sxCard&&sxCard.compatibility.sharedInterests.length>=1);
    [s,j]=await call('/explore',null,Sx1.token);
    ok('explore blind+same_answer+complete tiles + dailyPrompt',j.tiles.some(t=>t.id==='blind')&&
      j.tiles.some(t=>t.id==='same_answer')&&j.tiles.some(t=>t.id==='complete')&&
      j.dailyPrompt&&Array.isArray(j.dailyPrompt.counts));
    [s]=await call('/daily-prompt',{choice:0},Sx1.token);
    ok('daily prompt answer saved',s===200);
    await call('/daily-prompt',{choice:0},Sx2.token);
    [s,j]=await call('/discover?explore=same_answer',null,Sx1.token);
    ok('same_answer deck finds matching answer',j.profiles.some(x=>x.id===Sx2.user.id));
    [s,j]=await call('/profile/view',{userId:Sx1.user.id},Sx2.token);
    ok('profile view recorded',s===200);
    [s,j]=await call('/profile',null,Sx1.token);
    ok('viewedMeCount + canUndoPass + plusInterest fields',j.viewedMeCount>=1&&'canUndoPass' in j&&'plusInterest' in j);
    [s,j]=await call('/notifications',null,Sx1.token);
    ok('notifications carry actor profile',j.notifications.some(n=>n.actor&&n.actor.alias==='كريم الأصلي'));
    [s]=await call('/pass',{userId:Sx2.user.id},Sx1.token);
    [s,j]=await call('/passes/clear',{},Sx1.token);
    ok('clear passes',s===200);
    [s,j]=await call('/discover',null,Sx1.token);
    ok('cleared pass returns to discover',j.profiles.some(x=>x.id===Sx2.user.id));
    [s,j]=await call('/plus-interest',{plan:'monthly'},Sx1.token);
    ok('plus interest recorded',s===200);
    [s,j]=await call('/auth/recovery/verify',{code:Sx1.recoveryCode},Sx1.token);
    ok('recovery verify true',j.valid===true);
    [s,j]=await call('/auth/recovery/regenerate',{},Sx1.token);
    const sxNewCode=j.recoveryCode;
    ok('recovery regenerate issues new code',s===200&&sxNewCode&&sxNewCode!==Sx1.recoveryCode);
    [s,j]=await call('/auth/recovery/verify',{code:Sx1.recoveryCode},Sx1.token);
    ok('old recovery code invalidated',j.valid===false);
    [s,j]=await call('/safety/date-plan',{withAlias:'كريم الأصلي',when:'غدًا',place:'مقهى عام',note:''},Sx1.token);
    const sxPlanId=j.plan.id;
    [s]=await call('/safety/date-plan/delete',{sxPlanId},Sx1.token);
    ok('date plan delete',s===200);
    [s,j]=await call('/profile',{alias:'هند الجديدة'},Sx1.token);
    ok('alias change with uniqueness',s===200&&j.user.alias==='هند الجديدة');
    [s]=await call('/profile',{alias:'كريم الأصلي'},Sx1.token);
    ok('alias change to taken name refused',s===409);
    [s,j]=await call('/profile',{visible:false},Sx1.token);
    ok('visible flag saved',j.user.visible===false);
    [s,j]=await call('/discover',null,Sx2.token);
    ok('hidden profile leaves discover',!j.profiles.some(x=>x.id===Sx1.user.id));
    await call('/profile',{visible:true},Sx1.token);
    const gif='data:image/gif;base64,R0lGODlhAQABAAAAACw=';
    const introGifUrl='https://media.gifsnap.com/gifs/intro-wave.webp';
    [s,j]=await call('/intro',{userId:Sx2.user.id,kind:'gif',gifUrl:introGifUrl,text:''},Sx1.token);
    ok('gif intro by URL accepted',s===200);
    [s,j]=await call('/matches',null,Sx2.token);
    ok('gif intro delivered with gifUrl',j.intros.some(x=>x.kind==='gif'&&x.gifUrl===introGifUrl));
    const Sx3=(await call('/auth/register',{adult:true,alias:'ليلى قاعدة',age:27,gender:'female',seeking:'male'}))[1];
    [s]=await call('/intro',{userId:Sx2.user.id,kind:'gif',gifUrl:'https://evil.com/x.gif',text:''},Sx3.token);
    ok('gif intro evil URL rejected',s===400);
    [s,j]=await call('/intro',{userId:Sx2.user.id,kind:'gif',media:gif,text:''},Sx3.token);
    ok('gif intro base64 still accepted',s===200);
    [s,j]=await call('/matches',null,Sx2.token);
    ok('gif intro base64 delivered',j.intros.some(x=>x.kind==='gif'&&x.media===gif));

    // --- 2026-12-31 review fixes ---
    const F1=(await call('/auth/register',{adult:true,alias:'فارس إصلاح',age:31,gender:'male',seeking:'female',interests:['ركوب الخيل']}))[1];
    ok('custom interest survives register',F1.user.interests.includes('ركوب الخيل'));
    [s,j]=await call('/profile',{freeTonight:true},F1.token);
    ok('available-tonight toggle on',s===200&&j.user.freeTonight===true);
    [s,j]=await call('/profile',{freeTonight:false},F1.token);
    ok('available-tonight toggle off',s===200&&j.user.freeTonight===false);
    const F2=(await call('/auth/register',{adult:true,alias:'نور إصلاح',age:29,gender:'female',seeking:'male'}))[1];
    // per-story audience: profile=all but story=matches must stay hidden
    await call('/profile',{storyAudience:'all'},F1.token);
    [s,j]=await call('/stories',{text:'للتطابقات فقط',audience:'matches'},F1.token);
    const audStory=j.story.id;
    [s,j]=await call('/stories',null,F2.token);
    ok('per-story matches audience enforced in list',!j.stories.some(x=>x.id===audStory));
    [s]=await call('/stories/view',{storyId:audStory},F2.token);
    ok('per-story matches audience enforced on view',s===403);
    [s]=await call('/stories/react',{storyId:audStory,reaction:'❤️'},F2.token);
    ok('per-story matches audience enforced on react',s===403);
    // blind tile server-blind
    const pngB='data:image/png;base64,iVBORw0KGgo=';
    await call('/profile',{photos:[pngB]},F2.token);
    [s,j]=await call('/discover?explore=blind',null,F1.token);
    const blindP=j.profiles.find(x=>x.id===F2.user.id);
    ok('blind tile: no photo bytes from server',!!blindP&&blindP.photo===null&&
      blindP.photos.length===0&&blindP.voiceIntro===null);
    // approximate location snapped server-side; precise kept only if chosen
    await call('/like',{userId:F2.user.id},F1.token);
    [s,j]=await call('/like',{userId:F1.user.id},F2.token);
    const ftid=j.threadId;
    [s,j]=await call('/threads/message',{threadId:ftid,kind:'location',
      location:{lat:21.422512345,lng:39.826198765,precision:'approximate'}},F1.token);
    const approx=j.thread.messages.at(-1).location;
    ok('approximate location snapped ~1km server-side',s===200&&approx.lat===21.42&&
      approx.lng===39.83&&approx.precision==='approximate');
    [s,j]=await call('/threads/message',{threadId:ftid,kind:'text',text:'مرحبا'},F2.token);
    const repMsg=j.messageId;
    [s]=await call('/report',{kind:'message',targetId:repMsg,reason:'test'},F1.token);
    ok('report message accepted',s===200);
    [s,j]=await call('/stories',{text:'قصة للبلاغ',audience:'all'},F2.token);
    [s]=await call('/report',{kind:'story',targetId:j.story.id,reason:'test'},F1.token);
    ok('report story accepted',s===200);
    [s,j]=await call('/settings/notifications',{view:false,swipes_exhausted:false},F1.token);
    ok('notification prefs view+exhausted saved',s===200&&j.notifPrefs.view===false&&
      j.notifPrefs.swipes_exhausted===false);
    [s]=await call('/translate',{text:'',target:'ar'},F1.token);
    ok('translate empty rejected',s===400);
    [s,j]=await call('/health',null,null);
    ok('health version+persistence truth',j.version==='0.4.0'&&
      j.persistence==='ephemeral-free-tier'&&j.moderationQueue===true);
    [s]=await call('/threads/message',{threadId:ftid,kind:'image',
      media:'data:image/png;base64,R0lGODlh'},F1.token);
    ok('media magic-byte spoof rejected (gif bytes as png)',s===400);

    const home = await (await fetch(base + '/')).text();
    const jsName=(home.match(/assets\/(index-[^"]+\.js)/)||[])[1];
    const cssName=(home.match(/assets\/(index-[^"]+\.css)/)||[])[1];
    ok('space client bundle referenced',!!jsName&&!!cssName);
    const bundle=await (await fetch(base+'/assets/'+jsName)).text();
    const css=await (await fetch(base+'/assets/'+cssName)).text();
    ok('original space UI: wordmark+tagline+emblem',bundle.includes('Hidden')&&
      bundle.includes('إعجابٌ يبدأ برسالة')&&css.includes('.emblem'));
    ok('original space design tokens',css.includes('#13040f')&&css.includes('#f43f6e')&&
      css.includes('IBM Plex Sans Arabic')&&css.includes('Amiri'));
    ok('floating pill nav + svg icons',css.includes('.nav-float')&&bundle.includes('nav-float')&&
      bundle.includes('compass')&&bundle.includes('crown'));
    ok('languages dropdown famous-first',bundle.includes('العربية')&&bundle.includes('English')&&
      bundle.indexOf('العربية')<bundle.indexOf('Français'));
    ok('themes violet+emerald present',css.includes('[data-theme="violet"]')||css.includes('data-theme=violet'));
    ok('plus truthful in UI: no prices, planned note',!bundle.includes('54.99')&&
      !bundle.includes('599.99')&&bundle.includes('قيد التطوير'));
    ok('legal links + report message/story in bundle',bundle.includes('/privacy')&&
      bundle.includes('/child-safety')&&bundle.includes('إبلاغ عن الرسالة')&&
      bundle.includes('إبلاغ عن القصة'));
    ok('languages partial truth in bundle',bundle.includes('ترجمة جزئية'));
    ok('swipe+intro+superlike UI text',bundle.includes('Super Like')&&bundle.includes('سوايب'));
    ok('chat media UI bundle',bundle.includes('getCurrentPosition')&&bundle.includes('openstreetmap.org'));
    ok('login addition for returning users',bundle.includes('تسجيل الدخول'));
    ok('gif picker in bundle (GifSnap search+trending, no local pack)',
      bundle.includes('gifsnap.com/api/v1/gifs/search') &&
      bundle.includes('gifsnap.com/api/v1/gifs/trending') &&
      bundle.includes('GIFs via GifSnap') && !bundle.includes('heart-34c0jr1f'));
    const oldGif = await fetch(base + '/assets/heart-34c0jr1f.gif');
    ok('old reaction gif pack no longer served', oldGif.status === 404);
    ok('no legacy simplified UI',!home.includes('tab-discover')&&!bundle.includes('emojiPanel'));
    console.log(`\n${passed} tests passed`);
  } finally { srv.kill(); }
}
main().catch(e => { console.error('FAIL', e); process.exit(1); });
