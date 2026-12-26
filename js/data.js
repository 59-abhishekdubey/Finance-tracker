// ========== MOCK DATA ==========

// Exact fingerprints of legacy sample entries (used only to remove untouched mocks from old storage)
const LEGACY_SAMPLE_FINGERPRINTS = [
    { id: 1, name: 'Lunch at Cafe Coffee Day', amount: 350, category: 'food', time: '14:30', type: 'expense' },
    { id: 2, name: 'Metro Card Recharge', amount: 200, category: 'transport', time: '09:15', type: 'expense' },
    { id: 3, name: 'New Headphones', amount: 2500, category: 'shopping', time: '18:45', type: 'expense' },
    { id: 4, name: 'Electricity Bill', amount: 1800, category: 'bills', time: '11:00', type: 'expense' },
    { id: 5, name: 'Movie Tickets - Dune 2', amount: 600, category: 'entertainment', time: '20:00', type: 'expense' },
    { id: 6, name: 'Weekly Groceries', amount: 2400, category: 'food', time: '17:30', type: 'expense' },
    { id: 7, name: 'Spotify Premium', amount: 119, category: 'entertainment', time: '00:01', type: 'expense' },
    { id: 8, name: 'Coffee with Friends', amount: 450, category: 'food', time: '10:30', type: 'expense' },
    { id: 9, name: 'Monthly Savings Transfer', amount: 5000, category: 'savings', time: '12:00', type: 'expense' },
    { id: 10, name: 'Uber to Office', amount: 340, category: 'transport', time: '22:15', type: 'expense' },
    { id: 11, name: 'Dinner at Restaurant', amount: 1200, category: 'food', time: '20:00', type: 'expense' },
    { id: 12, name: 'Internet Bill', amount: 999, category: 'bills', time: '10:00', type: 'expense' }
];

function isUntouchedSampleEntry(tx) {
    return LEGACY_SAMPLE_FINGERPRINTS.some(s =>
        tx.id === s.id &&
        tx.name === s.name &&
        Number(tx.amount) === s.amount &&
        tx.category === s.category &&
        tx.time === s.time &&
        (tx.type || 'expense') === s.type
    );
}

// User's monthly budget
const userBudget = {
    total: 15000,
    needs: 7500,   // 50%
    wants: 4500,   // 30%
    savings: 3000  // 20%
};

// ========== CALCULATIONS ==========

// Calculate spent amounts by type
function calculateSpent(transactions) {
    const spent = {
        needs: 0,
        wants: 0,
        savings: 0,
        total: 0
    };
    
    transactions.forEach(transaction => {
        if (transaction.type === 'expense') {
            const type = getCategoryType(transaction.category);
            spent[type] += transaction.amount;
            spent.total += transaction.amount;
        }
    });
    
    return spent;
}

// Get today's spending
function getTodaySpending(transactions) {
    const today = getToday();
    return transactions
        .filter(t => t.type === 'expense' && t.date === today)
        .reduce((sum, t) => sum + t.amount, 0);
}

// Get spending for a specific date
function getSpendingForDate(transactions, date) {
    return transactions
        .filter(t => t.type === 'expense' && t.date === date)
        .reduce((sum, t) => sum + t.amount, 0);
}

// ========== LOCAL STORAGE ==========

const STORAGE_KEY = 'finance_tracker_data';
const STORAGE_VERSION = '1.2';

// Initialize storage empty and never wipe existing user data on version changes
function initStorage() {
    const stored = localStorage.getItem(STORAGE_KEY);
    
    if (!stored) {
        const initialData = {
            version: STORAGE_VERSION,
            transactions: [],
            budget: { ...userBudget },
            lastUpdated: new Date().toISOString()
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(initialData));
        return;
    }

    let parsed;
    try {
        parsed = JSON.parse(stored);
    } catch (err) {
        // Never silently overwrite unreadable data; keep raw backup and start clean in memory only if needed
        localStorage.setItem(STORAGE_KEY + '_corrupt_backup', stored);
        return;
    }

    const txList = Array.isArray(parsed.transactions) ? parsed.transactions : [];
    const cleanedTx = txList.filter(tx => !isUntouchedSampleEntry(tx));
    const removedSamples = cleanedTx.length !== txList.length;

    if (removedSamples || parsed.version !== STORAGE_VERSION || !parsed.budget) {
        if (removedSamples) {
            localStorage.setItem(STORAGE_KEY + '_pre_cleanup_backup', stored);
        }
        const upgraded = {
            ...parsed,
            version: STORAGE_VERSION,
            transactions: cleanedTx,
            budget: parsed.budget || { ...userBudget },
            lastUpdated: new Date().toISOString()
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(upgraded));
    }
}

