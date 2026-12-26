// ========== ANALYTICS PAGE - COMPLETE WORKING VERSION ==========

// Calculate budget health score (0-100)
function calculateHealthScore(spent, budget) {
    if (!spent || !budget) return 50;
    
    let score = 100;
    
    const needsPercent = budget.needs > 0 ? (spent.needs / budget.needs) * 100 : 0;
    const wantsPercent = budget.wants > 0 ? (spent.wants / budget.wants) * 100 : 0;
    const savingsPercent = budget.savings > 0 ? (spent.savings / budget.savings) * 100 : 0;
    
    if (needsPercent > 100) score -= (needsPercent - 100) * 0.5;
    else if (needsPercent > 90) score -= (needsPercent - 90) * 0.2;
    
    if (wantsPercent > 100) score -= (wantsPercent - 100) * 0.3;
    else if (wantsPercent > 90) score -= (wantsPercent - 90) * 0.1;
    
    if (savingsPercent < 50) score -= (50 - savingsPercent) * 0.2;
    if (savingsPercent >= 100) score += 10;
    
    return Math.max(0, Math.min(100, Math.round(score)));
}

// Get health score label
function getHealthScoreLabel(score) {
    if (score >= 90) return { label: 'Excellent', emoji: '🌟', color: 'var(--color-success)' };
    if (score >= 75) return { label: 'Good', emoji: '😊', color: 'var(--color-success)' };
    if (score >= 60) return { label: 'Fair', emoji: '😐', color: 'var(--color-warning)' };
    if (score >= 40) return { label: 'Needs Work', emoji: '😟', color: 'var(--color-warning)' };
    return { label: 'Critical', emoji: '😰', color: 'var(--color-danger)' };
}

// Get week comparison
function getWeekComparison(transactions) {
    const now = new Date();
    const thisWeekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const lastWeekStart = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    
    const thisWeek = transactions.filter(t => {
        if (t.transactionType === 'income') return false;
        const date = new Date(t.date);
        return date >= thisWeekStart && date <= now;
    }).reduce((sum, t) => sum + (t.amount || 0), 0);
    
    const lastWeek = transactions.filter(t => {
        if (t.transactionType === 'income') return false;
        const date = new Date(t.date);
        return date >= lastWeekStart && date < thisWeekStart;
    }).reduce((sum, t) => sum + (t.amount || 0), 0);
    
    const difference = thisWeek - lastWeek;
    const percentChange = lastWeek > 0 ? (difference / lastWeek) * 100 : 0;
    
    return {
        thisWeek,
        lastWeek,
        difference,
        percentChange: Math.round(percentChange * 10) / 10,
        isIncrease: difference > 0
    };
}



// Create budget bar
function createBudgetBar(label, spent, budget, color) {
    spent = spent || 0;
    budget = budget || 1;
    
    const percentage = Math.min((spent / budget) * 100, 100);
    const isOver = spent > budget;
    const remaining = Math.max(0, budget - spent);
    
    const formatAmount = (amount) => {
        if (typeof formatCurrency === 'function') {
            return formatCurrency(amount);
        }
        return '₹' + amount.toLocaleString('en-IN');
    };
    
    return `
        <div style="margin-bottom: var(--space-lg, 24px);">
            <div style="display: flex; justify-content: space-between; margin-bottom: var(--space-xs, 8px);">
                <span style="font-weight: var(--font-semibold, 600);">${label}</span>
                <span style="font-weight: var(--font-bold, 700); color: ${isOver ? 'var(--color-danger)' : 'inherit'};">
                    ${formatAmount(spent)} / ${formatAmount(budget)}
                </span>
            </div>
            <div style="background: var(--color-bg-tertiary, #E5E7EB); height: 12px; border-radius: var(--radius-full, 9999px); overflow: hidden;">
                <div style="width: ${percentage}%; height: 100%; background: ${isOver ? 'var(--color-danger)' : color}; transition: width 0.5s;"></div>
            </div>
            <div style="display: flex; justify-content: space-between; margin-top: var(--space-xs, 8px); font-size: var(--font-size-xs, 12px); color: var(--color-text-tertiary, #6B7280);">
                <span>${percentage.toFixed(1)}% used</span>
                <span>${formatAmount(remaining)} remaining</span>
            </div>
        </div>
    `;
}


// Get top spending categories
function getTopCategories(transactions, limit = 5) {
    if (!transactions) {
        if (typeof getTransactions === 'function') {
            transactions = getTransactions();
        } else {
            return [];
        }
    }
    
    const categoryMap = {};
    
    // Filter out income
    const expenses = transactions.filter(t => t.transactionType !== 'income');
    
    expenses.forEach(transaction => {
        const category = transaction.category;
        
        if (!categoryMap[category]) {
            categoryMap[category] = {
                category: category,
                amount: 0,
                count: 0,
                color: typeof getCategoryColor === 'function' ? getCategoryColor(category) : '#6366F1',
                icon: typeof getCategoryIcon === 'function' ? getCategoryIcon(category) : '📦'
            };
        }
        
        categoryMap[category].amount += transaction.amount;
        categoryMap[category].count++;
    });
    
    return Object.values(categoryMap)
        .sort((a, b) => b.amount - a.amount)
        .slice(0, limit);
}