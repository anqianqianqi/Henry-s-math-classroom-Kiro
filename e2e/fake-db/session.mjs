/** Made-up sign-ins: a token in the right shape, signed by nobody. */

const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')

export function sessionFor(userId, email, world) {
  const claims = {
    sub: userId, email, world, aud: 'authenticated', role: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 86_400, app_metadata: {}, user_metadata: {},
  }
  return {
    access_token: `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims)}.made-up`,
    refresh_token: 'made-up-refresh', token_type: 'bearer', expires_in: 86_400, expires_at: claims.exp,
    user: { id: userId, email, aud: claims.aud, role: claims.role, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' },
  }
}

export function readToken(header) {
  try {
    return JSON.parse(Buffer.from(header.replace(/^Bearer /, '').split('.')[1], 'base64url').toString())
  } catch {
    return null
  }
}
