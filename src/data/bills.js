"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadBills = loadBills;
exports.saveBills = saveBills;
exports.resolveBillDueDay = resolveBillDueDay;
exports.resolveNthWeekday = resolveNthWeekday;
exports.isBillPaymentLogged = isBillPaymentLogged;
exports.isBillActiveThisMonth = isBillActiveThisMonth;
exports.getBillsDueThisMonth = getBillsDueThisMonth;
exports.getDaysUntilBillDue = getDaysUntilBillDue;
const obsidian_1 = require("obsidian");
const EMPTY = { bills: [] };
async function loadBills(app, settings) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/ledgr-bills.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof obsidian_1.TFile))
        return EMPTY;
    try {
        const data = JSON.parse(await app.vault.read(file));
        if (!data.bills)
            data.bills = [];
        // Migrate: ensure all bills have payments array
        for (const bill of data.bills) {
            if (!bill.payments)
                bill.payments = [];
            if (!bill.dueDateType)
                bill.dueDateType = "day_of_month";
            if (!bill.amountType)
                bill.amountType = bill.amount > 0 ? "fixed" : "variable";
        }
        return data;
    }
    catch {
        return EMPTY;
    }
}
async function saveBills(app, settings, data) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/ledgr-bills.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    const content = JSON.stringify(data, null, 2);
    if (file instanceof obsidian_1.TFile) {
        await app.vault.modify(file, content);
    }
    else {
        await app.vault.create(filePath, content);
    }
}
// Resolve the actual calendar day a bill is due for a given month.
// Returns null if the bill has no due date configured.
function resolveBillDueDay(bill, month) {
    if (bill.dueDateType === "day_of_month") {
        if (!bill.dueDay)
            return null;
        const daysInMonth = window.moment(month).daysInMonth();
        return Math.min(bill.dueDay, daysInMonth);
    }
    if (bill.dueDateType === "nth_weekday") {
        if (bill.dueWeekOrdinal === undefined || bill.dueWeekday === undefined)
            return null;
        return resolveNthWeekday(month, bill.dueWeekOrdinal, bill.dueWeekday);
    }
    return null;
}
// Returns the calendar day of the Nth weekday in a given month.
// ordinal: 1=first, 2=second, 3=third, 4=fourth, -1=last
// weekday: 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
function resolveNthWeekday(month, ordinal, weekday) {
    const m = window.moment(month + "-01");
    const daysInMonth = m.daysInMonth();
    if (ordinal === -1) {
        // Last occurrence — search backwards from end of month
        for (let d = daysInMonth; d >= 1; d--) {
            if (window.moment(month + "-" + String(d).padStart(2, "0")).day() === weekday) {
                return d;
            }
        }
        return null;
    }
    let count = 0;
    for (let d = 1; d <= daysInMonth; d++) {
        if (window.moment(month + "-" + String(d).padStart(2, "0")).day() === weekday) {
            count++;
            if (count === ordinal)
                return d;
        }
    }
    return null;
}
function isBillPaymentLogged(bill, month) {
    return bill.payments.some((p) => p.date.startsWith(month));
}
// Returns true if a bill is active in the given month based on frequency
function isBillActiveThisMonth(bill, month) {
    var _a, _b;
    const freq = (_a = bill.frequency) !== null && _a !== void 0 ? _a : "monthly";
    if (freq === "monthly")
        return true;
    if (freq === "once") {
        // One-time: active only in the month matching the first payment or due month
        if (bill.payments.length > 0) {
            const firstPayment = bill.payments[0].date.slice(0, 7);
            return firstPayment === month;
        }
        return true; // unpaid once-bill is always surfaced
    }
    if (freq === "annual") {
        const dueMonth = (_b = bill.dueMonth) !== null && _b !== void 0 ? _b : 1;
        const viewMonth = parseInt(month.split("-")[1]);
        return viewMonth === dueMonth;
    }
    return true;
}
function getBillsDueThisMonth(bills, today, month) {
    return bills.filter((bill) => {
        if (bill.closedAt)
            return false;
        if (!bill.reminderEnabled)
            return false;
        if (!isBillActiveThisMonth(bill, month))
            return false;
        const dueDay = resolveBillDueDay(bill, month);
        if (dueDay === null)
            return false;
        const m = window.moment(today);
        const dueDate = window.moment(month + "-" + String(dueDay).padStart(2, "0"));
        const daysUntilDue = dueDate.diff(m, "days");
        return daysUntilDue <= bill.reminderDaysAhead;
    });
}
function getDaysUntilBillDue(bill, today, month) {
    const dueDay = resolveBillDueDay(bill, month);
    if (dueDay === null)
        return 999;
    const m = window.moment(today);
    const dueDate = window.moment(month + "-" + String(dueDay).padStart(2, "0"));
    return dueDate.diff(m, "days");
}
