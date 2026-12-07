import { App, requestUrl } from "obsidian";
import { LedgrSettings } from "../settings";
import { loadBills } from "./bills";
import { loadNetWorth } from "./networth";
import { loadTemplates } from "./templates";
import { readMonthTransactions } from "./reader";

// Free, key-less API serving European Central Bank reference rates.
// Covers ~30 major currencies (EUR, USD, HUF, GBP, CHF, PLN, CZK, JPY, …).
const FX_ENDPOINTS = [
  "https://api.frankfurter.dev/v1/latest",
  "https://api.frankfurter.app/latest",
];

// How old rates may get before an automatic refresh on startup.
export const AUTO_REFRESH_HOURS = 12;

export interface FetchRatesResult {
  rates: Record<string, number>; // "BASE_QUOTE" → rate (1 BASE = rate QUOTE)
  date: string;                  // ECB reference date
  unsupported: string[];         // currencies the API doesn't publish
}

/** Fetch rates for 1 `base` = X `quote`, for every quote currency. */
export async function fetchRates(base: string, quotes: string[]): Promise<FetchRatesResult> {
  const b = base.toUpperCase().trim();
  const wanted = Array.from(new Set(quotes.map((q) => q.toUpperCase().trim())))
    .filter((q) => q && q !== b);
  if (wanted.length === 0) return { rates: {}, date: "", unsupported: [] };

  let lastError: unknown = null;
  for (const endpoint of FX_ENDPOINTS) {
    try {
      // Ask without the `symbols` filter: a single unsupported code would make
      // the whole request fail. We filter locally instead.
      const res = await requestUrl({ url: `${endpoint}?from=${encodeURIComponent(b)}`, throw: false });
      if (res.status !== 200) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      const data = res.json as { date?: string; rates?: Record<string, number> };
      const all = data.rates ?? {};
      const rates: Record<string, number> = {};
      const unsupported: string[] = [];
      for (const q of wanted) {
        const r = all[q];
        if (typeof r === "number" && r > 0) rates[`${b}_${q}`] = r;
        else unsupported.push(q);
      }
      return { rates, date: data.date ?? "", unsupported };
    } catch (e) {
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
export async function collectUsedCurrencies(app: App, settings: LedgrSettings): Promise<string[]> {
  const set = new Set<string>();
  const add = (c?: string) => { if (c && c.trim()) set.add(c.toUpperCase().trim()); };

  add(settings.baseCurrency);
  settings.secondaryCurrencies.forEach(add);
  (settings.extraRateCurrencies ?? []).forEach(add);

  try {
    const nw = await loadNetWorth(app, settings);
    nw.accounts.forEach((a) => add(a.currency));
    nw.brokerages.forEach((b) => add(b.currency));
  } catch { /* no net worth file yet */ }

  try {
    const bills = await loadBills(app, settings);
    bills.bills.forEach((b) => {
      add(b.currency);
      b.payments.forEach((p) => add(p.currency));
    });
  } catch { /* no bills yet */ }

  try {
    const tpl = await loadTemplates(app, settings);
    tpl.templates.forEach((t) => add(t.currency));
  } catch { /* no templates yet */ }

  for (let i = 0; i < 3; i++) {
    const month = window.moment().subtract(i, "months").format("YYYY-MM");
    try {
      const txs = await readMonthTransactions(app, settings, month);
      txs.forEach((t) => add(t.currency));
    } catch { /* month file missing */ }
  }

  return Array.from(set);
}

/**
 * Refresh settings.exchangeRates from the API. Manually entered pairs that the
 * API doesn't cover are kept. Returns the list of currencies that couldn't be
 * fetched (the caller can tell the user to enter them by hand).
 */
export async function refreshExchangeRates(
  app: App,
  settings: LedgrSettings
): Promise<{ updated: number; unsupported: string[]; date: string }> {
  const base = settings.baseCurrency;
  const currencies = await collectUsedCurrencies(app, settings);
  const result = await fetchRates(base, currencies);

  settings.exchangeRates.rates = { ...settings.exchangeRates.rates, ...result.rates };
  settings.exchangeRates.updatedAt = new Date().toISOString();
  settings.lastAutoRateFetch = new Date().toISOString();

  return { updated: Object.keys(result.rates).length, unsupported: result.unsupported, date: result.date };
}

export function ratesAreStale(settings: LedgrSettings): boolean {
  const last = settings.lastAutoRateFetch || settings.exchangeRates.updatedAt;
  if (!last) return true;
  return window.moment().diff(window.moment(last), "hours") >= AUTO_REFRESH_HOURS;
}
