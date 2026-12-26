// ========== DATA ADAPTER (delegates to js/store.js) ==========
// All money data lives in KoshStore (IndexedDB). This file preserves legacy function names
// while screens migrate to KoshStore directly.

const userBudget = {
    total: 15000,
    needs: 7500,
    wants: 4500,
    savings: 3000
};

// ========== CALCULATIONS ==========

function calculateSpent(transactions) {
    const spent = {
        needs: 0,
        wants: 0,
        savings: 0,
        total: 0
    };

    (transactions || []).forEach(transaction => {
        const type = transaction.type || transaction.transactionType || 'expense';
        if (type === 'expense') {
            const bucket = typeof getCategoryType === 'function'
                ? getCategoryType(transaction.category || 'other')
                : 'wants';
            const amount = Number(transaction.amount || 0);
            if (bucket === 'needs') spent.needs += amount;
            else if (bucket === 'wants') spent.wants += amount;
            spent.total += amount;
        } else if (type === 'save' || type === 'invest') {
            spent.savings += Number(transaction.amount || 0);
        }
    });

    return spent;
}

function getTodaySpending(transactions) {
    const today = getToday();
    return (transactions || [])
        .filter(t => (t.type || t.transactionType) === 'expense' && t.date === today)
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);
}

function getSpendingForDate(transactions, date) {
    return (transactions || [])
        .filter(t => (t.type || t.transactionType) === 'expense' && t.date === date)
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);
}

// ========== STORAGE DELEGATION TO KoshStore ==========

function initStorage() {
    if (typeof KoshStore !== 'undefined') {
        return KoshStore.init();
    }
}

function getData() {
    return {
        version: '2.0',
        transactions: getTransactions(),
        budget: getBudget(),
        lastUpdated: new Date().toISOString()
    };
}

function saveData(data) {
    if (data && data.budget) {
        updateBudget(data.budget);
    }
}

function getTransactions() {
    return KoshStore.listEntries().map(KoshStore.toLegacyTxView);
}

function getBudget() {
    const b = KoshStore.getBudgetRecord();
    return {
        total: KoshStore.fromPaise(b.totalPaise),
        needs: KoshStore.fromPaise(b.needsPaise),
        wants: KoshStore.fromPaise(b.wantsPaise),
        savings: KoshStore.fromPaise(b.savingsPaise)
    };
}

function addTransaction(transaction) {
    const cat = String(transaction.category || 'other').toLowerCase();
    const inferredType = transaction.type && KoshStore.VALID_TYPES.has(transaction.type)
        ? transaction.type
        : (cat === 'savings' ? 'save' : 'expense');

    const entry = KoshStore.addEntry({
        type: inferredType,
        amount: parseFloat(transaction.amount),
        category: transaction.category || 'Other',
        note: sanitizeString(transaction.note || transaction.name || ''),
        date: transaction.date || getToday(),
        accountId: transaction.accountId || 'acc_bank',
        time: transaction.time || new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit'
        })
    });
    return KoshStore.toLegacyTxView(entry);
}

function deleteTransaction(id) {
    return KoshStore.deleteEntry(id);
}

function updateTransaction(id, updates) {
    const updated = KoshStore.updateEntry(id, {
        ...(updates.name !== undefined && { note: sanitizeString(updates.name) }),
        ...(updates.note !== undefined && { note: sanitizeString(updates.note) }),
        ...(updates.amount !== undefined && { amount: parseFloat(updates.amount) }),
        ...(updates.category !== undefined && { category: updates.category }),
        ...(updates.date !== undefined && { date: updates.date }),
        ...(updates.type !== undefined && { type: updates.type }),
        ...(updates.accountId !== undefined && { accountId: updates.accountId })
    });
    return updated ? KoshStore.toLegacyTxView(updated) : null;
}

function updateBudget(newBudget) {
    return KoshStore.saveBudget(newBudget);
}

function resetData() {
    KoshStore.clearInMemoryForLogout();
}

// ========== INCOME FUNCTIONS ==========

function addIncome(income) {
    const entry = KoshStore.addEntry({
        type: 'income',
        amount: parseFloat(income.amount),
        category: income.category || 'Salary',
        note: String(income.note || income.name || '').trim(),
        date: income.date || getToday(),
        accountId: income.accountId || 'acc_bank',
        time: income.time || new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    });
    return KoshStore.toLegacyTxView(entry);
}

function getIncomeTransactions() {
    return getTransactions().filter(t => t.type === 'income');
}

function getExpenseTransactions() {
    return getTransactions().filter(t => t.type === 'expense');
}

function calculateTotalIncome(transactions = null) {
    const list = transactions || getIncomeTransactions();
    return list.reduce((sum, t) => sum + Number(t.amount || 0), 0);
}

