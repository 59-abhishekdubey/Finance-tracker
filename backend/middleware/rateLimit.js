// Lightweight in-memory fixed-window rate limiter (no external dependency)
function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 20, message = 'Too many requests, please try again later.' } = {}) {
    const hits = new Map();

    return function rateLimit(req, res, next) {
        const key = `${req.ip || req.socket?.remoteAddress || 'unknown'}:${req.baseUrl || ''}${req.path || ''}`;
        const now = Date.now();
        let bucket = hits.get(key);

        if (!bucket || now >= bucket.resetAt) {
            bucket = { count: 0, resetAt: now + windowMs };
            hits.set(key, bucket);
        }

        bucket.count += 1;
        res.setHeader('X-RateLimit-Limit', String(max));
        res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - bucket.count)));

        if (bucket.count > max) {
            return res.status(429).json({ success: false, error: message });
        }

        // Occasional cleanup to avoid unbounded map growth
        if (hits.size > 5000) {
            for (const [k, v] of hits.entries()) {
                if (now >= v.resetAt) hits.delete(k);
            }
        }

        return next();
    };
}

module.exports = createRateLimiter;