// Get all data from storage
function getData() {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) {
        initStorage();
        return getData();
    }
    return JSON.parse(data);
}

// Save data to storage
function saveData(data) {
    data.lastUpdated = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

// Get all transactions
function getTransactions() {
    const data = getData();
    // Sort by date (newest first), then by time
    return data.transactions.sort((a, b) => {
        if (a.date !== b.date) {
            return new Date(b.date) - new Date(a.date);
        }
        return b.time.localeCompare(a.time);
    });
}

// Get budget
function getBudget() {
    return getData().budget;
}

// Add new transaction
function addTransaction(transaction) {
    const data = getData();
    
    // Create transaction object
    const newTransaction = {
        id: Date.now(),
        name: sanitizeString(transaction.name),
        amount: parseFloat(transaction.amount),
        category: transaction.category,
        date: transaction.date || getToday(),
        time: new Date().toLocaleTimeString('en-IN', { 
            hour: '2-digit', 
            minute: '2-digit' 
        }),
        type: 'expense'
    };
    
    data.transactions.push(newTransaction);
    saveData(data);
    
    return newTransaction;
}

// Delete transaction
function deleteTransaction(id) {
    const data = getData();
    data.transactions = data.transactions.filter(t => t.id !== id);
    saveData(data);
}

// Update budget
function updateBudget(newBudget) {
    const data = getData();
    data.budget = newBudget;
    saveData(data);
}

// Reset all data (for testing)
function resetData() {
    localStorage.removeItem(STORAGE_KEY);
    initStorage();
}

// ========== INCOME FUNCTIONS ==========

// Add income transaction
function addIncome(income) {
    const data = getData();
    
    const newIncome = {
        id: Date.now(),
        name: income.name,
        amount: parseFloat(income.amount),
        category: income.category,
        date: income.date || getToday(),
        time: income.time || new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        note: income.note || '',
        transactionType: 'income',
        type: 'income'
    };
    
    data.transactions.push(newIncome);
    saveData(data);
    
    return newIncome;
}

// Get income transactions only
function getIncomeTransactions() {
    const transactions = getTransactions();
    return transactions.filter(t => t.transactionType === 'income');
}

// Get expense transactions only
function getExpenseTransactions() {
    const transactions = getTransactions();
    return transactions.filter(t => t.transactionType !== 'income');
}

// Calculate total income
function calculateTotalIncome(transactions = null) {
    if (!transactions) {
        transactions = getIncomeTransactions();
    }
    
    return transactions.reduce((sum, t) => sum + t.amount, 0);
}

// Calculate net income (Income - Expenses)
function calculateNetIncome() {
    const allTransactions = getTransactions();
    const income = calculateTotalIncome();
    const expenses = calculateSpent(allTransactions).total;
    
    return income - expenses;
}

// Get income by category
function getIncomeByCategory(transactions = null) {
    if (!transactions) {
        transactions = getIncomeTransactions();
    }
    
    const categoryMap = {};
    
    transactions.forEach(transaction => {
        const category = transaction.category;
        if (!categoryMap[category]) {
            categoryMap[category] = {
                category: category,
                amount: 0,
                count: 0,
                color: getIncomeCategoryColor(category),
                icon: getIncomeCategoryIcon(category)
            };
        }
        categoryMap[category].amount += transaction.amount;
        categoryMap[category].count++;
    });
    
    return Object.values(categoryMap).sort((a, b) => b.amount - a.amount);
}

// Get income category icon
function getIncomeCategoryIcon(category) {
    const icons = {
        'salary': '💼',
        'freelance': '💻',
        'business': '🏢',
        'investment': '📈',
        'gift': '🎁',
        'refund': '↩️',
        'rental': '🏠',
        'other': '💰'
    };
    
    return icons[category] || '💰';
}

// ========== INITIALIZE ON LOAD ==========
initStorage();

// Update existing transaction
function updateTransaction(id, updates) {
    const data = getData();
    const transaction = data.transactions.find(t => t.id === id);
    
    if (transaction) {
        // Update fields
        if (updates.name) transaction.name = sanitizeString(updates.name);
        if (updates.amount) transaction.amount = parseFloat(updates.amount);
        if (updates.category) transaction.category = updates.category;
        if (updates.date) transaction.date = updates.date;
        
        saveData(data);
        return transaction;
    }
    
    return null;
}

// ========== RECURRING TRANSACTIONS ==========

const RECURRING_STORAGE_KEY = 'finance_tracker_recurring';

// Get all recurring transactions
function getRecurringTransactions() {
    const data = localStorage.getItem(RECURRING_STORAGE_KEY);
    return data ? JSON.parse(data) : [];
}

// Save recurring transactions
function saveRecurringTransactions(recurring) {
    localStorage.setItem(RECURRING_STORAGE_KEY, JSON.stringify(recurring));
}

// Add recurring transaction
function addRecurringTransaction(recurringData) {
    const recurring = getRecurringTransactions();
    
    const newRecurring = {
        id: Date.now(),
        ...recurringData,
        createdAt: new Date().toISOString(),
        lastProcessed: null,
        nextDue: calculateNextDueDate(recurringData.frequency, recurringData.startDate),
        isActive: true
    };
    
    recurring.push(newRecurring);
    saveRecurringTransactions(recurring);
    
    return newRecurring;
}

// Calculate next due date
function calculateNextDueDate(frequency, fromDate) {
    const date = new Date(fromDate);
    
    switch(frequency) {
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
    
    return date.toISOString().split('T')[0];
}

// Get frequency label
function getFrequencyLabel(frequency) {
    const labels = {
        'daily': 'Daily',
        'weekly': 'Weekly',
        'biweekly': 'Every 2 Weeks',
        'monthly': 'Monthly',
        'quarterly': 'Every 3 Months',
        'yearly': 'Yearly'
    };
    
    return labels[frequency] || frequency;
}

// Update recurring transaction
function updateRecurringTransaction(id, updates) {
    const recurring = getRecurringTransactions();
    const index = recurring.findIndex(r => r.id === id);
    
    if (index !== -1) {
        recurring[index] = { ...recurring[index], ...updates };
        saveRecurringTransactions(recurring);
        return recurring[index];
    }
    
    return null;
}

// Delete recurring transaction
function deleteRecurringTransaction(id) {
    let recurring = getRecurringTransactions();
    recurring = recurring.filter(r => r.id !== id);
    saveRecurringTransactions(recurring);
}

// Toggle recurring transaction active status
function toggleRecurringActive(id) {
    const recurring = getRecurringTransactions();
    const index = recurring.findIndex(r => r.id === id);
    
    if (index !== -1) {
        recurring[index].isActive = !recurring[index].isActive;
        saveRecurringTransactions(recurring);
        return recurring[index];
    }
    
    return null;
}

// Process due recurring transactions
function processDueRecurring() {
    const recurring = getRecurringTransactions();
    const today = getToday();
    let processedCount = 0;
    
    recurring.forEach(rec => {
        if (!rec.isActive) return;
        
        // Check if due
        if (rec.nextDue <= today) {
            // Create transaction
            const transaction = {
                name: rec.name,
                amount: rec.amount,
                category: rec.category,
                date: today,
                note: `Recurring: ${getFrequencyLabel(rec.frequency)}`,
                transactionType: rec.transactionType || 'expense',
                type: rec.type || getCategoryType(rec.category)
            };
            
            if (rec.transactionType === 'income') {
                addIncome(transaction);
            } else {
                addTransaction(transaction);
            }
            
            // Update recurring record
            rec.lastProcessed = today;
            rec.nextDue = calculateNextDueDate(rec.frequency, today);
            processedCount++;
        }
    });
    
    if (processedCount > 0) {
        saveRecurringTransactions(recurring);
    }
    
    return processedCount;
}

// Get upcoming recurring transactions (next 7 days)
function getUpcomingRecurring() {
    const recurring = getRecurringTransactions();
    const today = new Date();
    const next7Days = new Date();
    next7Days.setDate(next7Days.getDate() + 7);
    
    return recurring
        .filter(r => r.isActive)
        .filter(r => {
            const dueDate = new Date(r.nextDue);
            return dueDate >= today && dueDate <= next7Days;
        })
        .sort((a, b) => new Date(a.nextDue) - new Date(b.nextDue));
}
