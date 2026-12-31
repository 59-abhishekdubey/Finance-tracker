const Budget = require('../models/Budget');
const { isDBConnected } = require('../config/db');
const { store, createId } = require('../config/memoryStore');

// @route   GET /api/budget
// @desc    Get user's budget
// @access  Private
exports.getBudget = async (req, res) => {
    try {
        if (!isDBConnected()) {
            let budget = store.budgets.get(req.userId);
            if (!budget) {
                budget = {
                    _id: createId(),
                    userId: req.userId,
                    total: 15000,
                    needs: 7500,
                    wants: 4500,
                    savings: 3000,
                    savingsGoal: 3000
                };
                store.budgets.set(req.userId, budget);
            }
            return res.json({ success: true, budget });
        }

        let budget = await Budget.findOne({ userId: req.userId });

        // Create default budget if doesn't exist
        if (!budget) {
            budget = await Budget.create({
                userId: req.userId,
                total: 15000,
                needs: 7500,
                wants: 4500,
                savings: 3000,
                savingsGoal: 3000
            });
        }

        res.json({
            success: true,
            budget
        });

    } catch (error) {
        console.error('Get Budget Error:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to fetch budget'
        });
    }
};

// @route   POST /api/budget
// @desc    Create or update budget
// @access  Private
exports.updateBudget = async (req, res) => {
    try {
        const { total, needs, wants, savings, savingsGoal } = req.body || {};

        const parseNonNeg = val => {
            if (val === undefined || val === null || val === '') return null;
            const n = Number(val);
            return Number.isFinite(n) && n >= 0 ? n : NaN;
        };

        const totalNum = parseNonNeg(total);
        const needsNum = parseNonNeg(needs);
        const wantsNum = parseNonNeg(wants);
        const savingsNum = parseNonNeg(savings);
        const savingsGoalNum = savingsGoal === undefined ? savingsNum : parseNonNeg(savingsGoal);

        if (totalNum === null || needsNum === null || wantsNum === null || savingsNum === null) {
            return res.status(400).json({
                success: false,
                error: 'Please provide all budget fields'
            });
        }

        if (
            Number.isNaN(totalNum) || Number.isNaN(needsNum) ||
            Number.isNaN(wantsNum) || Number.isNaN(savingsNum) ||
            Number.isNaN(savingsGoalNum)
        ) {
            return res.status(400).json({
                success: false,
                error: 'Budget fields must be valid non-negative numbers'
            });
        }

        // Validate sum
        const sum = needsNum + wantsNum + savingsNum;
        if (Math.abs(sum - totalNum) > 1) {
            return res.status(400).json({
                success: false,
                error: 'Budget categories must sum to total budget'
            });
        }

        if (!isDBConnected()) {
            const budget = {
                _id: store.budgets.get(req.userId)?._id || createId(),
                userId: req.userId,
                total: totalNum,
                needs: needsNum,
                wants: wantsNum,
                savings: savingsNum,
                savingsGoal: savingsGoalNum
            };
            store.budgets.set(req.userId, budget);
            return res.json({
                success: true,
                message: 'Budget updated successfully',
                budget
            });
        }

        let budget = await Budget.findOne({ userId: req.userId });

        if (budget) {
            // Update existing
            budget.total = totalNum;
            budget.needs = needsNum;
            budget.wants = wantsNum;
            budget.savings = savingsNum;
            budget.savingsGoal = savingsGoalNum;
            await budget.save();
        } else {
            // Create new
            budget = await Budget.create({
                userId: req.userId,
                total: totalNum,
                needs: needsNum,
                wants: wantsNum,
                savings: savingsNum,
                savingsGoal: savingsGoalNum
            });
        }

        res.json({
            success: true,
            message: 'Budget updated successfully',
            budget
        });

    } catch (error) {
        console.error('Update Budget Error:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to update budget'
        });
    }
};