function calculateNetIncome() {
    const allTransactions = getTransactions();
    const income = calculateTotalIncome();
    const expenses = calculateSpent(allTransactions).total;
    return income - expenses;
}

function getIncomeByCategory(transactions = null) {
    const list = transactions || getIncomeTransactions();
    const categoryMap = {};
    list.forEach(transaction => {
        const category = transaction.category;
        if (!categoryMap[category]) {
            categoryMap[category] = {
                category,
                amount: 0,
                count: 0,
                color: getIncomeCategoryColor(category),
                icon: getIncomeCategoryIcon(category)
            };
        }
        categoryMap[category].amount += Number(transaction.amount || 0);
        categoryMap[category].count++;
    });
    return Object.values(categoryMap).sort((a, b) => b.amount - a.amount);
}

function getIncomeCategoryIcon(category) {
    const icons = {
        salary: 'S',
        freelance: 'F',
        business: 'B',
        investment: 'I',
        gift: 'G',
        refund: 'R',
        rental: 'H',
        other: 'O'
    };
    return icons[category] || 'O';
}

// ========== RECURRING TRANSACTIONS ==========

function getRecurringTransactions() {
    return KoshStore.listRecurring();
}

function saveRecurringTransactions(recurring) {
    KoshStore.replaceAllRecurring(recurring);
}

function addRecurringTransaction(recurringData) {
    const startDate = recurringData.startDate || getToday();
    return KoshStore.saveRecurring({
        ...recurringData,
        startDate,
        lastProcessed: null,
        nextDue: calculateNextDueDate(recurringData.frequency, startDate),
        isActive: true
    });
}

function calculateNextDueDate(frequency, fromDate) {
    const parts = String(fromDate).split('-').map(Number);
    const date = parts.length === 3
        ? new Date(parts[0], parts[1] - 1, parts[2])
        : new Date(fromDate);

    switch (frequency) {
        case 'daily':
            date.setDate(date.getDate() + 1);
            break;
        case 'weekly':
            date.setDate(date.getDate() + 7);
            break;
        case 'biweekly':
            date.setDate(date.getDate() + 14);
            break;
        case 'monthly':
            date.setMonth(date.getMonth() + 1);
            break;
        case 'quarterly':
            date.setMonth(date.getMonth() + 3);
            break;
        case 'yearly':
            date.setFullYear(date.getFullYear() + 1);
            break;
    }

    return toLocalDateString(date);
}

function getFrequencyLabel(frequency) {
    const labels = {
        daily: 'Daily',
        weekly: 'Weekly',
        biweekly: 'Every 2 Weeks',
        monthly: 'Monthly',
        quarterly: 'Every 3 Months',
        yearly: 'Yearly'
    };
    return labels[frequency] || frequency;
}

function updateRecurringTransaction(id, updates) {
    const existing = KoshStore.listRecurring().find(r => r.id === String(id));
    if (!existing) return null;
    return KoshStore.saveRecurring({ ...existing, ...updates, id: existing.id });
}

function deleteRecurringTransaction(id) {
    return KoshStore.deleteRecurring(id);
}

function toggleRecurringActive(id) {
    const existing = KoshStore.listRecurring().find(r => r.id === String(id));
    if (!existing) return null;
    return KoshStore.saveRecurring({ ...existing, isActive: !existing.isActive });
}

function processDueRecurring() {
    const recurring = getRecurringTransactions();
    const today = getToday();
    let processedCount = 0;

    recurring.forEach(rec => {
        if (!rec.isActive) return;
        if (rec.nextDue <= today) {
            const transaction = {
                name: rec.name,
                amount: rec.amount,
                category: rec.category,
                date: rec.nextDue,
                note: `${rec.name} (Recurring: ${getFrequencyLabel(rec.frequency)})`,
                type: rec.transactionType || 'expense',
                accountId: rec.accountId || 'acc_bank'
            };

            if (rec.transactionType === 'income') {
                addIncome(transaction);
            } else {
                addTransaction(transaction);
            }

            KoshStore.saveRecurring({
                ...rec,
                lastProcessed: rec.nextDue,
                nextDue: calculateNextDueDate(rec.frequency, rec.nextDue)
            });
            processedCount++;
        }
    });

    return processedCount;
}

function getUpcomingRecurring() {
    const today = getToday();
    const d = new Date();
    d.setDate(d.getDate() + 7);
    const next7 = toLocalDateString(d);

    return getRecurringTransactions()
        .filter(r => r.isActive && r.nextDue >= today && r.nextDue <= next7)
        .sort((a, b) => a.nextDue.localeCompare(b.nextDue));
}
