// ========== FINANCE TRACKER CHARTS (Chart.js, theme-aware, print-safe) ==========
(function (global) {
    'use strict';

    let activeCharts = [];

    function destroyCharts() {
        activeCharts.forEach(c => {
            try { c.destroy(); } catch (e) { /* ignore */ }
        });
        activeCharts = [];
    }

    function cssVar(name, fallback) {
        try {
            const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
            return v || fallback;
        } catch (e) {
            return fallback;
        }
    }

    function inrShort(v) {
        if (v >= 1e5) {
            const l = v / 1e5;
            return '₹' + (Number.isInteger(l) ? l : Number(l.toFixed(1))) + 'L';
        }
        if (v >= 1000) {
            const k = v / 1000;
            return '₹' + (Number.isInteger(k) ? k : Number(k.toFixed(1))) + 'k';
        }
        return '₹' + Math.round(v);
    }

    function renderCharts(viewState) {
        if (typeof global.Chart === 'undefined') return;
        destroyCharts();

        const S = global.FinanceStore;
        if (!S) return;

        const ink = cssVar('--mute', '#68746C');
        const grid = cssVar('--line', 'rgba(20,27,23,0.08)');
        const cInc = cssVar('--c-income', '#16805B');
        const cSpd = cssVar('--c-spent', '#C85A32');
        const cSav = cssVar('--c-saved', '#2A6482');
        const cardBg = cssVar('--card', '#FFFFFF');

        global.Chart.defaults.color = ink;
        global.Chart.defaults.font = {
            family: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
            size: 11
        };

        const fmtINR = rupees => S.formatINR(rupees, { isPaise: false });

        // 1. Trend bar chart (6 months or 12 months)
        const trendEl = document.getElementById('ch-trend');
        if (trendEl) {
            const count = viewState.sub === 'year' ? 12 : 6;
            const end = viewState.sub === 'year' ? 0 : (viewState.mo || 0);
            const ks = Array.from({ length: count }, (_, i) => end + count - 1 - i);
            const labels = ks.map(k => {
                const mk = S.monthKey(k);
                const [y, m] = mk.split('-').map(Number);
                return new Date(y, m - 1, 15).toLocaleDateString('en-IN', { month: 'short' });
            });
            const keys = ks.map(k => S.monthKey(k));
            const buckets = new Map(keys.map(mk => [mk, { incomePaise: 0, spentPaise: 0, totalSavedPaise: 0 }]));
            for (const e of S.listEntries()) {
                const mk = String(e.date || '').slice(0, 7);
                const b = buckets.get(mk);
                if (!b) continue;
                if (e.type === 'income') b.incomePaise += e.amountPaise;
                else if (e.type === 'expense') b.spentPaise += e.amountPaise;
                else if (e.type === 'save' || e.type === 'invest') b.totalSavedPaise += e.amountPaise;
            }
            const summaries = keys.map(mk => buckets.get(mk));

            activeCharts.push(new global.Chart(trendEl, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [
                        { label: 'Income', data: summaries.map(s => S.fromPaise(s.incomePaise)), backgroundColor: cInc, borderRadius: 4, barPercentage: 0.8 },
                        { label: 'Spent', data: summaries.map(s => S.fromPaise(s.spentPaise)), backgroundColor: cSpd, borderRadius: 4, barPercentage: 0.8 },
                        { label: 'Saved', data: summaries.map(s => S.fromPaise(s.totalSavedPaise)), backgroundColor: cSav, borderRadius: 4, barPercentage: 0.8 }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'circle', padding: 14 } },
                        tooltip: { callbacks: { label: ctx => ` ${ctx.dataset.label}: ${fmtINR(ctx.raw)}` } }
                    },
                    scales: {
                        x: { grid: { display: false }, border: { display: false } },
                        y: { grid: { color: grid }, border: { display: false }, ticks: { callback: inrShort } }
                    }
                }
            }));
        }

        // 2. Daily spending chart (7, 14, 30d)
        const dailyEl = document.getElementById('ch-daily');
        if (dailyEl) {
            const range = viewState.range || 7;
            const entries = S.listEntries({ type: 'expense' });
            const byDate = new Map();
            entries.forEach(e => byDate.set(e.date, (byDate.get(e.date) || 0) + e.amountPaise));
            const days = [];
            for (let i = range - 1; i >= 0; i--) {
                const d = new Date();
                d.setDate(d.getDate() - i);
                const key = S.localDateString(d);
                days.push({
                    label: d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
                    val: S.fromPaise(byDate.get(key) || 0)
                });
            }
            const total = days.reduce((s, x) => s + x.val, 0);
            const meta = document.getElementById('daily-meta');
            if (meta) {
                meta.innerHTML = `<span>Total: <b class="num" style="color:var(--ink)">${fmtINR(total)}</b></span><span>Avg/day: <b class="num" style="color:var(--ink)">${fmtINR(total / range)}</b></span>`;
            }
            activeCharts.push(new global.Chart(dailyEl, {
                type: 'bar',
                data: {
                    labels: days.map(d => d.label),
                    datasets: [{ label: 'Spent', data: days.map(d => d.val), backgroundColor: cSpd, borderRadius: 4 }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ` ${fmtINR(ctx.raw)}` } } },
                    scales: {
                        x: { grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 6 } },
                        y: { grid: { color: grid }, border: { display: false }, ticks: { callback: inrShort } }
                    }
                }
            }));
        }

        // 3. Category donut chart
        const donutEl = document.getElementById('ch-donut');
        if (donutEl) {
            const catTotals = new Map();
            let list;
            if (viewState.sub === 'year') {
                const months = new Set(Array.from({ length: 12 }, (_, i) => S.monthKey(i)));
                list = S.listEntries({ type: 'expense' }).filter(e => months.has(e.date.slice(0, 7)));
            } else {
                list = S.listEntries({ type: 'expense', month: S.monthKey(viewState.mo || 0) });
            }
            list.forEach(e => catTotals.set(e.category, (catTotals.get(e.category) || 0) + S.fromPaise(e.amountPaise)));
            const cats = [...catTotals.entries()].sort((a, b) => b[1] - a[1]);
            if (cats.length) {
                const palette = ['#C85A32', '#134E3A', '#2A6482', '#B7791F', '#7A547A', '#5C7C6B', '#8C6D46'];
                activeCharts.push(new global.Chart(donutEl, {
                    type: 'doughnut',
                    data: {
                        labels: cats.map(c => c[0]),
                        datasets: [{ data: cats.map(c => c[1]), backgroundColor: palette, borderWidth: 2, borderColor: cardBg }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        animation: false,
                        cutout: '66%',
                        plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ` ${ctx.label}: ${fmtINR(ctx.raw)}` } } }
                    }
                }));
            }
        }

        // 4. Weekday bar chart
        const weekEl = document.getElementById('ch-week');
        if (weekEl) {
            const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            const vals = [0, 0, 0, 0, 0, 0, 0];
            const mEntries = S.listEntries({ type: 'expense', month: S.monthKey(viewState.mo || 0) });
            mEntries.forEach(e => {
                const [y, m, d] = e.date.split('-').map(Number);
                vals[new Date(y, m - 1, d).getDay()] += S.fromPaise(e.amountPaise);
            });
            activeCharts.push(new global.Chart(weekEl, {
                type: 'bar',
                data: {
                    labels: names,
                    datasets: [{ data: vals, backgroundColor: cInc, borderRadius: 5 }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ` ${fmtINR(ctx.raw)}` } } },
                    scales: {
                        x: { grid: { display: false }, border: { display: false } },
                        y: { grid: { color: grid }, border: { display: false }, ticks: { callback: v => '₹' + v } }
                    }
                }
            }));
        }

        // 5. SIP projection line chart
        const sipEl = document.getElementById('ch-sip');
        if (sipEl && viewState.sip) {
            const { amt, yrs, rate } = viewState.sip;
            const labels = Array.from({ length: yrs }, (_, i) => `Y${i + 1}`);
            const r = rate / 1200;
            const invSeries = labels.map((_, i) => amt * (i + 1) * 12);
            const valSeries = labels.map((_, i) => {
                const m = (i + 1) * 12;
                return Math.round(r ? amt * ((Math.pow(1 + r, m) - 1) / r) * (1 + r) : amt * m);
            });
            activeCharts.push(new global.Chart(sipEl, {
                type: 'line',
                data: {
                    labels,
                    datasets: [
                        { label: 'Estimated Value', data: valSeries, borderColor: cInc, backgroundColor: 'rgba(22,128,91,0.12)', fill: true, tension: 0.3, pointRadius: 2 },
                        { label: 'Amount Invested', data: invSeries, borderColor: ink, borderDash: [4, 4], fill: false, tension: 0.1, pointRadius: 0 }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    animation: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, padding: 12 } },
                        tooltip: { callbacks: { label: ctx => ` ${ctx.dataset.label}: ${fmtINR(ctx.raw)}` } }
                    },
                    scales: {
                        x: { grid: { display: false }, border: { display: false } },
                        y: { grid: { color: grid }, border: { display: false }, ticks: { callback: inrShort } }
                    }
                }
            }));
        }
    }

    global.FinanceCharts = { render: renderCharts, destroy: destroyCharts, inrShort };
})(typeof globalThis !== 'undefined' ? globalThis : window);
