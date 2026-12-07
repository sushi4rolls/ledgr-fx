"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_SETTINGS = void 0;
exports.getSelectableCurrencies = getSelectableCurrencies;
exports.DEFAULT_SETTINGS = {
    baseCurrency: "USD",
    secondaryCurrencies: [],
    exchangeRates: {
        rates: {
            JPY_PHP: 0.38,
            JPY_USD: 0.0065,
        },
        updatedAt: "",
    },
    financeFolder: "Private/Finance",
    firstRun: true,
    appendToDailyNote: false,
    dailyNotePath: "",
    bearingExplainerCollapsed: false,
    nwChartRange: "ALL",
    ocfCommitments: {},
    forecastDefaultHorizon: 6,
    composureExcludedCategories: [],
    calendarWeekStart: "monday",
    dataVersion: 0,
    templatesAppliedMonths: [],
    spendingOCFOnly: false,
    standingNudgeDismissed: false,
    targetMonthlyIncome: null,
    payDay: 1,
    autoFetchRates: true,
    extraRateCurrencies: [],
    lastAutoRateFetch: "",
    expectedIncome: [],
    projectionHorizonDays: 90,
    projectionIncludeBudgets: true,
};
/**
 * Currencies the user can pick when entering an amount: base, toggle
 * currencies and "other" currencies — deduplicated, base first.
 */
function getSelectableCurrencies(settings) {
    var _a;
    const all = [settings.baseCurrency, ...settings.secondaryCurrencies, ...((_a = settings.extraRateCurrencies) !== null && _a !== void 0 ? _a : [])]
        .map((c) => (c || "").toUpperCase().trim())
        .filter(Boolean);
    return Array.from(new Set(all));
}
