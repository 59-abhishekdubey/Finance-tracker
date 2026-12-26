const mongoose = require('mongoose');

const syncRecordSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    collectionName: {
        type: String,
        required: true,
        enum: ['entries', 'accounts', 'goals', 'recurring', 'budgets', 'people'],
        index: true
    },
    recordId: {
        type: String,
        required: true
    },
    updatedAt: {
        type: String,
        required: true
    },
    deletedAt: {
        type: String,
        default: null
    },
    data: {
        type: mongoose.Schema.Types.Mixed,
        required: true
    }
}, { timestamps: false });

syncRecordSchema.index({ userId: 1, collectionName: 1, recordId: 1 }, { unique: true });

module.exports = mongoose.model('SyncRecord', syncRecordSchema);
