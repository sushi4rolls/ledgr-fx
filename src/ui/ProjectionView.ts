import { ItemView, WorkspaceLeaf, Events, Notice } from "obsidian";
import { renderPlannedActions } from "./plannedActions";
import LedgrPlugin from "../main";
import { renderTabNav } from "./tabs";
import { getConversionFactor } from "../data/reader";
import { TimelineResult, TimelineDay, ExpectedIncome } from "../data/cashflowTimeline";
import { computeProjection } from "../data/projectionData";
import { formatCurrency } from "../constants/currencies";
import { QuickCaptureModal } from "./QuickCaptureModal";
import { getSelectableCurrencies } from "../settings";
import { niceScale, compactNumber } from "./niceScale";

export const PROJECTION_VIEW_TYPE = "ledgr-projection";

const HORIZONS: { days: number; label: string }[] = [
  { days: 30, label: "1M" },
  { days: 90, label: "3M" },
  { days: 180, label: "6M" },
  { days: 365, label: "1Y" },
  { days: 1826, label: "5Y" },
  { days: 3652, label: "10Y" },
];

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
    for (const evt of ["ledgr:transaction-saved", "ledgr:networth-updated", "ledgr:networth-saved", "ledgr:settings-changed", "ledgr:categories-updated"]) {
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
    return computeProjection(this.app, s, s.projectionHorizonDays || 90, s.projectionIncludeBudgets);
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

      const curRow = controls.createDiv("ledgr-segmented ledgr-segmented-sm");
      [s.baseCurrency, ...s.secondaryCurrencies].forEach((c) => {
        const b = curRow.createEl("button", { text: c, cls: c === this.viewCurrency ? "active" : "" });
        b.onclick = () => { this.viewCurrency = c; void this.render(); };
      });

      const btnRow = controls.createDiv("ledgr-btn-row");
      const planBtn = btnRow.createEl("button", { text: "+ Plan", cls: "ledgr-log-btn mod-cta" });
      planBtn.title = "Plan a future expense or income";
      planBtn.onclick = () => new QuickCaptureModal(this.app, s, undefined, {
        type: "expense", date: window.moment().add(7, "days").format("YYYY-MM-DD"),
      }).open();

      const { result, liquidCount } = await this.compute();
      this.result = result;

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

      // Hero (Stocks-style): label, big number, change line
      const hero = contentEl.createDiv("ledgr-proj-hero");
      hero.createDiv({ text: "Projected balance", cls: "ledgr-proj-hero-label" });
      hero.createDiv({ cls: "ledgr-proj-hero-value" });
      hero.createDiv({ cls: "ledgr-proj-hero-change" });
      this.updateHero(null);

      // Period selector + budgets switch
      const opts = contentEl.createDiv("ledgr-proj-options");
      const seg = opts.createDiv("ledgr-segmented ledgr-proj-periods");
      HORIZONS.forEach(({ days, label }) => {
        const b = seg.createEl("button", { text: label, cls: (s.projectionHorizonDays || 90) === days ? "active" : "" });
        b.onclick = async () => { s.projectionHorizonDays = days; await this.plugin.saveSettings(); await this.render(); };
      });
      const budgetToggle = opts.createEl("label", { cls: "ledgr-switch" });
      const cb = budgetToggle.createEl("input", { attr: { type: "checkbox" } });
      cb.checked = s.projectionIncludeBudgets;
      budgetToggle.createSpan({ cls: "ledgr-switch-track" });
      budgetToggle.createSpan({ text: "Budgets", cls: "ledgr-switch-label" });
      cb.onchange = async () => { s.projectionIncludeBudgets = cb.checked; await this.plugin.saveSettings(); await this.render(); };

      contentEl.createDiv("ledgr-proj-chart");
      contentEl.createDiv("ledgr-proj-daynote");
      this.redrawChart();

      this.renderStats(contentEl, result);
      this.renderMonths(contentEl, result);
      this.renderUpcoming(contentEl, result);
      this.renderIncomeEditor(contentEl);
    } finally {
      this.isRendering = false;
    }
  }

  /** Balance before anything happens today = the real "now". */
  private startBalance(r: TimelineResult): number {
    const d0 = r.days[0];
    if (!d0) return 0;
    return d0.balance - d0.events.reduce((sum, e) => sum + e.amount, 0);
  }

  /** Update the big number: a hovered day, or (null) the end of the period. */
  private updateHero(day: TimelineDay | null) {
    const r = this.result;
    const hero = this.contentEl.querySelector<HTMLElement>(".ledgr-proj-hero");
    if (!r || !hero || r.days.length === 0) return;
    const d = day ?? r.days[r.days.length - 1];
    const start = this.startBalance(r);
    const diff = d.balance - start;
    const pct = start !== 0 ? (diff / Math.abs(start)) * 100 : 0;
    const tone = diff >= 0 ? "is-pos" : "is-neg";
    hero.querySelector(".ledgr-proj-hero-value")!.textContent = this.fmt(d.balance);
    const ch = hero.querySelector<HTMLElement>(".ledgr-proj-hero-change")!;
    ch.empty();
    const pctText = Math.abs(pct) < 1000 ? ` (${diff >= 0 ? "+" : "−"}${Math.abs(pct).toFixed(1)}%)` : "";
    ch.createSpan({ text: `${diff >= 0 ? "+" : "−"}${this.fmt(Math.abs(diff))}${pctText}`, cls: tone });
    const when = day ? this.dateLabel(d.date, true) : `by ${this.dateLabel(d.date, true)}`;
    ch.createSpan({ text: ` ${when}`, cls: "ledgr-proj-hero-when" });
  }

  private renderStats(parent: HTMLElement, r: TimelineResult) {
    const start = this.startBalance(r);
    let high = { date: r.days[0]?.date ?? "", balance: -Infinity };
    r.days.forEach((d) => { if (d.balance > high.balance) high = { date: d.date, balance: d.balance }; });
    const tot = r.months.reduce((a, m) => ({
      income: a.income + m.income, fixed: a.fixed + m.fixed, planned: a.planned + m.planned, variable: a.variable + m.variable,
    }), { income: 0, fixed: 0, planned: 0, variable: 0 });

    const grid = parent.createDiv("ledgr-keystats");
    const stat = (label: string, value: string, tone?: string, sub?: string) => {
      const row = grid.createDiv("ledgr-keystat");
      row.createSpan({ text: label, cls: "ledgr-keystat-label" });
      const v = row.createSpan({ cls: "ledgr-keystat-value" });
      v.createSpan({ text: value, cls: tone ?? "" });
      if (sub) v.createSpan({ text: ` · ${sub}`, cls: "ledgr-keystat-sub" });
    };
    stat("Now", this.fmt(start));
    stat("Income", tot.income ? `+${this.fmt(tot.income)}` : "—", tot.income ? "is-pos" : undefined);
    const dfmt = r.days.length > 400 ? "D MMM YYYY" : "D MMM";
    stat("Lowest", this.fmt(r.low.balance), r.low.balance < 0 ? "is-neg" : undefined, window.moment(r.low.date).format(dfmt));
    stat("Fixed bills", tot.fixed ? `−${this.fmt(tot.fixed)}` : "—");
    stat("Highest", this.fmt(high.balance), undefined, window.moment(high.date).format(dfmt));
    stat("Planned", tot.planned ? `−${this.fmt(tot.planned)}` : "—");
    stat("End", this.fmt(r.endBalance));
    stat("Budgets", tot.variable ? `−${this.fmt(tot.variable)}` : "—");
  }

  // ── Chart ──────────────────────────────────────────────────────────────────

  private redrawChart() {
    const wrap = this.contentEl.querySelector<HTMLElement>(".ledgr-proj-chart");
    if (!wrap || !this.result) return;
    wrap.empty();
    const days = this.result.days;
    if (days.length < 2) return;

    const W = Math.max(280, wrap.clientWidth || 640);
    const H = 260;
    const pad = { top: 12, right: 56, bottom: 24, left: 0 };
    const iw = W - pad.left - pad.right;
    const ih = H - pad.top - pad.bottom;

    const vals = days.map((d) => this.v(d.balance));
    const startVal = this.v(this.startBalance(this.result));
    const lo = Math.min(...vals, startVal);
    const hi = Math.max(...vals, startVal);
    const scale = niceScale(lo, hi, 4);
    const min = scale.min, max = scale.max;
    const up = vals[vals.length - 1] >= startVal;

    const x = (i: number) => pad.left + (i / (days.length - 1)) * iw;
    const y = (val: number) => pad.top + (1 - (val - min) / (max - min)) * ih;

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("width", String(W));
    svg.setAttribute("height", String(H));
    svg.classList.add("ledgr-proj-svg", up ? "is-up" : "is-down");
    wrap.appendChild(svg);
    const el = (tag: string, attrs: Record<string, string | number>, cls?: string) => {
      const n = document.createElementNS(SVG_NS, tag);
      for (const [k, val] of Object.entries(attrs)) n.setAttribute(k, String(val));
      if (cls) n.classList.add(cls);
      svg.appendChild(n);
      return n;
    };

    // Gradient fill under the line
    const gradId = `ledgr-proj-grad-${Math.random().toString(36).slice(2, 8)}`;
    const defs = el("defs", {});
    const grad = document.createElementNS(SVG_NS, "linearGradient");
    grad.setAttribute("id", gradId);
    grad.setAttribute("x1", "0"); grad.setAttribute("y1", "0"); grad.setAttribute("x2", "0"); grad.setAttribute("y2", "1");
    [["0%", "0.22"], ["100%", "0"]].forEach(([off, op]) => {
      const st = document.createElementNS(SVG_NS, "stop");
      st.setAttribute("offset", off);
      st.setAttribute("stop-opacity", op);
      st.classList.add("ledgr-proj-stop");
      grad.appendChild(st);
    });
    defs.appendChild(grad);

    // Horizontal guides at nice values, labels on the right (Stocks-style)
    scale.ticks.forEach((t) => {
      el("line", { x1: pad.left, x2: pad.left + iw, y1: y(t), y2: y(t) }, "ledgr-proj-hgrid");
      const lab = el("text", { x: W - 4, y: y(t) + 4, "text-anchor": "end" }, "ledgr-proj-axis");
      lab.textContent = compactNumber(t);
    });

    // Month labels (+ today's date at the left edge)
    if (days.length <= 400) {
      const first = el("text", { x: pad.left + 2, y: H - 6, "text-anchor": "start" }, "ledgr-proj-axis");
      first.textContent = window.moment(days[0].date).format("D MMM");
    }
    days.forEach((d, i) => {
      const longRange = days.length > 400;
      const isTick = longRange ? d.date.endsWith("-01-01") : d.date.endsWith("-01")
        && (days.length <= 200 || ["01", "04", "07", "10"].includes(d.date.slice(5, 7)));
      if (isTick && i > 5 && i < days.length - 3) {
        const t = el("text", { x: x(i), y: H - 6, "text-anchor": "middle" }, "ledgr-proj-axis");
        t.textContent = window.moment(d.date).format(longRange ? "YYYY" : "MMM");
        el("line", { x1: x(i), x2: x(i), y1: pad.top + ih, y2: pad.top + ih + 4 }, "ledgr-proj-tick");
      }
    });

    // Starting balance: dotted reference line (like "previous close")
    el("line", { x1: pad.left, x2: pad.left + iw, y1: y(startVal), y2: y(startVal) }, "ledgr-proj-ref");
    if (min < 0 && max > 0) el("line", { x1: pad.left, x2: pad.left + iw, y1: y(0), y2: y(0) }, "ledgr-proj-zero");

    // Area + line
    const pts = vals.map((val, i) => `${x(i).toFixed(1)},${y(val).toFixed(1)}`);
    const area = el("path", { d: `M${pts[0]} L${pts.join(" L")} L${x(vals.length - 1).toFixed(1)},${pad.top + ih} L${x(0).toFixed(1)},${pad.top + ih} Z` }, "ledgr-proj-area");
    area.style.fill = `url(#${gradId})`; // inline so the theme's fill rule can't override it
    el("path", { d: `M${pts.join(" L")}` }, "ledgr-proj-line");

    // Markers: income + planned only (bills would clutter)
    days.forEach((d, i) => {
      if (d.events.some((e) => e.kind === "planned")) el("circle", { cx: x(i), cy: y(vals[i]), r: 4 }, "ledgr-proj-dot-planned");
      else if (days.length <= 400 && d.events.some((e) => e.kind === "income")) el("circle", { cx: x(i), cy: y(vals[i]), r: 3.5 }, "ledgr-proj-dot-in");
    });

    // Hover: crosshair + dot; the hero number follows the cursor
    const cursor = el("line", { x1: 0, x2: 0, y1: pad.top, y2: pad.top + ih }, "ledgr-proj-cursor");
    const knob = el("circle", { cx: 0, cy: 0, r: 5 }, "ledgr-proj-knob");
    cursor.setAttribute("visibility", "hidden");
    knob.setAttribute("visibility", "hidden");
    const note = this.contentEl.querySelector<HTMLElement>(".ledgr-proj-daynote");
    const showDay = (d: TimelineDay | null) => {
      if (!note) return;
      note.empty();
      // Income first (largest first), then expenses (largest first)
      const evs = (d?.events ?? []).filter((e) => e.kind !== "budget")
        .sort((a, b) => (b.amount > 0 ? 1 : 0) - (a.amount > 0 ? 1 : 0) || Math.abs(b.amount) - Math.abs(a.amount));
      if (!d || evs.length === 0) { note.removeClass("is-visible"); return; }
      note.addClass("is-visible");
      evs.forEach((e) => {
        const chip = note.createSpan("ledgr-proj-chip");
        chip.createSpan({ text: e.label });
        chip.createSpan({ text: ` ${this.fmtSigned(e.amount)}`, cls: e.amount >= 0 ? "is-pos" : "is-neg" });
      });
    };
    const showAt = (clientX: number) => {
      const rect = svg.getBoundingClientRect();
      const px = ((clientX - rect.left) / rect.width) * W;
      const i = Math.max(0, Math.min(days.length - 1, Math.round(((px - pad.left) / iw) * (days.length - 1))));
      cursor.setAttribute("x1", String(x(i))); cursor.setAttribute("x2", String(x(i)));
      knob.setAttribute("cx", String(x(i))); knob.setAttribute("cy", String(y(vals[i])));
      cursor.setAttribute("visibility", "visible");
      knob.setAttribute("visibility", "visible");
      this.updateHero(days[i]);
      showDay(days[i]);
    };
    const hide = () => {
      cursor.setAttribute("visibility", "hidden");
      knob.setAttribute("visibility", "hidden");
      this.updateHero(null);
      showDay(null);
    };
    svg.addEventListener("mousemove", (e) => showAt(e.clientX));
    svg.addEventListener("mouseleave", hide);
    svg.addEventListener("touchstart", (e) => showAt(e.touches[0].clientX), { passive: true });
    svg.addEventListener("touchmove", (e) => showAt(e.touches[0].clientX), { passive: true });
    svg.addEventListener("touchend", hide);
  }

  // ── Monthly table ──────────────────────────────────────────────────────────

  private renderMonths(parent: HTMLElement, r: TimelineResult) {
    if (r.months.length > 15) { this.renderYears(parent, r); return; }
    const sec = parent.createDiv("ledgr-proj-section");
    sec.createEl("h3", { text: "By month", cls: "ledgr-proj-section-title" });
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

  /** Long horizons: one row per calendar year instead of 60–120 month rows. */
  private renderYears(parent: HTMLElement, r: TimelineResult) {
    const sec = parent.createDiv("ledgr-proj-section");
    sec.createEl("h3", { text: "By year", cls: "ledgr-proj-section-title" });
    const years = new Map<string, { income: number; fixed: number; planned: number; variable: number; net: number; end: number; n: number }>();
    r.months.forEach((m) => {
      const y = m.month.slice(0, 4);
      const a = years.get(y) ?? { income: 0, fixed: 0, planned: 0, variable: 0, net: 0, end: 0, n: 0 };
      a.income += m.income; a.fixed += m.fixed; a.planned += m.planned; a.variable += m.variable; a.net += m.net;
      a.end = m.endBalance; a.n++;
      years.set(y, a);
    });
    const table = sec.createEl("table", { cls: "ledgr-proj-table" });
    const head = table.createEl("thead").createEl("tr");
    ["", "Income", "Fixed", "Planned", "Budgets", "Saved", "End balance"].forEach((h) => head.createEl("th", { text: h }));
    const body = table.createEl("tbody");
    years.forEach((a, y) => {
      const tr = body.createEl("tr");
      const td = tr.createEl("td", { text: y, cls: "ledgr-proj-month" });
      if (a.n < 12) td.createSpan({ text: ` ${a.n} mo`, cls: "ledgr-muted" });
      tr.createEl("td", { text: a.income ? this.fmt(a.income) : "—", cls: "is-pos" });
      tr.createEl("td", { text: a.fixed ? this.fmt(a.fixed) : "—" });
      tr.createEl("td", { text: a.planned ? this.fmt(a.planned) : "—" });
      tr.createEl("td", { text: a.variable ? this.fmt(a.variable) : "—" });
      tr.createEl("td", { text: this.fmtSigned(a.net), cls: a.net >= 0 ? "is-pos" : "is-neg" });
      tr.createEl("td", { text: this.fmt(a.end), cls: `ledgr-proj-strong${a.end < 0 ? " is-neg" : ""}` });
    });
  }

  // ── Upcoming list ──────────────────────────────────────────────────────────

  private renderUpcoming(parent: HTMLElement, r: TimelineResult) {
    const sec = parent.createDiv("ledgr-proj-section");
    sec.createEl("h3", { text: "Coming up", cls: "ledgr-proj-section-title" });
    const list = r.events;
    if (list.length === 0) {
      sec.createEl("p", { text: "Nothing scheduled. Add recurring bills, expected income, or plan an expense with a future date.", cls: "ledgr-muted" });
      return;
    }
    const ul = sec.createDiv("ledgr-tx-list ledgr-proj-events");
    const LIMIT = 10;
    const MAX = 100; // long horizons produce thousands of events
    const draw = (all: boolean) => {
      ul.empty();
      (all ? list.slice(0, MAX) : list.slice(0, LIMIT)).forEach((e) => {
        const row = ul.createDiv("ledgr-list-row ledgr-proj-event-row");
        row.createDiv({ text: window.moment(e.date).format(list.length && r.days.length > 400 ? "MMM D, YY" : "MMM D"), cls: "ledgr-list-date" });
        const main = row.createDiv("ledgr-list-main");
        main.createDiv({ text: e.label, cls: "ledgr-list-label" });
        main.createDiv({ text: e.kind === "planned" ? "Planned" : e.kind === "income" ? "Expected income" : "Recurring", cls: "ledgr-list-meta" });
        const amt = row.createDiv("ledgr-list-amt-wrap");
        if (e.original && e.original.currency !== this.viewCurrency) {
          amt.createSpan({ text: formatCurrency(Math.abs(e.original.amount), e.original.currency), cls: "ledgr-list-orig" });
        }
        amt.createSpan({ text: this.fmtSigned(e.amount), cls: `ledgr-list-amt ${e.amount >= 0 ? "is-pos" : "is-neg"}` });
        if (e.kind === "planned" && e.ref) renderPlannedActions(row, this.plugin, e.ref);
        else row.createDiv("ledgr-list-actions");
      });
      if (!all && list.length > LIMIT) {
        const more = ul.createEl("button", { text: list.length > MAX ? `Show next ${MAX}` : `Show all ${list.length}`, cls: "ledgr-link-btn ledgr-proj-more" });
        more.onclick = () => draw(true);
      }
    };
    draw(false);
  }

  // ── Expected income editor ─────────────────────────────────────────────────

  private renderIncomeEditor(parent: HTMLElement) {
    const s = this.plugin.settings;
    const sec = parent.createDiv("ledgr-proj-section");
    sec.createEl("h3", { text: "Expected income", cls: "ledgr-proj-section-title" });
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
