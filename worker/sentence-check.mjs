import { createWorkersAiProvider, parseSentenceInput, parseSentenceOutput, ProviderDailyLimitError } from './sentence-provider.mjs';
import { SessionError, accountIdPattern, hasSupabaseAuth, verifiedAccountId } from './session.mjs';

const MINUTE = 60_000;
const DAY = 86_400_000;
const CACHE_TTL = 7 * DAY;
const MAX_BODY_BYTES = 8192;
const fallback = 'Chưa kiểm tra được bằng AI';
const dailyLimit = 'Hôm nay đã hết lượt chấm bằng AI';
const nextUtcDay = now => Math.floor(now / DAY) * DAY + DAY;
const providerFactories = new Map([
  ['workers-ai', env => env.AI && env.DICTA_SENTENCE_AI_MODEL
    ? createWorkersAiProvider(env.AI, env.DICTA_SENTENCE_AI_MODEL) : null],
]);

function positiveInteger(value, fallbackValue) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallbackValue;
}

function errorResult(status, code, error, retryAt) {
  return { status, body: { code, error }, retryAt };
}

function unavailable(code = 'unavailable') {
  return errorResult(503, code, fallback);
}

function respond({ status, body, retryAt, usage }, now = Date.now()) {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (status === 405) headers.Allow = 'POST';
  if (retryAt) headers['Retry-After'] = String(Math.max(1, Math.ceil((retryAt - now) / 1000)));
  if (body.code === 'invalid_output') headers['X-Dicta-Sentence-Output-Invalid'] = '1';
  if (usage?.length) headers['X-Dicta-Sentence-Usage'] = JSON.stringify(usage);
  return Response.json(body, { status, headers });
}

