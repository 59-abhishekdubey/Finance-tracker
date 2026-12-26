const fetch = (...args) => import('node-fetch').then(({ default: f }) => f(...args));

const DISCLAIMER = 'Education, not investment advice.';

// Parse rupee strings like "₹3,000", "3,000.50", "Rs 1,25,000" -> number
function parseRupeeAmount(text) {
    const match = String(text ?? '').match(/₹?\s*([\d,]+(?:\.\d+)?)/);
    if (!match) return null;
    const cleaned = match[1].replace(/,/g, '');
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? num : null;
}

function sanitizeSummary(raw = {}) {
    const toNum = v => {
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
    };
    return {
        month: typeof raw.month === 'string' ? raw.month.slice(0, 7) : '',
        income: toNum(raw.income),
        spent: toNum(raw.spent),
        saved: toNum(raw.saved),
        needsBudget: toNum(raw.needsBudget),
        wantsBudget: toNum(raw.wantsBudget),
        savingsBudget: toNum(raw.savingsBudget),
        healthScore: Math.max(0, Math.min(100, toNum(raw.healthScore)))
    };
}

function fmtINR(n) {
    return '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
}

function buildBasicReply(question, summary) {
    const q = String(question || '').toLowerCase();
    const s = sanitizeSummary(summary);
    const amountInQ = parseRupeeAmount(question);

    if (q.includes('afford') || (q.includes('buy') && amountInQ !== null)) {
        const wantsLeft = Math.max(0, s.wantsBudget - s.spent);
        if (amountInQ !== null) {
            return amountInQ <= wantsLeft
                ? `A ${fmtINR(amountInQ)} purchase fits within your ${fmtINR(wantsLeft)} remaining budget. Wait a day if it is a want. ${DISCLAIMER}`
                : `A ${fmtINR(amountInQ)} purchase exceeds the ${fmtINR(wantsLeft)} room in your budget. Consider saving up first. ${DISCLAIMER}`;
        }
    }
    if (q.includes('debt') || q.includes('loan') || q.includes('credit card') || q.includes('emi')) {
        return `Priority 1: clear costly high-interest debt first, then build a 3–6 month emergency fund, then invest leftover money through a regular SIP. ${DISCLAIMER}`;
    }
    if (q.includes('emergency')) {
        const target = Math.max(0, s.spent * 3);
        return target > 0
            ? `Aim for an emergency fund of ${fmtINR(target)}–${fmtINR(target * 2)} (3–6 months of your ${fmtINR(s.spent)} spending) before investing. ${DISCLAIMER}`
            : `Build an emergency fund covering 3–6 months of essential expenses before starting regular investments. ${DISCLAIMER}`;
    }
    if (q.includes('invest') || q.includes('sip') || q.includes('fund') || q.includes('stock') || q.includes('share')) {
        const leftover = Math.max(0, s.income - s.spent);
        return `Order to follow: (1) clear costly debt, (2) build a 3–6 month emergency fund, (3) start a SIP from leftover money${leftover > 0 ? ` (currently ${fmtINR(leftover)} this month)` : ''}. Returns are assumptions, never guarantees. ${DISCLAIMER}`;
    }
    if (q.includes('save') || q.includes('saving') || q.includes('rate')) {
        const rate = s.income > 0 ? Math.round((s.saved / s.income) * 100) : 0;
        return `You have saved ${fmtINR(s.saved)} this month (${rate}% of ${fmtINR(s.income)} income) against your ${fmtINR(s.savingsBudget)} target. ${DISCLAIMER}`;
    }
    if (q.includes('budget') || q.includes('left')) {
        const totalBudget = s.needsBudget + s.wantsBudget;
        const left = totalBudget - s.spent;
        return `Health score is ${s.healthScore}/100. You spent ${fmtINR(s.spent)} against ${fmtINR(totalBudget)} budget (${left >= 0 ? fmtINR(left) + ' left' : fmtINR(-left) + ' over'}). ${DISCLAIMER}`;
    }
    return `This month: Income ${fmtINR(s.income)}, Spent ${fmtINR(s.spent)}, Saved ${fmtINR(s.saved)}, Health ${s.healthScore}/100. Follow the order: clear costly debt, build a 3–6 month emergency fund, then SIP from leftover money. ${DISCLAIMER}`;
}

