const SyncRecord = require('../models/SyncRecord');
const { isDBConnected } = require('../config/db');
const { store } = require('../config/memoryStore');

const COLLECTIONS = ['entries', 'accounts', 'goals', 'recurring', 'budgets', 'people'];
const VALID_TYPES = new Set([
    'income', 'expense', 'transfer', 'save', 'invest', 'lend', 'borrow', 'repay'
]);

function isValidIsoDate(val) {
    return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function sanitizeRecord(collectionName, raw) {
    if (!raw || typeof raw !== 'object') return null;
    const id = typeof raw.id === 'string' || typeof raw.id === 'number' ? String(raw.id).trim() : '';
    if (!id || id.length > 120) return null;

    const now = new Date().toISOString();
    const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now;
    const deletedAt = typeof raw.deletedAt === 'string' && raw.deletedAt ? raw.deletedAt : null;

    if (collectionName === 'entries') {
        if (!VALID_TYPES.has(raw.type)) return null;
        const amountPaise = Math.round(Number(raw.amountPaise));
        if (!Number.isFinite(amountPaise) || amountPaise < 0) return null;
        if (!isValidIsoDate(raw.date)) return null;
        return {
            recordId: id,
            updatedAt,
            deletedAt,
            data: {
                id,
                type: raw.type,
                amountPaise,
                accountId: String(raw.accountId || 'acc_bank').slice(0, 80),
                toAccountId: raw.type === 'transfer' && raw.toAccountId ? String(raw.toAccountId).slice(0, 80) : null,
                category: String(raw.category || 'Other').slice(0, 60),
                note: String(raw.note || '').slice(0, 200),
                date: raw.date,
                personId: raw.personId ? String(raw.personId).slice(0, 80) : null,
                repayDirection: raw.repayDirection === 'in' || raw.repayDirection === 'out' ? raw.repayDirection : null,
                goalId: raw.goalId ? String(raw.goalId).slice(0, 80) : null,
                recurringId: raw.recurringId ? String(raw.recurringId).slice(0, 120) : null,
                time: String(raw.time || '').slice(0, 20),
                createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : updatedAt,
                updatedAt,
                deletedAt
            }
        };
    }

    return {
        recordId: id,
        updatedAt,
        deletedAt,
        data: { ...raw, id, updatedAt, deletedAt }
    };
}

function getUserMemMap(userId) {
    const key = String(userId);
    if (!store.syncRecords.has(key)) {
        store.syncRecords.set(key, new Map());
    }
    return store.syncRecords.get(key);
}

// @route   POST /api/sync
// @desc    Two-way sync using updatedAt last-write-wins + soft deletes, strictly per user
// @access  Private
exports.sync = async (req, res) => {
    try {
        const userId = String(req.userId);
        const body = req.body || {};
        const useDb = isDBConnected();
        const serverTime = new Date().toISOString();

        if (useDb) {
            for (const col of COLLECTIONS) {
                const incoming = Array.isArray(body[col]) ? body[col] : [];
                for (const item of incoming) {
                    const clean = sanitizeRecord(col, item);
                    if (!clean) continue;
                    const existing = await SyncRecord.findOne({
                        userId: req.userId,
                        collectionName: col,
                        recordId: clean.recordId
                    });
                    if (!existing || clean.updatedAt >= existing.updatedAt) {
                        await SyncRecord.findOneAndUpdate(
                            { userId: req.userId, collectionName: col, recordId: clean.recordId },
                            {
                                userId: req.userId,
                                collectionName: col,
                                recordId: clean.recordId,
                                updatedAt: clean.updatedAt,
                                deletedAt: clean.deletedAt,
                                data: clean.data
                            },
                            { upsert: true, new: true }
                        );
                    }
                }
            }

            const all = await SyncRecord.find({ userId: req.userId }).lean();
            const snapshot = {};
            for (const col of COLLECTIONS) snapshot[col] = [];
            for (const row of all) {
                if (snapshot[row.collectionName]) {
                    snapshot[row.collectionName].push(row.data);
                }
            }

            return res.json({ success: true, serverTime, snapshot });
        }

        // In-memory mode (tests / local dev without MongoDB)
        const userMap = getUserMemMap(userId);
        for (const col of COLLECTIONS) {
            const incoming = Array.isArray(body[col]) ? body[col] : [];
            for (const item of incoming) {
                const clean = sanitizeRecord(col, item);
                if (!clean) continue;
                const mapKey = `${col}:${clean.recordId}`;
                const existing = userMap.get(mapKey);
                if (!existing || clean.updatedAt >= existing.updatedAt) {
                    userMap.set(mapKey, { collectionName: col, ...clean });
                }
            }
        }

        const snapshot = {};
        for (const col of COLLECTIONS) snapshot[col] = [];
        for (const row of userMap.values()) {
            if (snapshot[row.collectionName]) {
                snapshot[row.collectionName].push(row.data);
            }
        }

        return res.json({ success: true, serverTime, snapshot });
    } catch (error) {
        console.error('Sync Error:', error);
        return res.status(500).json({
            success: false,
            error: process.env.NODE_ENV === 'production' ? 'Sync failed' : error.message
        });
    }
};

// @route   GET /api/sync
// @desc    Pull full snapshot for authenticated user
// @access  Private
exports.pull = async (req, res) => {
    req.body = {};
    return exports.sync(req, res);
};
