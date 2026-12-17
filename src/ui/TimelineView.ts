import { ItemView, WorkspaceLeaf, Events } from "obsidian";
import { renderPlannedActions } from "./plannedActions";
import LedgrPlugin from "../main";
import { renderTabNav } from "./tabs";
import { getConversionFactor, convertToBase } from "../data/reader";
import { computeProjection, loadPastTransactions } from "../data/projectionData";
import { TimelineResult } from "../data/cashflowTimeline";
import { formatCurrency } from "../constants/currencies";
import { QuickCaptureModal } from "./QuickCaptureModal";

export const TIMELINE_VIEW_TYPE = "ledgr-timeline";

type Filter = "all" | "in" | "out";

interface Entry {
  date: string;
  label: string;
  meta: string;
  amount: number;                               // signed, base currency
  original?: { amount: number; currency: string };
  kind: "actual" | "income" | "bill" | "planned";
  ref?: { month: string; index: number };
}

const RANGES = [
  { days: 30, label: "1M" },
  { days: 90, label: "3M" },
];

/**
 * Ledgr FX — vertical timeline of money in and out.
 * Past: logged transactions. Future: expected income, recurring bills and
 * future-dated (planned) transactions, with the projected end-of-day balance.
 */
export class TimelineView extends ItemView {
  plugin: LedgrPlugin;
  viewCurrency: string;
  private range = 30;
  private filter: Filter = "all";
  private isRendering = false;

  constructor(leaf: WorkspaceLeaf, plugin: LedgrPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.viewCurrency = plugin.settings.baseCurrency;
  }

  getViewType() { return TIMELINE_VIEW_TYPE; }
  getDisplayText() { return "Timeline"; }
  getIcon() { return "git-commit-vertical"; }

  async onOpen() {
    this.containerEl.addClass("ledgr-view-active");
    await this.render(true);
    const rerender = async () => { await this.render(false); };
    for (const evt of ["ledgr:transaction-saved", "ledgr:networth-updated", "ledgr:networth-saved", "ledgr:settings-changed", "ledgr:categories-updated"]) {
      this.registerEvent((this.app.workspace as Events).on(evt, rerender));
    }
  }

  async onClose() { this.contentEl.empty(); }

  private get base() { return this.plugin.settings.baseCurrency; }
  private v(amount: number): number {
    if (this.viewCurrency === this.base) return amount;
    const f = getConversionFactor(this.base, this.viewCurrency, this.plugin.settings.exchangeRates);
    return f === null ? amount : amount * f;
  }
  private fmt(amount: number): string { return formatCurrency(this.v(amount), this.viewCurrency); }
  private fmtSigned(amount: number): string {
    return `${amount >= 0 ? "+" : "−"}${this.fmt(Math.abs(amount))}`;
  }

  // ── Data ───────────────────────────────────────────────────────────────────

