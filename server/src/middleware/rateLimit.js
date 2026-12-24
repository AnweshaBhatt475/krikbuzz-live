const stores = [];

export function createRateLimiter({ windowMs = 60000, max = 10, message = 'Too many requests' } = {}) {
  const hits = new Map();
  stores.push(hits);

  return (req, res, next) => {
    const key = req.user?.id || req.ip || req.socket?.remoteAddress || 'anon';
    const now = Date.now();
    const prev = hits.get(key) || [];
    const recent = prev.filter((ts) => now - ts < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return res.status(429).json({ error: message });
    }
    recent.push(now);
    hits.set(key, recent);
    return next();
  };
}

export function resetAllRateLimits() {
  for (const store of stores) {
    store.clear();
  }
}
