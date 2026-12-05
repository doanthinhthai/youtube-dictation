import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import current from '../worker/auth.mjs';

const revision = 'c3525ee';
const cwd = fileURLToPath(new URL('../', import.meta.url));
const atMain = path => execFileSync('git', ['show', `${revision}:${path}`], { cwd, encoding: 'utf8' });
const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const baseline = (await import(moduleUrl(atMain('worker/auth.mjs')
  .replace('./lessons.mjs', moduleUrl(atMain('worker/lessons.mjs')))))).default;

const origin = 'https://dicta.example';
const id = '1f100000-0000-4000-8000-000000000001';
const owner = '1f100000-0000-4000-8000-000000000002';
const root = '/api/lessons';
const draft = {
  id, title: 'Practice', transcript: 'Good morning.', youtubeId: 'M7lc1UVf-VE',
  segments: [{ text: 'Good morning.', start: null, end: null }],
};
const credentials = { username: 'dicta_test', password: 'fixture-password' };
const lessonEnv = {
  SUPABASE_URL: 'https://dicta-test.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  SUPABASE_SECRET_KEY: 'sb_secret_fixture',
};
const audioPath = `${owner}/${'a'.repeat(64)}.mp3`;
const rpcResponses = {
  create_lesson: { id, pending: false }, begin_upload: { audioPath, lease: id, bytes: 3 },
  finish_upload: { id, pending: false }, update_timing: { id }, begin_delete: { audioPath },
  finish_delete: true, reconcile_uploads: [{ id, audioPath }],
};
const cases = [
  ['config success', 'GET', '/api/auth/config', 200],
  ['config invalid method', 'POST', '/api/auth/config', 405],
  ['config missing key', 'GET', '/api/auth/config', 503, { configured: false }],
  ['username success', 'POST', '/api/auth/username-login', 200, { payload: credentials }],
  ['username invalid method', 'GET', '/api/auth/username-login', 405],
  ['username invalid origin', 'POST', '/api/auth/username-login', 403, { origin: 'https://other.example' }],
  ['username missing key', 'POST', '/api/auth/username-login', 503, { configured: false, payload: credentials }],
  ['username invalid input', 'POST', '/api/auth/username-login', 400, { payload: {} }],
  ['username rate limited', 'POST', '/api/auth/username-login', 429, { limited: true, payload: credentials }],
  ['username not found', 'POST', '/api/auth/username-login', 401, { lookup: null, payload: credentials }],
  ...[400, 401, 422, 429, 500].map(status => [`username upstream ${status}`, 'POST', '/api/auth/username-login',
    status === 500 ? 503 : status === 429 ? 429 : 401, { passwordStatus: status, payload: credentials }]),
  ['username lookup unavailable', 'POST', '/api/auth/username-login', 503, { lookupStatus: 500, payload: credentials }],
  ['create YouTube', 'POST', root, 201, { payload: draft }],
  ['create audio', 'POST', root, 201, { payload: { ...draft, youtubeId: undefined, audio: { bytes: 3, mime: 'audio/mpeg' } } }],
  ['invalid draft UUID', 'POST', root, 422, { payload: { ...draft, id: 'invalid' } }],
  ['upload audio', 'PUT', `${root}/${id}/audio`, 200, { payload: Uint8Array.of(1, 2, 3) }],
  ['update timing', 'PATCH', `${root}/${id}`, 200, { payload: { timing: [{ start: 0, end: 1 }] } }],
  ['delete lesson', 'DELETE', `${root}/${id}`, 200],
  ['recover uploads', 'POST', `${root}/recover`, 200],
  ['unsupported lesson method', 'GET', root, 405],
  ['invalid lesson origin', 'POST', root, 403, { origin: 'https://other.example', payload: draft }],
  ['missing session', 'POST', root, 401, { token: '', payload: draft }],
  ['missing session on recovery', 'POST', `${root}/recover`, 401, { token: '' }],
  ['expired session', 'POST', root, 401, { token: 'expired', authStatus: 401, payload: draft }],
  ['Supabase auth forbidden', 'POST', root, 401, { authStatus: 403, payload: draft }],
  ['Supabase auth rate limit', 'POST', root, 401, { authStatus: 429, payload: draft }],
  ['Supabase auth unavailable', 'POST', root, 503, { authStatus: 500, payload: draft }],
  ['Supabase auth malformed account', 'POST', root, 401, { account: 'invalid', payload: draft }],
  ['Supabase auth network error', 'POST', root, 503, { authThrows: true, payload: draft }],
  ['Supabase lesson quota', 'POST', root, 409, { rpcError: 'PROJECT_AUDIO_QUOTA', payload: draft }],
  ['Supabase lesson outage', 'POST', root, 503, { rpcError: 'upstream_error', payload: draft }],
  ['progress proxy absent from Worker', 'POST', '/rest/v1/rpc/dicta_online_apply_progress', 404, { payload: {} }],
  ['session proxy absent from Worker', 'GET', '/auth/v1/user', 404],
];

async function run(t, worker, method, urlPath, options) {
  const { payload, token = 'valid', configured = true } = options;
  const trace = [];
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, init) => {
    const path = new URL(url).pathname;
    const body = init.body instanceof ReadableStream ? await new Response(init.body).text() : init.body;
    trace.push([path, init.method, init.headers, body]);
    if (path === '/auth/v1/user') {
      if (options.authThrows) throw new Error('Offline fixture');
      return Response.json({ id: options.account ?? owner }, { status: options.authStatus ?? 200 });
    }
    if (path === '/rest/v1/rpc/dicta_login_email') {
      return Response.json('lookup' in options ? options.lookup : 'fixture@example.com', { status: options.lookupStatus ?? 200 });
    }
    if (path === '/auth/v1/token') {
      return Response.json({ access_token: 'fixture-access', refresh_token: 'fixture-refresh' }, { status: options.passwordStatus ?? 200 });
    }
    if (path.startsWith('/storage/v1/object/')) return Response.json({});
    const name = path.replace('/rest/v1/rpc/dicta_online_', '');
    if (options.rpcError) return Response.json({ message: options.rpcError }, { status: 400 });
    return Response.json(rpcResponses[name] ?? null);
  });
  const headers = new Headers({ Origin: options.origin ?? origin });
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (payload instanceof Uint8Array) {
    headers.set('Content-Type', 'audio/mpeg');
    headers.set('Content-Length', String(payload.length));
  } else if (payload) headers.set('Content-Type', 'application/json');
  const body = payload instanceof Uint8Array ? payload : payload && JSON.stringify(payload);
  const budget = { limit: async () => ({ success: !options.limited }) };
  const env = {
    ...(configured ? lessonEnv : {}), USERNAME_IP_LIMIT: budget, USERNAME_RATE_LIMIT: budget,
    ASSETS: { fetch: async () => new Response('No such asset', { status: 404 }) },
  };
  try {
    const response = await worker.fetch(new Request(origin + urlPath, { method, headers, body }), env);
    return { status: response.status, headers: [...response.headers], body: await response.text(), trace };
  } finally {
    fetchMock.mock.restore();
  }
}

test('old Worker routes match the c3525ee request/response contract', async t => {
  for (const [label, method, path, status, options = {}] of cases) {
    const expected = await run(t, baseline, method, path, options);
    assert.equal(expected.status, status, label + ' baseline status');
    assert.deepEqual(await run(t, current, method, path, options), expected, label);
  }
});
