import { ItemView, WorkspaceLeaf, TFile, normalizePath, Notice, Events, setIcon, Platform } from "obsidian";
import { BudgetRemainingModal } from "./BudgetRemainingModal";
import { Transaction } from "../data/transactions";
import { renderTabNav } from "./tabs";
import LedgrPlugin from "../main";
import { readMonthTransactions, summarize } from "../data/reader";
import { Currency } from "../settings";
import { QuickCaptureModal } from "./QuickCaptureModal";
import { BudgetModal } from "./BudgetModal";
import { ConfigModal } from "./ConfigModal";
import { loadBudgets } from "../data/budgets";
import { convertToBase, toBaseOrZero } from "../data/reader";
import { BudgetConfig } from "../data/budgets";
import { getCategoryType } from "../constants/categories";
import { formatCurrency } from "../constants/currencies";
import { renderDonutChart, buildSpendingSegments, renderGauge, renderTrendLine, categoryColor } from "./charts";
import { EditTransactionModal } from "./EditTransactionModal";
import { loadNetWorth } from "../data/networth";
import { getUpcomingPayments, getDaysUntilDue } from "../data/liabilities";
import { LiabilityPaymentModal } from "./LiabilityPaymentModal";
import { TemplatesModal } from "./TemplatesModal";
import { loadTemplates } from "../data/templates";
import { BillsModal } from "./BillsModal";
import { loadBills, RecurringBill, resolveBillDueDay, isBillPaymentLogged, getDaysUntilBillDue, isBillActiveThisMonth } from "../data/bills";
import { resolveLiabilityDueDay, formatDueLabel } from "../data/liabilities";
import { BillPaymentModal } from "./BillPaymentModal";
import { billDayInMonth } from "../data/cashflowTimeline";
import { computeProjection } from "../data/projectionData";

export const DASHBOARD_VIEW_TYPE = "ledgr-dashboard";

export class DashboardView extends ItemView {
  plugin: LedgrPlugin;
  currentMonth: string;
  viewCurrency: Currency;
  private pendingDelete: { month: string; lineIndex: number; timer: number } | null = null;
  private isLiveMonth = true;
  private isRendering = false;
  private showAllTransactions = false;
  // spendingOCFOnly is now backed by plugin.settings.spendingOCFOnly

  constructor(leaf: WorkspaceLeaf, plugin: LedgrPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.currentMonth = window.moment().format("YYYY-MM");
    this.viewCurrency = plugin.settings.baseCurrency;
  }

  getViewType() { return DASHBOARD_VIEW_TYPE; }
  getDisplayText() { return "Ledgr"; }
  getIcon() { return "wallet"; }

  async onOpen() {
    this.containerEl.addClass("ledgr-view-active");
    await this.render();
    this.registerEvent(
      (this.app.workspace as Events).on("ledgr:transaction-saved", async () => {
        await this.render();
      })
    );
    this.registerEvent(
      (this.app.workspace as Events).on("ledgr:networth-saved", async () => { await this.render(); })
    );
    this.registerEvent(
      (this.app.workspace as Events).on("ledgr:settings-changed", async () => {
        await this.render();
      })
    );
    this.registerEvent(
      (this.app.workspace as Events).on("ledgr:categories-updated", async () => {
        await this.render();
      })
    );
    this.registerEvent(
      (this.app.workspace as Events).on("ledgr:networth-updated", async () => {
        await this.render();
      })
    );
  }