function resolveProviderConfig() {
    const provider = String(process.env.AI_PROVIDER || '').toLowerCase();
    const model = process.env.AI_MODEL || '';
    const key = process.env.AI_API_KEY
        || (provider === 'anthropic' ? process.env.ANTHROPIC_API_KEY : process.env.OPENAI_API_KEY)
        || process.env.OPENAI_API_KEY
        || process.env.ANTHROPIC_API_KEY
        || '';

    if (!key || key.includes('your-key') || key.length < 16) {
        return null;
    }

    const resolvedProvider = provider || (process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY ? 'anthropic' : 'openai');
    return {
        provider: resolvedProvider,
        model: model || (resolvedProvider === 'anthropic' ? 'claude-3-5-haiku-latest' : 'gpt-4o-mini'),
        key
    };
}

// @route   POST /api/ai/chat
// @desc    Summary-only advisor endpoint with Basic reply fallback
// @access  Private
exports.chat = async (req, res) => {
    const { message, summary } = req.body || {};
    if (!message || typeof message !== 'string' || !message.trim()) {
        return res.status(400).json({ success: false, error: 'Message is required' });
    }

    const safeSummary = sanitizeSummary(summary);
    const config = resolveProviderConfig();

    if (!config) {
        return res.json({
            success: true,
            mode: 'basic',
            reply: buildBasicReply(message, safeSummary)
        });
    }

    const systemPrompt = [
        'You are Finance Tracker, a concise personal finance education helper for Indian users (₹ with Indian grouping).',
        'Rules:',
        '- Order: clear costly debt first, then build a 3–6 month emergency fund, then consider a SIP from leftover money.',
        '- NEVER name a specific share, stock, or mutual fund to buy.',
        '- Treat SIP returns only as changeable assumptions, never guarantees.',
        '- End with: "Education, not investment advice."',
        `Summary numbers for ${safeSummary.month || 'this month'}: Income ${fmtINR(safeSummary.income)}, Spent ${fmtINR(safeSummary.spent)}, Saved ${fmtINR(safeSummary.saved)}, Needs budget ${fmtINR(safeSummary.needsBudget)}, Wants budget ${fmtINR(safeSummary.wantsBudget)}, Savings target ${fmtINR(safeSummary.savingsBudget)}, Health ${safeSummary.healthScore}/100.`
    ].join('\n');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
        let replyText = '';
        if (config.provider === 'anthropic') {
            const response = await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST',
                signal: controller.signal,
                headers: {
                    'Content-Type': 'application/json',
                    'x-api-key': config.key,
                    'anthropic-version': '2023-06-01'
                },
                body: JSON.stringify({
                    model: config.model,
                    max_tokens: 350,
                    system: systemPrompt,
                    messages: [{ role: 'user', content: message.slice(0, 600) }]
                })
            });
            if (!response.ok) throw new Error('provider_error');
            const data = await response.json();
            replyText = data.content?.[0]?.text || '';
        } else {
            const response = await fetch('https://api.openai.com/v1/chat/completions', {
                method: 'POST',
                signal: controller.signal,
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${config.key}`
                },
                body: JSON.stringify({
                    model: config.model,
                    max_tokens: 350,
                    temperature: 0.4,
                    messages: [
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: message.slice(0, 600) }
                    ]
                })
            });
            if (!response.ok) throw new Error('provider_error');
            const data = await response.json();
            replyText = data.choices?.[0]?.message?.content || '';
        }

        if (!replyText) throw new Error('empty_reply');
        const withDisclaimer = replyText.includes(DISCLAIMER) ? replyText : `${replyText.trim()} ${DISCLAIMER}`;
        return res.json({ success: true, mode: 'ai', reply: withDisclaimer });
    } catch (err) {
        return res.json({
            success: true,
            mode: 'basic',
            reply: buildBasicReply(message, safeSummary)
        });
    } finally {
        clearTimeout(timer);
    }
};

exports.parseRupeeAmount = parseRupeeAmount;
exports.buildBasicReply = buildBasicReply;
