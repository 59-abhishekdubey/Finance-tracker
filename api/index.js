// ============================================
// VERCEL SERVERLESS EXPRESS APPLICATION
// ============================================
const path = require('path');
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const connectDB = require('../backend/config/db');
const { isDBConnected } = require('../backend/config/db');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const CSP_HEADER = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'"
].join('; ');

app.use((req, res, next) => {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', CSP_HEADER);
    next();
});

const allowedOrigins = (process.env.FRONTEND_URL || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

app.use(cors({
    origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
    },
    credentials: true
}));

app.use(bodyParser.json({ limit: '5mb' }));
app.use(bodyParser.urlencoded({ extended: true }));

// Health check: awaits cached DB connection when MONGODB_URI is configured
app.get('/api/health', async (req, res) => {
    if (process.env.MONGODB_URI && process.env.SKIP_DB !== 'true') {
        await connectDB({ maxPoolSize: 2, serverSelectionTimeoutMS: 5000 });
    }
    res.json({
        success: true,
        message: 'Finance Tracker API is running',
        dbConnected: isDBConnected(),
        timestamp: new Date().toISOString()
    });
});

// Connect to DB before handling API data routes
app.use('/api', async (req, res, next) => {
    if (process.env.MONGODB_URI && process.env.SKIP_DB !== 'true') {
        const ok = await connectDB({ maxPoolSize: 2, serverSelectionTimeoutMS: 5000 });
        if (!ok) {
            return res.status(503).json({ success: false, error: 'Database temporarily unavailable' });
        }
    }
    return next();
});

app.use('/api/auth', require('../backend/routes/auth'));
app.use('/api/transactions', require('../backend/routes/transactions'));
app.use('/api/budget', require('../backend/routes/budget'));
app.use('/api/ai', require('../backend/routes/ai'));
app.use('/api/sync', require('../backend/routes/sync'));

// Explicitly serve ONLY safe public frontend assets (required when Vercel runs Express serverless)
const rootDir = path.resolve(__dirname, '..');
const staticOpts = { dotfiles: 'ignore', index: false };

app.use('/css', express.static(path.join(rootDir, 'css'), {
    ...staticOpts,
    setHeaders: res => res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
}));
app.use('/js', express.static(path.join(rootDir, 'js'), {
    ...staticOpts,
    setHeaders: res => res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate')
}));
app.use('/assets', express.static(path.join(rootDir, 'assets'), {
    ...staticOpts,
    setHeaders: (res, filePath) => {
        if (/[\\/]vendor[\\/]/.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
        } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
        }
    }
}));

app.get(['/', '/index.html'], (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(rootDir, 'index.html'));
});

app.get('/manifest.webmanifest', (req, res) => {
    res.type('application/manifest+json');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(path.join(rootDir, 'manifest.webmanifest'));
});

app.get('/sw.js', (req, res) => {
    res.type('application/javascript');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.sendFile(path.join(rootDir, 'sw.js'));
});

// 404 handler (blocks /package.json, /server.js, /backend/*, /tests/*, /.env*, etc.)
app.use((req, res) => {
    res.status(404).json({ success: false, error: 'Route not found' });
});

app.use((err, req, res, next) => {
    const isProd = process.env.NODE_ENV === 'production';
    if (!isProd) console.error('Error:', err);
    res.status(err.status || 500).json({
        success: false,
        error: isProd ? 'Internal server error' : (err.message || 'Internal server error')
    });
});

module.exports = app;
