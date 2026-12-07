"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProjectionView = exports.PROJECTION_VIEW_TYPE = void 0;
const obsidian_1 = require("obsidian");
const tabs_1 = require("./tabs");
const reader_1 = require("../data/reader");
const networth_1 = require("../data/networth");
const bills_1 = require("../data/bills");
const budgets_1 = require("../data/budgets");
const cashflowTimeline_1 = require("../data/cashflowTimeline");
const currencies_1 = require("../constants/currencies");
const QuickCaptureModal_1 = require("./QuickCaptureModal");
const settings_1 = require("../settings");
exports.PROJECTION_VIEW_TYPE = "ledgr-projection";
const HORIZONS = [
    { days: 30, label: "1M" },
    { days: 90, label: "3M" },
    { days: 180, label: "6M" },
    { days: 365, label: "1Y" },
];
const LIQUID_TYPES = new Set(["bank", "ewallet", "cash"]);
const SVG_NS = "http://www.w3.org/2000/svg";
class ProjectionView extends obsidian_1.ItemView {
    constructor(leaf, plugin) {
        super(leaf);
        this.isRendering = false;
        this.result = null;
        this.resizeTimer = null;
        this.plugin = plugin;
        this.viewCurrency = plugin.settings.baseCurrency;
    }
    getViewType() { return exports.PROJECTION_VIEW_TYPE; }
    getDisplayText() { return "Projection"; }
    getIcon() { return "trending-up"; }
    async onOpen() {
        this.containerEl.addClass("ledgr-view-active");
        await this.render();
        const rerender = async () => { await this.render(); };
        for (const evt of ["ledgr:transaction-saved", "ledgr:networth-updated", "ledgr:settings-changed", "ledgr:categories-updated"]) {
            this.registerEvent(this.app.workspace.on(evt, rerender));
        }
        this.registerDomEvent(window, "resize", () => {
            if (this.resizeTimer)
                window.clearTimeout(this.resizeTimer);
            this.resizeTimer = window.setTimeout(() => this.redrawChart(), 150);
        });
    }
    async onClose() { this.contentEl.empty(); }
    // ── Helpers ────────────────────────────────────────────────────────────────
    get base() { return this.plugin.settings.baseCurrency; }
    /** base-currency amount → view currency */
    v(amount) {
        if (this.viewCurrency === this.base)
            return amount;
        const f = (0, reader_1.getConversionFactor)(this.base, this.viewCurrency, this.plugin.settings.exchangeRates);
        return f === null ? amount : amount * f;
    }
    fmt(amount) { return (0, currencies_1.formatCurrency)(this.v(amount), this.viewCurrency); }
    fmtSigned(amount) {
        const s = this.fmt(Math.abs(amount));
        return amount >= 0 ? `+${s}` : `−${s}`;
    }
    dateLabel(date, withYear = false) {
        return window.moment(date).format(withYear ? "D MMM YYYY" : "ddd, D MMM");
    }
    // ── Data ───────────────────────────────────────────────────────────────────
    async compute() {
        var _a, _b;
        const s = this.plugin.settings;
        const today = window.moment().format("YYYY-MM-DD");
        const horizon = s.projectionHorizonDays || 90;
        const endMonth = window.moment(today).add(horizon, "days").format("YYYY-MM");
        const [nw, billStore, budgets] = await Promise.all([
            (0, networth_1.loadNetWorth)(this.app, s), (0, bills_1.loadBills)(this.app, s), (0, budgets_1.loadBudgets)(this.app, s),
        ]);
        const liquid = nw.accounts.filter((a) => !a.isLiability && LIQUID_TYPES.has(a.type));
        const startBalance = liquid.reduce((sum, a) => { var _a; return sum + ((_a = (0, reader_1.convertToBase)(a.balance, a.currency, s.baseCurrency, s.exchangeRates)) !== null && _a !== void 0 ? _a : 0); }, 0);
        // Transactions: current month + every month up to the horizon
        const months = [];
        for (let m = window.moment(today).startOf("month"); m.format("YYYY-MM") <= endMonth; m.add(1, "month")) {
            months.push(m.format("YYYY-MM"));
        }
        const monthTxs = await Promise.all(months.map((m) => (0, reader_1.readMonthTransactions)(this.app, s, m)));
        const currentMonthTxs = (_a = monthTxs[0]) !== null && _a !== void 0 ? _a : [];
        const futureTxs = [].concat(...monthTxs).filter((t) => t.date > today);
        const result = (0, cashflowTimeline_1.buildCashflowTimeline)({
            today, horizonDays: horizon, base: s.baseCurrency, rates: s.exchangeRates,
            startBalance, bills: billStore.bills, expectedIncome: (_b = s.expectedIncome) !== null && _b !== void 0 ? _b : [],
            currentMonthTxs, futureTxs, budgets, includeBudgets: s.projectionIncludeBudgets,
        });
        return { result, liquidCount: liquid.length };
    }
    // ── Render ─────────────────────────────────────────────────────────────────
    async render() {
        if (this.isRendering)
            return;
        this.isRendering = true;
        try {
            const { contentEl } = this;
            contentEl.empty();
            contentEl.addClass("ledgr-projection");
            const s = this.plugin.settings;
            // Sticky zone: tabs + controls
            const sticky = contentEl.createDiv("ledgr-sticky-zone");
            (0, tabs_1.renderTabNav)(sticky, this.plugin, "projection");
            const header = sticky.createDiv("ledgr-header");
            const controls = header.createDiv("ledgr-controls-row");
            const curRow = controls.createDiv("ledgr-currency-row");
            [s.baseCurrency, ...s.secondaryCurrencies].forEach((c) => {
                const b = curRow.createEl("button", { text: c, cls: `ledgr-currency-btn ${c === this.viewCurrency ? "active" : ""}` });
                b.onclick = () => { this.viewCurrency = c; void this.render(); };
            });
            const btnRow = controls.createDiv("ledgr-btn-row");
            const planBtn = btnRow.createEl("button", { text: "+ Plan expense", cls: "ledgr-log-btn mod-cta" });
            planBtn.onclick = () => new QuickCaptureModal_1.QuickCaptureModal(this.app, s, undefined, {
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
        }
        finally {
            this.isRendering = false;
        }
    }
    renderStats(parent, r) {
        var _a, _b;
        var _c, _d;
        const row = parent.createDiv("ledgr-stat-row");
        const stat = (label, value, sub, tone) => {
            const el = row.createDiv("ledgr-stat");
            el.createDiv({ text: label, cls: "ledgr-stat-label" });
            el.createDiv({ text: value, cls: `ledgr-stat-value${tone ? " is-" + tone : ""}` });
            if (sub)
                el.createDiv({ text: sub, cls: "ledgr-stat-sub" });
        };
        const start = (_c = (_a = r.days[0]) === null || _a === void 0 ? void 0 : _a.balance) !== null && _c !== void 0 ? _c : 0;
        const startBefore = start - ((_d = (_b = r.days[0]) === null || _b === void 0 ? void 0 : _b.events) !== null && _d !== void 0 ? _d : []).reduce((s, e) => s + e.amount, 0);
        stat("Available now", this.fmt(startBefore), "bank + cash accounts");
        stat("Lowest point", this.fmt(r.low.balance), this.dateLabel(r.low.date), r.low.balance < 0 ? "neg" : undefined);
        const last = r.days[r.days.length - 1];
        const diff = r.endBalance - startBefore;
        stat(`On ${last ? this.dateLabel(last.date, true) : "—"}`, this.fmt(r.endBalance), `${diff >= 0 ? "+" : "−"}${this.fmt(Math.abs(diff))} vs now`, diff >= 0 ? "pos" : "neg");
    }
    // ── Chart ──────────────────────────────────────────────────────────────────
    redrawChart() {
        const wrap = this.contentEl.querySelector(".ledgr-proj-chart");
        if (!wrap || !this.result)
            return;
        wrap.empty();
        const days = this.result.days;
        if (days.length < 2)
            return;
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
        if (max === min) {
            max += 1;
            min -= 1;
        }
        const span = max - min;
        max += span * 0.08;
        const x = (i) => pad.left + (i / (days.length - 1)) * iw;
        const y = (val) => pad.top + (1 - (val - min) / (max - min)) * ih;
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
        svg.setAttribute("width", String(W));
        svg.setAttribute("height", String(H));
        svg.classList.add("ledgr-proj-svg");
        wrap.appendChild(svg);
        const el = (tag, attrs, cls) => {
            const n = document.createElementNS(SVG_NS, tag);
            for (const [k, val] of Object.entries(attrs))
                n.setAttribute(k, String(val));
            if (cls)
                n.classList.add(cls);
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
        // Zero line
        if (min < 0 && max > 0)
            el("line", { x1: pad.left, x2: pad.left + iw, y1: y(0), y2: y(0) }, "ledgr-proj-zero");
        // Area + line
        const pts = vals.map((val, i) => `${x(i).toFixed(1)},${y(val).toFixed(1)}`);
        el("path", { d: `M${pts[0]} L${pts.join(" L")} L${x(vals.length - 1).toFixed(1)},${pad.top + ih} L${x(0).toFixed(1)},${pad.top + ih} Z` }, "ledgr-proj-area");
        el("path", { d: `M${pts.join(" L")}` }, "ledgr-proj-line");
        // Event markers (income / bills / planned — not daily budget)
        days.forEach((d, i) => {
            const big = d.events.filter((e) => e.kind !== "budget");
            if (big.length === 0)
                return;
            const net = big.reduce((s, e) => s + e.amount, 0);
            el("circle", { cx: x(i), cy: y(vals[i]), r: 3 }, net >= 0 ? "ledgr-proj-dot-in" : "ledgr-proj-dot-out");
        });
        // Low point
        const lowIdx = days.findIndex((d) => d.date === this.result.low.date);
        if (lowIdx >= 0)
            el("circle", { cx: x(lowIdx), cy: y(vals[lowIdx]), r: 5 }, "ledgr-proj-dot-low");
        // Hover
        const cursor = el("line", { x1: 0, x2: 0, y1: pad.top, y2: pad.top + ih }, "ledgr-proj-cursor");
        cursor.setAttribute("visibility", "hidden");
        const tip = wrap.createDiv("ledgr-proj-tip");
        tip.addClass("ledgr-hidden");
        const showAt = (clientX) => {
            const rect = svg.getBoundingClientRect();
            const px = ((clientX - rect.left) / rect.width) * W;
            const i = Math.max(0, Math.min(days.length - 1, Math.round(((px - pad.left) / iw) * (days.length - 1))));
            const d = days[i];
            cursor.setAttribute("x1", String(x(i)));
            cursor.setAttribute("x2", String(x(i)));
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
        svg.addEventListener("mousemove", (e) => showAt(e.clientX));
        svg.addEventListener("touchstart", (e) => showAt(e.touches[0].clientX), { passive: true });
        svg.addEventListener("touchmove", (e) => showAt(e.touches[0].clientX), { passive: true });
        svg.addEventListener("mouseleave", () => { cursor.setAttribute("visibility", "hidden"); tip.addClass("ledgr-hidden"); });
    }
    // ── Monthly table ──────────────────────────────────────────────────────────
    renderMonths(parent, r) {
        const sec = parent.createDiv("ledgr-card");
        sec.createEl("h3", { text: "By month", cls: "ledgr-card-title" });
        const table = sec.createEl("table", { cls: "ledgr-proj-table" });
        const head = table.createEl("thead").createEl("tr");
        ["", "Income", "Fixed", "Planned", "Budgets", "Left over", "End balance"].forEach((h) => head.createEl("th", { text: h }));
        const body = table.createEl("tbody");
        const today = window.moment().format("YYYY-MM");
        r.months.forEach((m) => {
            const tr = body.createEl("tr");
            const label = window.moment(m.month + "-01").format("MMM YYYY");
            tr.createEl("td", { text: m.month === today ? `${label} (rest)` : label, cls: "ledgr-proj-month" });
            tr.createEl("td", { text: m.income ? this.fmt(m.income) : "—", cls: "is-pos" });
            tr.createEl("td", { text: m.fixed ? this.fmt(m.fixed) : "—" });
            tr.createEl("td", { text: m.planned ? this.fmt(m.planned) : "—" });
            tr.createEl("td", { text: m.variable ? this.fmt(m.variable) : "—" });
            tr.createEl("td", { text: this.fmtSigned(m.net), cls: m.net >= 0 ? "is-pos" : "is-neg" });
            tr.createEl("td", { text: this.fmt(m.endBalance), cls: `ledgr-proj-strong${m.endBalance < 0 ? " is-neg" : ""}` });
        });
    }
    // ── Upcoming list ──────────────────────────────────────────────────────────
    renderUpcoming(parent, r) {
        const sec = parent.createDiv("ledgr-card");
        sec.createEl("h3", { text: "Coming up", cls: "ledgr-card-title" });
        const list = r.events;
        if (list.length === 0) {
            sec.createEl("p", { text: "Nothing scheduled. Add recurring bills, expected income, or plan an expense with a future date.", cls: "ledgr-muted" });
            return;
        }
        const ul = sec.createDiv("ledgr-proj-events");
        const LIMIT = 12;
        const draw = (all) => {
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
                    amt.createDiv({ text: (0, currencies_1.formatCurrency)(Math.abs(e.original.amount), e.original.currency), cls: "ledgr-muted" });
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
    renderIncomeEditor(parent) {
        var _a;
        const s = this.plugin.settings;
        const sec = parent.createDiv("ledgr-card");
        sec.createEl("h3", { text: "Expected income", cls: "ledgr-card-title" });
        sec.createEl("p", {
            text: "Used for the projection until you log the real amount. When it arrives, tap Log and enter the exact figure.",
            cls: "ledgr-muted",
        });
        const list = sec.createDiv("ledgr-income-list");
        const currencies = (0, settings_1.getSelectableCurrencies)(s);
        const save = async () => { await this.plugin.saveSettings(); this.app.workspace.trigger("ledgr:settings-changed"); };
        ((_a = s.expectedIncome) !== null && _a !== void 0 ? _a : []).forEach((inc, idx) => {
            const row = list.createDiv("ledgr-income-row");
            const name = row.createEl("input", { attr: { type: "text", placeholder: "Salary" }, cls: "ledgr-inline-input" });
            name.value = inc.name;
            const amt = row.createEl("input", { attr: { type: "number", placeholder: "Amount" }, cls: "ledgr-inline-input ledgr-num" });
            amt.value = inc.amount ? String(inc.amount) : "";
            const cur = row.createEl("select", { cls: "ledgr-inline-input" });
            [...new Set([...currencies, inc.currency])].forEach((c) => {
                const o = cur.createEl("option", { text: c, value: c });
                if (c === inc.currency)
                    o.selected = true;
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
            log.onclick = () => new QuickCaptureModal_1.QuickCaptureModal(this.app, s, undefined, {
                type: "income", amount: inc.amount, currency: inc.currency,
                category: "Income", subcategory: inc.subcategory || "Salary", note: inc.name,
            }).open();
            const del = row.createEl("button", { text: "✕", cls: "ledgr-del-btn" });
            del.onclick = async () => { s.expectedIncome.splice(idx, 1); await save(); };
        });
        const add = sec.createEl("button", { text: "+ Add expected income", cls: "ledgr-link-btn" });
        add.onclick = async () => {
            var _a;
            s.expectedIncome = (_a = s.expectedIncome) !== null && _a !== void 0 ? _a : [];
            s.expectedIncome.push({ id: `inc_${Date.now()}`, name: "Salary", amount: 0, currency: s.baseCurrency, day: 1, subcategory: "Salary" });
            await save();
            new obsidian_1.Notice("Fill in the amount and pay day.");
        };
    }
}
exports.ProjectionView = ProjectionView;
