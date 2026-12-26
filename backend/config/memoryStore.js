const crypto = require('crypto');

const store = {
    users: new Map(),
    budgets: new Map(),
    transactions: new Map(),
    syncRecords: new Map() // userId -> Map(`${collection}:${recordId}` -> record)
};

const createId = () => crypto.randomBytes(12).toString('hex');

module.exports = { store, createId };
