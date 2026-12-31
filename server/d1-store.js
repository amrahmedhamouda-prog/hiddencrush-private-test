// Cloudflare D1 persistent storage adapter (zero-dependency, REST API).
//
// Render's free-tier disk is ephemeral, so when D1 is configured the whole
// in-memory db object is mirrored as one JSON row:
//   kv_store(key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER)
// under key 'db' — same whole-snapshot approach as the Upstash mirror.
// The local data.json file stays as a fallback/cache either way.
//
// Env (per-app prefix wins, shared names are the fallback so one
// Cloudflare account/token can serve both apps with different databases):
//   <PREFIX>_CLOUDFLARE_ACCOUNT_ID  | CLOUDFLARE_ACCOUNT_ID
//   <PREFIX>_CLOUDFLARE_API_TOKEN   | CLOUDFLARE_API_TOKEN   (needs D1 Edit)
//   <PREFIX>_D1_DATABASE_ID         | D1_DATABASE_ID
// No credential is ever logged or returned.
//
// Known D1 limits: a row/string maxes at ~2 MB and the global Cloudflare
// API rate limit applies, so pushes are debounced/coalesced and an
// oversize snapshot is skipped (local file still saved) with a log line.
'use strict';

const D1_API = 'https://api.cloudflare.com/client/v4';
const MAX_VALUE_BYTES = 1900000; // stay under D1's 2 MB row/string cap

function configFromEnv(prefix, env = process.env) {
  const pick = (prefixed, shared) =>
    String(env[prefixed] || env[shared] || '').trim();
  const accountId = pick(prefix + '_CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_ACCOUNT_ID');
  const apiToken = pick(prefix + '_CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_API_TOKEN');
  const databaseId = pick(prefix + '_D1_DATABASE_ID', 'D1_DATABASE_ID');
  return { accountId, apiToken, databaseId,
    configured: Boolean(accountId && apiToken && databaseId) };
}

function createD1Store(opts = {}) {
  const prefix = opts.prefix || 'APP';
  const cfg = opts.config || configFromEnv(prefix, opts.env || process.env);
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const debounceMs = opts.debounceMs == null ? 1500 : opts.debounceMs;
  const timeoutMs = opts.timeoutMs == null ? 10000 : opts.timeoutMs;
  const log = opts.logger || console;
  const key = opts.key || 'db';

  let tableReady = false;
  let timer = null, busy = false, dirty = false, getDb = null, lastError = null;

  async function query(sql, params = []) {
    const url = D1_API + '/accounts/' + encodeURIComponent(cfg.accountId) +
      '/d1/database/' + encodeURIComponent(cfg.databaseId) + '/query';
    const r = await fetchImpl(url, { method: 'POST',
      headers: { Authorization: 'Bearer ' + cfg.apiToken,
        'Content-Type': 'application/json' },
      body: JSON.stringify({ sql, params }),
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout
        ? AbortSignal.timeout(timeoutMs) : undefined });
    const j = await r.json().catch(() => null);
    const first = j && Array.isArray(j.result) ? j.result[0] : null;
    if (!r.ok || !j || j.success !== true || !first || first.success === false) {
      const msg = (j && j.errors && j.errors[0] && j.errors[0].message) ||
        ('HTTP ' + r.status);
      throw new Error('D1 query failed: ' + msg);
    }
    return first.results || [];
  }

  async function ensureTable() {
    if (tableReady) return;
    await query('CREATE TABLE IF NOT EXISTS kv_store' +
      '(key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER)');
    tableReady = true;
  }

  // Returns the stored db object, or null when unconfigured/empty/error.
  async function load() {
    if (!cfg.configured) return null;
    try {
      await ensureTable();
      const rows = await query(
        'SELECT value, updated_at FROM kv_store WHERE key = ?1', [key]);
      if (!rows.length || !rows[0].value) return null;
      const parsed = JSON.parse(rows[0].value);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    } catch (e) {
      lastError = e.message;
      log.error('[' + prefix + '] D1 load failed, using local file:', e.message);
      return null;
    }
  }

  async function pushNow(db) {
    if (!cfg.configured || !db) return false;
    try {
      const value = JSON.stringify(db);
      if (Buffer.byteLength(value, 'utf8') > MAX_VALUE_BYTES) {
        lastError = 'snapshot exceeds D1 row limit';
        log.error('[' + prefix + '] D1 push skipped: db snapshot is ' +
          Buffer.byteLength(value, 'utf8') + ' bytes (D1 row cap ~2 MB); ' +
          'local file only. Split media out of the db to persist.');
        return false;
      }
      await ensureTable();
      await query('INSERT INTO kv_store(key, value, updated_at) VALUES(?1, ?2, ?3) ' +
        'ON CONFLICT(key) DO UPDATE SET value = excluded.value, ' +
        'updated_at = excluded.updated_at',
        [key, value, String(db._savedAt || Date.now())]);
      lastError = null;
      return true;
    } catch (e) {
      lastError = e.message;
      log.error('[' + prefix + '] D1 push failed (local file saved):', e.message);
      return false;
    }
  }

  async function drain() {
    if (busy) { dirty = true; return; }
    busy = true;
    try {
      do { dirty = false; if (getDb) await pushNow(getDb()); } while (dirty);
    } finally { busy = false; }
  }

  // Debounced async save: call from save() with a getter for the live db.
  function scheduleSave(getter) {
    if (!cfg.configured) return;
    getDb = getter;
    if (busy) { dirty = true; return; }
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; drain(); }, debounceMs);
    if (timer.unref) timer.unref();
  }

  // Best-effort immediate push of the latest scheduled snapshot (shutdown).
  async function flush() {
    if (!cfg.configured) return false;
    clearTimeout(timer); timer = null;
    if (busy) { dirty = true; return false; }
    await drain();
    return !lastError;
  }

  return { configured: cfg.configured,
    persistence: cfg.configured ? 'cloudflare-d1' : null,
    load, pushNow, scheduleSave, flush, query,
    get lastError() { return lastError; } };
}

module.exports = { createD1Store, configFromEnv, MAX_VALUE_BYTES };
