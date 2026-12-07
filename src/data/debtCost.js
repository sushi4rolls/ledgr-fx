"use strict";
// Pure debt cost analysis functions — no Obsidian imports
Object.defineProperty(exports, "__esModule", { value: true });
exports.calcAmortization = calcAmortization;
exports.calcExtraPayment = calcExtraPayment;
exports.rankDebts = rankDebts;
function calcAmortization(balance, apr, // e.g. 15.9 for 15.9%
monthlyPayment, fromMonth // "YYYY-MM"
) {
    const monthlyRate = apr / 100 / 12;
    const monthlyInterest = balance * monthlyRate;
    const principalThisMonth = monthlyPayment - monthlyInterest;
    if (principalThisMonth <= 0) {
        return {
            monthlyInterest,
            principalThisMonth: 0,
            monthsToPayoff: 0,
            payoffDate: "",
            totalInterest: 0,
            totalCost: 0,
            canAmortize: false,
        };
    }
    // Standard annuity payoff formula — compute exact months (float) to avoid ceiling rounding
    const monthsFloat = monthlyRate > 0
        ? Math.log(monthlyPayment / (monthlyPayment - balance * monthlyRate)) / Math.log(1 + monthlyRate)
        : balance / monthlyPayment;
    const monthsFull = Math.floor(monthsFloat);
    const months = monthsFloat > monthsFull ? monthsFull + 1 : monthsFull;
    // Compute exact final payment — avoids overstating totalCost by up to one full payment
    let totalCost;
    if (monthlyRate > 0) {
        if (monthsFull > 0) {
            // Balance remaining after monthsFull full payments via standard amortization formula
            const balanceAfterFull = balance * Math.pow(1 + monthlyRate, monthsFull)
                - monthlyPayment * (Math.pow(1 + monthlyRate, monthsFull) - 1) / monthlyRate;
            const lastPayment = Math.max(0, balanceAfterFull * (1 + monthlyRate));
            totalCost = monthlyPayment * monthsFull + lastPayment;
        }
        else {
            // Paid off in a single payment — last payment includes one month's interest
            const lastPayment = balance * (1 + monthlyRate);
            totalCost = lastPayment;
        }
    }
    else {
        // Zero APR: last payment is the exact remainder
        const lastPayment = balance - monthlyPayment * monthsFull;
        totalCost = monthlyPayment * monthsFull + Math.max(0, lastPayment);
    }
    const totalInterest = Math.max(0, totalCost - balance);
    const payoffDate = window.moment(fromMonth).add(months, "months").format("YYYY-MM");
    return {
        monthlyInterest,
        principalThisMonth,
        monthsToPayoff: months,
        payoffDate,
        totalInterest: Math.max(0, totalInterest),
        totalCost,
        canAmortize: true,
    };
}
function calcExtraPayment(balance, apr, monthlyPayment, extraMonthly, fromMonth) {
    const base = calcAmortization(balance, apr, monthlyPayment, fromMonth);
    const withExtra = calcAmortization(balance, apr, monthlyPayment + extraMonthly, fromMonth);
    return {
        monthsToPayoff: withExtra.monthsToPayoff,
        payoffDate: withExtra.payoffDate,
        totalInterest: withExtra.totalInterest,
        monthsSaved: base.monthsToPayoff - withExtra.monthsToPayoff,
        interestSaved: base.totalInterest - withExtra.totalInterest,
    };
}
function rankDebts(debts) {
    const byApr = [...debts].sort((a, b) => b.apr - a.apr);
    const byBalance = [...debts].sort((a, b) => a.balance - b.balance);
    return debts.map((d) => ({
        accountId: d.id,
        name: d.name,
        balance: d.balance,
        apr: d.apr,
        avalancheRank: byApr.findIndex((x) => x.id === d.id) + 1,
        snowballRank: byBalance.findIndex((x) => x.id === d.id) + 1,
    }));
}
