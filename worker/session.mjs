export const accountIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export class SessionError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function hasSupabaseAuth(env) {
  return /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(env.SUPABASE_URL ?? '') &&
    /^sb_publishable_[\w-]+$/.test(env.SUPABASE_PUBLISHABLE_KEY ?? '');
}

export async function verifiedAccountId(request, env, signInMessage) {
  const token = request.headers.get('Authorization');
  if (!/^Bearer [A-Za-z0-9._-]+$/.test(token ?? '') || token.length > 12000) {
    throw new SessionError(401, signInMessage);
  }
  const login = await fetch(env.SUPABASE_URL + '/auth/v1/user', {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, Authorization: token },
    redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  if (!login.ok) {
    if (login.status >= 500) throw new SessionError(503, 'Tạm thời chưa xác minh được tài khoản.');
    throw new SessionError(401, 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.');
  }
  const { id } = await login.json();
  if (typeof id !== 'string' || !accountIdPattern.test(id)) {
    throw new SessionError(401, 'Phiên đăng nhập không hợp lệ.');
  }
  return id;
}
