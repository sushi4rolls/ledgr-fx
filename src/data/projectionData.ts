import { App } from "obsidian";
import { LedgrSettings } from "../settings";
import { readMonthTransactions, convertToBase } from "./reader";
import { loadNetWorth } from "./networth";
import { loadBills } from "./bills";
import { loadBudgets } from "./budgets";
import { Transaction } from "./transactions";
import { buildCashflowTimeline, TimelineResult } from "./cashflowTimeline";

export const LIQUID_TYPES = new Set(["bank", "ewallet", "cash"]);

export interface ProjectionData {
  result: TimelineResult;
  liquidCount: number;
  today: string;
}

/** Load everything the projection needs and run the day-by-day engine. */
export async function computeProjection(
  app: App,
  s: LedgrSettings,
  horizonDays: number,
  includeBudgets: boolean,
): Promise<ProjectionData> {
  const today = window.moment().format("YYYY-MM-DD");
  const endMonth = window.moment(today).add(horizonDays, "days").format("YYYY-MM");

  const [nw, billStore, budgets] = await Promise.all([
    loadNetWorth(app, s), loadBills(app, s), loadBudgets(app, s),
  ]);

  const liquid = nw.accounts.filter((a) => !a.isLiability && LIQUID_TYPES.has(a.type));
  const startBalance = liquid.reduce((sum, a) => sum + (convertToBase(a.balance, a.currency, s.baseCurrency, s.exchangeRates) ?? 0), 0);

  const months: string[] = [];
  for (let m = window.moment(today).startOf("month"); m.format("YYYY-MM") <= endMonth; m.add(1, "month")) {
    months.push(m.format("YYYY-MM"));
  }
  const monthTxs: Transaction[][] = await Promise.all(months.map((m) => readMonthTransactions(app, s, m)));
  const currentMonthTxs = monthTxs[0] ?? [];
  // Keep each planned transaction's file position so the UI can edit / delete it
  const futureTxs = ([] as Transaction[]).concat(
    ...monthTxs.map((list, mi) => list.map((t, index) => Object.assign({}, t, { __ref: { month: months[mi], index } }))),
  ).filter((t) => t.date > today);

  const result = buildCashflowTimeline({
    today, horizonDays, base: s.baseCurrency, rates: s.exchangeRates,
    startBalance, bills: billStore.bills, expectedIncome: s.expectedIncome ?? [],
    currentMonthTxs, futureTxs, budgets, includeBudgets,
  });
  return { result, liquidCount: liquid.length, today };
}

/** Logged transactions from `fromDate` up to and including `today`. */
export async function loadPastTransactions(app: App, s: LedgrSettings, fromDate: string, today: string): Promise<Transaction[]> {
  const months: string[] = [];
  for (let m = window.moment(fromDate).startOf("month"); m.format("YYYY-MM") <= today.slice(0, 7); m.add(1, "month")) {
    months.push(m.format("YYYY-MM"));
  }
  const all = await Promise.all(months.map((m) => readMonthTransactions(app, s, m)));
  return ([] as Transaction[]).concat(...all).filter((t) => t.date >= fromDate && t.date <= today);
}
