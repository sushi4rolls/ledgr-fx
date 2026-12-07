"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.DashboardView = exports.DASHBOARD_VIEW_TYPE = void 0;
const obsidian_1 = require("obsidian");
const tabs_1 = require("./tabs");
const reader_1 = require("../data/reader");
const QuickCaptureModal_1 = require("./QuickCaptureModal");
const BudgetModal_1 = require("./BudgetModal");
const ConfigModal_1 = require("./ConfigModal");
const budgets_1 = require("../data/budgets");
const reader_2 = require("../data/reader");
const categories_1 = require("../constants/categories");
const currencies_1 = require("../constants/currencies");
const charts_1 = require("./charts");
const EditTransactionModal_1 = require("./EditTransactionModal");
const networth_1 = require("../data/networth");
const liabilities_1 = require("../data/liabilities");
const LiabilityPaymentModal_1 = require("./LiabilityPaymentModal");
const TemplatesModal_1 = require("./TemplatesModal");
const templates_1 = require("../data/templates");
const BillsModal_1 = require("./BillsModal");
const bills_1 = require("../data/bills");
const liabilities_2 = require("../data/liabilities");
const BillPaymentModal_1 = require("./BillPaymentModal");
const cashflowTimeline_1 = require("../data/cashflowTimeline");
exports.DASHBOARD_VIEW_TYPE = "ledgr-dashboard";
class DashboardView extends obsidian_1.ItemView {
    // spendingOCFOnly is now backed by plugin.settings.spendingOCFOnly
    constructor(leaf, plugin) {
        super(leaf);
        this.pendingDelete = null;
        this.isLiveMonth = true;
        this.isRendering = false;
        this.showAllTransactions = false;
        this.plugin = plugin;
        this.currentMonth = window.moment().format("YYYY-MM");
        this.viewCurrency = plugin.settings.baseCurrency;
    }
    getViewType() { return exports.DASHBOARD_VIEW_TYPE; }
    getDisplayText() { return "Ledgr"; }
    getIcon() { return "wallet"; }
    async onOpen() {
        this.containerEl.addClass("ledgr-view-active");
        await this.render();
        this.registerEvent(this.app.workspace.on("ledgr:transaction-saved", async () => {
            await this.render();
        }));
        this.registerEvent(this.app.workspace.on("ledgr:settings-changed", async () => {
            await this.render();
        }));
        this.registerEvent(this.app.workspace.on("ledgr:categories-updated", async () => {
            await this.render();
        }));
        this.registerEvent(this.app.workspace.on("ledgr:networth-updated", async () => {
            await this.render();
        }));
    }
    async render() {
        var _a;
        var _b;
        if (this.isRendering)
            return;
        this.isRendering = true;
        try {
            if (this.isLiveMonth) {
                this.currentMonth = window.moment().format("YYYY-MM");
            }
            const { contentEl } = this;
            contentEl.empty();
            contentEl.addClass("ledgr-dashboard");
            const transactions = await (0, reader_1.readMonthTransactions)(this.app, this.plugin.settings, this.currentMonth);
            const prevMonth = window.moment(this.currentMonth).subtract(1, "month").format("YYYY-MM");
            const prevTransactions = await (0, reader_1.readMonthTransactions)(this.app, this.plugin.settings, prevMonth);
            const summary = (0, reader_1.summarize)(transactions, this.viewCurrency, this.plugin.settings.exchangeRates);
            const prevSummary = (0, reader_1.summarize)(prevTransactions, this.viewCurrency, this.plugin.settings.exchangeRates);
            const budgetConfig = await (0, budgets_1.loadBudgets)(this.app, this.plugin.settings);
            const fmt = (n) => (0, currencies_1.formatCurrency)(n, this.viewCurrency);
            const isCurrentMonth = this.currentMonth >= window.moment().format("YYYY-MM");
            // ── Sticky top zone: tabs + controls ──
            const stickyZone = contentEl.createDiv("ledgr-sticky-zone");
            // Tab navigation
            (0, tabs_1.renderTabNav)(stickyZone, this.plugin, "dashboard");
            // ── Controls bar: currency left, actions right ──
            const header = stickyZone.createDiv("ledgr-header");
            const row1 = header.createDiv("ledgr-controls-row");
            const allCurrencies = [this.plugin.settings.baseCurrency, ...this.plugin.settings.secondaryCurrencies];
            const currencyRow = row1.createDiv("ledgr-currency-row");
            allCurrencies.forEach((c) => {
                const btn = currencyRow.createEl("button", {
                    text: c,
                    cls: `ledgr-currency-btn ${c === this.viewCurrency ? "active" : ""}`,
                });
                btn.setAttribute("aria-label", `View in ${c}`);
                btn.onclick = async () => { this.viewCurrency = c; await this.render(); };
            });
            // Action buttons — right side
            const btnRow = row1.createDiv("ledgr-btn-row");
            const logBtn = btnRow.createEl("button", { text: "+ Add", cls: "ledgr-log-btn mod-cta" });
            logBtn.onclick = () => new QuickCaptureModal_1.QuickCaptureModal(this.app, this.plugin.settings, this.currentMonth).open();
            const budgetBtn = btnRow.createEl("button", { text: "Budgets", cls: "ledgr-budget-btn" });
            budgetBtn.onclick = () => new BudgetModal_1.BudgetModal(this.app, this.plugin).open();
            const billsBtn = btnRow.createEl("button", { text: "Bills", cls: "ledgr-budget-btn" });
            billsBtn.onclick = () => new BillsModal_1.BillsModal(this.app, this.plugin).open();
            const templatesBtn = btnRow.createEl("button", { text: "Templates", cls: "ledgr-budget-btn" });
            templatesBtn.onclick = () => new TemplatesModal_1.TemplatesModal(this.app, this.plugin).open();
            // Settings — icon only to save space (Option A)
            const configBtn = btnRow.createEl("button", { cls: "ledgr-budget-btn ledgr-icon-btn" });
            configBtn.setAttribute("aria-label", "Settings");
            configBtn.title = "Settings";
            (0, obsidian_1.setIcon)(configBtn, "settings");
            configBtn.onclick = () => new ConfigModal_1.ConfigModal(this.app, this.plugin).open();
            // Month navigation — OUTSIDE sticky zone, renders in normal content flow
            const monthRow = contentEl.createDiv("ledgr-month-row");
            const prevBtn = monthRow.createEl("button", { text: "←" });
            prevBtn.setAttribute("aria-label", "Previous month");
            prevBtn.onclick = async () => {
                this.isLiveMonth = false;
                this.showAllTransactions = false;
                this.currentMonth = window.moment(this.currentMonth).subtract(1, "month").format("YYYY-MM");
                await this.render();
            };
            monthRow.createSpan({
                text: window.moment(this.currentMonth).format("MMMM YYYY"),
                cls: "ledgr-month-label",
            });
            const nextBtn = monthRow.createEl("button", { text: "→" });
            nextBtn.setAttribute("aria-label", "Next month");
            if (isCurrentMonth) {
                nextBtn.setAttribute("disabled", "true");
                nextBtn.addClass("ledgr-btn-disabled");
            }
            else {
                nextBtn.onclick = async () => {
                    const next = window.moment(this.currentMonth).add(1, "month").format("YYYY-MM");
                    this.currentMonth = next;
                    this.isLiveMonth = next >= window.moment().format("YYYY-MM");
                    this.showAllTransactions = false;
                    await this.render();
                };
            }
            // Exchange rate staleness banner (conditional)
            const rates = this.plugin.settings.exchangeRates;
            if (!rates.updatedAt || window.moment().diff(window.moment(rates.updatedAt), "days") > 7) {
                const banner = header.createDiv("ledgr-rate-banner");
                const msg = !rates.updatedAt
                    ? "Exchange rates not set — PHP totals may be inaccurate."
                    : `Exchange rates updated ${window.moment().diff(window.moment(rates.updatedAt), "days")} days ago.`;
                banner.createSpan({ text: msg });
                const updateLink = banner.createEl("a", { text: " Update now →", cls: "ledgr-rate-banner-link" });
                updateLink.onclick = () => new ConfigModal_1.ConfigModal(this.app, this.plugin).open();
            }
            // Missing exchange rate warning — currencies excluded from totals
            if (summary.missingCurrencies.length > 0) {
                const missingBanner = header.createDiv("ledgr-rate-banner");
                missingBanner.createSpan({ text: `No exchange rate for: ${summary.missingCurrencies.join(", ")} — affected transactions excluded from totals.` });
                const fixLink = missingBanner.createEl("a", { text: " Update rates →", cls: "ledgr-rate-banner-link" });
                fixLink.onclick = () => new ConfigModal_1.ConfigModal(this.app, this.plugin).open();
            }
            // First-run / empty state — also remove rate banner if no data yet
            if (transactions.length === 0 && prevTransactions.length === 0) {
                (_a = contentEl.querySelector(".ledgr-rate-banner")) === null || _a === void 0 ? void 0 : _a.remove();
                // Check if user has bills/liabilities set up (obligations-first onboarding path)
                // If so, show a contextual welcome instead of the generic first-run state
                try {
                    const billStore = await (0, bills_1.loadBills)(this.app, this.plugin.settings).catch(() => ({ bills: [] }));
                    const nwData = await (0, networth_1.loadNetWorth)(this.app, this.plugin.settings).catch(() => ({ accounts: [], brokerages: [], updatedAt: "" }));
                    const hasObligations = billStore.bills.filter((b) => !b.closedAt).length > 0
                        || nwData.accounts.some((a) => { var _a; return a.isLiability && !((_a = a.liabilityDetails) === null || _a === void 0 ? void 0 : _a.closedAt); });
                    if (hasObligations) {
                        this.renderObligationsFirstRun(contentEl);
                        return;
                    }
                }
                catch { /* fall through to default first run */ }
                this.renderFirstRun(contentEl);
                return;
            }
            // Templates month-start nudge — show on days 1–3 when templates exist and not yet applied this month
            if (this.isLiveMonth) {
                const dayOfMonth = window.moment().date();
                if (dayOfMonth <= 3) {
                    try {
                        const templateStore = await (0, templates_1.loadTemplates)(this.app, this.plugin.settings);
                        const monthStr = this.currentMonth;
                        const appliedMonths = (_b = this.plugin.settings.templatesAppliedMonths) !== null && _b !== void 0 ? _b : [];
                        if (templateStore.templates.length > 0 && !appliedMonths.includes(monthStr)) {
                            const nudge = contentEl.createDiv("ledgr-rate-banner ledgr-nudge-banner");
                            const count = templateStore.templates.length;
                            nudge.createSpan({ text: `You have ${count} recurring template${count !== 1 ? "s" : ""} — apply them for ${window.moment(monthStr).format("MMMM")}?` });
                            const applyLink = nudge.createEl("a", { text: " Apply now →", cls: "ledgr-rate-banner-link" });
                            applyLink.onclick = () => { nudge.remove(); new TemplatesModal_1.TemplatesModal(this.app, this.plugin).open(); };
                            const dismissLink = nudge.createEl("a", { text: " Dismiss", cls: "ledgr-rate-banner-link" });
                            dismissLink.onclick = () => nudge.remove();
                        }
                    }
                    catch { /* templates not configured */ }
                }
            }
            // Ledgr FX: month plan — expected income − fixed − budgets = left over
            if (this.currentMonth >= window.moment().format("YYYY-MM")) {
                await this.renderMonthPlan(contentEl, summary.totalIncome, budgetConfig);
            }
            // Summary row: cards + gauge side by side
            const summaryRow = contentEl.createDiv("ledgr-summary-row");
            const cards = summaryRow.createDiv("ledgr-cards");
            // Card order: Income → Expenses → Net Cash Flow (natural accounting read order)
            this.createCard(cards, "Income", fmt(summary.totalIncome), "ledgr-income", prevSummary.totalIncome > 0 ? this.trend(summary.totalIncome, prevSummary.totalIncome) : null);
            this.createCard(cards, "Expenses", fmt(summary.totalExpenses), "ledgr-expense", prevSummary.totalExpenses > 0 ? this.trend(summary.totalExpenses, prevSummary.totalExpenses, true) : null);
            // Net Cash Flow — neutral colour when income not yet logged (incomplete data, not overspend)
            const netCls = summary.totalIncome === 0 && summary.totalExpenses > 0
                ? "ledgr-card-hero" // neutral — income not logged yet
                : summary.net >= 0
                    ? "ledgr-positive ledgr-card-hero"
                    : "ledgr-negative ledgr-card-hero";
            const netSubtitle = summary.totalIncome === 0 && summary.totalExpenses > 0
                ? "Income not yet logged"
                : "Income minus all outflows";
            this.createCard(cards, "Net Position", fmt(summary.net), netCls, prevSummary.net !== 0 ? this.trend(summary.net, prevSummary.net) : null, netSubtitle);
            // Gauge: only when both income AND expenses are present (prevents false 100% on salary day)
            if (summary.totalIncome > 0 && summary.totalExpenses > 0) {
                const gaugeWrap = summaryRow.createDiv("ledgr-gauge-aside");
                const target = this.plugin.settings.targetMonthlyIncome;
                if (summary.savingsRateBasis === "na") {
                    // FCF-only income (loan disbursement) — savings rate is meaningless, show N/A
                    gaugeWrap.createDiv({ text: "N/A", cls: "ledgr-gauge-na-label" });
                    gaugeWrap.createDiv({ text: "no operating income", cls: "ledgr-meta" });
                }
                else if (target !== null && target > 0 && summary.ocfIncome > 0) {
                    // Target income mode — stable denominator for irregular earners
                    const rawRate = Math.round(((summary.ocfIncome - summary.ocfExpenses) / target) * 100);
                    const displayRate = Math.min(999, Math.max(0, rawRate));
                    const beatTarget = summary.ocfIncome >= target;
                    const subtitle = beatTarget
                        ? `vs ${(0, currencies_1.formatCurrency)(target, this.viewCurrency)} target — exceeded!`
                        : `vs ${(0, currencies_1.formatCurrency)(target, this.viewCurrency)} target`;
                    (0, charts_1.renderGauge)(gaugeWrap, displayRate, "savings rate", { good: 20, warn: 10, subtitle });
                    const clearLink = gaugeWrap.createEl("a", { text: "× clear target", cls: "ledgr-meta ledgr-gauge-target-clear" });
                    clearLink.onclick = async () => {
                        this.plugin.settings.targetMonthlyIncome = null;
                        await this.plugin.saveSettings();
                        void this.render();
                    };
                }
                else if (summary.savingsRateIsDeficit) {
                    // Expenses exceeded income — 0% would look like breakeven, so surface the deficit
                    (0, charts_1.renderGauge)(gaugeWrap, 0, "savings rate", { good: 20, warn: 10, subtitle: "deficit month" });
                }
                else {
                    const gaugeSubtitle = summary.savingsRateIsOCFBasis ? "of operating income" : "of all income";
                    (0, charts_1.renderGauge)(gaugeWrap, summary.savingsRate, "savings rate", { good: 20, warn: 10, subtitle: gaugeSubtitle });
                }
                // Inline "set target income" prompt — shown when no target is set
                if ((target === null || target === 0) && summary.savingsRateBasis !== "na") {
                    this.renderTargetIncomePrompt(gaugeWrap);
                }
            }
            else if (summary.totalIncome === 0 && summary.totalExpenses > 0) {
                // Subtle nudge to log income
                const gaugeWrap = summaryRow.createDiv("ledgr-gauge-aside");
                const nudge = gaugeWrap.createEl("a", { text: "Log income →", cls: "ledgr-bearing-guidance-link ledgr-income-nudge" });
                nudge.onclick = () => new QuickCaptureModal_1.QuickCaptureModal(this.app, this.plugin.settings, this.currentMonth, { type: "income" }).open();
            }
            // Payments Due card — remaining obligations this month (total minus already-paid)
            try {
                const nwData = await (0, networth_1.loadNetWorth)(this.app, this.plugin.settings);
                const liabilities = nwData.accounts.filter((a) => a.isLiability && a.liabilityDetails && !a.liabilityDetails.closedAt);
                const billStore = await (0, bills_1.loadBills)(this.app, this.plugin.settings).catch(() => ({ bills: [] }));
                const activeBills = billStore.bills.filter((b) => !b.closedAt);
                const month = this.currentMonth;
                // Count variable obligations not yet paid this month
                let variableCount = liabilities.filter((a) => {
                    var _a;
                    const ld = a.liabilityDetails;
                    return ld.amountType === "variable" && !((_a = ld.payments) === null || _a === void 0 ? void 0 : _a.some((p) => p.date.startsWith(month)));
                }).length;
                variableCount += activeBills.filter((b) => b.amountType === "variable" && !b.payments.some((p) => p.date.startsWith(month))).length;
                // Sum remaining fixed obligations — deduct partial payments made this month
                const liabilityTotal = liabilities.reduce((sum, a) => {
                    var _a, _b;
                    const ld = a.liabilityDetails;
                    if (ld.amountType === "variable")
                        return sum;
                    const paidThisMonth = ((_a = ld.payments) !== null && _a !== void 0 ? _a : [])
                        .filter((p) => p.date.startsWith(month))
                        .reduce((s, p) => { var _a; return s + ((_a = (0, reader_2.convertToBase)(p.amount, p.currency || a.currency, a.currency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : p.amount); }, 0);
                    const remaining = Math.max(0, ld.monthlyPayment - paidThisMonth);
                    if (remaining === 0)
                        return sum;
                    return sum + ((_b = (0, reader_2.convertToBase)(remaining, a.currency, this.viewCurrency, this.plugin.settings.exchangeRates)) !== null && _b !== void 0 ? _b : 0);
                }, 0);
                const billTotal = activeBills.reduce((sum, b) => {
                    var _a;
                    if (b.amountType === "variable")
                        return sum;
                    const paidThisMonth = b.payments
                        .filter((p) => p.date.startsWith(month))
                        .reduce((s, p) => { var _a; return s + ((_a = (0, reader_2.convertToBase)(p.amount, p.currency || b.currency, b.currency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : p.amount); }, 0);
                    const remaining = Math.max(0, b.amount - paidThisMonth);
                    if (remaining === 0)
                        return sum;
                    return sum + ((_a = (0, reader_2.convertToBase)(remaining, b.currency, this.viewCurrency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : 0);
                }, 0);
                const totalMonthly = liabilityTotal + billTotal;
                if (totalMonthly > 0 || variableCount > 0) {
                    const cardLabel = variableCount > 0
                        ? `Due This Month +${variableCount} variable`
                        : "Due This Month";
                    this.createCard(cards, cardLabel, fmt(totalMonthly), "ledgr-expense", null, "Remaining unpaid bills");
                }
            }
            catch { /* no networth data */ }
            // Urgency banner — overdue/due-soon alert (before transactions so it's always visible)
            if (this.isLiveMonth) {
                await this.renderUpcomingPaymentsBanner(contentEl);
            }
            // ── Recent Transactions — immediately after cards and urgency alert ──
            this.renderTransactionSection(contentEl, transactions);
            // Post-first-transaction nudge — show once after first transaction logged
            if (transactions.length === 1 && prevTransactions.length === 0
                && Object.keys(budgetConfig.limits).length === 0) {
                const nudgeBanner = contentEl.createDiv("ledgr-rate-banner ledgr-nudge-banner");
                nudgeBanner.createSpan({ text: "Next: set monthly budgets for daily spending signals." });
                const nudgeLink = nudgeBanner.createEl("a", { text: " Set budgets →", cls: "ledgr-rate-banner-link" });
                nudgeLink.onclick = () => new BudgetModal_1.BudgetModal(this.app, this.plugin).open();
            }
            // Scheduled This Month — full month planning view (current month only)
            if (this.isLiveMonth) {
                await this.renderScheduledThisMonth(contentEl);
            }
            // Daily countdown banner
            this.renderCountdownBanner(contentEl, budgetConfig, summary);
            // Cash Flow Health panel — shown for all months with data
            this.renderCashFlowHealth(contentEl, summary);
            // Opex / Capex breakdown
            this.renderOpexCapex(contentEl, summary, budgetConfig);
            // Subscriptions summary card — read from bills, filter Subscriptions category
            await this.renderSubscriptionsCard(contentEl);
            // Monthly trend — last 6 months
            await this.renderTrendSection(contentEl);
        }
        finally {
            this.isRendering = false;
        }
    }
    renderTransactionSection(parent, transactions) {
        const txSection = parent.createDiv("ledgr-section");
        const txHeader = txSection.createDiv("ledgr-section-header");
        txHeader.createEl("h3", { text: "Recent Transactions" });
        // Search/filter — only shown when there are enough transactions to warrant it
        let filterText = "";
        if (transactions.length <= 10) {
            // Skip search row for small months — table is scannable without it
        }
        else {
            const searchRow = txSection.createDiv("ledgr-tx-search-row");
            const searchInput = searchRow.createEl("input", {
                attr: { type: "text", placeholder: "Search note, category, subcategory…", class: "ledgr-inline-input ledgr-tx-search" },
            });
            const clearBtn = searchRow.createEl("button", { text: "✕", cls: "ledgr-del-btn ledgr-tx-search-clear ledgr-hidden" });
            const applyFilter = () => {
                const q = filterText.toLowerCase().trim();
                txSection.querySelectorAll(".ledgr-tx-filterable").forEach((row) => {
                    var _a;
                    const match = !q || ((_a = row.dataset.search) !== null && _a !== void 0 ? _a : "").includes(q);
                    row.toggleClass("ledgr-hidden", !match);
                });
                clearBtn.toggleClass("ledgr-hidden", !q);
            };
            searchInput.oninput = () => { filterText = searchInput.value; applyFilter(); };
            clearBtn.onclick = () => { filterText = ""; searchInput.value = ""; applyFilter(); };
        } // end search row block
        if (transactions.length > 10) {
            const viewAllLink = txHeader.createEl("a", {
                text: this.showAllTransactions ? "Show recent only ←" : `View all (${transactions.length}) →`,
                cls: "ledgr-bearing-guidance-link",
            });
            viewAllLink.onclick = () => {
                this.showAllTransactions = !this.showAllTransactions;
                viewAllLink.textContent = this.showAllTransactions
                    ? "Show recent only ←"
                    : `View all (${transactions.length}) →`;
                // Toggle rows in place — no full re-render, no scroll reset
                txSection.querySelectorAll(".ledgr-tx-row-hidden").forEach((r) => {
                    r.toggleClass("ledgr-hidden", !this.showAllTransactions);
                    r.removeClass("ledgr-tx-row-hidden");
                    if (this.showAllTransactions)
                        r.addClass("ledgr-tx-row-extra");
                });
                txSection.querySelectorAll(".ledgr-tx-row-extra").forEach((r) => {
                    if (!this.showAllTransactions) {
                        r.addClass("ledgr-hidden");
                        r.removeClass("ledgr-tx-row-extra");
                        r.addClass("ledgr-tx-row-hidden");
                    }
                });
            };
        }
        const displayTxs = [...transactions].reverse();
        if (displayTxs.length === 0) {
            const emptyWrap = txSection.createDiv("ledgr-empty-cta-wrap");
            emptyWrap.createEl("p", { text: "No transactions this month.", cls: "ledgr-empty" });
            const addBtn = emptyWrap.createEl("button", { text: "+ Add transaction", cls: "ledgr-budget-btn" });
            addBtn.onclick = () => new QuickCaptureModal_1.QuickCaptureModal(this.app, this.plugin.settings, this.currentMonth).open();
            return;
        }
        const tableWrap = txSection.createDiv("ledgr-tx-table-wrap");
        const table = tableWrap.createEl("table", { cls: "ledgr-tx-table" });
        const thead = table.createEl("thead");
        const hrow = thead.createEl("tr");
        // Category/Subcategory merged into one column. Type removed (redundant with amount colour).
        ["Date", "Category", "Note", "Amount", ""].forEach((h) => hrow.createEl("th", {
            text: h,
            cls: h === "" ? "ledgr-th-actions" : h === "Note" ? "ledgr-th-note" : "",
        }));
        const tbody = table.createEl("tbody");
        displayTxs.forEach((tx, idx) => {
            const actualIndex = transactions.length - 1 - idx;
            const isExtra = idx >= 10;
            const searchKey = [tx.category, tx.subcategory, tx.note].join(" ").toLowerCase();
            const tr = tbody.createEl("tr", {
                cls: `ledgr-tx-filterable${isExtra ? (this.showAllTransactions ? " ledgr-tx-row-extra" : " ledgr-tx-row-hidden ledgr-hidden") : ""}`,
            });
            tr.dataset.search = searchKey;
            // Date: compact on mobile (MMM D), full ISO on desktop
            const dateCell = tr.createEl("td", { cls: "ledgr-tx-date-cell" });
            dateCell.createSpan({ text: window.moment(tx.date).format("MMM D"), cls: "ledgr-tx-date-short" });
            dateCell.createSpan({ text: tx.date, cls: "ledgr-tx-date-full" });
            // Category / Subcategory — two-line cell
            const catCell = tr.createEl("td", { cls: "ledgr-tx-cat-cell" });
            catCell.createDiv({ text: tx.category, cls: "ledgr-tx-cat" });
            if (tx.subcategory && tx.subcategory !== tx.category) {
                catCell.createDiv({ text: tx.subcategory, cls: "ledgr-tx-subcat" });
            }
            tr.createEl("td", { text: tx.note || "—", cls: "ledgr-note-col" });
            const amtCell = tr.createEl("td", {
                text: (0, currencies_1.formatCurrency)(tx.amount, tx.currency),
                cls: tx.type === "income" ? "ledgr-income ledgr-text-right" : "ledgr-expense ledgr-text-right",
            });
            const actionTd = tr.createEl("td", { cls: "ledgr-tx-actions" });
            const editBtn = actionTd.createEl("button", { cls: "ledgr-edit-btn" });
            (0, obsidian_1.setIcon)(editBtn, "pencil");
            editBtn.title = "Edit transaction";
            editBtn.onclick = () => new EditTransactionModal_1.EditTransactionModal(this.app, this.plugin, tx, this.currentMonth, actualIndex, () => { void this.render(); }).open();
            const delBtn = actionTd.createEl("button", { text: "✕", cls: "ledgr-del-btn" });
            delBtn.title = "Delete transaction";
            delBtn.onclick = () => this.handleDelete(delBtn, tr, this.currentMonth, actualIndex);
        });
    }
    async renderUpcomingPaymentsBanner(parent) {
        if (!this.isLiveMonth)
            return;
        const today = window.moment().format("YYYY-MM-DD");
        const month = window.moment().format("YYYY-MM");
        // Collect urgent liabilities
        let urgentLiabilities = [];
        try {
            const nwData = await (0, networth_1.loadNetWorth)(this.app, this.plugin.settings);
            urgentLiabilities = (0, liabilities_1.getUpcomingPayments)(nwData.accounts, today, month);
        }
        catch { /* no networth data */ }
        // Collect urgent bills (due within reminderDaysAhead, not yet paid)
        let urgentBills = [];
        try {
            const billStore = await (0, bills_1.loadBills)(this.app, this.plugin.settings);
            const activeBills = billStore.bills.filter((b) => !b.closedAt && b.reminderEnabled);
            urgentBills = activeBills.filter((bill) => {
                const daysLeft = (0, bills_1.getDaysUntilBillDue)(bill, today, month);
                const paid = (0, bills_1.isBillPaymentLogged)(bill, month);
                return daysLeft <= bill.reminderDaysAhead && !paid;
            });
        }
        catch { /* no bills data */ }
        if (urgentLiabilities.length === 0 && urgentBills.length === 0)
            return;
        const banner = parent.createDiv("ledgr-upcoming-payments");
        banner.createDiv({ text: "Upcoming Payments", cls: "ledgr-upcoming-payments-title" });
        urgentLiabilities.forEach((acc) => {
            const ld = acc.liabilityDetails;
            const daysLeft = (0, liabilities_1.getDaysUntilDue)(acc, today);
            const isOverdue = daysLeft < 0;
            const isDueToday = daysLeft === 0;
            const row = banner.createDiv(`ledgr-payment-due-row${isDueToday || isOverdue ? " ledgr-payment-due-urgent" : ""}`);
            row.createSpan({ text: acc.name, cls: "ledgr-payment-due-name" });
            const meta = row.createDiv("ledgr-payment-due-meta");
            const dueLabel = isOverdue ? `${Math.abs(daysLeft)}d overdue` : isDueToday ? "Due today" : `Due in ${daysLeft}d`;
            meta.createSpan({ text: dueLabel, cls: isOverdue || isDueToday ? "ledgr-text-red" : "" });
            const isVariable = ld.amountType === "variable";
            row.createSpan({
                text: isVariable ? "Varies" : (0, currencies_1.formatCurrency)(ld.monthlyPayment, acc.currency),
                cls: "ledgr-payment-due-amount" + (isVariable ? " ledgr-meta" : ""),
            });
            const payBtn = row.createEl("button", { text: isVariable ? "Log" : "Pay", cls: "ledgr-budget-btn" });
            payBtn.onclick = () => new LiabilityPaymentModal_1.LiabilityPaymentModal(this.app, this.plugin, acc, () => { void this.render(); }).open();
        });
        urgentBills.forEach((bill) => {
            const daysLeft = (0, bills_1.getDaysUntilBillDue)(bill, today, month);
            const isOverdue = daysLeft < 0;
            const isDueToday = daysLeft === 0;
            const row = banner.createDiv(`ledgr-payment-due-row${isDueToday || isOverdue ? " ledgr-payment-due-urgent" : ""}`);
            row.createSpan({ text: bill.name, cls: "ledgr-payment-due-name" });
            const meta = row.createDiv("ledgr-payment-due-meta");
            const dueLabel = isOverdue ? `${Math.abs(daysLeft)}d overdue` : isDueToday ? "Due today" : `Due in ${daysLeft}d`;
            meta.createSpan({ text: dueLabel, cls: isOverdue || isDueToday ? "ledgr-text-red" : "" });
            const isVariable = bill.amountType === "variable";
            row.createSpan({
                text: isVariable ? "Varies" : (bill.amount > 0 ? (0, currencies_1.formatCurrency)(bill.amount, bill.currency) : "—"),
                cls: "ledgr-payment-due-amount" + (isVariable ? " ledgr-meta" : ""),
            });
            const logBtn = row.createEl("button", { text: "Log", cls: "ledgr-budget-btn" });
            logBtn.onclick = () => new BillPaymentModal_1.BillPaymentModal(this.app, this.plugin, bill, () => { void this.render(); }).open();
        });
    }
    async renderScheduledThisMonth(parent) {
        var _a;
        var _b, _c;
        const today = window.moment().format("YYYY-MM-DD");
        const month = window.moment().format("YYYY-MM");
        let liabilities = [];
        let bills = [];
        try {
            const nwData = await (0, networth_1.loadNetWorth)(this.app, this.plugin.settings);
            liabilities = nwData.accounts.filter((a) => a.isLiability && a.liabilityDetails && !a.liabilityDetails.closedAt);
        }
        catch { /* no networth */ }
        try {
            const billStore = await (0, bills_1.loadBills)(this.app, this.plugin.settings);
            bills = billStore.bills.filter((b) => !b.closedAt && (0, bills_1.isBillActiveThisMonth)(b, month));
        }
        catch { /* no bills */ }
        if (liabilities.length === 0 && bills.length === 0)
            return;
        const items = [];
        for (const acc of liabilities) {
            const ld = acc.liabilityDetails;
            const dueDay = (0, liabilities_2.resolveLiabilityDueDay)(acc, month);
            if (dueDay === null)
                continue;
            const dueDate = window.moment(month + "-" + String(dueDay).padStart(2, "0"));
            const daysUntilDue = dueDate.diff(window.moment(today), "days");
            const monthPayments = (_b = (_a = ld.payments) === null || _a === void 0 ? void 0 : _a.filter((p) => p.date.startsWith(month))) !== null && _b !== void 0 ? _b : [];
            const isPaid = monthPayments.length > 0;
            const paidAmount = monthPayments.reduce((s, p) => { var _a; return s + ((_a = (0, reader_2.convertToBase)(p.amount, p.currency || acc.currency, acc.currency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : p.amount); }, 0);
            items.push({
                id: acc.id,
                name: acc.name,
                amount: ld.monthlyPayment,
                amountType: (_c = ld.amountType) !== null && _c !== void 0 ? _c : "fixed",
                amountMax: ld.amountMax,
                currency: acc.currency,
                dueDay,
                daysUntilDue,
                isPaid,
                paidAmount,
                isLiability: true,
                liabilityAccount: acc,
            });
        }
        for (const bill of bills) {
            const dueDay = (0, bills_1.resolveBillDueDay)(bill, month);
            if (dueDay === null)
                continue;
            const daysUntilDue = (0, bills_1.getDaysUntilBillDue)(bill, today, month);
            const monthPayments = bill.payments.filter((p) => p.date.startsWith(month));
            const isPaid = monthPayments.length > 0;
            const paidAmount = monthPayments.reduce((s, p) => { var _a; return s + ((_a = (0, reader_2.convertToBase)(p.amount, p.currency || bill.currency, bill.currency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : p.amount); }, 0);
            items.push({
                id: bill.id,
                name: bill.name,
                amount: bill.amount,
                amountType: bill.amountType,
                amountMax: bill.amountMax,
                currency: bill.currency,
                dueDay,
                daysUntilDue,
                isPaid,
                paidAmount,
                isLiability: false,
                bill,
            });
        }
        if (items.length === 0)
            return;
        // Sort: overdue first → due within 3 days → unpaid by date → paid last
        items.sort((a, b) => {
            if (a.isPaid !== b.isPaid)
                return a.isPaid ? 1 : -1;
            if (!a.isPaid && !b.isPaid)
                return a.daysUntilDue - b.daysUntilDue;
            return a.dueDay - b.dueDay;
        });
        // Totals footer — use actual paidAmount (from payments[]) not the stored amount field
        // so variable items contribute real paid values, not 0
        const scheduledTotal = items.reduce((s, i) => {
            var _a, _b;
            const base = i.amountType !== "variable"
                ? ((_a = (0, reader_2.convertToBase)(i.amount, i.currency, this.viewCurrency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : 0)
                : ((_b = (0, reader_2.convertToBase)(i.paidAmount, i.currency, this.viewCurrency, this.plugin.settings.exchangeRates)) !== null && _b !== void 0 ? _b : 0);
            return s + base;
        }, 0);
        const paidTotal = items.filter((i) => i.isPaid).reduce((s, i) => { var _a; return s + ((_a = (0, reader_2.convertToBase)(i.paidAmount, i.currency, this.viewCurrency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : 0); }, 0);
        const remainingTotal = Math.max(0, scheduledTotal - paidTotal);
        const section = parent.createDiv("ledgr-section ledgr-scheduled-section");
        const hdr = section.createDiv("ledgr-section-header ledgr-scheduled-header");
        hdr.createEl("h3", { text: "Scheduled This Month" });
        // Collapsed by default on mobile, expanded on desktop
        let expanded = !obsidian_1.Platform.isMobile;
        const unpaidCount = items.filter((i) => !i.isPaid).length;
        const toggleBtn = hdr.createEl("a", {
            text: expanded ? `${items.length} items` : `${unpaidCount} unpaid ↓`,
            cls: "ledgr-bearing-guidance-link ledgr-scheduled-toggle",
        });
        const listEl = section.createDiv(`ledgr-scheduled-list${expanded ? "" : " ledgr-hidden"}`);
        const doToggle = () => {
            expanded = !expanded;
            listEl.toggleClass("ledgr-hidden", !expanded);
            toggleBtn.textContent = expanded ? `${items.length} items` : `${unpaidCount} unpaid ↓`;
        };
        toggleBtn.onclick = doToggle;
        // Make entire header row tappable on mobile — not just the small link text
        hdr.setCssStyles({ cursor: "pointer" });
        hdr.onclick = (e) => {
            if (e.target.closest(".ledgr-scheduled-toggle"))
                return; // avoid double-fire
            doToggle();
        };
        // Separate unpaid (week-grouped) from paid (flat block at bottom)
        const unpaidItems = items.filter((i) => !i.isPaid);
        const paidItems = items.filter((i) => i.isPaid).sort((a, b) => a.dueDay - b.dueDay);
        // Week grouping for unpaid items only
        const weekBoundaries = [
            { label: "WEEK 1", days: [1, 7] },
            { label: "WEEK 2", days: [8, 14] },
            { label: "WEEK 3", days: [15, 21] },
            { label: "WEEK 4", days: [22, 28] },
            { label: "WEEK 5", days: [29, 31] },
        ];
        let lastWeek = -1;
        const renderRow = (item) => {
            const row = listEl.createDiv(`ledgr-scheduled-row${item.isPaid ? " ledgr-scheduled-paid" : ""}`);
            const marker = row.createSpan({ text: item.isLiability ? "★" : "○", cls: "ledgr-scheduled-marker" });
            if (!item.isLiability)
                marker.addClass("ledgr-scheduled-marker--bill");
            const nameEl = row.createSpan({ text: item.name, cls: "ledgr-scheduled-name" });
            if (item.isPaid)
                nameEl.addClass("ledgr-text-faint");
            // Due date label
            const dueLabel = item.isPaid
                ? "PAID"
                : item.daysUntilDue < 0
                    ? `${Math.abs(item.daysUntilDue)}d overdue`
                    : item.daysUntilDue === 0
                        ? "Due today"
                        : item.daysUntilDue <= 3
                            ? `Due in ${item.daysUntilDue}d`
                            : `${window.moment(month + "-" + String(item.dueDay).padStart(2, "0")).format("MMM D")}`;
            const dueCls = item.isPaid
                ? "ledgr-scheduled-due ledgr-text-faint"
                : item.daysUntilDue < 0 || item.daysUntilDue === 0
                    ? "ledgr-scheduled-due ledgr-text-red"
                    : item.daysUntilDue <= 3
                        ? "ledgr-scheduled-due ledgr-scheduled-soon"
                        : "ledgr-scheduled-due";
            row.createSpan({ text: dueLabel, cls: dueCls });
            // Amount
            if (!item.isPaid) {
                let amtText = "—";
                if (item.amountType === "fixed" && item.amount > 0) {
                    amtText = (0, currencies_1.formatCurrency)(item.amount, item.currency);
                }
                else if (item.amountType === "estimated" && item.amount > 0) {
                    amtText = item.amountMax
                        ? `${(0, currencies_1.formatCurrency)(item.amount, item.currency)}–${(0, currencies_1.formatCurrency)(item.amountMax, item.currency)}`
                        : `~${(0, currencies_1.formatCurrency)(item.amount, item.currency)}`;
                }
                row.createSpan({ text: amtText, cls: "ledgr-scheduled-amount" });
            }
            // CTA
            if (!item.isPaid) {
                if (item.isLiability && item.liabilityAccount) {
                    const payBtn = row.createEl("button", {
                        text: item.amountType === "variable" ? "Log →" : "Pay →",
                        cls: "ledgr-budget-btn ledgr-scheduled-cta",
                    });
                    payBtn.onclick = () => new LiabilityPaymentModal_1.LiabilityPaymentModal(this.app, this.plugin, item.liabilityAccount, () => { void this.render(); }).open();
                }
                else if (item.bill) {
                    const logBtn = row.createEl("button", { text: "Log →", cls: "ledgr-budget-btn ledgr-scheduled-cta" });
                    logBtn.onclick = () => new BillPaymentModal_1.BillPaymentModal(this.app, this.plugin, item.bill, () => { void this.render(); }).open();
                }
            }
        };
        // Render unpaid items with week grouping
        for (const item of unpaidItems) {
            const weekIdx = weekBoundaries.findIndex((w) => item.dueDay >= w.days[0] && item.dueDay <= w.days[1]);
            if (weekIdx !== lastWeek && weekIdx >= 0) {
                lastWeek = weekIdx;
                listEl.createDiv({ text: weekBoundaries[weekIdx].label, cls: "ledgr-scheduled-week-label" });
            }
            renderRow(item);
        }
        // Render paid items as a flat block at the bottom — no week labels
        if (paidItems.length > 0) {
            listEl.createDiv({ text: "PAID THIS MONTH", cls: "ledgr-scheduled-week-label ledgr-text-faint" });
            for (const item of paidItems)
                renderRow(item);
        }
        // Inactive bills note — annual/once bills not due this month
        try {
            const allBillStore = await (0, bills_1.loadBills)(this.app, this.plugin.settings);
            const inactiveCount = allBillStore.bills.filter((b) => !b.closedAt && !(0, bills_1.isBillActiveThisMonth)(b, month)).length;
            if (inactiveCount > 0) {
                const noteEl = section.createEl("p", { cls: "ledgr-meta" });
                noteEl.createSpan({ text: `${inactiveCount} bill${inactiveCount !== 1 ? "s" : ""} not due this month (annual or one-time). ` });
                const manageNote = noteEl.createEl("a", { text: "View all →", cls: "ledgr-bearing-guidance-link" });
                manageNote.onclick = () => new BillsModal_1.BillsModal(this.app, this.plugin).open();
            }
        }
        catch { /* no bills */ }
        // Footer totals + Manage link
        const footer = section.createDiv("ledgr-scheduled-footer");
        const fmt = (n) => (0, currencies_1.formatCurrency)(n, this.viewCurrency);
        footer.createSpan({ text: `Scheduled ${fmt(scheduledTotal)}`, cls: "ledgr-scheduled-footer-item" });
        footer.createSpan({ text: "·", cls: "ledgr-countdown-sep" });
        footer.createSpan({ text: `Paid ${fmt(paidTotal)}`, cls: "ledgr-scheduled-footer-item ledgr-text-faint" });
        footer.createSpan({ text: "·", cls: "ledgr-countdown-sep" });
        footer.createSpan({
            text: `Remaining ${fmt(remainingTotal)}`,
            cls: `ledgr-scheduled-footer-item${remainingTotal > 0 ? " ledgr-expense" : " ledgr-positive"}`,
        });
        footer.createSpan({ text: "·", cls: "ledgr-countdown-sep" });
        const manageLink = footer.createEl("a", { text: "Manage →", cls: "ledgr-bearing-guidance-link ledgr-scheduled-footer-item" });
        manageLink.onclick = () => new BillsModal_1.BillsModal(this.app, this.plugin).open();
    }
    renderCashFlowHealth(parent, summary) {
        if (summary.totalIncome === 0 && summary.totalExpenses === 0)
            return;
        const fmt = (n) => (0, currencies_1.formatCurrency)(Math.abs(n), this.viewCurrency);
        const month = this.currentMonth;
        // OCF commitment line only meaningful for the current month
        const commitment = this.isLiveMonth ? this.plugin.settings.ocfCommitments[month] : undefined;
        const section = parent.createDiv("ledgr-section ledgr-cf-health-section");
        const hdr = section.createDiv("ledgr-section-header");
        hdr.createEl("h3", { text: "Cash Flow Health" });
        // OCF Commitment Line — set target
        const commitRow = section.createDiv("ledgr-cf-commitment-row");
        if (commitment) {
            const progress = summary.netOCF;
            const pct = commitment > 0 ? Math.min(100, Math.round((progress / commitment) * 100)) : 0;
            const commitMeta = commitRow.createDiv("ledgr-cf-commitment-meta");
            commitMeta.createSpan({ text: "OCF Target", cls: "ledgr-cf-stream-label" });
            commitMeta.createSpan({ text: fmt(commitment), cls: "ledgr-meta" });
            const commitBar = commitRow.createDiv("ledgr-cf-commitment-bar-wrap");
            const bar = commitBar.createDiv("ledgr-cf-commitment-bar");
            bar.setCssStyles({ width: "0%" });
            window.requestAnimationFrame(() => bar.setCssStyles({ width: `${pct}%` }));
            commitRow.createSpan({ text: `${pct}%`, cls: `ledgr-cf-commitment-pct ${pct >= 100 ? "ledgr-bearing-strong" : pct >= 60 ? "ledgr-bearing-moderate" : "ledgr-bearing-developing"}` });
        }
        else {
            // Inline input — no window.prompt() (breaks mobile, wrong aesthetic)
            const setBtn = commitRow.createEl("a", { text: "Set OCF target →", cls: "ledgr-bearing-guidance-link" });
            setBtn.onclick = () => {
                commitRow.empty();
                const input = commitRow.createEl("input", { attr: { type: "number", placeholder: `Target (${this.viewCurrency})`, class: "ledgr-inline-input ledgr-cf-commitment-input" } });
                input.setCssStyles({ width: "140px" });
                const saveBtn = commitRow.createEl("button", { text: "Set", cls: "ledgr-budget-btn" });
                const cancel = commitRow.createEl("button", { text: "Cancel", cls: "ledgr-budget-btn" });
                const save = async () => {
                    const val = parseFloat(input.value);
                    if (!isNaN(val) && val > 0) {
                        this.plugin.settings.ocfCommitments[month] = val;
                        await this.plugin.saveSettings();
                        void this.render();
                    }
                };
                saveBtn.onclick = () => void save();
                input.onkeydown = (e) => { if (e.key === "Enter")
                    void save(); };
                cancel.onclick = () => void this.render();
                window.setTimeout(() => input.focus(), 30);
            };
        }
        // Four stream numbers
        const streams = section.createDiv("ledgr-cf-streams");
        const addStream = (label, value, cls, note) => {
            const row = streams.createDiv("ledgr-cf-stream-row");
            row.createSpan({ text: label, cls: "ledgr-cf-stream-label" });
            const right = row.createDiv("ledgr-cf-stream-right");
            const sign = value >= 0 ? "+" : "";
            right.createSpan({ text: `${sign}${fmt(value)}`, cls: `ledgr-cf-stream-value ${cls}` });
            if (note)
                right.createSpan({ text: note, cls: "ledgr-meta" });
        };
        addStream("Operating", summary.netOCF, summary.netOCF >= 0 ? "ledgr-positive" : "ledgr-negative");
        addStream("Investing", summary.netICF, "ledgr-text-secondary", "capital deployed");
        addStream("Financing", summary.netFinancingCF, "ledgr-text-secondary", "debt service");
        const divider = streams.createDiv("ledgr-cf-stream-divider");
        addStream("Net Cash Flow (Period)", summary.freeCashFlow, summary.freeCashFlow >= 0 ? "ledgr-positive" : "ledgr-negative");
    }
    renderCountdownBanner(parent, budgetConfig, summary) {
        var _a;
        if (!this.isLiveMonth)
            return;
        if (Object.keys(budgetConfig.limits).length === 0)
            return;
        const totalBudget = Object.entries(budgetConfig.limits).reduce((sum, [, val]) => {
            var _a;
            return sum + ((_a = (0, reader_2.convertToBase)(val, budgetConfig.currency, this.viewCurrency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : 0);
        }, 0);
        if (totalBudget === 0)
            return;
        // Use OCF expenses only — debt service (FCF) and investments (ICF) are not budget items
        const remaining = totalBudget - summary.ocfExpenses;
        // Payday-aligned period: when payDay > 1, period runs from payDay to (next payDay - 1)
        const payDay = (_a = this.plugin.settings.payDay) !== null && _a !== void 0 ? _a : 1;
        const now = window.moment();
        let periodEnd;
        let periodLabel;
        if (payDay > 1) {
            // Period end = one day before next payDay occurrence
            const thisMonthPayday = window.moment().date(Math.min(payDay, now.daysInMonth()));
            const nextPayday = now.isBefore(thisMonthPayday, "day")
                ? thisMonthPayday
                : thisMonthPayday.clone().add(1, "month").date(Math.min(payDay, thisMonthPayday.clone().add(1, "month").daysInMonth()));
            periodEnd = nextPayday.clone().subtract(1, "day").endOf("day");
            const daysUntilPayday = nextPayday.diff(now, "days");
            periodLabel = daysUntilPayday <= 3
                ? `days left in cycle — pay day ${nextPayday.format("MMM D")}`
                : "days left in cycle";
        }
        else {
            periodEnd = window.moment().endOf("month");
            periodLabel = "days left in " + window.moment(this.currentMonth).format("MMMM");
        }
        const daysLeft = Math.max(0, periodEnd.diff(now, "days") + 1);
        const dailyAllowance = daysLeft > 0 ? remaining / daysLeft : 0;
        const pctLeft = remaining / totalBudget;
        const fmt = (n) => (0, currencies_1.formatCurrency)(Math.abs(n), this.viewCurrency);
        const banner = parent.createDiv("ledgr-countdown");
        const daysClass = pctLeft < 0.1 || remaining < 0 ? "ledgr-countdown-over"
            : pctLeft < 0.3 ? "ledgr-countdown-warn" : "";
        banner.createSpan({
            text: daysLeft === 1 ? "Last day" : String(daysLeft),
            cls: `ledgr-countdown-days ${daysClass}`,
        });
        banner.createSpan({
            text: daysLeft === 1 ? " of the period" : ` ${periodLabel}`,
            cls: "ledgr-countdown-label",
        });
        banner.createSpan({ text: "·", cls: "ledgr-countdown-sep" });
        if (remaining < 0) {
            banner.createSpan({ text: `${fmt(remaining)} over budget`, cls: "ledgr-countdown-budget ledgr-countdown-over" });
        }
        else {
            banner.createSpan({ text: fmt(remaining), cls: "ledgr-countdown-budget" });
            banner.createSpan({ text: " remaining", cls: "ledgr-countdown-suffix" });
            if (daysLeft > 1) {
                banner.createSpan({ text: "·", cls: "ledgr-countdown-sep" });
                banner.createSpan({ text: `${fmt(dailyAllowance)} / day`, cls: "ledgr-countdown-budget" });
            }
        }
        // Disclosure: countdown covers operating spend only
        banner.createSpan({ text: " · daily spending only", cls: "ledgr-countdown-suffix ledgr-meta" });
    }
    async renderSubscriptionsCard(parent) {
        try {
            const { loadBills } = await Promise.resolve().then(() => __importStar(require("../data/bills")));
            const store = await loadBills(this.app, this.plugin.settings);
            const activeSubs = store.bills.filter((b) => { var _a; return !b.closedAt && ((_a = b.frequency) !== null && _a !== void 0 ? _a : "monthly") === "monthly" && b.category === "Subscriptions"; });
            if (activeSubs.length === 0)
                return;
            // Fixed/estimated subs contribute to the monthly total; variable ones are listed but not summed
            const fixedSubs = activeSubs.filter((b) => b.amountType !== "variable" && b.amount > 0);
            const variableSubs = activeSubs.filter((b) => b.amountType === "variable" || b.amount === 0);
            // Convert each subscription into the view currency before summing
            const total = fixedSubs.reduce((s, b) => { var _a; return s + ((_a = (0, reader_2.convertToBase)(b.amount, b.currency, this.viewCurrency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : 0); }, 0);
            const fmt = (n) => (0, currencies_1.formatCurrency)(n, this.viewCurrency);
            const section = parent.createDiv("ledgr-section");
            const hdr = section.createDiv("ledgr-section-header");
            hdr.createEl("h3", { text: "Subscriptions" });
            const totalLabel = variableSubs.length > 0
                ? `${activeSubs.length} active · ${fmt(total)}/mo + ${variableSubs.length} variable`
                : `${activeSubs.length} active · ${fmt(total)}/mo`;
            hdr.createSpan({ text: totalLabel, cls: "ledgr-meta" });
            const list = section.createDiv("ledgr-subs-list");
            activeSubs.forEach((b) => {
                const row = list.createDiv("ledgr-subs-row");
                row.createSpan({ text: b.name, cls: "ledgr-subs-name" });
                row.createSpan({ text: b.amount > 0 ? fmt(b.amount) : "Varies", cls: "ledgr-subs-amount ledgr-meta" });
            });
        }
        catch { /* bills not configured */ }
    }
    renderTargetIncomePrompt(parent) {
        // Inline set target income — no modal, matches OCF commitment pattern
        const prompt = parent.createDiv("ledgr-gauge-target-prompt");
        const link = prompt.createEl("a", { text: "Set income target", cls: "ledgr-meta ledgr-gauge-target-link" });
        const form = prompt.createDiv("ledgr-gauge-target-form ledgr-hidden");
        link.onclick = () => {
            link.addClass("ledgr-hidden");
            form.removeClass("ledgr-hidden");
            inp.focus();
        };
        const inp = form.createEl("input", { attr: { type: "number", placeholder: "Monthly income", class: "ledgr-inline-input ledgr-gauge-target-input", inputmode: "decimal" } });
        const setBtn = form.createEl("button", { text: "Set", cls: "ledgr-budget-btn" });
        const cancelLink = form.createEl("a", { text: " Cancel", cls: "ledgr-meta ledgr-gauge-target-cancel" });
        const doSet = async () => {
            const val = parseFloat(inp.value);
            if (val > 0) {
                this.plugin.settings.targetMonthlyIncome = val;
                await this.plugin.saveSettings();
                void this.render();
            }
        };
        setBtn.onclick = () => void doSet();
        inp.onkeydown = (e) => { if (e.key === "Enter")
            void doSet(); };
        cancelLink.onclick = () => { form.addClass("ledgr-hidden"); link.removeClass("ledgr-hidden"); };
    }
    async renderMonthPlan(parent, actualIncome, budgetConfig) {
        var _a, _b;
        const s = this.plugin.settings;
        const rates = s.exchangeRates;
        const cur = this.viewCurrency;
        const month = this.currentMonth;
        const fmt = (n) => (0, currencies_1.formatCurrency)(n, cur);
        const expected = ((_a = s.expectedIncome) !== null && _a !== void 0 ? _a : []).reduce((sum, i) => { var _a; return sum + ((_a = (0, reader_2.convertToBase)(i.amount, i.currency, cur, rates)) !== null && _a !== void 0 ? _a : 0); }, 0);
        const income = actualIncome > 0 ? actualIncome : expected;
        const { bills } = await (0, bills_1.loadBills)(this.app, s);
        const fixed = (0, cashflowTimeline_1.monthlyFixedTotal)(bills, month, cur, rates);
        // Budgets minus bills already covering the same category (rent under Housing etc.)
        const billsByCat = {};
        bills.filter((b) => !b.closedAt && b.amountType !== "variable" && (0, cashflowTimeline_1.billDayInMonth)(b, month) !== null)
            .forEach((b) => { var _a, _b; billsByCat[b.category] = ((_a = billsByCat[b.category]) !== null && _a !== void 0 ? _a : 0) + ((_b = (0, reader_2.convertToBase)(b.amount, b.currency, cur, rates)) !== null && _b !== void 0 ? _b : 0); });
        const budgets = Object.entries((_b = budgetConfig.limits) !== null && _b !== void 0 ? _b : {}).reduce((sum, [cat, lim]) => {
            var _a, _b;
            const limit = (_a = (0, reader_2.convertToBase)(lim, budgetConfig.currency || s.baseCurrency, cur, rates)) !== null && _a !== void 0 ? _a : 0;
            return sum + Math.max(0, limit - ((_b = billsByCat[cat]) !== null && _b !== void 0 ? _b : 0));
        }, 0);
        if (income === 0 && fixed === 0 && budgets === 0)
            return;
        const left = income - fixed - budgets;
        const card = parent.createDiv("ledgr-card ledgr-month-plan");
        const head = card.createDiv("ledgr-card-head");
        head.createEl("h3", { text: "This month's plan", cls: "ledgr-card-title" });
        const link = head.createEl("a", { text: "Projection →", cls: "ledgr-link-btn" });
        link.onclick = () => void this.plugin.openView("ledgr-projection");
        const grid = card.createDiv("ledgr-plan-grid");
        const cell = (label, value, cls = "", sub) => {
            const c = grid.createDiv("ledgr-plan-cell");
            c.createDiv({ text: label, cls: "ledgr-stat-label" });
            c.createDiv({ text: value, cls: `ledgr-plan-value ${cls}` });
            if (sub)
                c.createDiv({ text: sub, cls: "ledgr-stat-sub" });
        };
        cell("Income", fmt(income), "is-pos", actualIncome > 0 ? "received" : expected > 0 ? "expected" : "set expected income in Projection");
        cell("Fixed", fmt(fixed), "", "recurring bills");
        cell("Budgets", fmt(budgets), "", "variable spending");
        cell("Left over", fmt(left), left >= 0 ? "is-pos" : "is-neg");
        if (income > 0) {
            const bar = card.createDiv("ledgr-plan-bar");
            const seg = (v, cls) => {
                const w = Math.max(0, Math.min(100, (v / income) * 100));
                if (w > 0)
                    bar.createDiv({ cls: `ledgr-plan-seg ${cls}` }).style.width = `${w}%`;
            };
            seg(fixed, "is-fixed");
            seg(budgets, "is-budget");
            seg(Math.max(0, left), "is-left");
        }
    }
    renderOpexCapex(parent, summary, budgetConfig) {
        var _a;
        const section = parent.createDiv("ledgr-section");
        const spendHdr = section.createDiv("ledgr-section-header");
        spendHdr.createEl("h3", { text: "Spending by Category" });
        // OCF-only toggle — persisted in session state on the view instance
        const hasNonOCF = summary.totalExpenses > summary.ocfExpenses;
        let ocfOnly = (_a = this.plugin.settings.spendingOCFOnly) !== null && _a !== void 0 ? _a : false;
        const subtitle = spendHdr.createSpan({
            text: ocfOnly ? "operating expenses only" : "all outflows incl. debt service",
            cls: "ledgr-meta",
        });
        if (hasNonOCF) {
            subtitle.setCssStyles({ cursor: "pointer", textDecoration: "underline dotted" });
            subtitle.setAttribute("title", ocfOnly ? "Click to show all outflows" : "Click to show operating expenses only");
            subtitle.onclick = () => {
                this.plugin.settings.spendingOCFOnly = !this.plugin.settings.spendingOCFOnly;
                void this.plugin.saveSettings().then(() => this.render());
            };
        }
        const activeByCategory = ocfOnly ? summary.ocfByCategory : summary.byCategory;
        const activeTotalExpenses = ocfOnly ? summary.ocfExpenses : summary.totalExpenses;
        const sorted = Object.entries(activeByCategory).sort((a, b) => b[1] - a[1]);
        const fmt = (n) => (0, currencies_1.formatCurrency)(n, this.viewCurrency);
        if (sorted.length === 0) {
            section.createEl("p", { text: "No expenses this month.", cls: "ledgr-empty-state" });
            return;
        }
        // Donut chart
        const chartWrap = section.createDiv("ledgr-chart-wrap");
        const segments = (0, charts_1.buildSpendingSegments)(activeByCategory, fmt);
        (0, charts_1.renderDonutChart)(chartWrap, segments, "expenses", fmt(activeTotalExpenses));
        const breakdown = section.createDiv("ledgr-breakdown");
        let openDrillPanel = null;
        let openDrillCat = null;
        sorted.forEach(([cat, amt], idx) => {
            var _a;
            const rawBudget = budgetConfig.limits[cat];
            const budget = rawBudget
                ? ((_a = (0, reader_2.convertToBase)(rawBudget, budgetConfig.currency, this.viewCurrency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : 0)
                : undefined;
            const overBudget = budget !== undefined && amt > budget;
            const pct = budget ? Math.min((amt / budget) * 100, 100) : (amt / (sorted[0][1] || 1)) * 100;
            void activeTotalExpenses; // suppress unused warning — used in donut above
            const catType = (0, categories_1.getCategoryType)(cat);
            const catColor = (0, charts_1.categoryColor)(cat, idx);
            const row = breakdown.createDiv("ledgr-breakdown-row ledgr-breakdown-row--tappable");
            row.setCssStyles({ cursor: "pointer" });
            const nameWrap = row.createDiv("ledgr-cat-name-wrap");
            // Color dot matching donut
            const dot = nameWrap.createSpan({ cls: "ledgr-cat-dot" });
            dot.setCssStyles({ backgroundColor: catColor }); // dynamic color — setCssStyles required
            nameWrap.createSpan({ text: cat, cls: "ledgr-cat-name" });
            if (catType === "fixed") {
                nameWrap.createSpan({ text: "fixed", cls: "ledgr-cat-type-tag ledgr-cat-type-fixed" });
            }
            else if (catType === "variable") {
                nameWrap.createSpan({ text: "variable", cls: "ledgr-cat-type-tag ledgr-cat-type-variable" });
            }
            const barWrap = row.createDiv("ledgr-bar-wrap");
            const bar = barWrap.createDiv(`ledgr-bar${overBudget ? " ledgr-bar-over" : ""}`);
            if (!overBudget)
                bar.setCssStyles({ backgroundColor: catColor });
            bar.setCssStyles({ width: "0%" });
            window.requestAnimationFrame(() => { bar.setCssStyles({ width: `${Math.round(pct)}%` }); });
            const amtText = budget ? `${fmt(amt)} / ${fmt(budget)}` : fmt(amt);
            row.createSpan({ text: amtText, cls: `ledgr-cat-amt${overBudget ? " ledgr-negative" : ""}` });
            // Drill-down panel — inline, inserted after the row on tap
            row.onclick = () => {
                // Collapse if already open
                if (openDrillCat === cat) {
                    openDrillPanel === null || openDrillPanel === void 0 ? void 0 : openDrillPanel.remove();
                    openDrillPanel = null;
                    openDrillCat = null;
                    row.removeClass("ledgr-breakdown-row--open");
                    return;
                }
                // Close previous
                openDrillPanel === null || openDrillPanel === void 0 ? void 0 : openDrillPanel.remove();
                breakdown.querySelectorAll(".ledgr-breakdown-row--open").forEach((r) => r.removeClass("ledgr-breakdown-row--open"));
                // Build panel
                const panel = breakdown.createDiv("ledgr-drill-panel");
                row.addClass("ledgr-breakdown-row--open");
                row.after(panel);
                openDrillPanel = panel;
                openDrillCat = cat;
                const catTxs = (ocfOnly ? summary.ocfByCategory : summary.byCategory)
                    ? summary.transactions
                        .filter((t) => { var _a; return t.type === "expense" && t.category === cat &&
                        (!ocfOnly || ((_a = t.stream) !== null && _a !== void 0 ? _a : "ocf") === "ocf"); })
                        .sort((a, b) => b.date.localeCompare(a.date))
                    : [];
                if (catTxs.length === 0) {
                    panel.createEl("p", { text: "No transactions this month.", cls: "ledgr-empty-state" });
                }
                else {
                    const table = panel.createEl("table", { cls: "ledgr-drill-table" });
                    const tbody = table.createEl("tbody");
                    catTxs.forEach((t) => {
                        const tr = tbody.createEl("tr");
                        tr.createEl("td", { text: t.date.slice(5), cls: "ledgr-drill-date ledgr-meta" });
                        tr.createEl("td", { text: t.subcategory, cls: "ledgr-drill-sub" });
                        tr.createEl("td", { text: t.note || "—", cls: "ledgr-drill-note ledgr-meta" });
                        tr.createEl("td", { text: (0, currencies_1.formatCurrency)(t.amount, t.currency), cls: "ledgr-drill-amt ledgr-expense" });
                    });
                    const totalAmt = catTxs.reduce((s, t) => { var _a; return s + ((_a = (0, reader_2.convertToBase)(t.amount, t.currency, this.viewCurrency, this.plugin.settings.exchangeRates)) !== null && _a !== void 0 ? _a : 0); }, 0);
                    const footer = panel.createDiv("ledgr-drill-footer");
                    footer.createSpan({ text: `${catTxs.length} transaction${catTxs.length !== 1 ? "s" : ""} · ${fmt(totalAmt)}`, cls: "ledgr-meta" });
                }
            };
        });
    }
    async renderTrendSection(parent) {
        // Build last 6 months of expense + income data
        const months = [];
        const labels = [];
        for (let i = 5; i >= 0; i--) {
            const m = window.moment(this.currentMonth).subtract(i, "month");
            months.push(m.format("YYYY-MM"));
            labels.push(m.format("MMM"));
        }
        // Parallel reads — all 6 months at once
        const allTxs = await Promise.all(months.map((m) => (0, reader_1.readMonthTransactions)(this.app, this.plugin.settings, m)));
        const summaries = allTxs.map((txs) => (0, reader_1.summarize)(txs, this.viewCurrency, this.plugin.settings.exchangeRates));
        // Use OCF streams — FCF loan disbursements inflate totalIncome in bonus/loan months,
        // making the trend line inconsistent with the savings rate gauge which excludes FCF
        const allExpenses = summaries.map((s) => Math.round(s.ocfExpenses));
        const allIncome = summaries.map((s) => Math.round(s.ocfIncome));
        const hasData = summaries.some((s) => s.ocfExpenses > 0 || s.ocfIncome > 0);
        if (!hasData) {
            const section = parent.createDiv("ledgr-section");
            const hdr = section.createDiv("ledgr-section-header");
            hdr.createEl("h3", { text: "6-Month Trend" });
            section.createEl("p", {
                text: "Your trend builds here — come back at month-end to see how you did.",
                cls: "ledgr-empty-state",
            });
            return;
        }
        // Trim empty months from the left so the chart starts at the first month with data
        // Use OCF to match hasData check — consistent with trend series values
        const firstDataIdx = summaries.findIndex((s) => s.ocfExpenses > 0 || s.ocfIncome > 0);
        const expenseValues = allExpenses.slice(firstDataIdx);
        const incomeValues = allIncome.slice(firstDataIdx);
        const trimmedLabels = labels.slice(firstDataIdx);
        const section = parent.createDiv("ledgr-section");
        section.createDiv("ledgr-section-header").createEl("h3", { text: "6-Month Trend" });
        const trendWrap = section.createDiv();
        (0, charts_1.renderTrendLine)(trendWrap, [
            { label: "Expenses", values: expenseValues, color: "var(--ledgr-red)" },
            { label: "Income", values: incomeValues, color: "var(--ledgr-green)", dashed: true },
        ], trimmedLabels);
    }
    handleDelete(btn, row, month, lineIndex) {
        if (this.pendingDelete) {
            window.clearTimeout(this.pendingDelete.timer);
            this.pendingDelete = null;
            this.contentEl.querySelectorAll(".ledgr-tx-table tr.pending-delete").forEach((r) => {
                r.classList.remove("pending-delete");
                const b = r.querySelector(".ledgr-del-btn");
                if (b) {
                    b.textContent = "✕";
                    b.classList.remove("ledgr-del-confirm");
                }
            });
        }
        row.classList.add("pending-delete");
        btn.textContent = "Delete?";
        btn.classList.add("ledgr-del-confirm");
        const timer = window.setTimeout(() => {
            row.classList.remove("pending-delete");
            btn.textContent = "✕";
            btn.classList.remove("ledgr-del-confirm");
            this.pendingDelete = null;
        }, 3000);
        this.pendingDelete = { month, lineIndex, timer };
        btn.onclick = () => {
            if (this.pendingDelete) {
                window.clearTimeout(this.pendingDelete.timer);
                this.pendingDelete = null;
            }
            void this.deleteTransaction(month, lineIndex);
        };
    }
    async deleteTransaction(month, lineIndex) {
        var _a;
        const filePath = (0, obsidian_1.normalizePath)(`${this.plugin.settings.financeFolder}/transactions/${month}.md`);
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof obsidian_1.TFile))
            return;
        const content = await this.app.vault.read(file);
        const lines = content.split("\n");
        const dataLineIndices = [];
        lines.forEach((l, i) => { if (l.startsWith("| 20"))
            dataLineIndices.push(i); });
        const targetIdx = dataLineIndices[lineIndex];
        if (targetIdx === undefined)
            return;
        // Remove the table row and its following Dataview %% line if present
        const deleteCount = ((_a = lines[targetIdx + 1]) === null || _a === void 0 ? void 0 : _a.startsWith("%%")) ? 2 : 1;
        lines.splice(targetIdx, deleteCount);
        await this.app.vault.modify(file, lines.join("\n"));
        new obsidian_1.Notice("Transaction deleted");
        this.app.workspace.trigger("ledgr:transaction-saved");
    }
    renderObligationsFirstRun(parent) {
        const state = parent.createDiv("ledgr-first-run");
        state.createDiv({ cls: "ledgr-first-run-rule" });
        state.createEl("h3", { text: "Bills set up" });
        state.createEl("p", { text: "Your bills and liabilities are ready. Log your first payment when one comes due." });
        const steps = state.createDiv("ledgr-first-run-steps");
        [
            { n: "1", label: "See bills in Scheduled This Month below" },
            { n: "2", label: "Tap Pay → or Log → when a bill is due" },
            { n: "3", label: "Log your income to track savings rate" },
        ].forEach(({ n, label }) => {
            const step = steps.createDiv("ledgr-first-run-step");
            step.createSpan({ text: n, cls: "ledgr-step-num" });
            step.createSpan({ text: label });
        });
        const addBtn = state.createEl("button", {
            text: "+ Log a transaction",
            cls: "ledgr-log-btn mod-cta ledgr-first-run-cta",
        });
        addBtn.onclick = () => new QuickCaptureModal_1.QuickCaptureModal(this.app, this.plugin.settings, this.currentMonth).open();
        // Render Scheduled section even with no transactions
        void this.renderScheduledThisMonth(parent);
    }
    renderFirstRun(parent) {
        const state = parent.createDiv("ledgr-first-run");
        state.createDiv({ cls: "ledgr-first-run-rule" });
        state.createEl("h3", { text: "Welcome to Ledgr" });
        state.createEl("p", { text: "Your money, both sides of the ocean." });
        const steps = state.createDiv("ledgr-first-run-steps");
        [
            { n: "1", label: "Log a transaction" },
            { n: "2", label: "Set monthly budgets" },
            { n: "3", label: "See your full picture" },
        ].forEach(({ n, label }) => {
            const step = steps.createDiv("ledgr-first-run-step");
            step.createSpan({ text: n, cls: "ledgr-step-num" });
            step.createSpan({ text: label });
        });
        const cta = state.createEl("button", { text: "+ Add your first transaction", cls: "ledgr-log-btn mod-cta ledgr-first-run-cta" });
        cta.onclick = () => new QuickCaptureModal_1.QuickCaptureModal(this.app, this.plugin.settings, this.currentMonth).open();
        {
            const nwCta = state.createEl("button", { text: "Set up Net Worth", cls: "ledgr-budget-btn ledgr-first-run-remit" });
            nwCta.onclick = () => void this.plugin.openView("ledgr-networth");
        }
        if (!this.plugin.settings.exchangeRates.updatedAt) {
            const hint = state.createEl("p", { cls: "ledgr-first-run-hint" });
            hint.createEl("a", { text: "Set up exchange rates →" }).onclick = () => new ConfigModal_1.ConfigModal(this.app, this.plugin).open();
        }
    }
    trend(current, prev, invertGood = false) {
        if (prev === 0)
            return null;
        const pct = Math.round(((current - prev) / Math.abs(prev)) * 100);
        const up = pct > 0;
        const good = invertGood ? !up : up;
        return { pct, good };
    }
    createCard(parent, label, value, cls, trendData, subtitle) {
        const card = parent.createDiv(`ledgr-card ${cls}`);
        card.createDiv({ text: label, cls: "ledgr-card-label" });
        card.createDiv({ text: value, cls: "ledgr-card-value" });
        if (trendData) {
            const { pct, good } = trendData;
            const arrow = pct > 0 ? "↑" : "↓";
            card.createDiv({
                text: `${arrow} ${Math.abs(pct)}% vs last month`,
                cls: `ledgr-card-trend ${good ? "ledgr-trend-good" : "ledgr-trend-bad"}`,
            });
        }
        if (subtitle) {
            card.createDiv({ text: subtitle, cls: "ledgr-card-subtitle" });
        }
    }
    async onClose() {
        if (this.pendingDelete)
            window.clearTimeout(this.pendingDelete.timer);
        this.containerEl.removeClass("ledgr-view-active");
        this.contentEl.empty();
    }
}
exports.DashboardView = DashboardView;
