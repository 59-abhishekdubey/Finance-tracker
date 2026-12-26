// ========== DATA ADAPTER (delegates to js/store.js) ==========
// All money data lives in FinanceStore (IndexedDB). This file preserves legacy function names
// while screens migrate to FinanceStore directly.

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

// ========== STORAGE DELEGATION TO FinanceStore ==========

function initStorage() {
    if (typeof FinanceStore !== 'undefined') {
        return FinanceStore.init();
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
    return FinanceStore.listEntries().map(FinanceStore.toLegacyTxView);
}

function getBudget() {
    const b = FinanceStore.getBudgetRecord();
    return {
        total: FinanceStore.fromPaise(b.totalPaise),
        needs: FinanceStore.fromPaise(b.needsPaise),
        wants: FinanceStore.fromPaise(b.wantsPaise),
        savings: FinanceStore.fromPaise(b.savingsPaise)
    };
}

function addTransaction(transaction) {
    const cat = String(transaction.category || 'other').toLowerCase();
    const inferredType = transaction.type && FinanceStore.VALID_TYPES.has(transaction.type)
        ? transaction.type
        : (cat === 'savings' ? 'save' : 'expense');

    const entry = FinanceStore.addEntry({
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
    return FinanceStore.toLegacyTxView(entry);
}

function deleteTransaction(id) {
    return FinanceStore.deleteEntry(id);
}

function updateTransaction(id, updates) {
    const updated = FinanceStore.updateEntry(id, {
        ...(updates.name !== undefined && { note: sanitizeString(updates.name) }),
        ...(updates.note !== undefined && { note: sanitizeString(updates.note) }),
        ...(updates.amount !== undefined && { amount: parseFloat(updates.amount) }),
        ...(updates.category !== undefined && { category: updates.category }),
        ...(updates.date !== undefined && { date: updates.date }),
        ...(updates.type !== undefined && { type: updates.type }),
        ...(updates.accountId !== undefined && { accountId: updates.accountId })
    });
    return updated ? FinanceStore.toLegacyTxView(updated) : null;
}

function updateBudget(newBudget) {
    return FinanceStore.saveBudget(newBudget);
}

function resetData() {
    FinanceStore.clearInMemoryForLogout();
}

// ========== INCOME FUNCTIONS ==========

function addIncome(income) {
    const entry = FinanceStore.addEntry({
        type: 'income',
        amount: parseFloat(income.amount),
        category: income.category || 'Salary',
        note: String(income.note || income.name || '').trim(),
        date: income.date || getToday(),
        accountId: income.accountId || 'acc_bank',
        time: income.time || new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    });
    return FinanceStore.toLegacyTxView(entry);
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
    return FinanceStore.listRecurring();
}

function saveRecurringTransactions(recurring) {
    FinanceStore.replaceAllRecurring(recurring);
}

function addRecurringTransaction(recurringData) {
    const startDate = recurringData.startDate || getToday();
    const parts = String(startDate).split('-').map(Number);
    const anchorDay = parts.length === 3 ? parts[2] : 1;
    return FinanceStore.saveRecurring({
        ...recurringData,
        frequency: recurringData.frequency || 'monthly',
        startDate,
        anchorDay,
        lastProcessed: null,
        nextDue: startDate,
        isActive: recurringData.isActive !== false
    });
}

function daysInMonth(year, monthIndex) {
    return new Date(year, monthIndex + 1, 0).getDate();
}

function calculateNextDueDate(frequency, fromDate, anchorDay = null) {
    const parts = String(fromDate).split('-').map(Number);
    let year, month, day;
    if (parts.length === 3 && parts.every(n => !Number.isNaN(n))) {
        [year, month, day] = parts;
        month -= 1; // 0-indexed
    } else {
        const d = new Date(fromDate);
        year = d.getFullYear();
        month = d.getMonth();
        day = d.getDate();
    }
    const desiredDay = anchorDay || day;

    switch (frequency) {
        case 'daily': {
            const d = new Date(year, month, day + 1);
            return toLocalDateString(d);
        }
        case 'weekly': {
            const d = new Date(year, month, day + 7);
            return toLocalDateString(d);
        }
        case 'biweekly': {
            const d = new Date(year, month, day + 14);
            return toLocalDateString(d);
        }
        case 'monthly': {
            const targetMonth = month + 1;
            const d = new Date(year, targetMonth, 1);
            const maxDay = daysInMonth(d.getFullYear(), d.getMonth());
            return toLocalDateString(new Date(d.getFullYear(), d.getMonth(), Math.min(desiredDay, maxDay)));
        }
        case 'quarterly': {
            const targetMonth = month + 3;
            const d = new Date(year, targetMonth, 1);
            const maxDay = daysInMonth(d.getFullYear(), d.getMonth());
            return toLocalDateString(new Date(d.getFullYear(), d.getMonth(), Math.min(desiredDay, maxDay)));
        }
        case 'yearly': {
            const nextYear = year + 1;
            const maxDay = daysInMonth(nextYear, month);
            return toLocalDateString(new Date(nextYear, month, Math.min(desiredDay, maxDay)));
        }
        default: {
            const d = new Date(year, month + 1, 1);
            const maxDay = daysInMonth(d.getFullYear(), d.getMonth());
            return toLocalDateString(new Date(d.getFullYear(), d.getMonth(), Math.min(desiredDay, maxDay)));
        }
    }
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
    const existing = FinanceStore.listRecurring().find(r => r.id === String(id));
    if (!existing) return null;
    const merged = { ...existing, ...updates, id: existing.id };
    if (updates.amount !== undefined && updates.amountPaise === undefined) {
        delete merged.amountPaise;
    }
    return FinanceStore.saveRecurring(merged);
}

function deleteRecurringTransaction(id) {
    return FinanceStore.deleteRecurring(id);
}

function toggleRecurringActive(id) {
    const existing = FinanceStore.listRecurring().find(r => r.id === String(id));
    if (!existing) return null;
    return FinanceStore.saveRecurring({ ...existing, isActive: !existing.isActive });
}

function processDueRecurring(asOfDate = getToday()) {
    const recurring = getRecurringTransactions();
    let processedCount = 0;

    recurring.forEach(rec => {
        if (!rec.isActive) return;
        const startParts = String(rec.startDate || rec.nextDue || asOfDate).split('-').map(Number);
        const anchorDay = rec.anchorDay || (startParts.length === 3 ? startParts[2] : 1);
        let due = rec.nextDue || rec.startDate;
        let lastProcessed = rec.lastProcessed || null;
        let safety = 0;

        while (due && due <= asOfDate && safety < 120) {
            safety++;
            const entryId = `rec_${rec.id}_${due}`;
            if (!FinanceStore.getEntry(entryId)) {
                const entryType = rec.transactionType === 'income'
                    ? 'income'
                    : (rec.type && FinanceStore.VALID_TYPES.has(rec.type) ? rec.type : 'expense');
                FinanceStore.addEntry({
                    id: entryId,
                    type: entryType,
                    amount: parseFloat(rec.amount),
                    category: rec.category || 'Bills',
                    note: `${rec.name} (Recurring: ${getFrequencyLabel(rec.frequency)})`,
                    date: due,
                    accountId: rec.accountId || 'acc_bank',
                    recurringId: rec.id
                });
                processedCount++;
            }
            lastProcessed = due;
            due = calculateNextDueDate(rec.frequency || 'monthly', due, anchorDay);
        }

        if (lastProcessed && (lastProcessed !== rec.lastProcessed || due !== rec.nextDue)) {
            FinanceStore.saveRecurring({
                ...rec,
                anchorDay,
                lastProcessed,
                nextDue: due
            });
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
