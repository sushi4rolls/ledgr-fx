"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AUTO_REFRESH_HOURS = void 0;
exports.fetchRates = fetchRates;
exports.collectUsedCurrencies = collectUsedCurrencies;
exports.refreshExchangeRates = refreshExchangeRates;
exports.ratesAreStale = ratesAreStale;
const obsidian_1 = require("obsidian");
const bills_1 = require("./bills");
const networth_1 = require("./networth");
const templates_1 = require("./templates");
const reader_1 = require("./reader");
// Free, key-less API serving European Central Bank reference rates.
// Covers ~30 major currencies (EUR, USD, HUF, GBP, CHF, PLN, CZK, JPY, …).
const FX_ENDPOINTS = [
    "https://api.frankfurter.dev/v1/latest",
    "https://api.frankfurter.app/latest",
];
// How old rates may get before an automatic refresh on startup.
exports.AUTO_REFRESH_HOURS = 12;
/** Fetch rates for 1 `base` = X `quote`, for every quote currency. */
async function fetchRates(base, quotes) {
    var _a, _b;
    const b = base.toUpperCase().trim();
    const wanted = Array.from(new Set(quotes.map((q) => q.toUpperCase().trim())))
        .filter((q) => q && q !== b);
    if (wanted.length === 0)
        return { rates: {}, date: "", unsupported: [] };
    let lastError = null;
    for (const endpoint of FX_ENDPOINTS) {
        try {
            // Ask without the `symbols` filter: a single unsupported code would make
            // the whole request fail. We filter locally instead.
            const res = await (0, obsidian_1.requestUrl)({ url: `${endpoint}?from=${encodeURIComponent(b)}`, throw: false });
            if (res.status !== 200) {
                lastError = new Error(`HTTP ${res.status}`);
                continue;
            }
            const data = res.json;
            const all = (_a = data.rates) !== null && _a !== void 0 ? _a : {};
            const rates = {};
            const unsupported = [];
            for (const q of wanted) {
                const r = all[q];
                if (typeof r === "number" && r > 0)
                    rates[`${b}_${q}`] = r;
                else
                    unsupported.push(q);
            }
            return { rates, date: (_b = data.date) !== null && _b !== void 0 ? _b : "", unsupported };
        }
        catch (e) {
            lastError = e;
        }
    }
    throw lastError instanceof Error ? lastError : new Error("Exchange rate request failed");
}
/**
 * Every currency that appears anywhere in the user's data: settings, accounts,
 * bills, templates and the last 3 months of transactions. Used so that rates
 * exist for everything without the user having to list currencies by hand.
 */
async function collectUsedCurrencies(app, settings) {
    var _a;
    const set = new Set();
    const add = (c) => { if (c && c.trim())
        set.add(c.toUpperCase().trim()); };
    add(settings.baseCurrency);
    settings.secondaryCurrencies.forEach(add);
    ((_a = settings.extraRateCurrencies) !== null && _a !== void 0 ? _a : []).forEach(add);
    try {
        const nw = await (0, networth_1.loadNetWorth)(app, settings);
        nw.accounts.forEach((a) => add(a.currency));
        nw.brokerages.forEach((b) => add(b.currency));
    }
    catch { /* no net worth file yet */ }
    try {
        const bills = await (0, bills_1.loadBills)(app, settings);
        bills.bills.forEach((b) => {
            add(b.currency);
            b.payments.forEach((p) => add(p.currency));
        });
    }
    catch { /* no bills yet */ }
    try {
        const tpl = await (0, templates_1.loadTemplates)(app, settings);
        tpl.templates.forEach((t) => add(t.currency));
    }
    catch { /* no templates yet */ }
    for (let i = 0; i < 3; i++) {
        const month = window.moment().subtract(i, "months").format("YYYY-MM");
        try {
            const txs = await (0, reader_1.readMonthTransactions)(app, settings, month);
            txs.forEach((t) => add(t.currency));
        }
        catch { /* month file missing */ }
    }
    return Array.from(set);
}
/**
 * Refresh settings.exchangeRates from the API. Manually entered pairs that the
 * API doesn't cover are kept. Returns the list of currencies that couldn't be
 * fetched (the caller can tell the user to enter them by hand).
 */
async function refreshExchangeRates(app, settings) {
    const base = settings.baseCurrency;
    const currencies = await collectUsedCurrencies(app, settings);
    const result = await fetchRates(base, currencies);
    settings.exchangeRates.rates = { ...settings.exchangeRates.rates, ...result.rates };
    settings.exchangeRates.updatedAt = new Date().toISOString();
    settings.lastAutoRateFetch = new Date().toISOString();
    return { updated: Object.keys(result.rates).length, unsupported: result.unsupported, date: result.date };
}
function ratesAreStale(settings) {
    const last = settings.lastAutoRateFetch || settings.exchangeRates.updatedAt;
    if (!last)
        return true;
    return window.moment().diff(window.moment(last), "hours") >= exports.AUTO_REFRESH_HOURS;
}