  async render() {
    if (this.isRendering) return;
    this.isRendering = true;
    try {
    if (this.isLiveMonth) {
      this.currentMonth = window.moment().format("YYYY-MM");
    }

    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledgr-dashboard");

    const transactions = await readMonthTransactions(this.app, this.plugin.settings, this.currentMonth);
    const prevMonth = window.moment(this.currentMonth).subtract(1, "month").format("YYYY-MM");
    const prevTransactions = await readMonthTransactions(this.app, this.plugin.settings, prevMonth);
    const summary = summarize(transactions, this.viewCurrency, this.plugin.settings.exchangeRates);
    const prevSummary = summarize(prevTransactions, this.viewCurrency, this.plugin.settings.exchangeRates);
    const budgetConfig = await loadBudgets(this.app, this.plugin.settings);

    const fmt = (n: number) => formatCurrency(n, this.viewCurrency);
    const isCurrentMonth = this.currentMonth >= window.moment().format("YYYY-MM");

    // ── Sticky top zone: tabs + controls ──
    const stickyZone = contentEl.createDiv("ledgr-sticky-zone");

    // Tab navigation
    renderTabNav(stickyZone, this.plugin, "dashboard");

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
    logBtn.onclick = () => new QuickCaptureModal(this.app, this.plugin.settings, this.currentMonth).open();
    const budgetBtn = btnRow.createEl("button", { text: "Budgets", cls: "ledgr-budget-btn" });
    budgetBtn.onclick = () => new BudgetModal(this.app, this.plugin).open();
    const billsBtn = btnRow.createEl("button", { text: "Bills", cls: "ledgr-budget-btn" });
    billsBtn.onclick = () => new BillsModal(this.app, this.plugin).open();
    const templatesBtn = btnRow.createEl("button", { text: "Templates", cls: "ledgr-budget-btn" });
    templatesBtn.onclick = () => new TemplatesModal(this.app, this.plugin).open();
    // Settings — icon only to save space (Option A)
    const configBtn = btnRow.createEl("button", { cls: "ledgr-budget-btn ledgr-icon-btn" });
    configBtn.setAttribute("aria-label", "Settings");
    configBtn.title = "Settings";
    setIcon(configBtn, "settings");
    configBtn.onclick = () => new ConfigModal(this.app, this.plugin).open();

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
    } else {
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
      updateLink.onclick = () => new ConfigModal(this.app, this.plugin).open();
    }

    // Missing exchange rate warning — currencies excluded from totals
    if (summary.missingCurrencies.length > 0) {
      const missingBanner = header.createDiv("ledgr-rate-banner");
      missingBanner.createSpan({ text: `No exchange rate for: ${summary.missingCurrencies.join(", ")} — affected transactions excluded from totals.` });
      const fixLink = missingBanner.createEl("a", { text: " Update rates →", cls: "ledgr-rate-banner-link" });
      fixLink.onclick = () => new ConfigModal(this.app, this.plugin).open();
    }

    // First-run / empty state — also remove rate banner if no data yet
    if (transactions.length === 0 && prevTransactions.length === 0) {
      contentEl.querySelector(".ledgr-rate-banner")?.remove();

      // Check if user has bills/liabilities set up (obligations-first onboarding path)
      // If so, show a contextual welcome instead of the generic first-run state
      try {
        const billStore = await loadBills(this.app, this.plugin.settings).catch(() => ({ bills: [] }));
        const nwData = await loadNetWorth(this.app, this.plugin.settings).catch(() => ({ accounts: [] as import("../data/networth").Account[], brokerages: [], updatedAt: "" }));
        const hasObligations = billStore.bills.filter((b) => !b.closedAt).length > 0
          || nwData.accounts.some((a) => a.isLiability && !a.liabilityDetails?.closedAt);
        if (hasObligations) {
          this.renderObligationsFirstRun(contentEl);
          return;
        }
      } catch { /* fall through to default first run */ }

      this.renderFirstRun(contentEl);
      return;
    }

    // Templates month-start nudge — show on days 1–3 when templates exist and not yet applied this month
    if (this.isLiveMonth) {
      const dayOfMonth = window.moment().date();
      if (dayOfMonth <= 3) {
        try {
          const templateStore = await loadTemplates(this.app, this.plugin.settings);
          const monthStr = this.currentMonth;
          const appliedMonths: string[] = this.plugin.settings.templatesAppliedMonths ?? [];
          if (templateStore.templates.length > 0 && !appliedMonths.includes(monthStr)) {
            const nudge = contentEl.createDiv("ledgr-rate-banner ledgr-nudge-banner");
            const count = templateStore.templates.length;
            nudge.createSpan({ text: `You have ${count} recurring template${count !== 1 ? "s" : ""} — apply them for ${window.moment(monthStr).format("MMMM")}?` });
            const applyLink = nudge.createEl("a", { text: " Apply now →", cls: "ledgr-rate-banner-link" });
            applyLink.onclick = () => { nudge.remove(); new TemplatesModal(this.app, this.plugin).open(); };
            const dismissLink = nudge.createEl("a", { text: " Dismiss", cls: "ledgr-rate-banner-link" });
            dismissLink.onclick = () => nudge.remove();
          }
        } catch { /* templates not configured */ }
      }
    }

    // Ledgr FX: current/future months get one consolidated plan card; past months
    // keep the actual-results cards (income, expenses, net, savings rate).
    const planShown = this.currentMonth >= window.moment().format("YYYY-MM");
    if (planShown) {
      if (this.currentMonth === window.moment().format("YYYY-MM")) {
        await this.renderNetWorthStrip(contentEl);
      }
      await this.renderMonthPlan(contentEl, transactions, budgetConfig);
    }

    if (!planShown) {
    // Summary row: cards + gauge side by side
    const summaryRow = contentEl.createDiv("ledgr-summary-row");

    const cards = summaryRow.createDiv("ledgr-cards");

    // Card order: Income → Expenses → Net Cash Flow (natural accounting read order)
    this.createCard(cards, "Income", fmt(summary.totalIncome), "ledgr-income",
      prevSummary.totalIncome > 0 ? this.trend(summary.totalIncome, prevSummary.totalIncome) : null);
    this.createCard(cards, "Expenses", fmt(summary.totalExpenses), "ledgr-expense",
      prevSummary.totalExpenses > 0 ? this.trend(summary.totalExpenses, prevSummary.totalExpenses, true) : null);

    // Net Cash Flow — neutral colour when income not yet logged (incomplete data, not overspend)
    const netCls = summary.totalIncome === 0 && summary.totalExpenses > 0
      ? "ledgr-card-hero"  // neutral — income not logged yet
      : summary.net >= 0
        ? "ledgr-positive ledgr-card-hero"
        : "ledgr-negative ledgr-card-hero";
    const netSubtitle = summary.totalIncome === 0 && summary.totalExpenses > 0
      ? "Income not yet logged"
      : "Income minus all outflows";
    this.createCard(cards, "Net Position", fmt(summary.net), netCls,
      prevSummary.net !== 0 ? this.trend(summary.net, prevSummary.net) : null,
      netSubtitle);

    // Gauge: only when both income AND expenses are present (prevents false 100% on salary day)
    if (summary.totalIncome > 0 && summary.totalExpenses > 0) {
      const gaugeWrap = summaryRow.createDiv("ledgr-gauge-aside");
      const target = this.plugin.settings.targetMonthlyIncome;

      if (summary.savingsRateBasis === "na") {
        // FCF-only income (loan disbursement) — savings rate is meaningless, show N/A
        gaugeWrap.createDiv({ text: "N/A", cls: "ledgr-gauge-na-label" });
        gaugeWrap.createDiv({ text: "no operating income", cls: "ledgr-meta" });
      } else if (target !== null && target > 0 && summary.ocfIncome > 0) {
        // Target income mode — stable denominator for irregular earners
        const rawRate = Math.round(((summary.ocfIncome - summary.ocfExpenses) / target) * 100);
        const displayRate = Math.min(999, Math.max(0, rawRate));
        const beatTarget = summary.ocfIncome >= target;
        const subtitle = beatTarget
          ? `vs ${formatCurrency(target, this.viewCurrency)} target — exceeded!`
          : `vs ${formatCurrency(target, this.viewCurrency)} target`;
        renderGauge(gaugeWrap, displayRate, "savings rate", { good: 20, warn: 10, subtitle });
        const clearLink = gaugeWrap.createEl("a", { text: "× clear target", cls: "ledgr-meta ledgr-gauge-target-clear" });
        clearLink.onclick = async () => {
          this.plugin.settings.targetMonthlyIncome = null;
          await this.plugin.saveSettings();
          void this.render();
        };
      } else if (summary.savingsRateIsDeficit) {
        // Expenses exceeded income — 0% would look like breakeven, so surface the deficit
        renderGauge(gaugeWrap, 0, "savings rate", { good: 20, warn: 10, subtitle: "deficit month" });
      } else {
        const gaugeSubtitle = summary.savingsRateIsOCFBasis ? "of operating income" : "of all income";
        renderGauge(gaugeWrap, summary.savingsRate, "savings rate", { good: 20, warn: 10, subtitle: gaugeSubtitle });
      }

      // Inline "set target income" prompt — shown when no target is set
      if ((target === null || target === 0) && summary.savingsRateBasis !== "na") {
        this.renderTargetIncomePrompt(gaugeWrap);
      }
    } else if (summary.totalIncome === 0 && summary.totalExpenses > 0) {
      // Subtle nudge to log income
      const gaugeWrap = summaryRow.createDiv("ledgr-gauge-aside");
      const nudge = gaugeWrap.createEl("a", { text: "Log income →", cls: "ledgr-bearing-guidance-link ledgr-income-nudge" });
      nudge.onclick = () => new QuickCaptureModal(this.app, this.plugin.settings, this.currentMonth,
        { type: "income" }).open();
    }

    // Payments Due card — remaining obligations this month (total minus already-paid)
    try {
      const nwData = await loadNetWorth(this.app, this.plugin.settings);
      const liabilities = nwData.accounts.filter((a) => a.isLiability && a.liabilityDetails && !a.liabilityDetails.closedAt);
      const billStore = await loadBills(this.app, this.plugin.settings).catch(() => ({ bills: [] }));
      const activeBills = billStore.bills.filter((b) => !b.closedAt);
      const month = this.currentMonth;

      // Count variable obligations not yet paid this month
      let variableCount = liabilities.filter((a) => {
        const ld = a.liabilityDetails!;
        return ld.amountType === "variable" && !ld.payments?.some((p) => p.date.startsWith(month));
      }).length;
      variableCount += activeBills.filter((b) => b.amountType === "variable" && !b.payments.some((p) => p.date.startsWith(month))).length;

      // Sum remaining fixed obligations — deduct partial payments made this month
      const liabilityTotal = liabilities.reduce((sum, a) => {
        const ld = a.liabilityDetails!;
        if (ld.amountType === "variable") return sum;
        const paidThisMonth = (ld.payments ?? [])
          .filter((p) => p.date.startsWith(month))
          .reduce((s, p) => s + (convertToBase(p.amount, p.currency || a.currency, a.currency, this.plugin.settings.exchangeRates) ?? p.amount), 0);
        const remaining = Math.max(0, ld.monthlyPayment - paidThisMonth);
        if (remaining === 0) return sum;
        return sum + (convertToBase(remaining, a.currency, this.viewCurrency, this.plugin.settings.exchangeRates) ?? 0);
      }, 0);
      const billTotal = activeBills.reduce((sum, b) => {
        if (b.amountType === "variable") return sum;
        const paidThisMonth = b.payments
          .filter((p) => p.date.startsWith(month))
          .reduce((s, p) => s + (convertToBase(p.amount, p.currency || b.currency, b.currency, this.plugin.settings.exchangeRates) ?? p.amount), 0);
        const remaining = Math.max(0, b.amount - paidThisMonth);
        if (remaining === 0) return sum;
        return sum + (convertToBase(remaining, b.currency, this.viewCurrency, this.plugin.settings.exchangeRates) ?? 0);
      }, 0);
      const totalMonthly = liabilityTotal + billTotal;

      if (totalMonthly > 0 || variableCount > 0) {
        const cardLabel = variableCount > 0
          ? `Due This Month +${variableCount} variable`
          : "Due This Month";
        this.createCard(cards, cardLabel, fmt(totalMonthly), "ledgr-expense",
          null, "Remaining unpaid bills");
      }
    } catch { /* no networth data */ }
    } // end !planShown

    // Ledgr FX: live month → one "Activity" card (upcoming + logged). Replaces the
    // separate Upcoming payments banner, Transactions and Scheduled-this-month blocks.
    if (this.isLiveMonth) {
      await this.renderActivity(contentEl, transactions);
    } else {
      this.renderTransactionSection(contentEl, transactions);
    }

    // Post-first-transaction nudge — show once after first transaction logged
    if (transactions.length === 1 && prevTransactions.length === 0
        && Object.keys(budgetConfig.limits).length === 0) {
      const nudgeBanner = contentEl.createDiv("ledgr-rate-banner ledgr-nudge-banner");
      nudgeBanner.createSpan({ text: "Next: set monthly budgets for daily spending signals." });
      const nudgeLink = nudgeBanner.createEl("a", { text: " Set budgets →", cls: "ledgr-rate-banner-link" });
      nudgeLink.onclick = () => new BudgetModal(this.app, this.plugin).open();
    }

    // (Scheduled this month + daily countdown are folded into Activity / This month)

    // Ledgr FX: Cash Flow Health removed from the dashboard (full statement lives in Statements)

    // Ledgr FX: recurring costs by category (from bills — accurate even when not every
    // purchase is logged). Spending-by-category donut, subscriptions card and 6-month
    // trend were removed: they only reflect what's logged and misled with partial logging.
    await this.renderRecurringByCategory(contentEl);


    } finally {
      this.isRendering = false;
    }
  }

  renderTransactionSection(
    parent: HTMLElement,
    transactions: import("../data/transactions").Transaction[],
    opts?: { into?: HTMLElement; title?: string; filter?: (t: Transaction) => boolean },
  ) {
    const txSection = opts?.into ?? parent.createDiv("ledgr-card ledgr-list-card");
    const txHeader = txSection.createDiv(opts?.into ? "ledgr-activity-subhead" : "ledgr-card-head");
    txHeader.createEl(opts?.into ? "div" : "h3", { text: opts?.title ?? "Transactions", cls: opts?.into ? "ledgr-activity-subtitle" : "ledgr-card-title" });
    const shown = opts?.filter ? transactions.filter(opts.filter) : transactions;

    // Search/filter — only shown when there are enough transactions to warrant it
    let filterText = "";
    if (shown.length <= 10) {
      // Skip search row for small months — table is scannable without it
    } else {
    const searchRow = txSection.createDiv("ledgr-tx-search-row");
    const searchInput = searchRow.createEl("input", {
      attr: { type: "text", placeholder: "Search note, category, subcategory…", class: "ledgr-inline-input ledgr-tx-search" },
    }) as HTMLInputElement;
    const clearBtn = searchRow.createEl("button", { text: "✕", cls: "ledgr-del-btn ledgr-tx-search-clear ledgr-hidden" });

    const applyFilter = () => {
      const q = filterText.toLowerCase().trim();
      txSection.querySelectorAll<HTMLElement>(".ledgr-tx-filterable").forEach((row) => {
        const match = !q || (row.dataset.search ?? "").includes(q);
        row.toggleClass("ledgr-hidden", !match);
      });
      clearBtn.toggleClass("ledgr-hidden", !q);
    };

    searchInput.oninput = () => { filterText = searchInput.value; applyFilter(); };
    clearBtn.onclick = () => { filterText = ""; searchInput.value = ""; applyFilter(); };
    } // end search row block

    if (shown.length > 10) {
      const viewAllLink = txHeader.createEl("a", {
        text: this.showAllTransactions ? "Show recent only ←" : `View all (${shown.length}) →`,
        cls: "ledgr-link-btn",
      });
      viewAllLink.onclick = () => {
        this.showAllTransactions = !this.showAllTransactions;
        viewAllLink.textContent = this.showAllTransactions
          ? "Show recent only ←"
          : `View all (${shown.length}) →`;
        // Toggle rows in place — no full re-render, no scroll reset
        txSection.querySelectorAll(".ledgr-tx-row-hidden").forEach((r) => {
          r.toggleClass("ledgr-hidden", !this.showAllTransactions);
          r.removeClass("ledgr-tx-row-hidden");
          if (this.showAllTransactions) r.addClass("ledgr-tx-row-extra");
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

    if (shown.length === 0) {
      const emptyWrap = txSection.createDiv("ledgr-empty-cta-wrap");
      emptyWrap.createEl("p", { text: "No transactions this month.", cls: "ledgr-empty" });
      const addBtn = emptyWrap.createEl("button", { text: "+ Add transaction", cls: "ledgr-budget-btn" });
      addBtn.onclick = () => new QuickCaptureModal(this.app, this.plugin.settings, this.currentMonth).open();
      return;
    }

    const list = txSection.createDiv("ledgr-tx-list");

    // Newest date first; keep each row's original file index for edit/delete
    const ordered = transactions
      .map((tx, i) => ({ tx, i }))
      .filter(({ tx }) => !opts?.filter || opts.filter(tx))
      .sort((a, b) => b.tx.date.localeCompare(a.tx.date) || b.i - a.i);
    ordered.forEach(({ tx, i: actualIndex }, idx) => {
      const isExtra = idx >= 10;
      const searchKey = [tx.category, tx.subcategory, tx.note].join(" ").toLowerCase();
      const row = list.createDiv({
        cls: `ledgr-list-row ledgr-tx-filterable${isExtra ? (this.showAllTransactions ? " ledgr-tx-row-extra" : " ledgr-tx-row-hidden ledgr-hidden") : ""}`,
      });
      row.dataset.search = searchKey;

      row.createDiv({ text: window.moment(tx.date).format("MMM D"), cls: "ledgr-list-date" });

      const hasNote = !!tx.note && tx.note !== "-" && tx.note !== "—";
      const main = row.createDiv("ledgr-list-main");
      main.createDiv({ text: hasNote ? tx.note : (tx.subcategory || tx.category), cls: "ledgr-list-label" });
      main.createDiv({
        text: hasNote ? [tx.category, tx.subcategory].filter(Boolean).join(" · ") : tx.category,
        cls: "ledgr-list-meta",
      });

      row.createDiv({
        text: `${tx.type === "income" ? "+" : "−"}${formatCurrency(tx.amount, tx.currency)}`,
        cls: `ledgr-list-amt ${tx.type === "income" ? "is-pos" : ""}`,
      });

      const actions = row.createDiv("ledgr-list-actions");
      const editBtn = actions.createEl("button", { cls: "ledgr-edit-btn" });
      setIcon(editBtn, "pencil");
      editBtn.title = "Edit transaction";
      editBtn.onclick = () => new EditTransactionModal(
        this.app, this.plugin, tx, this.currentMonth, actualIndex,
        () => { void this.render(); }
      ).open();
      const delBtn = actions.createEl("button", { text: "✕", cls: "ledgr-del-btn" });
      delBtn.title = "Delete transaction";
      delBtn.onclick = () => this.handleDelete(delBtn, row, this.currentMonth, actualIndex);
    });
  }

  /** Ledgr FX: one card for the live month — what's still coming, then what's logged. */
  async renderActivity(parent: HTMLElement, transactions: Transaction[]) {
    const s = this.plugin.settings;
    const today = window.moment().format("YYYY-MM-DD");
    const month = today.slice(0, 7);
    const card = parent.createDiv("ledgr-card ledgr-list-card ledgr-activity-card");
    const head = card.createDiv("ledgr-card-head");
    head.createEl("h3", { text: "Activity", cls: "ledgr-card-title" });

    type Up = { date: string; days: number; name: string; meta: string; amount: string; isIncome?: boolean;
                action?: { label: string; run: () => void } };
    const ups: Up[] = [];

    try {
      const { bills } = await loadBills(this.app, s);
      bills.filter((b) => !b.closedAt && isBillActiveThisMonth(b, month) && !isBillPaymentLogged(b, month))
        .forEach((b) => {
          const day = resolveBillDueDay(b, month) ?? 1;
          ups.push({
            date: `${month}-${String(day).padStart(2, "0")}`,
            days: getDaysUntilBillDue(b, today, month),
            name: b.name,
            meta: `${b.category} · ${b.subcategory}`,
            amount: b.amountType === "variable" || !b.amount ? "Varies" : `−${formatCurrency(b.amount, b.currency)}`,
            action: { label: "Log", run: () => new BillPaymentModal(this.app, this.plugin, b, () => { void this.render(); }).open() },
          });
        });
    } catch { /* no bills */ }

    try {
      const nw = await loadNetWorth(this.app, s);
      nw.accounts.filter((a) => a.isLiability && a.liabilityDetails && !a.liabilityDetails.closedAt
        && !(a.liabilityDetails.payments ?? []).some((p) => p.date.startsWith(month)))
        .forEach((acc) => {
          const day = resolveLiabilityDueDay(acc, month);
          if (day === null) return;
          const date = `${month}-${String(day).padStart(2, "0")}`;
          const ld = acc.liabilityDetails!;
          ups.push({
            date, days: window.moment(date).diff(window.moment(today), "days"),
            name: acc.name, meta: "Loan / card payment",
            amount: ld.amountType === "variable" ? "Varies" : `−${formatCurrency(ld.monthlyPayment, acc.currency)}`,
            action: { label: "Pay", run: () => new LiabilityPaymentModal(this.app, this.plugin, acc, () => { void this.render(); }).open() },
          });
        });
    } catch { /* no net worth */ }

    // Planned one-offs = future-dated transactions this month
    transactions.forEach((t, i) => {
      if (t.date <= today) return;
      ups.push({
        date: t.date, days: window.moment(t.date).diff(window.moment(today), "days"),
        name: t.note && t.note !== "-" ? t.note : t.subcategory || t.category,
        meta: `Planned · ${t.category}`,
        amount: `${t.type === "income" ? "+" : "−"}${formatCurrency(t.amount, t.currency)}`,
        isIncome: t.type === "income",
        action: { label: "Edit", run: () => new EditTransactionModal(this.app, this.plugin, t, this.currentMonth, i, () => { void this.render(); }).open() },
      });
    });

    ups.sort((a, b) => a.date.localeCompare(b.date));
    const upHead = card.createDiv("ledgr-activity-subhead");
    upHead.createDiv({ text: "Upcoming", cls: "ledgr-activity-subtitle" });
    if (ups.length === 0) {
      card.createDiv({ text: "Nothing left to pay this month.", cls: "ledgr-muted ledgr-activity-empty" });
    } else {
      const list = card.createDiv("ledgr-tx-list ledgr-upcoming-list");
      ups.forEach((u) => {
        const row = list.createDiv("ledgr-list-row");
        const urgent = u.days <= 0;
        const soon = u.days > 0 && u.days <= 3;
        const when = u.days < 0 ? `${-u.days}d late` : u.days === 0 ? "Today" : soon ? `In ${u.days}d` : window.moment(u.date).format("MMM D");
        row.createDiv({ text: when, cls: `ledgr-list-date${urgent ? " is-urgent" : soon ? " is-soon" : ""}` });
        const main = row.createDiv("ledgr-list-main");
        main.createDiv({ text: u.name, cls: "ledgr-list-label" });
        main.createDiv({ text: u.meta, cls: "ledgr-list-meta" });
        row.createDiv({ text: u.amount, cls: `ledgr-list-amt${u.isIncome ? " is-pos" : ""}` });
        const actions = row.createDiv("ledgr-list-actions ledgr-upcoming-actions");
        if (u.action) {
          const btn = actions.createEl("button", { text: u.action.label, cls: "ledgr-budget-btn ledgr-scheduled-cta" });
          btn.onclick = () => u.action!.run();
        }
      });
    }

    this.renderTransactionSection(card, transactions, { into: card, title: "Logged", filter: (t) => t.date <= today });
  }

  async renderUpcomingPaymentsBanner(parent: HTMLElement) {
    if (!this.isLiveMonth) return;
    const today = window.moment().format("YYYY-MM-DD");
    const month = window.moment().format("YYYY-MM");

    // Collect urgent liabilities
    let urgentLiabilities: import("../data/networth").Account[] = [];
    try {
      const nwData = await loadNetWorth(this.app, this.plugin.settings);
      urgentLiabilities = getUpcomingPayments(nwData.accounts, today, month);
    } catch { /* no networth data */ }

    // Collect urgent bills (due within reminderDaysAhead, not yet paid)
    let urgentBills: RecurringBill[] = [];
    try {
      const billStore = await loadBills(this.app, this.plugin.settings);
      const activeBills = billStore.bills.filter((b) => !b.closedAt && b.reminderEnabled);
      urgentBills = activeBills.filter((bill) => {
        const daysLeft = getDaysUntilBillDue(bill, today, month);
        const paid = isBillPaymentLogged(bill, month);
        return daysLeft <= bill.reminderDaysAhead && !paid;
      });
    } catch { /* no bills data */ }

    if (urgentLiabilities.length === 0 && urgentBills.length === 0) return;

    const banner = parent.createDiv("ledgr-upcoming-payments");
    banner.createDiv({ text: "Upcoming payments", cls: "ledgr-upcoming-payments-title" });

    urgentLiabilities.forEach((acc) => {
      const ld = acc.liabilityDetails!;
      const daysLeft = getDaysUntilDue(acc, today);
      const isOverdue = daysLeft < 0;
      const isDueToday = daysLeft === 0;
      const row = banner.createDiv(`ledgr-payment-due-row${isDueToday || isOverdue ? " ledgr-payment-due-urgent" : ""}`);
      row.createSpan({ text: acc.name, cls: "ledgr-payment-due-name" });
      const meta = row.createDiv("ledgr-payment-due-meta");
      const dueLabel = isOverdue ? `${Math.abs(daysLeft)}d overdue` : isDueToday ? "Due today" : `Due in ${daysLeft}d`;
      meta.createSpan({ text: dueLabel, cls: isOverdue || isDueToday ? "ledgr-text-red" : "" });
      const isVariable = ld.amountType === "variable";
      row.createSpan({
        text: isVariable ? "Varies" : formatCurrency(ld.monthlyPayment, acc.currency),
        cls: "ledgr-payment-due-amount" + (isVariable ? " ledgr-meta" : ""),
      });
      const payBtn = row.createEl("button", { text: isVariable ? "Log" : "Pay", cls: "ledgr-budget-btn" });
      payBtn.onclick = () => new LiabilityPaymentModal(
        this.app, this.plugin, acc, () => { void this.render(); }
      ).open();
    });

    urgentBills.forEach((bill) => {
      const daysLeft = getDaysUntilBillDue(bill, today, month);
      const isOverdue = daysLeft < 0;
      const isDueToday = daysLeft === 0;
      const row = banner.createDiv(`ledgr-payment-due-row${isDueToday || isOverdue ? " ledgr-payment-due-urgent" : ""}`);
      row.createSpan({ text: bill.name, cls: "ledgr-payment-due-name" });
      const meta = row.createDiv("ledgr-payment-due-meta");
      const dueLabel = isOverdue ? `${Math.abs(daysLeft)}d overdue` : isDueToday ? "Due today" : `Due in ${daysLeft}d`;
      meta.createSpan({ text: dueLabel, cls: isOverdue || isDueToday ? "ledgr-text-red" : "" });
      const isVariable = bill.amountType === "variable";
      row.createSpan({
        text: isVariable ? "Varies" : (bill.amount > 0 ? formatCurrency(bill.amount, bill.currency) : "—"),
        cls: "ledgr-payment-due-amount" + (isVariable ? " ledgr-meta" : ""),
      });
      const logBtn = row.createEl("button", { text: "Log", cls: "ledgr-budget-btn" });
      logBtn.onclick = () => new BillPaymentModal(
        this.app, this.plugin, bill, () => { void this.render(); }
      ).open();
    });
  }

  async renderScheduledThisMonth(parent: HTMLElement) {
    const today = window.moment().format("YYYY-MM-DD");
    const month = window.moment().format("YYYY-MM");

    let liabilities: import("../data/networth").Account[] = [];
    let bills: RecurringBill[] = [];

    try {
      const nwData = await loadNetWorth(this.app, this.plugin.settings);
      liabilities = nwData.accounts.filter((a) => a.isLiability && a.liabilityDetails && !a.liabilityDetails.closedAt);
    } catch { /* no networth */ }

    try {
      const billStore = await loadBills(this.app, this.plugin.settings);
      bills = billStore.bills.filter((b) => !b.closedAt && isBillActiveThisMonth(b, month));
    } catch { /* no bills */ }

    if (liabilities.length === 0 && bills.length === 0) return;

    type ScheduledItem = {
      id: string;
      name: string;
      amount: number;
      amountType: "fixed" | "variable" | "estimated";
      amountMax?: number;
      currency: string;
      dueDay: number;
      daysUntilDue: number;
      isPaid: boolean;
      paidAmount: number;   // actual logged payment this month (0 if not paid)
      isLiability: boolean;
      liabilityAccount?: import("../data/networth").Account;
      bill?: RecurringBill;
    };

    const items: ScheduledItem[] = [];

    for (const acc of liabilities) {
      const ld = acc.liabilityDetails!;
      const dueDay = resolveLiabilityDueDay(acc, month);
      if (dueDay === null) continue;
      const dueDate = window.moment(month + "-" + String(dueDay).padStart(2, "0"));
      const daysUntilDue = dueDate.diff(window.moment(today), "days");
      const monthPayments = ld.payments?.filter((p) => p.date.startsWith(month)) ?? [];
      const isPaid = monthPayments.length > 0;
      const paidAmount = monthPayments.reduce((s, p) => s + (convertToBase(p.amount, p.currency || acc.currency, acc.currency, this.plugin.settings.exchangeRates) ?? p.amount), 0);
      items.push({
        id: acc.id,
        name: acc.name,
        amount: ld.monthlyPayment,
        amountType: ld.amountType ?? "fixed",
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
      const dueDay = resolveBillDueDay(bill, month);
      if (dueDay === null) continue;
      const daysUntilDue = getDaysUntilBillDue(bill, today, month);
      const monthPayments = bill.payments.filter((p) => p.date.startsWith(month));
      const isPaid = monthPayments.length > 0;
      const paidAmount = monthPayments.reduce((s, p) => s + (convertToBase(p.amount, p.currency || bill.currency, bill.currency, this.plugin.settings.exchangeRates) ?? p.amount), 0);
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

    if (items.length === 0) return;

    // Sort: overdue first → due within 3 days → unpaid by date → paid last
    items.sort((a, b) => {
      if (a.isPaid !== b.isPaid) return a.isPaid ? 1 : -1;
      if (!a.isPaid && !b.isPaid) return a.daysUntilDue - b.daysUntilDue;
      return a.dueDay - b.dueDay;
    });

    // Totals footer — use actual paidAmount (from payments[]) not the stored amount field
    // so variable items contribute real paid values, not 0
    const scheduledTotal = items.reduce((s, i) => {
      const base = i.amountType !== "variable"
        ? (convertToBase(i.amount, i.currency, this.viewCurrency, this.plugin.settings.exchangeRates) ?? 0)
        : (convertToBase(i.paidAmount, i.currency, this.viewCurrency, this.plugin.settings.exchangeRates) ?? 0);
      return s + base;
    }, 0);
    const paidTotal = items.filter((i) => i.isPaid).reduce((s, i) =>
      s + (convertToBase(i.paidAmount, i.currency, this.viewCurrency, this.plugin.settings.exchangeRates) ?? 0), 0);
    const remainingTotal = Math.max(0, scheduledTotal - paidTotal);

    const section = parent.createDiv("ledgr-card ledgr-list-card ledgr-scheduled-section");
    const hdr = section.createDiv("ledgr-card-head ledgr-scheduled-header");
    hdr.createEl("h3", { text: "Scheduled this month", cls: "ledgr-card-title" });

    // Collapsed by default on mobile, expanded on desktop
    let expanded = !Platform.isMobile;
    const unpaidCount = items.filter((i) => !i.isPaid).length;
    const toggleBtn = hdr.createEl("a", {
      text: expanded ? `${items.length} items` : `${unpaidCount} unpaid ↓`,
      cls: "ledgr-link-btn ledgr-scheduled-toggle",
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
      if ((e.target as HTMLElement).closest(".ledgr-scheduled-toggle")) return; // avoid double-fire
      doToggle();
    };

    // Separate unpaid (week-grouped) from paid (flat block at bottom)
    const unpaidItems = items.filter((i) => !i.isPaid);
    const paidItems = items.filter((i) => i.isPaid).sort((a, b) => a.dueDay - b.dueDay);

    // Week grouping for unpaid items only
    const weekBoundaries = [
      { label: "Week 1", days: [1, 7] },
      { label: "Week 2", days: [8, 14] },
      { label: "Week 3", days: [15, 21] },
      { label: "Week 4", days: [22, 28] },
      { label: "Week 5", days: [29, 31] },
    ];

    let lastWeek = -1;

    const renderRow = (item: typeof items[0]) => {
      const row = listEl.createDiv(`ledgr-scheduled-row${item.isPaid ? " ledgr-scheduled-paid" : ""}`);
      const marker = row.createSpan({ text: item.isLiability ? "★" : "○", cls: "ledgr-scheduled-marker" });
      if (!item.isLiability) marker.addClass("ledgr-scheduled-marker--bill");

      const nameEl = row.createSpan({ text: item.name, cls: "ledgr-scheduled-name" });
      if (item.isPaid) nameEl.addClass("ledgr-text-faint");

      // Due date label
      const dueLabel = item.isPaid
        ? "Paid"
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
          amtText = formatCurrency(item.amount, item.currency);
        } else if (item.amountType === "estimated" && item.amount > 0) {
          amtText = item.amountMax
            ? `${formatCurrency(item.amount, item.currency)}–${formatCurrency(item.amountMax, item.currency)}`
            : `~${formatCurrency(item.amount, item.currency)}`;
        }
        row.createSpan({ text: amtText, cls: "ledgr-scheduled-amount" });
      }

      // CTA
      if (!item.isPaid) {
        if (item.isLiability && item.liabilityAccount) {
          const payBtn = row.createEl("button", {
            text: item.amountType === "variable" ? "Log" : "Pay",
            cls: "ledgr-budget-btn ledgr-scheduled-cta",
          });
          payBtn.onclick = () => new LiabilityPaymentModal(
            this.app, this.plugin, item.liabilityAccount!, () => { void this.render(); }
          ).open();
        } else if (item.bill) {
          const logBtn = row.createEl("button", { text: "Log", cls: "ledgr-budget-btn ledgr-scheduled-cta" });
          logBtn.onclick = () => new BillPaymentModal(
            this.app, this.plugin, item.bill!, () => { void this.render(); }
          ).open();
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
      listEl.createDiv({ text: "Paid this month", cls: "ledgr-scheduled-week-label ledgr-text-faint" });
      for (const item of paidItems) renderRow(item);
    }

    // Inactive bills note — annual/once bills not due this month
    try {
      const allBillStore = await loadBills(this.app, this.plugin.settings);
      const inactiveCount = allBillStore.bills.filter((b) => !b.closedAt && !isBillActiveThisMonth(b, month)).length;
      if (inactiveCount > 0) {
        const noteEl = section.createEl("p", { cls: "ledgr-meta" });
        noteEl.createSpan({ text: `${inactiveCount} bill${inactiveCount !== 1 ? "s" : ""} not due this month (annual or one-time). ` });
        const manageNote = noteEl.createEl("a", { text: "View all →", cls: "ledgr-bearing-guidance-link" });
        manageNote.onclick = () => new BillsModal(this.app, this.plugin).open();
      }
    } catch { /* no bills */ }

    // Footer totals + Manage link
    const footer = section.createDiv("ledgr-scheduled-footer");
    const fmt = (n: number) => formatCurrency(n, this.viewCurrency);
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
    manageLink.onclick = () => new BillsModal(this.app, this.plugin).open();
  }

  renderCashFlowHealth(parent: HTMLElement, summary: ReturnType<typeof summarize>) {
    if (summary.totalIncome === 0 && summary.totalExpenses === 0) return;

    const fmt = (n: number) => formatCurrency(Math.abs(n), this.viewCurrency);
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
    } else {
      // Inline input — no window.prompt() (breaks mobile, wrong aesthetic)
      const setBtn = commitRow.createEl("a", { text: "Set OCF target →", cls: "ledgr-bearing-guidance-link" });
      setBtn.onclick = () => {
        commitRow.empty();
        const input = commitRow.createEl("input", { attr: { type: "number", placeholder: `Target (${this.viewCurrency})`, class: "ledgr-inline-input ledgr-cf-commitment-input" } }) as HTMLInputElement;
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
        input.onkeydown = (e) => { if (e.key === "Enter") void save(); };
        cancel.onclick = () => void this.render();
        window.setTimeout(() => input.focus(), 30);
      };
    }

    // Four stream numbers
    const streams = section.createDiv("ledgr-cf-streams");

    const addStream = (label: string, value: number, cls: string, note?: string) => {
      const row = streams.createDiv("ledgr-cf-stream-row");
      row.createSpan({ text: label, cls: "ledgr-cf-stream-label" });
      const right = row.createDiv("ledgr-cf-stream-right");
      const sign = value >= 0 ? "+" : "";
      right.createSpan({ text: `${sign}${fmt(value)}`, cls: `ledgr-cf-stream-value ${cls}` });
      if (note) right.createSpan({ text: note, cls: "ledgr-meta" });
    };

    addStream("Operating", summary.netOCF, summary.netOCF >= 0 ? "ledgr-positive" : "ledgr-negative");
    addStream("Investing", summary.netICF, "ledgr-text-secondary", "capital deployed");
    addStream("Financing", summary.netFinancingCF, "ledgr-text-secondary", "debt service");

    const divider = streams.createDiv("ledgr-cf-stream-divider");
    addStream("Net Cash Flow (Period)", summary.freeCashFlow, summary.freeCashFlow >= 0 ? "ledgr-positive" : "ledgr-negative");
  }

  renderCountdownBanner(parent: HTMLElement, budgetConfig: BudgetConfig, summary: ReturnType<typeof summarize>) {
    if (!this.isLiveMonth) return;
    if (Object.keys(budgetConfig.limits).length === 0) return;

    const totalBudget = Object.entries(budgetConfig.limits).reduce((sum, [, val]) => {
      return sum + (convertToBase(val, budgetConfig.currency, this.viewCurrency, this.plugin.settings.exchangeRates) ?? 0);
    }, 0);
    if (totalBudget === 0) return;

    // Ledgr FX: count only spending in categories that HAVE a budget — otherwise
    // logging rent (no budget) would eat into the food budget countdown.
    const budgetedSpent = Object.keys(budgetConfig.limits)
      .reduce((sum, cat) => sum + (summary.byCategory[cat] ?? 0), 0);
    const remaining = totalBudget - budgetedSpent;

    // Payday-aligned period: when payDay > 1, period runs from payDay to (next payDay - 1)
    const payDay = this.plugin.settings.payDay ?? 1;
    const now = window.moment();
    let periodEnd: moment.Moment;
    let periodLabel: string;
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
    } else {
      periodEnd = window.moment().endOf("month");
      periodLabel = "days left in " + window.moment(this.currentMonth).format("MMMM");
    }

    const daysLeft = Math.max(0, periodEnd.diff(now, "days") + 1);
    const dailyAllowance = daysLeft > 0 ? remaining / daysLeft : 0;
    const pctLeft = remaining / totalBudget;
    const fmt = (n: number) => formatCurrency(Math.abs(n), this.viewCurrency);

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
    } else {
      banner.createSpan({ text: fmt(remaining), cls: "ledgr-countdown-budget" });
      banner.createSpan({ text: " remaining", cls: "ledgr-countdown-suffix" });
      if (daysLeft > 1) {
        banner.createSpan({ text: "·", cls: "ledgr-countdown-sep" });
        banner.createSpan({ text: `${fmt(dailyAllowance)} / day`, cls: "ledgr-countdown-budget" });
      }
    }
    // Disclosure: countdown covers operating spend only
    banner.createSpan({ text: " · budgeted categories only", cls: "ledgr-countdown-suffix ledgr-meta" });
  }

  async renderRecurringByCategory(parent: HTMLElement) {
    const s = this.plugin.settings;
    const cur = this.viewCurrency;
    const fmt = (n: number) => formatCurrency(n, cur);
    let bills: RecurringBill[] = [];
    try { bills = (await loadBills(this.app, s)).bills; } catch { return; }
    const active = bills.filter((b) => !b.closedAt && (b.frequency ?? "monthly") !== "once" && b.amountType !== "variable" && b.amount > 0);
    if (active.length === 0) return;

    // Monthly equivalent: annual bills spread over 12 months
    const monthly = (b: RecurringBill) => {
      const v = convertToBase(b.amount, b.currency, cur, s.exchangeRates) ?? 0;
      return (b.frequency ?? "monthly") === "annual" ? v / 12 : v;
    };
    const groups = new Map<string, RecurringBill[]>();
    active.forEach((b) => {
      if (!groups.has(b.category)) groups.set(b.category, []);
      groups.get(b.category)!.push(b);
    });
    const rows = Array.from(groups.entries())
      .map(([cat, list]) => ({ cat, list: list.sort((x, y) => monthly(y) - monthly(x)), total: list.reduce((a, b) => a + monthly(b), 0) }))
      .sort((a, b) => b.total - a.total);
    const grand = rows.reduce((a, r) => a + r.total, 0);

    const card = parent.createDiv("ledgr-card ledgr-list-card ledgr-recurring-card");
    const head = card.createDiv("ledgr-card-head");
    head.createEl("h3", { text: "Recurring costs", cls: "ledgr-card-title" });
    const REIMBURSED = "bitB Spins";
    const reimbursed = rows.find((r) => r.cat === REIMBURSED)?.total ?? 0;
    const totals = head.createSpan({ cls: "ledgr-recurring-total" });
    totals.createSpan({ text: `${fmt(grand)}/mo` });
    if (reimbursed > 0) {
      totals.createSpan({ text: " · " });
      totals.createSpan({ text: `${fmt(grand - reimbursed)}/mo net after bitB`, cls: "ledgr-recurring-net" });
    }
    totals.createSpan({ text: ` · ${fmt(grand * 12)}/yr` });

    rows.forEach(({ cat, list, total }) => {
      const group = card.createDiv("ledgr-recurring-group");
      const row = group.createDiv("ledgr-recurring-row");
      const chev = row.createSpan({ text: "›", cls: "ledgr-recurring-chev" });
      const main = row.createDiv("ledgr-recurring-main");
      main.createSpan({ text: cat, cls: "ledgr-recurring-cat" });
      main.createSpan({
        text: cat === REIMBURSED ? `${list.length} · added to your salary` : `${list.length} item${list.length === 1 ? "" : "s"}`,
        cls: "ledgr-recurring-count",
      });
      const bar = row.createDiv("ledgr-recurring-bar");
      bar.createDiv({ cls: `ledgr-recurring-fill${cat === REIMBURSED ? " is-reimbursed" : ""}` }).style.width = `${grand ? (total / grand) * 100 : 0}%`;
      row.createSpan({ text: `${fmt(total)}/mo`, cls: "ledgr-recurring-amt" });

      const items = group.createDiv("ledgr-recurring-items ledgr-hidden");
      list.forEach((b) => {
        const it = items.createDiv("ledgr-recurring-item");
        it.createSpan({ text: b.name, cls: "ledgr-recurring-item-name" });
        it.createSpan({ text: b.subcategory, cls: "ledgr-recurring-item-sub" });
        const orig = formatCurrency(b.amount, b.currency) + ((b.frequency ?? "monthly") === "annual" ? "/yr" : "");
        it.createSpan({ text: b.currency !== cur ? `${orig} · ${fmt(monthly(b))}` : orig, cls: "ledgr-recurring-item-amt" });
      });
      row.onclick = () => {
        const open = items.hasClass("ledgr-hidden");
        items.toggleClass("ledgr-hidden", !open);
        chev.toggleClass("is-open", open);
      };
    });
  }

  async renderSubscriptionsCard(parent: HTMLElement) {
    try {
      const { loadBills } = await import("../data/bills");
      const store = await loadBills(this.app, this.plugin.settings);
      const activeSubs = store.bills.filter((b) =>
        !b.closedAt && (b.frequency ?? "monthly") === "monthly" && b.category === "Subscriptions"
      );
      if (activeSubs.length === 0) return;
      // Fixed/estimated subs contribute to the monthly total; variable ones are listed but not summed
      const fixedSubs = activeSubs.filter((b) => b.amountType !== "variable" && b.amount > 0);
      const variableSubs = activeSubs.filter((b) => b.amountType === "variable" || b.amount === 0);
      // Convert each subscription into the view currency before summing
      const total = fixedSubs.reduce((s, b) => s + (convertToBase(b.amount, b.currency, this.viewCurrency, this.plugin.settings.exchangeRates) ?? 0), 0);
      const fmt = (n: number) => formatCurrency(n, this.viewCurrency);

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
    } catch { /* bills not configured */ }
  }

  renderTargetIncomePrompt(parent: HTMLElement) {
    // Inline set target income — no modal, matches OCF commitment pattern
    const prompt = parent.createDiv("ledgr-gauge-target-prompt");
    const link = prompt.createEl("a", { text: "Set income target", cls: "ledgr-meta ledgr-gauge-target-link" });
    const form = prompt.createDiv("ledgr-gauge-target-form ledgr-hidden");

    link.onclick = () => {
      link.addClass("ledgr-hidden");
      form.removeClass("ledgr-hidden");
      inp.focus();
    };

    const inp = form.createEl("input", { attr: { type: "number", placeholder: "Monthly income", class: "ledgr-inline-input ledgr-gauge-target-input", inputmode: "decimal" } }) as HTMLInputElement;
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
    inp.onkeydown = (e) => { if (e.key === "Enter") void doSet(); };
    cancelLink.onclick = () => { form.addClass("ledgr-hidden"); link.removeClass("ledgr-hidden"); };
  }

  /**
   * Net worth now + projected at the end of this month.
   * Projection: current net worth + change in liquid balance (bank, e-wallet,
   * cash) until month end, from the same engine as the Projection view.
   */
  async renderNetWorthStrip(parent: HTMLElement) {
    const s = this.plugin.settings;
    const cur = this.viewCurrency;
    const fmt = (n: number) => formatCurrency(n, cur);
    const toCur = (amt: number, c: string) => convertToBase(amt, c || s.baseCurrency, cur, s.exchangeRates) ?? 0;

    try {
      const nw = await loadNetWorth(this.app, s);
      if (nw.accounts.length === 0 && nw.brokerages.length === 0) return;

      const assets = nw.accounts.filter((a) => !a.isLiability).reduce((t, a) => t + toCur(a.balance, a.currency), 0)
        + nw.brokerages.reduce((t, b) => t + toCur(b.value, b.currency), 0);
      const liabilities = nw.accounts.filter((a) => a.isLiability).reduce((t, a) => t + toCur(a.balance, a.currency), 0);
      const netWorth = assets - liabilities;

      // Liquid balance change until the last day of this month
      const today = window.moment().format("YYYY-MM-DD");
      const month = today.slice(0, 7);
      const daysLeft = Math.max(1, window.moment(today).endOf("month").diff(window.moment(today), "days"));
      let eom: number | null = null;
      try {
        const { result } = await computeProjection(this.app, s, daysLeft, s.projectionIncludeBudgets);
        const liquidNow = nw.accounts
          .filter((a) => !a.isLiability && ["bank", "ewallet", "cash"].includes(a.type))
          .reduce((t, a) => t + (convertToBase(a.balance, a.currency, s.baseCurrency, s.exchangeRates) ?? 0), 0);
        const endLiquid = result.months.find((m) => m.month === month)?.endBalance ?? result.endBalance;
        eom = netWorth + toCur(endLiquid - liquidNow, s.baseCurrency);
      } catch (e) {
        console.error("Ledgr: end-of-month projection failed", e);
      }

      const row = parent.createDiv("ledgr-stat-row ledgr-nw-strip");

      const nowTile = row.createDiv("ledgr-stat ledgr-stat-link");
      nowTile.createDiv({ text: "Net worth", cls: "ledgr-stat-label" });
      nowTile.createDiv({ text: fmt(netWorth), cls: `ledgr-stat-value${netWorth < 0 ? " is-neg" : ""}` });
      const asOf = nw.updatedAt ? `balances from ${window.moment(nw.updatedAt).format("MMM D")}` : "current balances";
      nowTile.createDiv({ text: asOf, cls: "ledgr-stat-sub" });
      nowTile.onclick = () => void this.plugin.openView("ledgr-networth");

      const eomTile = row.createDiv("ledgr-stat ledgr-stat-link");
      eomTile.createDiv({ text: `End of ${window.moment(month + "-01").format("MMMM")}`, cls: "ledgr-stat-label" });
      if (eom === null) {
        eomTile.createDiv({ text: "—", cls: "ledgr-stat-value" });
        eomTile.createDiv({ text: "projection unavailable", cls: "ledgr-stat-sub" });
      } else {
        eomTile.createDiv({ text: fmt(eom), cls: `ledgr-stat-value${eom < 0 ? " is-neg" : ""}` });
        const delta = eom - netWorth;
        const sub = eomTile.createDiv({ cls: "ledgr-stat-sub" });
        sub.createSpan({ text: `${delta >= 0 ? "+" : "−"}${fmt(Math.abs(delta))}`, cls: delta >= 0 ? "is-pos" : "is-neg" });
        sub.createSpan({ text: " vs now" });
      }
      eomTile.onclick = () => void this.plugin.openView("ledgr-projection");
    } catch (e) {
      console.error("Ledgr: net worth strip failed", e);
    }
  }

  async renderMonthPlan(parent: HTMLElement, transactions: Transaction[], budgetConfig: BudgetConfig) {
    const s = this.plugin.settings;
    const rates = s.exchangeRates;
    const cur = this.viewCurrency;
    const month = this.currentMonth;
    const today = window.moment().format("YYYY-MM-DD");
    const fmt = (n: number) => formatCurrency(n, cur);
    const conv = (amt: number, c: string) => convertToBase(amt, c || s.baseCurrency, cur, rates) ?? 0;

    const { bills } = await loadBills(this.app, s);
    const monthBills = bills.filter((b) => !b.closedAt && b.amountType !== "variable" && b.amount > 0
      && billDayInMonth(b, month) !== null
      && ((b.frequency ?? "monthly") !== "once" || b.payments.length === 0 || b.payments.some((p) => p.date.startsWith(month))));
    const billNames = new Set(monthBills.map((b) => b.name));
    const isBillTx = (t: Transaction) => t.type === "expense" && billNames.has(t.note);

    // ── Income ──
    const received = transactions.filter((t) => t.type === "income" && t.date <= today).reduce((a, t) => a + conv(t.amount, t.currency), 0);
    const plannedIncome = transactions.filter((t) => t.type === "income" && t.date > today).reduce((a, t) => a + conv(t.amount, t.currency), 0);
    const expected = (s.expectedIncome ?? []).reduce((a, i) => a + conv(i.amount, i.currency), 0);
    const income = (received > 0 ? received : expected) + plannedIncome;

    // ── Bills ──
    let billsTotal = 0, billsPaid = 0, billsDue = 0;
    monthBills.forEach((b) => {
      const amt = conv(b.amount, b.currency);
      billsTotal += amt;
      const pays = b.payments.filter((p) => p.date.startsWith(month));
      if (pays.length > 0) billsPaid += pays.reduce((a, p) => a + conv(p.amount, p.currency || b.currency), 0);
      else billsDue += amt;
    });

    // ── Planned one-offs (future-dated expenses this month) ──
    const plannedTx = transactions.filter((t) => t.type === "expense" && t.date > today);
    const plannedTotal = plannedTx.reduce((a, t) => a + conv(t.amount, t.currency), 0);

    // ── Budgets & other spending (actual, up to today, excluding bill payments) ──
    const actual = transactions.filter((t) => t.type === "expense" && t.date <= today && !isBillTx(t));
    const billsByCat: Record<string, number> = {};
    monthBills.forEach((b) => { billsByCat[b.category] = (billsByCat[b.category] ?? 0) + conv(b.amount, b.currency); });
    let budgetLimit = 0, budgetSpent = 0, budgetPart = 0;
    const budgetCats = new Set(Object.keys(budgetConfig.limits ?? {}));
    Object.entries(budgetConfig.limits ?? {}).forEach(([cat, lim]) => {
      const limit = Math.max(0, conv(lim, budgetConfig.currency || s.baseCurrency) - (billsByCat[cat] ?? 0));
      const spent = actual.filter((t) => t.category === cat).reduce((a, t) => a + conv(t.amount, t.currency), 0);
      budgetLimit += limit; budgetSpent += spent; budgetPart += Math.max(limit, spent);
    });
    const otherSpent = actual.filter((t) => !budgetCats.has(t.category)).reduce((a, t) => a + conv(t.amount, t.currency), 0);

    const expensesTotal = billsTotal + plannedTotal + budgetPart + otherSpent;
    const paidSoFar = billsPaid + budgetSpent + otherSpent;
    const toGo = Math.max(0, expensesTotal - paidSoFar);
    const left = income - expensesTotal;
    if (income === 0 && expensesTotal === 0) return;

    // ── Render ──
    const card = parent.createDiv("ledgr-card ledgr-month-plan");
    const head = card.createDiv("ledgr-card-head");
    head.createEl("h3", { text: month === today.slice(0, 7) ? "This month" : window.moment(month + "-01").format("MMMM"), cls: "ledgr-card-title" });
    const link = head.createEl("a", { text: "Projection →", cls: "ledgr-link-btn" });
    link.onclick = () => void this.plugin.openView("ledgr-projection");

    const grid = card.createDiv("ledgr-plan-grid ledgr-plan-grid-3");
    const cell = (label: string, value: string, cls: string, sub?: string) => {
      const c = grid.createDiv("ledgr-plan-cell");
      c.createDiv({ text: label, cls: "ledgr-stat-label" });
      c.createDiv({ text: value, cls: `ledgr-plan-value ${cls}` });
      if (sub) c.createDiv({ text: sub, cls: "ledgr-stat-sub" });
      return c;
    };
    const incomeSub = received > 0
      ? (expected > 0 && Math.abs(received - expected) / expected > 0.02 ? `received · ${fmt(expected)} expected` : "received")
      : expected > 0 ? "expected" : "set expected income in Projection";
    cell("Income", fmt(income), "", incomeSub);

    // Expenses: red total + paid/due mini bar
    const exp = cell("Expenses", fmt(expensesTotal), "is-neg");
    const mini = exp.createDiv("ledgr-plan-mini");
    const miniBar = mini.createDiv("ledgr-plan-mini-bar");
    if (expensesTotal > 0) {
      miniBar.createDiv({ cls: "ledgr-plan-seg is-paid" }).style.width = `${(paidSoFar / expensesTotal) * 100}%`;
      miniBar.createDiv({ cls: "ledgr-plan-seg is-due" }).style.width = `${(toGo / expensesTotal) * 100}%`;
    }
    const miniLab = mini.createDiv("ledgr-plan-mini-labels");
    const ml = (v: number, label: string, cls: string) => {
      const sp = miniLab.createSpan(`ledgr-plan-mini-label ${cls}`);
      sp.createSpan({ text: fmt(v), cls: "ledgr-plan-mini-val" });
      sp.createSpan({ text: ` ${label}` });
    };
    ml(paidSoFar, "paid", "is-paid");
    ml(toGo, "due", "is-due");

    cell("Balance", `${left < 0 ? "−" : ""}${fmt(Math.abs(left))}`, left >= 0 ? "is-pos" : "is-neg", "at end of month");

    // Big bar: paid (dark red) | due (light red) | balance (green) — relative to income
    const scale = Math.max(income, expensesTotal) || 1;
    const bar = card.createDiv("ledgr-plan-bar");
    const seg = (v: number, cls: string) => {
      const w = Math.max(0, Math.min(100, (v / scale) * 100));
      if (w > 0) bar.createDiv({ cls: `ledgr-plan-seg ${cls}` }).style.width = `${w}%`;
    };
    seg(paidSoFar, "is-paid"); seg(toGo, "is-due"); seg(Math.max(0, left), "is-left");

    // Breakdown: one compact line each — name · bar · detail · amount
    const list = card.createDiv("ledgr-plan-list");
    const row = (label: string, detail: string, amount: number, progress?: number) => {
      const r = list.createDiv("ledgr-plan-row");
      r.createDiv({ text: label, cls: "ledgr-plan-row-label" });
      if (progress !== undefined) {
        const pb = r.createDiv("ledgr-plan-row-bar");
        pb.createDiv({ cls: `ledgr-plan-row-fill${progress > 1 ? " is-over" : ""}` }).style.width = `${Math.min(100, progress * 100)}%`;
      } else r.createDiv("ledgr-plan-row-bar is-empty");
      r.createDiv({ text: detail, cls: "ledgr-plan-row-detail" });
      r.createDiv({ text: fmt(amount), cls: "ledgr-plan-row-amt" });
    };
    if (billsTotal > 0) {
      row("Bills", billsDue > 0 ? `${fmt(billsPaid)} paid · ${fmt(billsDue)} due` : "all paid", billsTotal, billsTotal ? billsPaid / billsTotal : 0);
    }
    if (plannedTotal > 0) {
      const names = plannedTx.map((t) => `${t.note && t.note !== "-" ? t.note : t.subcategory} (${window.moment(t.date).format("MMM D")})`);
      row("Planned", names.slice(0, 2).join(", ") + (names.length > 2 ? ` +${names.length - 2}` : ""), plannedTotal);
    }
    if (budgetLimit > 0) {
      let detail = `${fmt(budgetSpent)} of ${fmt(budgetLimit)}`;
      if (month === today.slice(0, 7)) {
        const daysLeft = window.moment(today).daysInMonth() - window.moment(today).date() + 1;
        const remaining = budgetLimit - budgetSpent;
        detail += remaining >= 0 ? ` · ${fmt(remaining / daysLeft)}/day` : ` · ${fmt(-remaining)} over`;
      }
      row("Budgets", detail, Math.max(budgetLimit, budgetSpent), budgetSpent / budgetLimit);
      if (month === today.slice(0, 7)) {
        const detailEl = list.lastElementChild?.querySelector(".ledgr-plan-row-detail");
        const setLink = detailEl?.createEl("a", { text: "Set remaining", cls: "ledgr-link-btn ledgr-set-remaining" });
        if (setLink) setLink.onclick = () => new BudgetRemainingModal(this.app, this.plugin, () => { void this.render(); }).open();
      }
    }
    if (otherSpent > 0) {
      row("Other", "not budgeted", otherSpent);
    }
  }

  renderOpexCapex(parent: HTMLElement, summary: ReturnType<typeof summarize>, budgetConfig: BudgetConfig) {
    const section = parent.createDiv("ledgr-section");
    const spendHdr = section.createDiv("ledgr-section-header");
    spendHdr.createEl("h3", { text: "Spending by Category" });

    // OCF-only toggle — persisted in session state on the view instance
    const hasNonOCF = summary.totalExpenses > summary.ocfExpenses;
    let ocfOnly = this.plugin.settings.spendingOCFOnly ?? false;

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
    const fmt = (n: number) => formatCurrency(n, this.viewCurrency);

    if (sorted.length === 0) {
      section.createEl("p", { text: "No expenses this month.", cls: "ledgr-empty-state" });
      return;
    }

    // Donut chart
    const chartWrap = section.createDiv("ledgr-chart-wrap");
    const segments = buildSpendingSegments(activeByCategory, fmt);
    renderDonutChart(chartWrap, segments, "expenses", fmt(activeTotalExpenses));

    const breakdown = section.createDiv("ledgr-breakdown");
    let openDrillPanel: HTMLElement | null = null;
    let openDrillCat: string | null = null;

    sorted.forEach(([cat, amt], idx) => {
      const rawBudget = budgetConfig.limits[cat];
      const budget = rawBudget
        ? (convertToBase(rawBudget, budgetConfig.currency, this.viewCurrency, this.plugin.settings.exchangeRates) ?? 0)
        : undefined;
      const overBudget = budget !== undefined && amt > budget;
      const pct = budget ? Math.min((amt / budget) * 100, 100) : (amt / (sorted[0][1] || 1)) * 100;
      void activeTotalExpenses; // suppress unused warning — used in donut above
      const catType = getCategoryType(cat);
      const catColor = categoryColor(cat, idx);

      const row = breakdown.createDiv("ledgr-breakdown-row ledgr-breakdown-row--tappable");
      row.setCssStyles({ cursor: "pointer" });
      const nameWrap = row.createDiv("ledgr-cat-name-wrap");
      // Color dot matching donut
      const dot = nameWrap.createSpan({ cls: "ledgr-cat-dot" });
      dot.setCssStyles({ backgroundColor: catColor }); // dynamic color — setCssStyles required
      nameWrap.createSpan({ text: cat, cls: "ledgr-cat-name" });
      if (catType === "fixed") {
        nameWrap.createSpan({ text: "fixed", cls: "ledgr-cat-type-tag ledgr-cat-type-fixed" });
      } else if (catType === "variable") {
        nameWrap.createSpan({ text: "variable", cls: "ledgr-cat-type-tag ledgr-cat-type-variable" });
      }
      const barWrap = row.createDiv("ledgr-bar-wrap");
      const bar = barWrap.createDiv(`ledgr-bar${overBudget ? " ledgr-bar-over" : ""}`);
      if (!overBudget) bar.setCssStyles({ backgroundColor: catColor });
      bar.setCssStyles({ width: "0%" });
      window.requestAnimationFrame(() => { bar.setCssStyles({ width: `${Math.round(pct)}%` }); });
      const amtText = budget ? `${fmt(amt)} / ${fmt(budget)}` : fmt(amt);
      row.createSpan({ text: amtText, cls: `ledgr-cat-amt${overBudget ? " ledgr-negative" : ""}` });

      // Drill-down panel — inline, inserted after the row on tap
      row.onclick = () => {
        // Collapse if already open
        if (openDrillCat === cat) {
          openDrillPanel?.remove();
          openDrillPanel = null;
          openDrillCat = null;
          row.removeClass("ledgr-breakdown-row--open");
          return;
        }
        // Close previous
        openDrillPanel?.remove();
        breakdown.querySelectorAll(".ledgr-breakdown-row--open").forEach((r) => r.removeClass("ledgr-breakdown-row--open"));

        // Build panel
        const panel = breakdown.createDiv("ledgr-drill-panel");
        row.addClass("ledgr-breakdown-row--open");
        row.after(panel);
        openDrillPanel = panel;
        openDrillCat = cat;

        const catTxs = (ocfOnly ? summary.ocfByCategory : summary.byCategory)
          ? (summary.transactions as import("../data/transactions").Transaction[])
              .filter((t) => t.type === "expense" && t.category === cat &&
                (!ocfOnly || (t.stream ?? "ocf") === "ocf"))
              .sort((a, b) => b.date.localeCompare(a.date))
          : [];

        if (catTxs.length === 0) {
          panel.createEl("p", { text: "No transactions this month.", cls: "ledgr-empty-state" });
        } else {
          const table = panel.createEl("table", { cls: "ledgr-drill-table" });
          const tbody = table.createEl("tbody");
          catTxs.forEach((t) => {
            const tr = tbody.createEl("tr");
            tr.createEl("td", { text: t.date.slice(5), cls: "ledgr-drill-date ledgr-meta" });
            tr.createEl("td", { text: t.subcategory, cls: "ledgr-drill-sub" });
            tr.createEl("td", { text: t.note || "—", cls: "ledgr-drill-note ledgr-meta" });
            tr.createEl("td", { text: formatCurrency(t.amount, t.currency), cls: "ledgr-drill-amt ledgr-expense" });
          });
          const totalAmt = catTxs.reduce((s, t) => s + (convertToBase(t.amount, t.currency, this.viewCurrency, this.plugin.settings.exchangeRates) ?? 0), 0);
          const footer = panel.createDiv("ledgr-drill-footer");
          footer.createSpan({ text: `${catTxs.length} transaction${catTxs.length !== 1 ? "s" : ""} · ${fmt(totalAmt)}`, cls: "ledgr-meta" });
        }
      };
    });
  }

  async renderTrendSection(parent: HTMLElement) {
    // Build last 6 months of expense + income data
    const months: string[] = [];
    const labels: string[] = [];
    for (let i = 5; i >= 0; i--) {
      const m = window.moment(this.currentMonth).subtract(i, "month");
      months.push(m.format("YYYY-MM"));
      labels.push(m.format("MMM"));
    }

    // Parallel reads — all 6 months at once
    const allTxs = await Promise.all(
      months.map((m) => readMonthTransactions(this.app, this.plugin.settings, m))
    );
    const summaries = allTxs.map((txs) => summarize(txs, this.viewCurrency, this.plugin.settings.exchangeRates));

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
    renderTrendLine(trendWrap, [
      { label: "Expenses", values: expenseValues, color: "var(--ledgr-red)" },
      { label: "Income", values: incomeValues, color: "var(--ledgr-green)", dashed: true },
    ], trimmedLabels);
  }

  handleDelete(btn: HTMLButtonElement, row: HTMLElement, month: string, lineIndex: number) {
    if (this.pendingDelete) {
      window.clearTimeout(this.pendingDelete.timer);
      this.pendingDelete = null;
      this.contentEl.querySelectorAll(".ledgr-tx-list .pending-delete").forEach((r) => {
        r.classList.remove("pending-delete");
        const b = r.querySelector<HTMLButtonElement>(".ledgr-del-btn");
        if (b) { b.textContent = "✕"; b.classList.remove("ledgr-del-confirm"); }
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
      if (this.pendingDelete) { window.clearTimeout(this.pendingDelete.timer); this.pendingDelete = null; }
      void this.deleteTransaction(month, lineIndex);
    };
  }

  async deleteTransaction(month: string, lineIndex: number) {
    const filePath = normalizePath(`${this.plugin.settings.financeFolder}/transactions/${month}.md`);
    const file = this.app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof TFile)) return;

    const content = await this.app.vault.read(file);
    const lines = content.split("\n");
    const dataLineIndices: number[] = [];
    lines.forEach((l, i) => { if (l.startsWith("| 20")) dataLineIndices.push(i); });
    const targetIdx = dataLineIndices[lineIndex];
    if (targetIdx === undefined) return;

    // Remove the table row and its following Dataview %% line if present
    const deleteCount = lines[targetIdx + 1]?.startsWith("%%") ? 2 : 1;
    lines.splice(targetIdx, deleteCount);
    await this.app.vault.modify(file, lines.join("\n"));
    new Notice("Transaction deleted");
    this.app.workspace.trigger("ledgr:transaction-saved");
  }

  renderObligationsFirstRun(parent: HTMLElement) {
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
    addBtn.onclick = () => new QuickCaptureModal(this.app, this.plugin.settings, this.currentMonth).open();

    // Render Scheduled section even with no transactions
    void this.renderScheduledThisMonth(parent);
  }

  renderFirstRun(parent: HTMLElement) {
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
    cta.onclick = () => new QuickCaptureModal(this.app, this.plugin.settings, this.currentMonth).open();

    {
      const nwCta = state.createEl("button", { text: "Set up Net Worth", cls: "ledgr-budget-btn ledgr-first-run-remit" });
      nwCta.onclick = () => void this.plugin.openView("ledgr-networth");
    }

    if (!this.plugin.settings.exchangeRates.updatedAt) {
      const hint = state.createEl("p", { cls: "ledgr-first-run-hint" });
      hint.createEl("a", { text: "Set up exchange rates →" }).onclick = () =>
        new ConfigModal(this.app, this.plugin).open();
    }
  }

  trend(current: number, prev: number, invertGood = false): { pct: number; good: boolean } | null {
    if (prev === 0) return null;
    const pct = Math.round(((current - prev) / Math.abs(prev)) * 100);
    const up = pct > 0;
    const good = invertGood ? !up : up;
    return { pct, good };
  }

  createCard(parent: HTMLElement, label: string, value: string, cls: string,
    trendData?: { pct: number; good: boolean } | null,
    subtitle?: string) {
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
    if (this.pendingDelete) window.clearTimeout(this.pendingDelete.timer);
    this.containerEl.removeClass("ledgr-view-active");
    this.contentEl.empty();
  }
}
