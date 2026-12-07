// Currency is now a plain string — supports any ISO 4217 code (JPY, PHP, USD, EUR, GBP, etc.)
export type Currency = string;

export interface ExchangeRates {
  // Key format: "BASE_QUOTE" e.g. "JPY_PHP", "EUR_USD"
  // All rates are relative to baseCurrency: 1 baseCurrency = X quote
  rates: Record<string, number>;
  updatedAt: string;
}

export interface LedgrSettings {
  baseCurrency: Currency;
  secondaryCurrencies: Currency[]; // shown in toggle, max 2
  exchangeRates: ExchangeRates;
  financeFolder: string;
  firstRun: boolean;
  appendToDailyNote: boolean;
  dailyNotePath: string; // folder path for daily notes
  bearingExplainerCollapsed: boolean;
  nwChartRange: "6M" | "1Y" | "ALL";
  ocfCommitments: Record<string, number>;  // "YYYY-MM": target OCF amount
  forecastDefaultHorizon: 3 | 6 | 12;
  composureExcludedCategories: string[];   // categories excluded from Composure volatility
  calendarWeekStart: "monday" | "sunday";
  dataVersion: number;  // tracks migrations; 0 = pre-v0.3.3
  templatesAppliedMonths: string[];  // "YYYY-MM" entries — months where templates were applied
  spendingOCFOnly: boolean;          // dashboard spending breakdown shows OCF-only when true
  standingNudgeDismissed: boolean;   // permanent dismiss flag for Standing tab discovery banner
  targetMonthlyIncome: number | null; // optional stable denominator for savings rate (irregular income)
  payDay: number;                    // day of month pay cycle starts (1 = calendar month, default)
  autoFetchRates: boolean;           // fetch ECB rates automatically (Frankfurter API)
  extraRateCurrencies: string[];     // currencies that need a rate but aren't in the toggle
  lastAutoRateFetch: string;         // ISO timestamp of last successful automatic fetch
  expectedIncome: import("./data/cashflowTimeline").ExpectedIncome[]; // salary etc. used by Projection
  projectionHorizonDays: number;     // 30 / 90 / 180 / 365
  projectionIncludeBudgets: boolean; // spread remaining budgets across the days
}

export const DEFAULT_SETTINGS: LedgrSettings = {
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
export function getSelectableCurrencies(settings: LedgrSettings): Currency[] {
  const all = [settings.baseCurrency, ...settings.secondaryCurrencies, ...(settings.extraRateCurrencies ?? [])]
    .map((c) => (c || "").toUpperCase().trim())
    .filter(Boolean);
  return Array.from(new Set(all));
}