  private async loadData(): Promise<{ entries: Entry[]; balances: Map<string, number>; today: string; nowBalance: number; result: TimelineResult }> {
    const s = this.plugin.settings;
    const { result, today } = await computeProjection(this.app, s, this.range, s.projectionIncludeBudgets);
    const from = window.moment(today).subtract(this.range, "days").format("YYYY-MM-DD");
    const past = await loadPastTransactions(this.app, s, from, today);

    const entries: Entry[] = [];
    for (const t of past) {
      const baseAmt = convertToBase(t.amount, t.currency, s.baseCurrency, s.exchangeRates) ?? 0;
      entries.push({
        date: t.date,
        label: t.note && t.note !== "-" ? t.note : t.subcategory || t.category,
        meta: t.note && t.note !== "-" ? `${t.category} · ${t.subcategory}` : t.category,
        amount: t.type === "income" ? baseAmt : -baseAmt,
        original: t.currency !== s.baseCurrency ? { amount: t.amount, currency: t.currency } : undefined,
        kind: "actual",
      });
    }
    for (const e of result.events) {
      if (e.kind === "budget") continue;
      // Today's still-expected items show in the future part; actual logged items above them
      entries.push({
        date: e.date,
        label: e.label,
        meta: e.kind === "income" ? "Expected income" : e.kind === "planned" ? "Planned" : "Recurring",
        amount: e.amount,
        original: e.original,
        kind: e.kind === "income" ? "income" : e.kind === "planned" ? "planned" : "bill",
        ref: e.ref,
      });
    }

    const balances = new Map<string, number>();
    result.days.forEach((d) => balances.set(d.date, d.balance));
    const d0 = result.days[0];
    const nowBalance = d0 ? d0.balance - d0.events.reduce((sum, e) => sum + e.amount, 0) : 0;
    return { entries, balances, today, nowBalance, result };
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  async render(scrollToToday: boolean) {
    if (this.isRendering) return;
    this.isRendering = true;
    try {
      const { contentEl } = this;
      const prevScroll = contentEl.scrollTop;
      contentEl.empty();
      contentEl.addClass("ledgr-timeline");
      const s = this.plugin.settings;

      const sticky = contentEl.createDiv("ledgr-sticky-zone");
      renderTabNav(sticky, this.plugin, "timeline");
      const header = sticky.createDiv("ledgr-header");
      const controls = header.createDiv("ledgr-controls-row");
      const cur = controls.createDiv("ledgr-segmented ledgr-segmented-sm");
      [s.baseCurrency, ...s.secondaryCurrencies].forEach((c) => {
        const b = cur.createEl("button", { text: c, cls: c === this.viewCurrency ? "active" : "" });
        b.onclick = () => { this.viewCurrency = c; void this.render(false); };
      });
      const btnRow = controls.createDiv("ledgr-btn-row");
      const plan = btnRow.createEl("button", { text: "+ Plan", cls: "ledgr-budget-btn" });
      plan.title = "Plan a future expense or income";
      plan.onclick = () => new QuickCaptureModal(this.app, s, undefined, {
        type: "expense", date: window.moment().add(7, "days").format("YYYY-MM-DD"),
      }).open();
      const add = btnRow.createEl("button", { text: "+ Add", cls: "ledgr-log-btn mod-cta" });
      add.onclick = () => new QuickCaptureModal(this.app, s).open();

      const opts = sticky.createDiv("ledgr-tl-options");
      const rangeSeg = opts.createDiv("ledgr-segmented");
      RANGES.forEach(({ days, label }) => {
        const b = rangeSeg.createEl("button", { text: `±${label}`, cls: days === this.range ? "active" : "" });
        b.onclick = () => { this.range = days; void this.render(true); };
      });
      const filterSeg = opts.createDiv("ledgr-segmented");
      ([["all", "All"], ["in", "Income"], ["out", "Expenses"]] as [Filter, string][]).forEach(([f, label]) => {
        const b = filterSeg.createEl("button", { text: label, cls: f === this.filter ? "active" : "" });
        b.onclick = () => { this.filter = f; void this.render(false); };
      });

      const { entries, balances, today, nowBalance } = await this.loadData();

      // Summary: last N days actual vs next N days expected
      const sum = (pred: (e: Entry) => boolean) => entries.filter(pred).reduce((a, e) => a + e.amount, 0);
      const pastIn = sum((e) => e.kind === "actual" && e.amount > 0);
      const pastOut = sum((e) => e.kind === "actual" && e.amount < 0);
      const futIn = sum((e) => e.kind !== "actual" && e.amount > 0);
      const futOut = sum((e) => e.kind !== "actual" && e.amount < 0);
      const summary = contentEl.createDiv("ledgr-tl-summary");
      const block = (title: string, inn: number, out: number) => {
        const b = summary.createDiv("ledgr-tl-summary-block");
        b.createDiv({ text: title, cls: "ledgr-stat-label" });
        const row = b.createDiv("ledgr-tl-summary-row");
        row.createSpan({ text: this.fmtSigned(inn), cls: "is-pos" });
        row.createSpan({ text: this.fmtSigned(out), cls: "is-neg" });
      };
      block(`Last ${this.range} days`, pastIn, pastOut);
      block(`Next ${this.range} days`, futIn, futOut);

      const filtered = entries.filter((e) => this.filter === "all" || (this.filter === "in" ? e.amount > 0 : e.amount < 0));
      const list = contentEl.createDiv("ledgr-tl");

      // Group by date
      const byDate = new Map<string, Entry[]>();
      filtered.forEach((e) => {
        if (!byDate.has(e.date)) byDate.set(e.date, []);
        byDate.get(e.date)!.push(e);
      });
      const dates = Array.from(byDate.keys()).sort();
      if (!dates.includes(today)) dates.push(today);
      dates.sort();

      let lastMonth = "";
      let todayEl: HTMLElement | null = null;
      for (const date of dates) {
        const month = date.slice(0, 7);
        if (month !== lastMonth) {
          list.createDiv({ text: window.moment(date).format("MMMM YYYY"), cls: "ledgr-tl-month" });
          lastMonth = month;
        }
        const isFuture = date > today;
        const isToday = date === today;
        const dayEntries = (byDate.get(date) ?? []).sort((a, b) => (a.kind === "actual" ? 0 : 1) - (b.kind === "actual" ? 0 : 1));

        if (isToday) {
          // Logged items of today first, then the marker, then today's expected items
          const actual = dayEntries.filter((e) => e.kind === "actual");
          const expected = dayEntries.filter((e) => e.kind !== "actual");
          if (actual.length) this.renderDay(list, date, actual, false, null);
          todayEl = list.createDiv("ledgr-tl-today");
          todayEl.createSpan({ text: "Today", cls: "ledgr-tl-today-pill" });
          todayEl.createSpan({ text: `${this.fmt(nowBalance)} available`, cls: "ledgr-tl-today-bal" });
          if (expected.length) this.renderDay(list, date, expected, true, balances.get(date) ?? null);
          continue;
        }
        if (dayEntries.length === 0) continue;
        this.renderDay(list, date, dayEntries, isFuture, isFuture ? balances.get(date) ?? null : null);
      }

      if (filtered.length === 0) {
        list.createDiv({ text: "Nothing in this range yet. Log a transaction, add recurring bills, or set your expected income in Projection.", cls: "ledgr-muted ledgr-tl-empty" });
      }

      if (scrollToToday && todayEl) {
        const target = todayEl;
        window.setTimeout(() => {
          const stickyH = (contentEl.querySelector(".ledgr-sticky-zone") as HTMLElement | null)?.offsetHeight ?? 0;
          const overlap = parseFloat(contentEl.style.getPropertyValue("--ledgr-top-overlap")) || 0;
          contentEl.scrollTop = Math.max(0, target.offsetTop - stickyH - overlap - 140);
        }, 30);
      } else {
        contentEl.scrollTop = prevScroll;
      }
    } finally {
      this.isRendering = false;
    }
  }

  private renderDay(list: HTMLElement, date: string, entries: Entry[], future: boolean, balance: number | null) {
    const day = list.createDiv(`ledgr-tl-day${future ? " is-future" : ""}`);
    const d = window.moment(date);
    const dateCol = day.createDiv("ledgr-tl-date");
    dateCol.createDiv({ text: d.format("D"), cls: "ledgr-tl-date-num" });
    dateCol.createDiv({ text: d.format("ddd"), cls: "ledgr-tl-date-dow" });

    const net = entries.reduce((a, e) => a + e.amount, 0);
    const rail = day.createDiv("ledgr-tl-rail");
    rail.createDiv(`ledgr-tl-dot ${net > 0 ? "is-in" : "is-out"}${future ? " is-future" : ""}`);

    const body = day.createDiv("ledgr-tl-body");
    entries.forEach((e) => {
      const row = body.createDiv(`ledgr-tl-entry is-${e.kind}`);
      const left = row.createDiv("ledgr-tl-entry-main");
      left.createDiv({ text: e.label, cls: "ledgr-tl-entry-label" });
      left.createDiv({ text: e.meta, cls: "ledgr-tl-entry-meta" });
      const right = row.createDiv("ledgr-tl-entry-amt");
      if (e.kind === "planned" && e.ref) renderPlannedActions(right, this.plugin, e.ref);
      if (e.original && e.original.currency !== this.viewCurrency) {
        right.createSpan({ text: formatCurrency(Math.abs(e.original.amount), e.original.currency), cls: "ledgr-tl-entry-orig" });
      }
      right.createSpan({ text: this.fmtSigned(e.amount), cls: e.amount >= 0 ? "is-pos" : "is-neg" });
    });
    if (future && balance !== null) {
      body.createDiv({ text: `Balance ${this.fmt(balance)}`, cls: `ledgr-tl-balance${balance < 0 ? " is-neg" : ""}` });
    }
  }
}
