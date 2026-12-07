import { ItemView, WorkspaceLeaf, Events, Notice } from "obsidian";
import LedgrPlugin from "../main";
import { renderTabNav } from "./tabs";
import { readMonthTransactions, getConversionFactor, convertToBase } from "../data/reader";
import { loadNetWorth } from "../data/networth";
import { loadBills } from "../data/bills";
import { loadBudgets } from "../data/budgets";
import { Transaction } from "../data/transactions";
import { buildCashflowTimeline, TimelineResult, TimelineDay, ExpectedIncome } from "../data/cashflowTimeline";
import { formatCurrency } from "../constants/currencies";
import { QuickCaptureModal } from "./QuickCaptureModal";
import { getSelectableCurrencies } from "../settings";

export const PROJECTION_VIEW_TYPE = "ledgr-projection";

const HORIZONS: { days: number; label: string }[] = [
  { days: 30, label: "1M" },
  { days: 90, label: "3M" },
  { days: 180, label: "6M" },
  { days: 365, label: "1Y" },
];

const LIQUID_TYPES = new Set(["bank", "ewallet", "cash"]);
const SVG_NS = "http://www.w3.org/2000/svg";

export class ProjectionView extends ItemView {
  plugin: LedgrPlugin;
  viewCurrency: string;
  private isRendering = false;
  private result: TimelineResult | null = null;
  private resizeTimer: number | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: LedgrPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.viewCurrency = plugin.settings.baseCurrency;
  }

  getViewType() { return PROJECTION_VIEW_TYPE; }
  getDisplayText() { return "Projection"; }
  getIcon() { return "trending-up"; }

  async onOpen() {
    this.containerEl.addClass("ledgr-view-active");
    await this.render();
    const rerender = async () => { await this.render(); };
    for (const evt of ["ledgr:transaction-saved", "ledgr:networth-updated", "ledgr:settings-changed", "ledgr:categories-updated"]) {
      this.registerEvent((this.app.workspace as Events).on(evt, rerender));
    }
    this.registerDomEvent(window, "resize", () => {
      if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
      this.resizeTimer = window.setTimeout(() => this.redrawChart(), 150);
    });
  }

  async onClose() { this.contentEl.empty(); }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private get base() { return this.plugin.settings.baseCurrency; }

  /** base-currency amount → view currency */
  private v(amount: number): number {
    if (this.viewCurrency === this.base) return amount;
    const f = getConversionFactor(this.base, this.viewCurrency, this.plugin.settings.exchangeRates);
    return f === null ? amount : amount * f;
  }
  private fmt(amount: number): string { return formatCurrency(this.v(amount), this.viewCurrency); }
  private fmtSigned(amount: number): string {
    const s = this.fmt(Math.abs(amount));
    return amount >= 0 ? `+${s}` : `−${s}`;
  }
  private dateLabel(date: string, withYear = false): string {
    return window.moment(date).format(withYear ? "D MMM YYYY" : "ddd, D MMM");
  }

  // ── Data ───────────────────────────────────────────────────────────────────

  private async compute(): Promise<{ result: TimelineResult; liquidCount: number }> {
    const s = this.plugin.settings;
    const today = window.moment().format("YYYY-MM-DD");
    const horizon = s.projectionHorizonDays || 90;
    const endMonth = window.moment(today).add(horizon, "days").format("YYYY-MM");

    const [nw, billStore, budgets] = await Promise.all([
      loadNetWorth(this.app, s), loadBills(this.app, s), loadBudgets(this.app, s),
    ]);

    const liquid = nw.accounts.filter((a) => !a.isLiability && LIQUID_TYPES.has(a.type));
    const startBalance = liquid.reduce((sum, a) => sum + (convertToBase(a.balance, a.currency, s.baseCurrency, s.exchangeRates) ?? 0), 0);

    // Transactions: current month + every month up to the horizon
    const months: string[] = [];
    for (let m = window.moment(today).startOf("month"); m.format("YYYY-MM") <= endMonth; m.add(1, "month")) {
      months.push(m.format("YYYY-MM"));
    }
    const monthTxs: Transaction[][] = await Promise.all(months.map((m) => readMonthTransactions(this.app, s, m)));
    const currentMonthTxs = monthTxs[0] ?? [];
    const futureTxs = ([] as Transaction[]).concat(...monthTxs).filter((t) => t.date > today);

    const result = buildCashflowTimeline({
      today, horizonDays: horizon, base: s.baseCurrency, rates: s.exchangeRates,
      startBalance, bills: billStore.bills, expectedIncome: s.expectedIncome ?? [],
      currentMonthTxs, futureTxs, budgets, includeBudgets: s.projectionIncludeBudgets,
    });
    return { result, liquidCount: liquid.length };
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  async render() {
    if (this.isRendering) return;
    this.isRendering = true;
    try {
      const { contentEl } = this;
      contentEl.empty();
      contentEl.addClass("ledgr-projection");
      const s = this.plugin.settings;

      // Sticky zone: tabs + controls
      const sticky = contentEl.createDiv("ledgr-sticky-zone");
      renderTabNav(sticky, this.plugin, "projection");
      const header = sticky.createDiv("ledgr-header");
      const controls = header.createDiv("ledgr-controls-row");

      const curRow = controls.createDiv("ledgr-currency-row");
      [s.baseCurrency, ...s.secondaryCurrencies].forEach((c) => {
        const b = curRow.createEl("button", { text: c, cls: `ledgr-currency-btn ${c === this.viewCurrency ? "active" : ""}` });
        b.onclick = () => { this.viewCurrency = c; void this.render(); };
      });

      const btnRow = controls.createDiv("ledgr-btn-row");
      const planBtn = btnRow.createEl("button", { text: "+ Plan expense", cls: "ledgr-log-btn mod-cta" });
      planBtn.onclick = () => new QuickCaptureModal(this.app, s, undefined, {
        type: "expense", date: window.moment().add(7, "days").format("YYYY-MM-DD"),
      }).open();

      const { result, liquidCount } = await this.compute();
      this.result = result;

      // Horizon + budget toggle
      const opts = contentEl.createDiv("ledgr-proj-options");
      const seg = opts.createDiv("ledgr-segmented");
      HORIZONS.forEach(({ days, label }) => {
        const b = seg.createEl("button", { text: label, cls: (s.projectionHorizonDays || 90) === days ? "active" : "" });
        b.onclick = async () => { s.projectionHorizonDays = days; await this.plugin.saveSettings(); await this.render(); };
      });
      const budgetToggle = opts.createEl("label", { cls: "ledgr-proj-check" });
      const cb = budgetToggle.createEl("input", { attr: { type: "checkbox" } });
      cb.checked = s.projectionIncludeBudgets;
      budgetToggle.appendText("Include budgets");
      cb.onchange = async () => { s.projectionIncludeBudgets = cb.checked; await this.plugin.saveSettings(); await this.render(); };

      if (liquidCount === 0) {
        const empty = contentEl.createDiv("ledgr-proj-empty");
        empty.createEl("p", { text: "Add your bank, e-wallet or cash accounts in Net Worth — the projection starts from their balance." });
        const go = empty.createEl("button", { text: "Open Net Worth", cls: "ledgr-budget-btn" });
        go.onclick = () => void this.plugin.openView("ledgr-networth");
      }
      if (result.missingRates.length > 0) {
        contentEl.createDiv({
          cls: "ledgr-proj-warning",
          text: `No exchange rate for ${result.missingRates.join(", ")} — those items count as 0. Update rates in Settings.`,
        });
      }

      this.renderStats(contentEl, result);
      contentEl.createDiv("ledgr-proj-chart");
      this.redrawChart();
      this.renderMonths(contentEl, result);
      this.renderUpcoming(contentEl, result);
      this.renderIncomeEditor(contentEl);
    } finally {
      this.isRendering = false;
    }
  }

  private renderStats(parent: HTMLElement, r: TimelineResult) {
    const row = parent.createDiv("ledgr-stat-row");
    const stat = (label: string, value: string, sub?: string, tone?: "pos" | "neg") => {
      const el = row.createDiv("ledgr-stat");
      el.createDiv({ text: label, cls: "ledgr-stat-label" });
      el.createDiv({ text: value, cls: `ledgr-stat-value${tone ? " is-" + tone : ""}` });
      if (sub) el.createDiv({ text: sub, cls: "ledgr-stat-sub" });
    };
    const start = r.days[0]?.balance ?? 0;
    const startBefore = start - (r.days[0]?.events ?? []).reduce((s, e) => s + e.amount, 0);
    stat("Available now", this.fmt(startBefore), "bank + cash accounts");
    stat("Lowest point", this.fmt(r.low.balance), this.dateLabel(r.low.date), r.low.balance < 0 ? "neg" : undefined);
    const last = r.days[r.days.length - 1];
    const diff = r.endBalance - startBefore;
    stat(`On ${last ? this.dateLabel(last.date, true) : "—"}`, this.fmt(r.endBalance),
      `${diff >= 0 ? "+" : "−"}${this.fmt(Math.abs(diff))} vs now`, diff >= 0 ? "pos" : "neg");
  }

  // ── Chart ──────────────────────────────────────────────────────────────────

  private redrawChart() {
    const wrap = this.contentEl.querySelector<HTMLElement>(".ledgr-proj-chart");
    if (!wrap || !this.result) return;
    wrap.empty();
    const days = this.result.days;
    if (days.length < 2) return;

    const W = Math.max(280, wrap.clientWidth || 640);
    const H = 220;
    const pad = { top: 16, right: 12, bottom: 26, left: 12 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;

    const vals = days.map((d) => this.v(d.balance));
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    let min = lo > 0 ? Math.max(0, lo - (hi - lo) * 0.25) : lo - (hi - lo) * 0.08;
    let max = hi;
    if (max === min) { max += 1; min -= 1; }
    const span = max - min;
    max += span * 0.08;

    const x = (i: number) => pad.left + (i / (days.length - 1)) * iw;
    const y = (val: number) => pad.top + (1 - (val - min) / (max - min)) * ih;

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("width", String(W));
    svg.setAttribute("height", String(H));
    svg.classList.add("ledgr-proj-svg");
    wrap.appendChild(svg);
    const el = (tag: string, attrs: Record<string, string | number>, cls?: string) => {
      const n = document.createElementNS(SVG_NS, tag);
      for (const [k, val] of Object.entries(attrs)) n.setAttribute(k, String(val));
      if (cls) n.classList.add(cls);
      svg.appendChild(n);
      return n;
    };

    // Month gridlines + labels
    days.forEach((d, i) => {
      if (d.date.endsWith("-01") || i === 0) {
        el("line", { x1: x(i), x2: x(i), y1: pad.top, y2: pad.top + ih }, "ledgr-proj-grid");
        const t = el("text", { x: x(i) + 4, y: H - 8 }, "ledgr-proj-axis");
        t.textContent = window.moment(d.date).format(i === 0 ? "D MMM" : "MMM");
      }
    });
    // Horizontal guides with value labels (3 levels)
    for (let k = 1; k <= 3; k++) {
      const val = min + ((max - min) * k) / 4;
      el("line", { x1: pad.left, x2: pad.left + iw, y1: y(val), y2: y(val) }, "ledgr-proj-hgrid");
      const t = el("text", { x: pad.left + 4, y: y(val) - 4 }, "ledgr-proj-axis");
      t.textContent = formatCurrency(val, this.viewCurrency);
    }
    // Zero line
    if (min < 0 && max > 0) el("line", { x1: pad.left, x2: pad.left + iw, y1: y(0), y2: y(0) }, "ledgr-proj-zero");

    // Area + line
    const pts = vals.map((val, i) => `${x(i).toFixed(1)},${y(val).toFixed(1)}`);
    el("path", { d: `M${pts[0]} L${pts.join(" L")} L${x(vals.length - 1).toFixed(1)},${pad.top + ih} L${x(0).toFixed(1)},${pad.top + ih} Z` }, "ledgr-proj-area");
    el("path", { d: `M${pts.join(" L")}` }, "ledgr-proj-line");

    // Event markers (income / bills / planned — not daily budget)
    days.forEach((d, i) => {
      const big = d.events.filter((e) => e.kind !== "budget");
      if (big.length === 0) return;
      if (big.some((e) => e.kind === "planned")) {
        el("circle", { cx: x(i), cy: y(vals[i]), r: 4.5 }, "ledgr-proj-dot-planned");
      } else if (big.some((e) => e.kind === "income")) {
        el("circle", { cx: x(i), cy: y(vals[i]), r: 4 }, "ledgr-proj-dot-in");
      } else {
        el("circle", { cx: x(i), cy: y(vals[i]), r: 2 }, "ledgr-proj-dot-out");
      }
    });

    // Low point
    const lowIdx = days.findIndex((d) => d.date === this.result!.low.date);
    if (lowIdx >= 0) el("circle", { cx: x(lowIdx), cy: y(vals[lowIdx]), r: 5 }, "ledgr-proj-dot-low");

    // Hover
    const cursor = el("line", { x1: 0, x2: 0, y1: pad.top, y2: pad.top + ih }, "ledgr-proj-cursor");
    cursor.setAttribute("visibility", "hidden");
    const tip = wrap.createDiv("ledgr-proj-tip");
    tip.addClass("ledgr-hidden");
    const showAt = (clientX: number) => {
      const rect = svg.getBoundingClientRect();
      const px = ((clientX - rect.left) / rect.width) * W;
      const i = Math.max(0, Math.min(days.length - 1, Math.round(((px - pad.left) / iw) * (days.length - 1))));
      const d: TimelineDay = days[i];
      cursor.setAttribute("x1", String(x(i))); cursor.setAttribute("x2", String(x(i)));
      cursor.setAttribute("visibility", "visible");
      tip.empty();
      tip.createDiv({ text: this.dateLabel(d.date, true), cls: "ledgr-proj-tip-date" });
      tip.createDiv({ text: this.fmt(d.balance), cls: "ledgr-proj-tip-bal" });
      d.events.filter((e) => e.kind !== "budget").forEach((e) => {
        const r = tip.createDiv("ledgr-proj-tip-row");
        r.createSpan({ text: e.label });
        r.createSpan({ text: this.fmtSigned(e.amount), cls: e.amount >= 0 ? "is-pos" : "is-neg" });
      });
      tip.removeClass("ledgr-hidden");
      const left = (x(i) / W) * rect.width;
      tip.style.left = `${Math.min(Math.max(left, 70), rect.width - 70)}px`;
    };
    const legend = wrap.createDiv("ledgr-proj-legend");
    legend.createSpan({ text: "Income", cls: "lg-in" });
    legend.createSpan({ text: "Planned expense", cls: "lg-planned" });
    legend.createSpan({ text: "Lowest point", cls: "lg-low" });

    svg.addEventListener("mousemove", (e) => showAt(e.clientX));
    svg.addEventListener("touchstart", (e) => showAt(e.touches[0].clientX), { passive: true });
    svg.addEventListener("touchmove", (e) => showAt(e.touches[0].clientX), { passive: true });
    svg.addEventListener("mouseleave", () => { cursor.setAttribute("visibility", "hidden"); tip.addClass("ledgr-hidden"); });
  }

  // ── Monthly table ──────────────────────────────────────────────────────────

  private renderMonths(parent: HTMLElement, r: TimelineResult) {
    const sec = parent.createDiv("ledgr-card");
    sec.createEl("h3", { text: "By month", cls: "ledgr-card-title" });
    const table = sec.createEl("table", { cls: "ledgr-proj-table" });
    const head = table.createEl("thead").createEl("tr");
    ["", "Income", "Fixed", "Planned", "Budgets", "Left over", "End balance"].forEach((h) => head.createEl("th", { text: h }));
    const body = table.createEl("tbody");
    const today = window.moment().format("YYYY-MM");
    r.months.forEach((m) => {
      const tr = body.createEl("tr");
      const label = window.moment(m.month + "-01").format("MMM ’YY");
      const td = tr.createEl("td", { text: label, cls: "ledgr-proj-month" });
      if (m.month === today) td.createSpan({ text: " rest", cls: "ledgr-muted" });
      tr.createEl("td", { text: m.income ? this.fmt(m.income) : "—", cls: "is-pos" });
      tr.createEl("td", { text: m.fixed ? this.fmt(m.fixed) : "—" });
      tr.createEl("td", { text: m.planned ? this.fmt(m.planned) : "—" });
      tr.createEl("td", { text: m.variable ? this.fmt(m.variable) : "—" });
      tr.createEl("td", { text: this.fmtSigned(m.net), cls: m.net >= 0 ? "is-pos" : "is-neg" });
      tr.createEl("td", { text: this.fmt(m.endBalance), cls: `ledgr-proj-strong${m.endBalance < 0 ? " is-neg" : ""}` });
    });
  }

  // ── Upcoming list ──────────────────────────────────────────────────────────

  private renderUpcoming(parent: HTMLElement, r: TimelineResult) {
    const sec = parent.createDiv("ledgr-card");
    sec.createEl("h3", { text: "Coming up", cls: "ledgr-card-title" });
    const list = r.events;
    if (list.length === 0) {
      sec.createEl("p", { text: "Nothing scheduled. Add recurring bills, expected income, or plan an expense with a future date.", cls: "ledgr-muted" });
      return;
    }
    const ul = sec.createDiv("ledgr-proj-events");
    const LIMIT = 12;
    const draw = (all: boolean) => {
      ul.empty();
      (all ? list : list.slice(0, LIMIT)).forEach((e) => {
        const row = ul.createDiv("ledgr-proj-event");
        row.createDiv({ text: window.moment(e.date).format("D MMM"), cls: "ledgr-proj-event-date" });
        const mid = row.createDiv("ledgr-proj-event-mid");
        mid.createDiv({ text: e.label, cls: "ledgr-proj-event-label" });
        mid.createDiv({ text: e.kind === "planned" ? "Planned" : e.kind === "income" ? "Expected income" : "Recurring", cls: "ledgr-proj-event-kind" });
        const amt = row.createDiv("ledgr-proj-event-amt");
        amt.createDiv({ text: this.fmtSigned(e.amount), cls: e.amount >= 0 ? "is-pos" : "is-neg" });
        if (e.original && e.original.currency !== this.viewCurrency) {
          amt.createDiv({ text: formatCurrency(Math.abs(e.original.amount), e.original.currency), cls: "ledgr-muted" });
        }
      });
      if (!all && list.length > LIMIT) {
        const more = ul.createEl("button", { text: `Show all ${list.length}`, cls: "ledgr-link-btn" });
        more.onclick = () => draw(true);
      }
    };
    draw(false);
  }

  // ── Expected income editor ─────────────────────────────────────────────────

  private renderIncomeEditor(parent: HTMLElement) {
    const s = this.plugin.settings;
    const sec = parent.createDiv("ledgr-card");
    sec.createEl("h3", { text: "Expected income", cls: "ledgr-card-title" });
    sec.createEl("p", {
      text: "Used for the projection until you log the real amount. When it arrives, tap Log and enter the exact figure.",
      cls: "ledgr-muted",
    });

    const list = sec.createDiv("ledgr-income-list");
    const currencies = getSelectableCurrencies(s);
    const save = async () => { await this.plugin.saveSettings(); this.app.workspace.trigger("ledgr:settings-changed"); };

    (s.expectedIncome ?? []).forEach((inc: ExpectedIncome, idx: number) => {
      const row = list.createDiv("ledgr-income-row");
      const name = row.createEl("input", { attr: { type: "text", placeholder: "Salary" }, cls: "ledgr-inline-input" });
      name.value = inc.name;
      const amt = row.createEl("input", { attr: { type: "number", placeholder: "Amount" }, cls: "ledgr-inline-input ledgr-num" });
      amt.value = inc.amount ? String(inc.amount) : "";
      const cur = row.createEl("select", { cls: "ledgr-inline-input" });
      [...new Set([...currencies, inc.currency])].forEach((c) => {
        const o = cur.createEl("option", { text: c, value: c }); if (c === inc.currency) o.selected = true;
      });
      const day = row.createEl("input", { attr: { type: "number", min: "1", max: "31", placeholder: "Day" }, cls: "ledgr-inline-input ledgr-day" });
      day.value = String(inc.day || 1);
      const commit = async () => {
        inc.name = name.value.trim() || "Salary";
        inc.amount = parseFloat(amt.value) || 0;
        inc.currency = cur.value;
        inc.day = Math.min(31, Math.max(1, parseInt(day.value) || 1));
        await save();
      };
      [name, amt, day].forEach((i) => i.addEventListener("change", () => void commit()));
      cur.onchange = () => void commit();

      const log = row.createEl("button", { text: "Log", cls: "ledgr-budget-btn" });
      log.onclick = () => new QuickCaptureModal(this.app, s, undefined, {
        type: "income", amount: inc.amount, currency: inc.currency,
        category: "Income", subcategory: inc.subcategory || "Salary", note: inc.name,
      }).open();
      const del = row.createEl("button", { text: "✕", cls: "ledgr-del-btn" });
      del.onclick = async () => { s.expectedIncome.splice(idx, 1); await save(); };
    });

    const add = sec.createEl("button", { text: "+ Add expected income", cls: "ledgr-link-btn" });
    add.onclick = async () => {
      s.expectedIncome = s.expectedIncome ?? [];
      s.expectedIncome.push({ id: `inc_${Date.now()}`, name: "Salary", amount: 0, currency: s.baseCurrency, day: 1, subcategory: "Salary" });
      await save();
      new Notice("Fill in the amount and pay day.");
    };
  }
}
