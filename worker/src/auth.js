import { createRemoteJWKSet, jwtVerify } from 'jose';

export const FIREBASE_JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const UID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

let cachedRemoteJwks = null;

function getDefaultRemoteJwks() {
  if (!cachedRemoteJwks) {
    cachedRemoteJwks = createRemoteJWKSet(new URL(FIREBASE_JWKS_URL), {
      cacheMaxAge: 60 * 60 * 1000,
      cooldownDuration: 30 * 1000
    });
  }
  return cachedRemoteJwks;
}

/**
 * Verifies a Firebase ID Token cryptographically using Google's RS256 public JWKs.
 * Validates signature, algorithm (RS256 only), issuer, audience, expiry, issued-at, and subject UID.
 * Never decodes tokens without signature verification and never accepts client-supplied UIDs.
 */
export async function verifyFirebaseIdToken(
  authHeader,
  {
    projectId,
    jwks = getDefaultRemoteJwks(),
    now = () => Date.now()
  } = {}
) {
  if (!projectId || typeof projectId !== 'string') {
    const err = new Error('Server Firebase project ID is not configured.');
    err.status = 500;
    err.code = 'AUTH_CONFIG_ERROR';
    throw err;
  }

  const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(\S+)$/i) : null;
  if (!match || !match[1]) {
    const err = new Error('Authentication required. Missing Bearer ID token.');
    err.status = 401;
    err.code = 'AUTH_MISSING';
    throw err;
  }

  const token = match[1].trim();
  const segments = token.split('.');
  if (segments.length !== 3) {
    const err = new Error('Malformed Firebase authentication token.');
    err.status = 401;
    err.code = 'AUTH_MALFORMED';
    throw err;
  }

  const nowMs = now();
  const nowSec = Math.floor(nowMs / 1000);

  let payload;
  try {
    const verified = await jwtVerify(token, jwks, {
      algorithms: ['RS256'],
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      currentDate: new Date(nowMs),
      clockTolerance: 5
    });
    payload = verified.payload;
  } catch (verifyErr) {
    const code = verifyErr?.code === 'ERR_JWT_EXPIRED' ? 'AUTH_EXPIRED' : 'AUTH_INVALID';
    const message =
      code === 'AUTH_EXPIRED'
        ? 'Firebase authentication token has expired. Please sign in again.'
        : 'Invalid Firebase authentication token.';
    const err = new Error(message);
    err.status = 401;
    err.code = code;
    throw err;
  }

  // Firebase requires iat and auth_time to be in the past
  if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) {
    const err = new Error('Invalid Firebase token issued-at timestamp.');
    err.status = 401;
    err.code = 'AUTH_INVALID_IAT';
    throw err;
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) {
    const err = new Error('Invalid Firebase token authentication timestamp.');
    err.status = 401;
    err.code = 'AUTH_INVALID_TIME';
    throw err;
  }

  const uid = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  if (!uid || !UID_PATTERN.test(uid)) {
    const err = new Error('Firebase token subject (uid) is missing or invalid.');
    err.status = 401;
    err.code = 'AUTH_INVALID_SUB';
    throw err;
  }

  if (payload.user_id !== undefined && payload.user_id !== uid) {
    const err = new Error('Firebase token identity mismatch.');
    err.status = 401;
    err.code = 'AUTH_IDENTITY_MISMATCH';
    throw err;
  }

  return {
    uid,
    email: typeof payload.email === 'string' ? payload.email : null,
    idToken: token
  };
}
