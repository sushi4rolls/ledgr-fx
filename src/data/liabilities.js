"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIABILITY_TYPES = void 0;
exports.resolveLiabilityDueDay = resolveLiabilityDueDay;
exports.getDueThisMonth = getDueThisMonth;
exports.isPaymentAlreadyLogged = isPaymentAlreadyLogged;
exports.getUpcomingPayments = getUpcomingPayments;
exports.getDaysUntilDue = getDaysUntilDue;
exports.formatDueLabel = formatDueLabel;
const bills_1 = require("./bills");
exports.LIABILITY_TYPES = [
    { key: "mortgage", label: "Mortgage" },
    { key: "car_loan", label: "Car Loan" },
    { key: "credit_card", label: "Credit Card" },
    { key: "personal_loan", label: "Personal Loan" },
    { key: "student_loan", label: "Student Loan" },
    { key: "installment", label: "Installment / BNPL" },
    { key: "other", label: "Other" },
];
// Resolve the actual calendar day a liability payment is due for a given month.
function resolveLiabilityDueDay(account, month) {
    const ld = account.liabilityDetails;
    if (!ld)
        return null;
    const daysInMonth = window.moment(month).daysInMonth();
    if (!ld.dueDateType || ld.dueDateType === "day_of_month") {
        if (!ld.paymentDueDay)
            return null;
        return Math.min(ld.paymentDueDay, daysInMonth);
    }
    if (ld.dueDateType === "nth_weekday") {
        if (ld.dueWeekOrdinal === undefined || ld.dueWeekday === undefined)
            return null;
        return (0, bills_1.resolveNthWeekday)(month, ld.dueWeekOrdinal, ld.dueWeekday);
    }
    return null;
}
function getDueThisMonth(account, today) {
    if (!account.isLiability || !account.liabilityDetails)
        return false;
    const d = account.liabilityDetails;
    if (!d.reminderEnabled)
        return false;
    // Skip zero-balance open accounts (not archived) — prevents stale reminders
    if (account.balance <= 0 && !d.closedAt)
        return false;
    const month = window.moment(today).format("YYYY-MM");
    const dueDay = resolveLiabilityDueDay(account, month);
    if (dueDay === null)
        return false;
    const m = window.moment(today);
    const dueDate = m.clone().date(dueDay);
    const daysUntilDue = dueDate.diff(m, "days");
    return daysUntilDue <= d.reminderDaysAhead;
}
function isPaymentAlreadyLogged(account, month) {
    var _a;
    var _b;
    const payments = (_b = (_a = account.liabilityDetails) === null || _a === void 0 ? void 0 : _a.payments) !== null && _b !== void 0 ? _b : [];
    return payments.some((p) => p.date.startsWith(month));
}
function getUpcomingPayments(accounts, today, month) {
    return accounts.filter((a) => { var _a; return a.isLiability
        && !((_a = a.liabilityDetails) === null || _a === void 0 ? void 0 : _a.closedAt)
        && getDueThisMonth(a, today)
        && !isPaymentAlreadyLogged(a, month); });
}
function getDaysUntilDue(account, today) {
    const month = window.moment(today).format("YYYY-MM");
    const dueDay = resolveLiabilityDueDay(account, month);
    if (dueDay === null)
        return 999;
    const m = window.moment(today);
    const dueDate = m.clone().date(dueDay);
    return dueDate.diff(m, "days");
}
// Human-readable label for a due date spec
function formatDueLabel(account, month) {
    var _a, _b;
    const ld = account.liabilityDetails;
    if (!ld)
        return "—";
    if (ld.dueDateType === "nth_weekday" && ld.dueWeekOrdinal !== undefined && ld.dueWeekday !== undefined) {
        const ordinalLabels = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", [-1]: "Last" };
        const weekdayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        return `${(_a = ordinalLabels[ld.dueWeekOrdinal]) !== null && _a !== void 0 ? _a : ""} ${(_b = weekdayLabels[ld.dueWeekday]) !== null && _b !== void 0 ? _b : ""}`;
    }
    const dueDay = resolveLiabilityDueDay(account, month);
    if (dueDay === null)
        return "—";
    return window.moment(month + "-" + String(dueDay).padStart(2, "0")).format("MMM D");
}
