const mongoose = require('mongoose');

const isDBConnected = () => mongoose.connection.readyState === 1;

let connectPromise = null;

function sanitizeErrorMessage(err) {
    const raw = String(err?.message || err || 'Unknown error');
    return raw.replace(/mongodb(\+srv)?:\/\/[^\s'"]+/gi, '[redacted-uri]');
}

const connectDB = async ({ maxPoolSize = 5, serverSelectionTimeoutMS = 5000 } = {}) => {
    if (!process.env.MONGODB_URI || process.env.SKIP_DB === 'true') {
        console.warn('⚠️  Running without MongoDB (in-memory mode)');
        return false;
    }

    if (isDBConnected()) {
        return true;
    }

    if (!connectPromise) {
        connectPromise = mongoose.connect(process.env.MONGODB_URI, {
            maxPoolSize,
            serverSelectionTimeoutMS
        }).then(conn => {
            console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
            console.log(`📊 Database: ${conn.connection.name}`);
            return true;
        }).catch(error => {
            connectPromise = null;
            console.warn(`⚠️  MongoDB unavailable (${error?.name || 'Error'}: ${sanitizeErrorMessage(error)})`);
            return false;
        });
    }

    return connectPromise;
};

module.exports = connectDB;
module.exports.isDBConnected = isDBConnected;
module.exports.sanitizeErrorMessage = sanitizeErrorMessage;
