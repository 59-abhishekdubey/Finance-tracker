const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const authMiddleware = require('../middleware/auth');
const createRateLimiter = require('../middleware/rateLimit');

const aiLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.AI_RATE_LIMIT || 20),
    message: 'Advisor rate limit reached. Please wait a few minutes.'
});

router.post('/chat', authMiddleware, aiLimiter, aiController.chat);

module.exports = router;
