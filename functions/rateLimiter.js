const DEFAULT_PER_MINUTE_LIMIT = 20;
const DEFAULT_DAILY_LIMIT = 250;

/**
 * Creates a per-user rate limiter combining an in-memory sliding window
 * with an optional Firestore-backed daily usage quota.
 */
function createRateLimiter({
  db = null,
  perMinuteLimit = DEFAULT_PER_MINUTE_LIMIT,
  dailyLimit = DEFAULT_DAILY_LIMIT,
  now = () => Date.now()
} = {}) {
  const minuteBuckets = new Map();

  async function checkAndConsume(uid) {
    if (!uid) {
      return { allowed: false, status: 401, retryAfterSeconds: 60, reason: 'Missing user identity.' };
    }

    const currentMs = now();
    const windowStart = currentMs - 60 * 1000;
    const recent = (minuteBuckets.get(uid) || []).filter(ts => ts > windowStart);

    if (recent.length >= perMinuteLimit) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + 60 * 1000 - currentMs) / 1000));
      return {
        allowed: false,
        status: 429,
        retryAfterSeconds,
        reason: `Rate limit exceeded (${perMinuteLimit} AI requests/minute). Please wait ${retryAfterSeconds}s.`
      };
    }

    recent.push(currentMs);
    minuteBuckets.set(uid, recent);

    if (db) {
      const dateKey = new Date(currentMs).toISOString().split('T')[0];
      const docRef = db.collection('rate_limits').doc(`${uid}_${dateKey}`);
      try {
        const result = await db.runTransaction(async (tx) => {
          const snap = await tx.get(docRef);
          const count = snap.exists ? Number(snap.data()?.count || 0) : 0;
          if (count >= dailyLimit) {
            return { allowed: false, count };
          }
          tx.set(
            docRef,
            {
              userId: uid,
              date: dateKey,
              count: count + 1,
              updatedAt: new Date(currentMs).toISOString()
            },
            { merge: true }
          );
          return { allowed: true, count: count + 1 };
        });

        if (!result.allowed) {
          return {
            allowed: false,
            status: 429,
            retryAfterSeconds: 3600,
            reason: `Daily AI usage quota reached (${dailyLimit} requests/day).`
          };
        }
      } catch (err) {
        // Keep in-memory limit enforced; log Firestore quota check issue without leaking secrets
        console.warn('[rateLimiter] Daily quota Firestore check skipped:', err?.message || err);
      }
    }

    return { allowed: true };
  }

  return { checkAndConsume };
}

module.exports = {
  createRateLimiter,
  DEFAULT_PER_MINUTE_LIMIT,
  DEFAULT_DAILY_LIMIT
};
