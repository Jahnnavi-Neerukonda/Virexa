export const ROUTE_LIMITS = {
  ai: { perMinute: 20, perDay: 250 },
  upload: { perMinute: 15, perDay: 150 },
  read: { perMinute: 60, perDay: 1000 },
  delete: { perMinute: 20, perDay: 200 },
  reconcile: { perMinute: 10, perDay: 100 }
};

export const DEFAULT_PER_MINUTE_LIMIT = 20;
export const DEFAULT_DAILY_LIMIT = 250;

/**
 * Distributed Upstash Redis REST rate limiter with EXPLICIT FAIL-CLOSED behavior in production.
 * In-memory isolate counters are permitted ONLY when explicitly enabled for local dev/unit tests.
 */
export function createRateLimiter({
  upstashUrl = '',
  upstashToken = '',
  allowLocalFallback = false,
  routeLimits = ROUTE_LIMITS,
  fetchImpl = fetch,
  now = () => Date.now(),
  perMinuteLimit = undefined,
  dailyLimit = undefined
} = {}) {
  const localMinuteBuckets = new Map();
  const localDailyBuckets = new Map();

  function getLimitsForRoute(routeType) {
    const base = routeLimits[routeType] || routeLimits.ai;
    return {
      perMinute: perMinuteLimit ?? base.perMinute,
      perDay: dailyLimit ?? base.perDay
    };
  }

  function checkLocal(uid, routeType) {
    const limits = getLimitsForRoute(routeType);
    const currentMs = now();
    const windowStart = currentMs - 60 * 1000;
    const minKey = `${routeType}:${uid}`;
    const recent = (localMinuteBuckets.get(minKey) || []).filter(ts => ts > windowStart);

    if (recent.length >= limits.perMinute) {
      const oldest = recent[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + 60 * 1000 - currentMs) / 1000));
      return {
        allowed: false,
        status: 429,
        retryAfterSeconds,
        reason: `Rate limit exceeded (${limits.perMinute} ${routeType} requests/minute). Please wait ${retryAfterSeconds}s.`
      };
    }

    const dateKey = new Date(currentMs).toISOString().split('T')[0];
    const dayKey = `${routeType}:${uid}_${dateKey}`;
    const dailyCount = localDailyBuckets.get(dayKey) || 0;
    if (dailyCount >= limits.perDay) {
      return {
        allowed: false,
        status: 429,
        retryAfterSeconds: 3600,
        reason: `Daily ${routeType} quota reached (${limits.perDay} requests/day).`
      };
    }

    recent.push(currentMs);
    localMinuteBuckets.set(minKey, recent);
    localDailyBuckets.set(dayKey, dailyCount + 1);

    if (localDailyBuckets.size > 1000) {
      for (const key of localDailyBuckets.keys()) {
        if (!key.endsWith(`_${dateKey}`)) {
          localDailyBuckets.delete(key);
        }
      }
    }

    return { allowed: true, backend: 'local_dev_only' };
  }

  async function checkRedis(uid, routeType) {
    const limits = getLimitsForRoute(routeType);
    const currentMs = now();
    const minuteWindow = Math.floor(currentMs / 60000);
    const dateKey = new Date(currentMs).toISOString().split('T')[0];

    const minKey = `virexa:rl:${routeType}:${uid}:m:${minuteWindow}`;
    const dayKey = `virexa:rl:${routeType}:${uid}:d:${dateKey}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const resp = await fetchImpl(`${upstashUrl.replace(/\/+$/, '')}/pipeline`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${upstashToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([
          ['INCR', minKey],
          ['EXPIRE', minKey, 120],
          ['INCR', dayKey],
          ['EXPIRE', dayKey, 172800]
        ]),
        signal: controller.signal
      });

      if (!resp.ok) {
        return {
          allowed: false,
          status: 503,
          failClosed: true,
          reason: 'Distributed rate limiter unavailable. Request blocked cleanly.'
        };
      }

      const results = await resp.json().catch(() => null);
      const minCount = Number(results?.[0]?.result);
      const dayCount = Number(results?.[2]?.result);
      if (!Number.isFinite(minCount) || !Number.isFinite(dayCount)) {
        return {
          allowed: false,
          status: 503,
          failClosed: true,
          reason: 'Invalid rate-limiter state response. Request blocked cleanly.'
        };
      }

      if (minCount > limits.perMinute) {
        const elapsedSec = Math.floor((currentMs % 60000) / 1000);
        const retryAfterSeconds = Math.max(1, 60 - elapsedSec);
        return {
          allowed: false,
          status: 429,
          retryAfterSeconds,
          reason: `Rate limit exceeded (${limits.perMinute} ${routeType} requests/minute). Please wait ${retryAfterSeconds}s.`
        };
      }

      if (dayCount > limits.perDay) {
        return {
          allowed: false,
          status: 429,
          retryAfterSeconds: 3600,
          reason: `Daily ${routeType} quota reached (${limits.perDay} requests/day).`
        };
      }

      return { allowed: true, backend: 'upstash_redis' };
    } catch {
      return {
        allowed: false,
        status: 503,
        failClosed: true,
        reason: 'Distributed rate limiter unreachable. Failing closed for security.'
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function checkAndConsume(uid, routeType = 'ai') {
    if (!uid) {
      return { allowed: false, status: 401, retryAfterSeconds: 60, reason: 'Missing user identity.' };
    }

    const hasRedis = Boolean(upstashUrl && upstashToken);
    if (hasRedis) {
      return await checkRedis(uid, routeType);
    }

    // Never silently downgrade production protection to isolate memory
    if (allowLocalFallback) {
      return checkLocal(uid, routeType);
    }

    return {
      allowed: false,
      status: 503,
      failClosed: true,
      reason: 'Distributed rate limiter is not configured. Production endpoints fail closed.'
    };
  }

  return { checkAndConsume };
}

export function createRateLimiterFromEnv(env = {}, options = {}) {
  const upstashUrl = (env.UPSTASH_REDIS_REST_URL || '').trim();
  const upstashToken = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  const isLocalDev = env.ENVIRONMENT === 'development' && env.ALLOW_LOCAL_RATE_LIMITER === 'true';

  return createRateLimiter({
    upstashUrl,
    upstashToken,
    allowLocalFallback: Boolean(options.allowLocalFallback ?? isLocalDev),
    fetchImpl: options.fetchImpl || fetch,
    now: options.now || (() => Date.now()),
    perMinuteLimit: options.perMinuteLimit,
    dailyLimit: options.dailyLimit
  });
}
