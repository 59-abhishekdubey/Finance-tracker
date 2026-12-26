// ============================================
// VERCEL SERVERLESS EXPRESS APPLICATION
// ============================================
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const mongoose = require('mongoose');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
});

let connectPromise = null;
async function ensureDB() {
    if (mongoose.connection.readyState === 1) return true;
    if (!process.env.MONGODB_URI) return false;
    if (!connectPromise) {
        connectPromise = mongoose.connect(process.env.MONGODB_URI, {
            maxPoolSize: 2,
            serverSelectionTimeoutMS: 5000
        }).catch(err => {
            connectPromise = null;
            throw err;
        });
    }
    await connectPromise;
    return true;
}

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

// Health check (does not require DB)
app.get('/api/health', (req, res) => {
    res.json({
        success: true,
        message: 'Finance Tracker API is running',
        dbConnected: mongoose.connection.readyState === 1,
        timestamp: new Date().toISOString()
    });
});

// Connect to DB before handling data routes
app.use('/api', async (req, res, next) => {
    try {
        await ensureDB();
        next();
    } catch (err) {
        console.error('Serverless DB connection error:', err.message);
        res.status(503).json({ success: false, error: 'Database temporarily unavailable' });
    }
});

app.use('/api/auth', require('../backend/routes/auth'));
app.use('/api/transactions', require('../backend/routes/transactions'));
app.use('/api/budget', require('../backend/routes/budget'));
app.use('/api/ai', require('../backend/routes/ai'));
app.use('/api/sync', require('../backend/routes/sync'));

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
