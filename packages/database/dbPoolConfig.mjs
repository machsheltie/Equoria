const parseNumber = (value) => {
  const parsed = Number.parseInt(value || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const getPoolConfig = (env = process.env) => {
  const isTestEnv = env.NODE_ENV === 'test' || env.JEST_WORKER_ID !== undefined;

  const defaults = {
    // Production (Equoria-cmw85.10): one Railway process connects directly to
    // Railway Postgres (no external pooler). The game earns nothing, so the
    // database stays on its current plan (owner ruling 2026-10-26: no added hosting costs) and
    // the app keeps a small pool. Revisit only if real play shows pool
    // exhaustion (Prisma P2024). DB_POOL_SIZE overrides this in production, and
    // a connection_limit already present in DATABASE_URL wins over both.
    // docs/devops-cicd.md "Runtime scaling guardrails" records the same budget.
    //
    // Test mode (Equoria-6s3fl): 3 per worker — the SAME size as production.
    // The previous value of 1 was chosen to keep chained/overlapping Jest runs
    // under a believed "~25 max_connections" ceiling. That ceiling was a stale
    // Railway-era assumption that does NOT hold: the test DB is local
    // (postgresql://…@localhost:5432/equoria_test, max_connections=100), and CI runs
    // each shard against its OWN isolated postgres:15 service (also
    // max_connections=100, never shared across shards). Worst realistic load —
    // 6 workers (50% of 12 cores) × 3 overlapping runs × 1 conn = 18 — was
    // already an order of magnitude under 100, so 1-per-worker bought no
    // headroom; it only STARVED the pool. A connection_limit of 1 cannot serve
    // a single request that needs two connections at once (e.g.
    // Promise.all([findUnique, findUnique]) or an interactive $transaction with
    // a concurrent read): the second acquire waits out pool_timeout (30 s) and
    // throws Prisma P2024 "Timed out fetching a new connection" — the transient
    // flake class tracked in Equoria-6s3fl (clubController.transferLeadership et
    // al). Matching production's 3 removes that self-contention while staying
    // far under the real 100 ceiling (6 workers × 3 = 18; even 3 overlapping
    // runs = 54). Override with TEST_DB_POOL_SIZE for a capacity-constrained
    // environment.
    // Three connections is a deliberate budget: the nightly jobs and the request
    // path share it, and every locked cron job holds one in its advisory-lock
    // transaction for the whole run. A request that times out (408,
    // backend/middleware/resourceManagement.mjs) does NOT free its connection —
    // the query or transaction finishes on its own (Equoria-cmw85.40).
    connection_limit: 3,
    pool_timeout: 30,
    connect_timeout: 30,
  };

  if (isTestEnv) {
    return {
      connection_limit: parseNumber(env.TEST_DB_POOL_SIZE) || defaults.connection_limit,
      pool_timeout: parseNumber(env.TEST_DB_POOL_TIMEOUT) || defaults.pool_timeout,
      connect_timeout: parseNumber(env.TEST_DB_CONNECT_TIMEOUT) || defaults.connect_timeout,
    };
  }

  const poolSize = parseNumber(env.DB_POOL_SIZE);
  const poolTimeout = parseNumber(env.DB_POOL_TIMEOUT);
  const connectTimeout = parseNumber(env.DB_CONNECT_TIMEOUT);

  const hasOverrides = poolSize || poolTimeout || connectTimeout;

  if (env.NODE_ENV === 'production') {
    return {
      connection_limit: poolSize || defaults.connection_limit,
      pool_timeout: poolTimeout || defaults.pool_timeout,
      connect_timeout: connectTimeout || defaults.connect_timeout,
    };
  }

  if (!hasOverrides) {
    return null;
  }

  return {
    connection_limit: poolSize,
    pool_timeout: poolTimeout,
    connect_timeout: connectTimeout,
  };
};

export const buildDatabaseUrl = (baseUrl, env = process.env) => {
  if (!baseUrl) {
    return baseUrl;
  }

  const poolConfig = getPoolConfig(env);
  if (!poolConfig) {
    return baseUrl;
  }

  const url = new URL(baseUrl);
  Object.entries(poolConfig).forEach(([key, value]) => {
    if (!value) return;
    if (!url.searchParams.has(key)) {
      url.searchParams.set(key, String(value));
    }
  });

  // A hosted transaction-mode pooler listens on port 6543, where Prisma requires
  // pgbouncer=true to disable prepared statements. Railway Postgres, which
  // production uses, never matches this hostname (Equoria-nouyw).
  const isTransactionModePooler =
    url.hostname.includes('pooler.supabase.com') && url.port === '6543';
  if (isTransactionModePooler && !url.searchParams.has('pgbouncer')) {
    url.searchParams.set('pgbouncer', 'true');
  }

  return url.toString();
};

export default {
  getPoolConfig,
  buildDatabaseUrl,
};
