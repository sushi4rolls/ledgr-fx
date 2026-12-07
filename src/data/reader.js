"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readMonthTransactions = readMonthTransactions;
exports.readAllTransactions = readAllTransactions;
exports.convertToBase = convertToBase;
exports.getConversionFactor = getConversionFactor;
exports.toBaseOrZero = toBaseOrZero;
exports.summarize = summarize;
const obsidian_1 = require("obsidian");
const categories_1 = require("../constants/categories");
async function readMonthTransactions(app, settings, month) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/transactions/${month}.md`);
    const file = app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof obsidian_1.TFile))
        return [];
    const content = await app.vault.read(file);
    const lines = content.split("\n").filter((l) => l.startsWith("| 20"));
    return lines.map((line) => {
        var _a, _b, _c, _d;
        const cols = line.split("|").map((c) => c.trim()).filter(Boolean);
        const subcategory = cols[5];
        const rawStream = cols[7];
        const stream = (rawStream === "ocf" || rawStream === "icf" || rawStream === "fcf")
            ? rawStream
            : (0, categories_1.getDefaultStream)(subcategory);
        return {
            date: (_a = cols[0]) !== null && _a !== void 0 ? _a : "",
            type: cols[1] === "income" ? "income" : "expense",
            amount: parseFloat(cols[2]) || 0, // guard NaN — malformed rows default to 0
            currency: (_b = cols[3]) !== null && _b !== void 0 ? _b : "USD",
            category: (_c = cols[4]) !== null && _c !== void 0 ? _c : "Other",
            subcategory,
            note: cols[6] === "-" ? "" : ((_d = cols[6]) !== null && _d !== void 0 ? _d : ""),
            stream,
        };
    });
}
async function readAllTransactions(app, settings, year) {
    const folder = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/transactions`);
    const folderObj = app.vault.getAbstractFileByPath(folder);
    if (!folderObj)
        return [];
    const files = app.vault.getFiles().filter((f) => f.path.startsWith(folder) &&
        f.extension === "md" &&
        (!year || f.name.startsWith(year)));
    const results = await Promise.all(files.map((file) => readMonthTransactions(app, settings, file.name.replace(".md", ""))));
    const flat = [].concat(...results);
    return flat.sort((a, b) => a.date.localeCompare(b.date));
}
// Converts `amount` from `fromCurrency` to `baseCurrency` (any target currency,
// e.g. the dashboard's view currency).
//
// Rates are stored as "A_B" = r, meaning 1 A = r B. Every stored rate is treated
// as an edge usable in both directions, and the shortest conversion path is
// found via breadth-first search. This means a USD item can be shown in EUR
// even if only HUF_USD and HUF_EUR are stored (USD → HUF → EUR).
function convertToBase(amount, fromCurrency, baseCurrency, rates) {
    const factor = getConversionFactor(fromCurrency, baseCurrency, rates);
    return factor === null ? null : amount * factor;
}
// Returns the multiplier that converts 1 unit of `from` into `to`, or null if
// no conversion path exists.
function getConversionFactor(from, to, rates) {
    var _a, _b;
    const src = (from || "").toUpperCase().trim();
    const dst = (to || "").toUpperCase().trim();
    if (src === dst)
        return 1;
    // Build adjacency list: currency → [(neighbour, multiplier)]
    const graph = new Map();
    const addEdge = (a, b, m) => {
        if (!graph.has(a))
            graph.set(a, []);
        graph.get(a).push([b, m]);
    };
    for (const [key, r] of Object.entries((_a = rates === null || rates === void 0 ? void 0 : rates.rates) !== null && _a !== void 0 ? _a : {})) {
        if (!r || !isFinite(r) || r <= 0)
            continue;
        const parts = key.split("_");
        if (parts.length !== 2)
            continue;
        const a = parts[0].toUpperCase();
        const b = parts[1].toUpperCase();
        addEdge(a, b, r); // 1 a = r b
        addEdge(b, a, 1 / r); // 1 b = 1/r a
    }
    // BFS for the shortest path
    const visited = new Set([src]);
    const queue = [[src, 1]];
    while (queue.length > 0) {
        const [cur, mult] = queue.shift();
        for (const [next, m] of (_b = graph.get(cur)) !== null && _b !== void 0 ? _b : []) {
            if (visited.has(next))
                continue;
            const nm = mult * m;
            if (next === dst)
                return nm;
            visited.add(next);
            queue.push([next, nm]);
        }
    }
    return null; // no conversion path found — callers must handle null explicitly
}
// Convenience wrapper — returns 0 for unknown currencies (display/scoring use)
// Use convertToBase() directly when null needs to propagate (e.g. summarize, history writes)
function toBaseOrZero(amount, fromCurrency, baseCurrency, rates) {
    const v = convertToBase(amount, fromCurrency, baseCurrency, rates);
    return v !== null && v !== void 0 ? v : 0;
}
function summarize(transactions, baseCurrency, rates) {
    var _a, _b, _c, _d, _e;
    let totalIncome = 0;
    let totalExpenses = 0;
    let totalOpex = 0;
    let totalCapex = 0;
    let totalRemittances = 0;
    let ocfIncome = 0;
    let ocfExpenses = 0;
    let netICF = 0;
    let netFinancingCF = 0;
    const byCategory = {};
    const ocfByCategory = {};
    const opexByCategory = {};
    const capexByCategory = {};
    const missingCurrencySet = new Set();
    for (const tx of transactions) {
        const amt = convertToBase(tx.amount, tx.currency, baseCurrency, rates);
        if (amt === null) {
            // No conversion path — exclude from all aggregates rather than silently distort totals
            missingCurrencySet.add(tx.currency);
            continue;
        }
        const stream = (_a = tx.stream) !== null && _a !== void 0 ? _a : (0, categories_1.getDefaultStream)(tx.subcategory);
        if (tx.type === "income") {
            totalIncome += amt;
            if (stream === "ocf")
                ocfIncome += amt;
            else if (stream === "icf")
                netICF += amt; // e.g. dividends, asset sale proceeds
            else if (stream === "fcf")
                netFinancingCF += amt; // e.g. loan disbursements
        }
        else if (tx.type === "expense") {
            totalExpenses += amt;
            byCategory[tx.category] = ((_b = byCategory[tx.category]) !== null && _b !== void 0 ? _b : 0) + amt;
            const isFixed = categories_1.FIXED_SUBCATEGORIES.has(tx.subcategory);
            if (isFixed) {
                totalOpex += amt;
                opexByCategory[tx.category] = ((_c = opexByCategory[tx.category]) !== null && _c !== void 0 ? _c : 0) + amt;
            }
            else {
                totalCapex += amt;
                capexByCategory[tx.category] = ((_d = capexByCategory[tx.category]) !== null && _d !== void 0 ? _d : 0) + amt;
            }
            if (tx.category === "Family" && tx.subcategory === "Remittance") {
                totalRemittances += amt;
            }
            // Stream totals
            if (stream === "ocf") {
                ocfExpenses += amt;
                ocfByCategory[tx.category] = ((_e = ocfByCategory[tx.category]) !== null && _e !== void 0 ? _e : 0) + amt;
            }
            else if (stream === "icf") {
                netICF -= amt;
            }
            else if (stream === "fcf") {
                netFinancingCF -= amt;
            }
        }
    }
    // Three-state savings rate basis:
    // "ocf"   — OCF income present: (ocfIncome - ocfExpenses) / ocfIncome
    // "total" — Only ICF income (dividends, passive): (totalIncome - totalExpenses) / totalIncome
    // "na"    — Only FCF income (loan disbursement) or no income: do not show a %
    const hasFCFIncome = netFinancingCF > 0; // netFinancingCF is positive when FCF income > FCF expense
    const savingsRateBasis = ocfIncome > 0 ? "ocf"
        : hasFCFIncome ? "na" // loan proceeds — not earned income, never use as denominator
            : totalIncome > 0 ? "total" // passive/dividend income — defensible fallback
                : "na"; // no income at all
    const savingsRateIsOCFBasis = savingsRateBasis === "ocf"; // backward-compat
    let savingsRate = 0;
    let savingsRateIsDeficit = false; // true when raw rate is negative (clamped to 0 for display)
    if (savingsRateBasis === "ocf") {
        const raw = Math.round(((ocfIncome - ocfExpenses) / ocfIncome) * 100);
        savingsRateIsDeficit = raw < 0;
        savingsRate = Math.max(0, raw);
    }
    else if (savingsRateBasis === "total" && totalIncome > 0) {
        const raw = Math.round(((totalIncome - totalExpenses) / totalIncome) * 100);
        savingsRateIsDeficit = raw < 0;
        savingsRate = Math.max(0, raw);
    }
    const netOCF = ocfIncome - ocfExpenses;
    const freeCashFlow = netOCF + netICF + netFinancingCF;
    return {
        totalIncome,
        totalExpenses,
        totalOpex,
        totalCapex,
        totalRemittances,
        savingsRate,
        savingsRateBasis,
        savingsRateIsOCFBasis,
        savingsRateIsDeficit,
        net: totalIncome - totalExpenses,
        byCategory,
        ocfByCategory,
        missingCurrencies: Array.from(missingCurrencySet),
        byCategoryType: { opex: opexByCategory, capex: capexByCategory },
        transactions,
        ocfIncome,
        ocfExpenses,
        netOCF,
        netICF,
        netFinancingCF,
        freeCashFlow,
    };
}
