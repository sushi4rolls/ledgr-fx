import { App } from "obsidian";
import { LedgrSettings } from "../settings";
import { loadBills as loadBillStore, RecurringBill } from "../data/bills";
import { billDayInMonth } from "../data/cashflowTimeline";

export async function loadBills(app: App, s: LedgrSettings): Promise<RecurringBill[]> {
  try { return (await loadBillStore(app, s)).bills; } catch { return []; }
}
export function billDayInMonthSafe(b: RecurringBill, month: string): boolean {
  return !b.closedAt && billDayInMonth(b, month) !== null;
}
