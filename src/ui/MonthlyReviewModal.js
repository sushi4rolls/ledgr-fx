"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MonthlyReviewModal = void 0;
const obsidian_1 = require("obsidian");
const reader_1 = require("../data/reader");
const budgets_1 = require("../data/budgets");
const goals_1 = require("../data/goals");
const networth_1 = require("../data/networth");
const currencies_1 = require("../constants/currencies");
class MonthlyReviewModal extends obsidian_1.Modal {
    constructor(app, plugin) {
        super(app);
        this.overwriteWarning = false;
        this.plugin = plugin;
        this.selectedMonth = window.moment().subtract(1, "month").format("YYYY-MM");
        this.outputFolder = `${plugin.settings.financeFolder}/reviews`;
    }
    onOpen() { this.render(); }
    render() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass("ledgr-config-modal");
        contentEl.createEl("h2", { text: "Generate Monthly Review" });
        // Month selector
        const monthRow = contentEl.createDiv("ledgr-month-row ledgr-row-spaced");
        const prevBtn = monthRow.createEl("button", { text: "←" });
        prevBtn.onclick = () => {
            this.selectedMonth = window.moment(this.selectedMonth).subtract(1, "month").format("YYYY-MM");
            this.overwriteWarning = false;
            this.render();
        };
        monthRow.createSpan({
            text: window.moment(this.selectedMonth).format("MMMM YYYY"),
            cls: "ledgr-month-label",
        });
        const nextBtn = monthRow.createEl("button", { text: "→" });
        nextBtn.onclick = () => {
            this.selectedMonth = window.moment(this.selectedMonth).add(1, "month").format("YYYY-MM");
            this.overwriteWarning = false;
            this.render();
        };
        new obsidian_1.Setting(contentEl)
            .setName("Output folder")
            .addText((t) => t.setValue(this.outputFolder).onChange((v) => (this.outputFolder = v)));
        if (this.overwriteWarning) {
            const warn = contentEl.createDiv("ledgr-rate-banner");
            warn.createSpan({ text: `${this.selectedMonth}-review.md already exists. ` });
            const overwriteBtn = warn.createEl("a", { text: "Overwrite →" });
            overwriteBtn.onclick = async () => { await this.generate(true); };
        }
        contentEl.createEl("p", { cls: "ledgr-error ledgr-error-review ledgr-hidden", text: "" });
        new obsidian_1.Setting(contentEl).addButton((btn) => btn.setButtonText("Generate").setCta().onClick(() => { void this.generate(false); }));
    }
    async generate(force) {
        var _a, _b;
        const base = this.plugin.settings.baseCurrency;
        const rates = this.plugin.settings.exchangeRates;
        const fmt = (n) => (0, currencies_1.formatCurrency)(n, base);
        const fmtParens = (n) => n < 0 ? `(${(0, currencies_1.formatCurrency)(Math.abs(n), base)})` : fmt(n);
        const filePath = (0, obsidian_1.normalizePath)(`${this.outputFolder}/${this.selectedMonth}-review.md`);
        // Check overwrite
        if (!force && this.app.vault.getAbstractFileByPath(filePath)) {
            this.overwriteWarning = true;
            this.render();
            return;
        }
        // Ensure folder
        if (!this.app.vault.getAbstractFileByPath((0, obsidian_1.normalizePath)(this.outputFolder))) {
            await this.app.vault.adapter.mkdir((0, obsidian_1.normalizePath)(this.outputFolder));
        }
        const prevMonth = window.moment(this.selectedMonth).subtract(1, "month").format("YYYY-MM");
        const [transactions, prevTxs, budgets, goalsStore, netWorth] = await Promise.all([
            (0, reader_1.readMonthTransactions)(this.app, this.plugin.settings, this.selectedMonth),
            (0, reader_1.readMonthTransactions)(this.app, this.plugin.settings, prevMonth),
            (0, budgets_1.loadBudgets)(this.app, this.plugin.settings),
            (0, goals_1.loadGoals)(this.app, this.plugin.settings),
            (0, networth_1.loadNetWorth)(this.app, this.plugin.settings),
        ]);
        const summary = (0, reader_1.summarize)(transactions, base, rates);
        const prevSummary = (0, reader_1.summarize)(prevTxs, base, rates);
        const monthLabel = window.moment(this.selectedMonth).format("MMMM YYYY");
        const today = window.moment().format("YYYY-MM-DD");
        const lines = [
            `---`,
            `month: ${this.selectedMonth}`,
            `generated: ${today}`,
            `tags: [finance, review, monthly]`,
            `---`,
            ``,
            `# ${monthLabel} — Monthly Review`,
            ``,
            `> A private record.`,
            ``,
            `---`,
            ``,
            `## Overview`,
            ``,
            `| | Amount |`,
            `|---|---:|`,
            `| **Income** | ${fmt(summary.totalIncome)} |`,
            `| **Expenses** | ${fmtParens(-summary.totalExpenses)} |`,
            `| **Net Operating Result** | **${fmt(summary.netOCF)}** |`,
            `| Cash Flow (net change) | ${fmt(summary.freeCashFlow)} |`,
            summary.savingsRateBasis !== "na"
                ? `| Savings Rate (${summary.savingsRateIsOCFBasis ? "operating income" : "all income"}) | **${summary.savingsRate}%** |`
                : `| Savings Rate | N/A — no operating income |`,
            ``,
            `---`,
            ``,
            `## Spending by Category`,
            ``,
        ];
        if (Object.keys(summary.byCategory).length === 0) {
            lines.push(`> [!note] No expense transactions were logged for this month.`);
        }
        else {
            lines.push(`| Category | Spent | Budget | Status |`);
            lines.push(`|---|---:|---:|---|`);
            Object.entries(summary.byCategory).sort((a, b) => b[1] - a[1]).forEach(([cat, amt]) => {
                const budget = budgets.limits[cat]
                    ? (0, reader_1.convertToBase)(budgets.limits[cat], budgets.currency, base, rates)
                    : null;
                const status = budget ? (amt > budget ? "**over**" : "on track") : "—";
                lines.push(`| ${cat} | ${fmt(amt)} | ${budget ? fmt(budget) : "—"} | ${status} |`);
            });
        }
        lines.push(``, `---`, ``);
        // Notable transactions (top 5)
        const notable = [...transactions].filter((t) => t.type === "expense")
            .sort((a, b) => b.amount - a.amount).slice(0, 5);
        lines.push(`## Notable Transactions`, ``);
        if (notable.length === 0) {
            lines.push(`*No expense transactions logged.*`);
        }
        else {
            notable.forEach((t) => {
                lines.push(`- ${t.date} · ${t.category} · ${t.subcategory} — ${t.currency} ${t.amount.toLocaleString()}${t.note ? ` *(${t.note})*` : ""}`);
            });
        }
        lines.push(``, `---`, ``);
        // Observations (blank for user)
        lines.push(`## Notes`, ``, `- `, ``, `---`, ``);
        // Goals
        if (goalsStore.goals.length > 0) {
            lines.push(`## Goals Progress`, ``, `| Goal | Target | % |`, `|---|---:|---|`);
            const accountMap = new Map(((_a = netWorth.accounts) !== null && _a !== void 0 ? _a : []).map((a) => [a.id, a]));
            const totalNonLiability = ((_b = netWorth.accounts) !== null && _b !== void 0 ? _b : []).filter((a) => !a.isLiability)
                .reduce((s, a) => s + (0, reader_1.toBaseOrZero)(a.balance, a.currency, base, rates), 0);
            goalsStore.goals.forEach((g) => {
                let current = 0;
                if (g.linkedAccountId) {
                    const linked = accountMap.get(g.linkedAccountId);
                    current = linked ? (0, reader_1.toBaseOrZero)(linked.balance, linked.currency, base, rates) : totalNonLiability;
                }
                else {
                    current = totalNonLiability;
                }
                // Convert goal target to base currency — avoids cross-currency ratio errors
                const targetInBase = (0, reader_1.toBaseOrZero)(g.targetAmount, g.currency, base, rates);
                const pct = targetInBase > 0
                    ? Math.min(100, Math.round((current / targetInBase) * 100))
                    : 0;
                lines.push(`| ${g.name} | ${g.currency} ${g.targetAmount.toLocaleString()} | ${pct}% |`);
            });
            lines.push(``, `---`, ``);
        }
        // vs last month
        if (prevTxs.length > 0) {
            const incChange = prevSummary.totalIncome > 0 ? Math.round(((summary.totalIncome - prevSummary.totalIncome) / prevSummary.totalIncome) * 100) : null;
            const expChange = prevSummary.totalExpenses > 0 ? Math.round(((summary.totalExpenses - prevSummary.totalExpenses) / prevSummary.totalExpenses) * 100) : null;
            lines.push(`## vs. Last Month`, ``);
            if (incChange !== null)
                lines.push(`- Income: ${incChange >= 0 ? "+" : ""}${incChange}% vs ${window.moment(prevMonth).format("MMMM YYYY")}`);
            if (expChange !== null)
                lines.push(`- Expenses: ${expChange >= 0 ? "+" : ""}${expChange}% vs ${window.moment(prevMonth).format("MMMM YYYY")}`);
            lines.push(`- Savings Rate: ${summary.savingsRate}% vs ${prevSummary.savingsRate}% last month (${summary.savingsRateIsOCFBasis ? "operating income basis" : "all income basis"})`);
            lines.push(``, `---`, ``);
        }
        lines.push(`*Generated by Ledgr · ${today}*`);
        const content = lines.join("\n");
        const existing = this.app.vault.getAbstractFileByPath(filePath);
        if (existing instanceof obsidian_1.TFile) {
            await this.app.vault.modify(existing, content);
        }
        else {
            await this.app.vault.create(filePath, content);
        }
        new obsidian_1.Notice(`Monthly review generated: ${this.selectedMonth}-review.md`);
        this.close();
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (file)
            void this.app.workspace.openLinkText(filePath, "", false);
    }
    onClose() { this.contentEl.empty(); }
}
exports.MonthlyReviewModal = MonthlyReviewModal;
