"use strict";
// Ledgr FX — day-by-day cash-flow projection.
//
// Starts from today's liquid balance (bank + e-wallet + cash accounts) and walks
// forward day by day, applying:
//   • expected income (salary) on its pay day — until a real income is logged
//   • recurring bills on their due day — skipped once marked paid that month
//   • future-dated transactions (planned one-off expenses or income)
//   • optional: remaining monthly budgets, spread evenly across the days
//
// Pure functions only (no Obsidian / window.moment), so it can be unit-tested.
Object.defineProperty(exports, "__esModule", { value: true });
exports.daysInMonth = daysInMonth;
exports.billDayInMonth = billDayInMonth;
exports.buildCashflowTimeline = buildCashflowTimeline;
exports.monthlyFixedTotal = monthlyFixedTotal;
const reader_1 = require("./reader");
// ── Date helpers (UTC, no time-zone drift) ───────────────────────────────────
function parseDate(s) {
    const [y, m, d] = s.split("-").map((x) => parseInt(x, 10));
    return new Date(Date.UTC(y, m - 1, d));
}
function fmtDate(d) {
    return d.toISOString().slice(0, 10);
}
function addDays(s, n) {
    const d = parseDate(s);
    d.setUTCDate(d.getUTCDate() + n);
    return fmtDate(d);
}
function daysInMonth(month) {
    const [y, m] = month.split("-").map((x) => parseInt(x, 10));
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function dayOf(date) {
    return parseInt(date.slice(8, 10), 10);
}
function pad(n) {
    return String(n).padStart(2, "0");
}
function nthWeekday(month, ordinal, weekday) {
    const dim = daysInMonth(month);
    const [y, m] = month.split("-").map((x) => parseInt(x, 10));
    const wd = (d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (ordinal === -1) {
        for (let d = dim; d >= 1; d--)
            if (wd(d) === weekday)
                return d;
        return null;
    }
    let count = 0;
    for (let d = 1; d <= dim; d++) {
        if (wd(d) === weekday && ++count === ordinal)
            return d;
    }
    return null;
}
/** Day of month a bill falls on in `month`, or null if it doesn't occur that month. */
function billDayInMonth(bill, month) {
    var _a, _b;
    if (bill.closedAt)
        return null;
    const freq = (_a = bill.frequency) !== null && _a !== void 0 ? _a : "monthly";
    if (freq === "annual") {
        const mm = parseInt(month.slice(5, 7), 10);
        if (mm !== ((_b = bill.dueMonth) !== null && _b !== void 0 ? _b : 1))
            return null;
    }
    let day = null;
    if (bill.dueDateType === "nth_weekday" && bill.dueWeekOrdinal !== undefined && bill.dueWeekday !== undefined) {
        day = nthWeekday(month, bill.dueWeekOrdinal, bill.dueWeekday);
    }
    else if (bill.dueDay) {
        day = Math.min(bill.dueDay, daysInMonth(month));
    }
    return day !== null && day !== void 0 ? day : 1; // bills without a due day are assumed at the start of the month
}
// ── Main ─────────────────────────────────────────────────────────────────────
function buildCashflowTimeline(input) {
    var _a, _b, _c, _d, _e;
    const { today, base, rates } = input;
    const currentMonth = today.slice(0, 7);
    const endDate = addDays(today, input.horizonDays);
    const missing = new Set();
    const toBase = (amount, currency) => {
        const v = (0, reader_1.convertToBase)(amount, currency || base, base, rates);
        if (v === null) {
            missing.add(currency);
            return 0;
        }
        return v;
    };
    const events = [];
    const push = (date, label, amount, currency, kind) => {
        const baseAmt = toBase(amount, currency);
        events.push({
            date, label, amount: baseAmt, kind,
            original: currency && currency !== base ? { amount, currency } : undefined,
        });
    };
    // Months covered by the horizon
    const months = [];
    {
        let m = currentMonth;
        while (m <= endDate.slice(0, 7)) {
            months.push(m);
            const [y, mm] = m.split("-").map((x) => parseInt(x, 10));
            m = mm === 12 ? `${y + 1}-01` : `${y}-${pad(mm + 1)}`;
        }
    }
    const inRange = (date) => date > today && date <= endDate;
    const inRangeIncl = (date) => date >= today && date <= endDate;
    // ── Expected income ──
    const incomeLoggedThisMonth = input.currentMonthTxs.some((t) => t.type === "income" && t.date <= today);
    for (const inc of input.expectedIncome) {
        if (!inc.amount)
            continue;
        for (const m of months) {
            const date = `${m}-${pad(Math.min(Math.max(1, inc.day || 1), daysInMonth(m)))}`;
            if (m === currentMonth) {
                // This month: only if pay day hasn't passed and nothing has been logged yet
                if (incomeLoggedThisMonth || date < today)
                    continue;
                if (!inRangeIncl(date))
                    continue;
            }
            else if (!inRange(date))
                continue;
            push(date, inc.name || "Salary", inc.amount, inc.currency, "income");
        }
    }
    // ── Recurring bills ──
    for (const bill of input.bills) {
        if (bill.closedAt || bill.amountType === "variable" || !bill.amount)
            continue;
        const freq = (_a = bill.frequency) !== null && _a !== void 0 ? _a : "monthly";
        for (const m of months) {
            if (freq === "once" && (bill.payments.length > 0 || m !== currentMonth))
                continue;
            const day = billDayInMonth(bill, m);
            if (day === null)
                continue;
            let date = `${m}-${pad(day)}`;
            if (m === currentMonth) {
                if (bill.payments.some((p) => p.date.startsWith(m)))
                    continue; // already paid
                if (date < today)
                    continue; // past due date — assume reflected in the balance
            }
            else if (!inRange(date))
                continue;
            if (date > endDate)
                continue;
            if (date < today)
                date = today;
            push(date, bill.name, -bill.amount, bill.currency, "bill");
        }
    }
    // ── Planned (future-dated) transactions ──
    for (const tx of input.futureTxs) {
        if (!inRange(tx.date))
            continue;
        const sign = tx.type === "income" ? 1 : -1;
        push(tx.date, tx.note && tx.note !== "-" ? tx.note : tx.subcategory || tx.category, sign * tx.amount, tx.currency, "planned");
    }
    // ── Budgets (variable spending), spread per day ──
    const dailyBudget = {}; // month → base amount per day
    if (input.includeBudgets && input.budgets) {
        const limits = (_b = input.budgets.limits) !== null && _b !== void 0 ? _b : {};
        const budgetCur = input.budgets.currency || base;
        // Monthly fixed bills per category (so rent isn't counted twice under "Housing")
        const billsByCat = (m) => {
            var _a, _b;
            const out = {};
            for (const b of input.bills) {
                if (b.closedAt || b.amountType === "variable" || billDayInMonth(b, m) === null)
                    continue;
                const v = (_a = (0, reader_1.convertToBase)(b.amount, b.currency, budgetCur, rates)) !== null && _a !== void 0 ? _a : 0;
                out[b.category] = ((_b = out[b.category]) !== null && _b !== void 0 ? _b : 0) + v;
            }
            return out;
        };
        for (const m of months) {
            const bills = billsByCat(m);
            let monthTotal = 0;
            for (const [cat, limit] of Object.entries(limits)) {
                if (!limit || limit <= 0)
                    continue;
                let remaining = Math.max(0, limit - ((_c = bills[cat]) !== null && _c !== void 0 ? _c : 0));
                if (m === currentMonth) {
                    // Subtract what's already been spent this month outside of bill payments
                    const paidBillNames = new Set(input.bills.filter((b) => b.payments.some((p) => p.date.startsWith(m))).map((b) => b.name));
                    const spent = input.currentMonthTxs
                        .filter((t) => t.type === "expense" && t.category === cat && t.date <= today && !paidBillNames.has(t.note))
                        .reduce((s, t) => { var _a; return s + ((_a = (0, reader_1.convertToBase)(t.amount, t.currency, budgetCur, rates)) !== null && _a !== void 0 ? _a : 0); }, 0);
                    remaining = Math.max(0, remaining - spent);
                }
                monthTotal += remaining;
            }
            const days = m === currentMonth ? daysInMonth(m) - dayOf(today) + 1 : daysInMonth(m);
            dailyBudget[m] = days > 0 ? toBase(monthTotal, budgetCur) / days : 0;
        }
    }
    // ── Walk the days ──
    const byDate = new Map();
    for (const e of events) {
        if (!byDate.has(e.date))
            byDate.set(e.date, []);
        byDate.get(e.date).push(e);
    }
    const monthAgg = new Map();
    for (const m of months) {
        monthAgg.set(m, { month: m, income: 0, fixed: 0, planned: 0, variable: 0, net: 0, endBalance: 0 });
    }
    const days = [];
    let balance = input.startBalance;
    let low = { date: today, balance };
    for (let date = today; date <= endDate; date = addDays(date, 1)) {
        const m = date.slice(0, 7);
        const agg = monthAgg.get(m);
        const dayEvents = [...((_d = byDate.get(date)) !== null && _d !== void 0 ? _d : [])];
        const budgetToday = (_e = dailyBudget[m]) !== null && _e !== void 0 ? _e : 0;
        if (budgetToday > 0) {
            dayEvents.push({ date, label: "Budgeted spending", amount: -budgetToday, kind: "budget" });
        }
        for (const e of dayEvents) {
            balance += e.amount;
            if (e.kind === "income")
                agg.income += e.amount;
            else if (e.kind === "bill")
                agg.fixed += -e.amount;
            else if (e.kind === "planned")
                agg.planned += -e.amount;
            else if (e.kind === "budget")
                agg.variable += -e.amount;
        }
        agg.endBalance = balance;
        days.push({ date, balance, events: dayEvents });
        if (balance < low.balance)
            low = { date, balance };
    }
    for (const agg of monthAgg.values()) {
        agg.net = agg.income - agg.fixed - agg.planned - agg.variable;
    }
    return {
        days,
        months: Array.from(monthAgg.values()),
        events: events.sort((a, b) => a.date.localeCompare(b.date)),
        low,
        endBalance: balance,
        missingRates: Array.from(missing),
    };
}
/** Sum of monthly recurring bills in base currency (annual bills counted in their month only). */
function monthlyFixedTotal(bills, month, base, rates) {
    return bills
        .filter((b) => !b.closedAt && b.amountType !== "variable" && b.amount > 0)
        .filter((b) => { var _a; return ((_a = b.frequency) !== null && _a !== void 0 ? _a : "monthly") !== "once" || b.payments.length === 0; })
        .filter((b) => billDayInMonth(b, month) !== null)
        .reduce((s, b) => { var _a; return s + ((_a = (0, reader_1.convertToBase)(b.amount, b.currency, base, rates)) !== null && _a !== void 0 ? _a : 0); }, 0);
}