async function readBody(request) {
  if (!request.body || !/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type') ?? '') ||
      Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function handleSentenceCheck(request, env, url) {
  if (request.method !== 'POST') return respond(errorResult(405, 'method', 'Dùng phương thức POST.'));
  if (request.headers.get('Origin') !== url.origin) {
    return respond(errorResult(403, 'origin', 'Yêu cầu cần được gửi từ Dicta.'));
  }
  if (!hasSupabaseAuth(env)) return respond(unavailable());
  try {
    const owner = await verifiedAccountId(request, env, 'Hãy đăng nhập để chấm câu bằng AI.');
    const input = parseSentenceInput(await readBody(request));
    if (!input) return respond(errorResult(400, 'invalid_input', 'Kiểm tra lại từ và câu ví dụ.'));
    if (!env.SENTENCE_GATE || !providerFactories.has(env.DICTA_SENTENCE_AI_PROVIDER)) {
      return respond(unavailable());
    }
    const gate = env.SENTENCE_GATE.get(env.SENTENCE_GATE.idFromName('sentence-check-v1'));
    return await gate.fetch('https://sentence-check.internal/', {
      method: 'POST', body: JSON.stringify({ owner, input }),
    });
  } catch (error) {
    if (error instanceof SessionError) return respond(errorResult(error.status, 'session', error.message));
    return respond(unavailable());
  }
}

async function hash(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

function normalizeText(value) {
  return value.normalize('NFC').replace(/\s+/gu, ' ').trim();
}

export class SentenceChecks {
  constructor(ctx, env, { now = Date.now, timeoutMs = 10_000 } = {}) {
    this.storage = ctx.storage;
    this.sql = ctx.storage.sql;
    this.now = now;
    this.timeoutMs = timeoutMs;
    this.userDaily = positiveInteger(env.DICTA_SENTENCE_USER_DAILY_LIMIT, 30);
    this.userMinute = positiveInteger(env.DICTA_SENTENCE_USER_MINUTE_LIMIT, 5);
    this.globalDaily = positiveInteger(env.DICTA_SENTENCE_GLOBAL_DAILY_LIMIT, 100);
    this.provider = providerFactories.get(env.DICTA_SENTENCE_AI_PROVIDER)?.(env);
    this.providerKey = [env.DICTA_SENTENCE_AI_PROVIDER, env.DICTA_SENTENCE_AI_MODEL];
    this.inFlight = new Map();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sentence_state (
      key TEXT PRIMARY KEY, value TEXT NOT NULL, expires_at INTEGER NOT NULL
    )`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS sentence_state_expiry ON sentence_state (expires_at)');
  }

  read(key, now) {
    const [row] = this.sql.exec('SELECT value FROM sentence_state WHERE key = ? AND expires_at > ?', key, now).toArray();
    return row ? JSON.parse(row.value) : undefined;
  }

  write(key, value, expiresAt) {
    this.sql.exec(`INSERT INTO sentence_state (key, value, expires_at) VALUES (?, ?, ?)
      ON CONFLICT (key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at`,
    key, JSON.stringify(value), expiresAt);
  }

  reserve(owner, retry = false) {
    const now = this.now();
    const reset = nextUtcDay(now);
    return this.storage.transactionSync(() => {
      this.sql.exec('DELETE FROM sentence_state WHERE expires_at <= ?', now);
      const globalUses = this.read('global', now) ?? 0;
      if (this.read('provider-exhausted', now) || globalUses >= this.globalDaily) {
        return errorResult(429, 'daily_limit', dailyLimit, reset);
      }
      if (!retry) {
        const dailyKey = 'day:' + owner;
        const daily = this.read(dailyKey, now) ?? 0;
        if (daily >= this.userDaily) return errorResult(429, 'daily_limit', dailyLimit, reset);
        const minuteKey = 'minute:' + owner;
        const minute = (this.read(minuteKey, now) ?? []).filter(time => time > now - MINUTE);
        if (minute.length >= this.userMinute) {
          return errorResult(429, 'minute_limit', 'Bạn đã chấm quá nhanh. Hãy thử lại sau ít giây.', minute[0] + MINUTE);
        }
        this.write(dailyKey, daily + 1, reset);
        this.write(minuteKey, [...minute, now], now + MINUTE);
      }
      this.write('global', globalUses + 1, reset);
      return null;
    });
  }

  async armCacheExpiry() {
    const [row] = this.sql.exec("SELECT min(expires_at) AS due FROM sentence_state WHERE key LIKE 'cache:%'").toArray();
    if (row?.due == null) return;
    const existing = await this.storage.getAlarm();
    if (existing === null || existing > row.due) await this.storage.setAlarm(row.due);
  }

  async alarm() {
    this.sql.exec('DELETE FROM sentence_state WHERE expires_at <= ?', this.now());
    await this.armCacheExpiry();
  }

  async check(owner, input, cacheKey) {
    const denial = this.reserve(owner);
    if (denial) return denial;
    const controller = new AbortController();
    const usage = [];
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('Sentence provider deadline'));
      }, this.timeoutMs);
    });
    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const raw = await Promise.race([this.provider.run(input, {
          signal: controller.signal, onUsage: entry => usage.push(entry),
        }), deadline]);
        const result = parseSentenceOutput(raw);
        if (result) {
          this.write(cacheKey, result, this.now() + CACHE_TTL);
          await this.armCacheExpiry();
          return { status: 200, body: result, usage };
        }
        if (!attempt) {
          const retryDenial = this.reserve(owner, true);
          if (retryDenial) return { ...retryDenial, usage };
        }
      }
      return { ...unavailable('invalid_output'), usage };
    } catch (error) {
      if (error instanceof ProviderDailyLimitError) {
        const reset = nextUtcDay(this.now());
        this.write('provider-exhausted', true, reset);
        return { ...errorResult(429, 'daily_limit', dailyLimit, reset), usage };
      }
      return { ...unavailable(), usage };
    } finally {
      clearTimeout(timer);
    }
  }

  async fetch(request) {
    if (request.method !== 'POST' || !this.provider) return respond(unavailable());
    try {
      const { owner, input } = await request.json();
      if (!accountIdPattern.test(owner) || !input) return respond(unavailable());
      const ownerKey = await hash(owner.toLowerCase());
      const cacheKey = 'cache:' + await hash(JSON.stringify([
        1, ownerKey, this.providerKey, normalizeText(input.word).toLowerCase(),
        normalizeText(input.meaningVi), normalizeText(input.sentence),
      ]));
      const cached = this.read(cacheKey, this.now());
      if (cached) return respond({ status: 200, body: cached });
      const pending = this.inFlight.get(cacheKey);
      if (pending) return respond({ ...await pending, usage: undefined }, this.now());
      const check = this.check(ownerKey, input, cacheKey);
      this.inFlight.set(cacheKey, check);
      try {
        return respond(await check, this.now());
      } finally {
        this.inFlight.delete(cacheKey);
      }
    } catch {
      return respond(unavailable());
    }
  }
}
