require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const connectDB = require('./backend/config/db');

// Import routes
const authRoutes = require('./backend/routes/auth');
const transactionRoutes = require('./backend/routes/transactions');
const budgetRoutes = require('./backend/routes/budget');
const aiRoutes = require('./backend/routes/ai');
const syncRoutes = require('./backend/routes/sync');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers (mirror vercel.json for local/Node hosting)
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

// Connect to MongoDB (gracefully runs in-memory if unreachable)
connectDB();

// Restricted CORS
const allowedOrigins = (process.env.FRONTEND_URL || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

app.use(cors({
    origin(origin, callback) {
        // Same-origin / server-to-server / curl requests have no Origin header
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
            return callback(null, true);
        }
        return callback(null, false);
    },
    credentials: true
}));

app.use(bodyParser.json({ limit: '5mb' }));
app.use(bodyParser.urlencoded({ extended: true }));

// Request logging (development only)
if (process.env.NODE_ENV === 'development') {
    app.use((req, res, next) => {
        console.log(`${req.method} ${req.path}`);
        next();
    });
}

// Health check endpoints
app.get('/health', (req, res) => {
    res.json({
        success: true,
        message: 'Finance Tracker API is running',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV
    });
});
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'Finance Tracker API is running',
        timestamp: new Date().toISOString(),
        environment: process.env.NODE_ENV
    });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/budget', budgetRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/sync', syncRoutes);

// Explicitly serve ONLY safe public frontend files (never expose server.js, .env, backend/, package.json)
const rootDir = __dirname;
const staticOpts = { dotfiles: 'ignore', index: false };
app.use('/css', express.static(path.join(rootDir, 'css'), staticOpts));
app.use('/js', express.static(path.join(rootDir, 'js'), staticOpts));
app.use('/assets', express.static(path.join(rootDir, 'assets'), staticOpts));

app.get(['/', '/index.html'], (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(rootDir, 'index.html'));
});
app.get('/manifest.webmanifest', (req, res) => {
    res.type('application/manifest+json');
    res.sendFile(path.join(rootDir, 'manifest.webmanifest'));
});
app.get('/sw.js', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(path.join(rootDir, 'sw.js'));
});

// 404 handler (blocks any request to /server.js, /.env, /backend/*, etc.)
app.use((req, res) => {
    res.status(404).json({
        success: false,
        error: 'Route not found'
    });
});

// Global error handler (never leak stack traces or internal details in production)
app.use((err, req, res, next) => {
    const isProd = process.env.NODE_ENV === 'production';
    if (!isProd) console.error('Server Error:', err);
    res.status(err.status || 500).json({
        success: false,
        error: isProd ? 'Internal server error' : (err.message || 'Internal server error'),
        ...(isProd ? {} : { stack: err.stack })
    });
});

const PORT = process.env.PORT || 5000;
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Finance Tracker server running on http://localhost:${PORT}`);
    });
}

process.on('unhandledRejection', err => {
    console.error('Unhandled Promise Rejection:', err?.message || err);
});

module.exports = app;
