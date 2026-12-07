import { App, Modal, Notice } from "obsidian";
import LedgrPlugin from "../main";
import { loadBudgets } from "../data/budgets";
import { readMonthTransactions, convertToBase } from "../data/reader";
import { loadBills, billDayInMonthSafe } from "./budgetHelpers";
import { setBudgetAdjustment, BUDGET_ADJUSTMENT_NOTE } from "../data/transactions";
import { formatCurrency } from "../constants/currencies";

/**
 * Ledgr FX: "Set remaining" — type how much is actually left in each budget
 * this month; the difference to the limit is recorded as one adjustment.
 */
export class BudgetRemainingModal extends Modal {
  plugin: LedgrPlugin;
  onDone: () => void;

  constructor(app: App, plugin: LedgrPlugin, onDone: () => void) {
    super(app);
    this.modalEl.addClass("ledgr-modal");
    this.plugin = plugin;
    this.onDone = onDone;
  }

  async onOpen() {
    const s = this.plugin.settings;
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledgr-config-modal", "ledgr-remaining-modal");
    contentEl.createEl("h2", { text: "Set remaining budget" });
    contentEl.createEl("p", {
      text: "Enter how much is actually left for the rest of the month. Ledgr records the difference as a single “Budget adjustment”, replacing any earlier one this month.",
      cls: "setting-item-description",
    });

    const month = window.moment().format("YYYY-MM");
    const today = window.moment().format("YYYY-MM-DD");
    const budgets = await loadBudgets(this.app, s);
    const cur = budgets.currency || s.baseCurrency;
    const txs = await readMonthTransactions(this.app, s, month);
    const bills = await loadBills(this.app, s);
    const billNames = new Set(bills.filter((b) => billDayInMonthSafe(b, month)).map((b) => b.name));
    const conv = (amt: number, c: string) => convertToBase(amt, c || cur, cur, s.exchangeRates) ?? 0;

    const cats = Object.entries(budgets.limits ?? {}).filter(([, v]) => v > 0);
    if (cats.length === 0) {
      contentEl.createEl("p", { text: "No budgets yet — set them with the Budgets button first.", cls: "ledgr-muted" });
      return;
    }

    const inputs: { cat: string; limit: number; spentOther: number; input: HTMLInputElement }[] = [];
    const list = contentEl.createDiv("ledgr-remaining-list");
    for (const [cat, limit] of cats) {
      // Logged spending in this category except bill payments and earlier adjustments
      const spentOther = txs
        .filter((t) => t.type === "expense" && t.category === cat && t.date <= today
          && t.note !== BUDGET_ADJUSTMENT_NOTE && !billNames.has(t.note))
        .reduce((a, t) => a + conv(t.amount, t.currency), 0);
      const spentAll = txs
        .filter((t) => t.type === "expense" && t.category === cat && t.date <= today && !billNames.has(t.note))
        .reduce((a, t) => a + conv(t.amount, t.currency), 0);
      const remainingNow = Math.max(0, limit - spentAll);

      const row = list.createDiv("ledgr-remaining-row");
      const info = row.createDiv("ledgr-remaining-info");
      info.createDiv({ text: cat, cls: "ledgr-remaining-cat" });
      info.createDiv({ text: `Limit ${formatCurrency(limit, cur)} · now ${formatCurrency(remainingNow, cur)} left`, cls: "ledgr-muted" });
      const field = row.createDiv("ledgr-remaining-field");
      const input = field.createEl("input", { attr: { type: "number", min: "0", step: "any", placeholder: String(Math.round(remainingNow)) }, cls: "ledgr-inline-input" });
      field.createSpan({ text: cur, cls: "ledgr-muted" });
      inputs.push({ cat, limit, spentOther, input });
    }

    const btns = contentEl.createDiv("ledgr-btn-row ledgr-remaining-btns");
    const save = btns.createEl("button", { text: "Save", cls: "ledgr-log-btn mod-cta" });
    const cancel = btns.createEl("button", { text: "Cancel", cls: "ledgr-budget-btn" });
    cancel.onclick = () => this.close();
    save.onclick = async () => {
      let changed = 0;
      for (const { cat, limit, spentOther, input } of inputs) {
        if (input.value.trim() === "") continue;
        const remaining = Math.max(0, parseFloat(input.value) || 0);
        const adjustment = Math.max(0, limit - remaining - spentOther);
        await setBudgetAdjustment(this.app, s, month, cat, adjustment, cur, today);
        changed++;
        if (limit - remaining - spentOther < 0) {
          new Notice(`${cat}: what's left is more than the limit minus logged spending — adjustment set to 0.`);
        }
      }
      if (changed > 0) new Notice(`Budget remaining updated (${changed} categor${changed === 1 ? "y" : "ies"})`);
      this.close();
      this.onDone();
    };
    window.setTimeout(() => inputs[0]?.input.focus(), 30);
  }

  onClose() { this.contentEl.empty(); }
}
