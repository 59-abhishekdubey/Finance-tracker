const mongoose = require('mongoose');

const isDBConnected = () => mongoose.connection.readyState === 1;

const connectDB = async () => {
    if (!process.env.MONGODB_URI || process.env.SKIP_DB === 'true') {
        console.warn('⚠️  Running without MongoDB (in-memory mode)');
        return false;
    }

    try {
        const conn = await mongoose.connect(process.env.MONGODB_URI, {
            serverSelectionTimeoutMS: 3000
        });

        console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
        console.log(`📊 Database: ${conn.connection.name}`);
        return true;

    } catch (error) {
        console.warn(`⚠️  MongoDB unavailable (${error.message}). Running in in-memory mode.`);
        return false;
    }
};

module.exports = connectDB;
module.exports.isDBConnected = isDBConnected;
