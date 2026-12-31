# HiddenCrush (18+ dating, private build)

Zero-dependency Node server (Whisper pattern) + WebView Android wrapper.
Package `app.hiddencrush.dating`, version 0.4.0 (code 5). **Private test on
Render (hiddencrush-private-test.onrender.com), not published, no payment.**
Billing endpoint locked (503); Plus is in development — no prices, no feature
promises, notify-me interest only (2026-12-31 truthfulness fix).
Name: HiddenCrush, chosen by Amr 2026-12-30. **Conflict note (web check
2026-12-30): 'Hidden Crush' was a floral/romance gift service in 2012
(hiddencrush.com press releases); no current dating app with this exact
name was found in that check, so apparent conflict is lower than the
rejected former name Crushme (exact-name JOYY/Bigo social app). This is
not legal clearance: formal clearance (SAIP/WIPO + store check) is
required before launch.**

## Run / test
```
node server/server.js        # PORT env, default 8788; HIDDENCRUSH_DATA for data file
node tests/test.js           # full API flow tests
bash build.sh                # signed APK + AAB (reuses higost JDK/SDK, read-only)
```

## Features
18+ gate (attestation + age 18–99), alias + recovery code, profile
(alias/age/gender/bio/tags/interests/seeking/photo), discover (gender/age/
interest/tag filters, shared interests first), swipe right=like / left=pass
cards with ✕ / 💬 / ❤ buttons below (both work), one intro message before
match via 💬 (counts as a like; a second is refused; reply or like-back
opens the chat with the intro first), mutual match auto-opens chat,
matched-only chat (text/voice/photo/GIF/video, document files
(PDF/Word/Excel/PowerPoint/TXT/CSV/RTF/ZIP, ≤3.3MB, name must match type,
download-only card; HTML/executables rejected), curated stickers,
explicit-share-only location card, emoji picker, message reactions,
reply-to-message, delete for me / for everyone), undo last pass, who-liked-me,
**Explore tab (Tinder-style tiles)**: intent decks (serious = complete
profiles only, friendship, chat), Free Tonight opt-in (12h, profile toggle),
same city, new here (7 days), with photo, shared interests, personalized
interest tiles (viewer's first); tile counts use the Discover-eligible pool,
tapping a tile opens the filtered swipe deck with a clear-filter banner,
match modal (message/keep swiping), profile photo upload+compression,
intent/city/prompt, photo-blur-until-match + pause (free privacy), 24h stories (text+image,
view/react), report/block/unblock, delete-my-data,
**50 swipes per 24h window** (like/pass/intro each count 1; window starts at
the first swipe and renews 24h later; 429 + quota state when exhausted;
counter + countdown in Discover), **standard notifications** (typed, in-app
bell + unread badge, 30s poll, per-type toggles in Settings, deduped): like ❤, match 💘 (both sides), message 💬,
intro 💬, story reaction, swipes exhausted ⏳, swipes renewed 🔥 (fired
lazily on the next request after the window expires, once). Push (FCM)
sender is not configured yet — notifications are in-app until FCM is wired,
**competitor bundle**: compatibility score with reasons + daily Top Pick,
Super Like (1/24h, prioritized in who-liked-me), up to 6 photos with gallery,
voice intro, profile basics (height/languages/education/job/exercise/smoking),
opening question, daily question, tap-to-pick interests, advanced filters
(intent/city/complete/photo), canonical city aliases (Riyadh=الرياض),
intro controls (off / complete-profiles-only), story audience (all/matches),
all story reactions + story reply via intro, chat typing/read receipts/
icebreaker questions/unmatch, media blur-until-tap, personal word filter,
Share-My-Date plan + check-in, active-recently with privacy toggle,
wow polish (animated gradient logo, beating-heart match hero with
floating hearts, staggered Explore tiles, typing dots, entrance/pop motion;
all disabled under prefers-reduced-motion), per-message report, admin moderation queue endpoints (ADMIN_TOKEN env; suspend/hide/dismiss;
reports preserved on account deletion), Google-Play-limit filter (threats, hate, explicit minors, phone/links,
scam/money requests, explicit sexual solicitation), Languages settings
(famous first; ar/en UI text, others saved pending translation).

## Gaps before launch
- Persistent storage — P0 LIMIT: Render free tier disk is ephemeral (/tmp);
  data is lost on redeploy/restart. No free persistent DB is configured
  (needs an external free DB account + env vars, or a paid Render disk).
  /health reports persistence: ephemeral-free-tier until then.
- Location: shared only when the user taps 📍 and confirms (never automatic,
  no background tracking); Android asks the runtime location permission on
  that tap (second tap after granting). Play data-safety must declare
  optional precise location shared with the matched user (see
  play-store/data-safety.md). Web geolocation needs HTTPS/localhost.
- Moderation staffing/image scanning, anti-Sybil identity (phone/email/Play Integrity), real FCM push — P0 before public launch; admin endpoints exist but need an operator + ADMIN_TOKEN set.
- Phone screenshots for Play listing (icon 512 + feature graphic generated
  in play-store/assets/, adaptive + round launcher icon in the APK), Play Console
  account/products, FCM project, support + child-safety contact emails,
  privacy/terms URLs on the live domain, closed testing (Play requirement
  for new personal accounts), age-verification policy review for target
  countries, moderation queue/admin, translations beyond ar/en.
- Signing backup zip is in release-signing/ — keep private, never share.

Persistence: Cloudflare D1 (kv_store) when HIDDENCRUSH_* D1 env vars are set; see render.yaml.
