const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { isDBConnected } = require('../config/db');
const { store } = require('../config/memoryStore');

const authMiddleware = async (req, res, next) => {
    try {
        // Verify token (strict Bearer extraction + pinned algorithm)
        const authHeader = req.header('Authorization') || '';
        const match = authHeader.match(/^Bearer\s+([^\s]+)$/i);
        const token = match ? match[1] : '';
        
        if (!token) {
            return res.status(401).json({ 
                success: false, 
                error: 'No authentication token provided' 
            });
        }
        
        // Verify token
        const decoded = jwt.verify(token, process.env.JWT_SECRET, {
            algorithms: ['HS256']
        });
        
        // Find user
        const user = isDBConnected()
            ? await User.findById(decoded.userId)
            : store.users.get(decoded.userId);
        
        if (!user) {
            return res.status(401).json({ 
                success: false, 
                error: 'User not found' 
            });
        }
        
        // Attach user to request
        req.user = user;
        req.userId = user._id;
        
        next();
        
    } catch (error) {
        if (error.name === 'JsonWebTokenError') {
            return res.status(401).json({ 
                success: false, 
                error: 'Invalid token' 
            });
        }
        
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ 
                success: false, 
                error: 'Token expired' 
            });
        }
        
        res.status(500).json({ 
            success: false, 
            error: 'Authentication failed' 
        });
    }
};

module.exports = authMiddleware;
