"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WrappedModal = void 0;
const obsidian_1 = require("obsidian");
const reader_1 = require("../data/reader");
const networth_1 = require("../data/networth");
const goals_1 = require("../data/goals");
const currencies_1 = require("../constants/currencies");
class WrappedModal extends obsidian_1.Modal {
    constructor(app, plugin) {
        super(app);
        this.overwriteWarning = false;
        this.plugin = plugin;
        const currentMonth = parseInt(window.moment().format("MM"));
        this.selectedYear = currentMonth === 1
            ? String(parseInt(window.moment().format("YYYY")) - 1)
            : window.moment().format("YYYY");
    }
    onOpen() { this.render(); }
    render() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl("h2", { text: "Ledgr Wrapped" });
        contentEl.createEl("p", { text: "Generate your year-end summary.", cls: "ledgr-onboarding-sub" });
        const yearRow = contentEl.createDiv("ledgr-month-row ledgr-row-spaced");
        yearRow.createEl("button", { text: "←" }).onclick = () => {
            this.selectedYear = String(parseInt(this.selectedYear) - 1);
            this.overwriteWarning = false;
            this.render();
        };
        yearRow.createSpan({ text: this.selectedYear, cls: "ledgr-month-label" });
        yearRow.createEl("button", { text: "→" }).onclick = () => {
            this.selectedYear = String(parseInt(this.selectedYear) + 1);
            this.overwriteWarning = false;
            this.render();
        };
        if (this.overwriteWarning) {
            const warn = contentEl.createDiv("ledgr-rate-banner");
            warn.createSpan({ text: `${this.selectedYear}-wrapped.md already exists. ` });
            warn.createEl("a", { text: "Overwrite →" }).onclick = async () => { await this.generate(true); };
        }
        contentEl.createEl("p", { cls: "ledgr-error ledgr-error-wrapped ledgr-hidden", text: "" });
        new obsidian_1.Setting(contentEl).addButton((btn) => btn.setButtonText("Generate Wrapped").setCta().onClick(() => { void this.generate(false); }));
    }
    async generate(force) {
        var _a, _b;
        const base = this.plugin.settings.baseCurrency;
        const rates = this.plugin.settings.exchangeRates;
        const fmt = (n) => (0, currencies_1.formatCurrency)(n, base);
        const today = window.moment().format("YYYY-MM-DD");
        const outputFolder = `${this.plugin.settings.financeFolder}/reviews`;
        const filePath = (0, obsidian_1.normalizePath)(`${outputFolder}/${this.selectedYear}-wrapped.md`);
        if (!force && this.app.vault.getAbstractFileByPath(filePath)) {
            this.overwriteWarning = true;
            this.render();
            return;
        }
        if (!this.app.vault.getAbstractFileByPath((0, obsidian_1.normalizePath)(outputFolder))) {
            await this.app.vault.adapter.mkdir((0, obsidian_1.normalizePath)(outputFolder));
        }
        const allTxs = await (0, reader_1.readAllTransactions)(this.app, this.plugin.settings, this.selectedYear);
        if (allTxs.length === 0) {
            const errEl = this.contentEl.querySelector(".ledgr-error-wrapped");
            if (errEl) {
                errEl.textContent = `No transactions found for ${this.selectedYear}. Cannot generate.`;
                errEl.removeClass("ledgr-hidden");
            }
            return;
        }
        // Group by month
        const byMonth = {};
        allTxs.forEach((t) => {
            const m = t.date.substring(0, 7);
            if (!byMonth[m])
                byMonth[m] = [];
            byMonth[m].push(t);
        });
        const monthlySummaries = Object.entries(byMonth).map(([month, txs]) => ({
            month,
            ...(0, reader_1.summarize)(txs, base, rates),
        }));
        const yearSummary = (0, reader_1.summarize)(allTxs, base, rates);
        const netWorthData = await (0, networth_1.loadNetWorth)(this.app, this.plugin.settings);
        const goalsStore = await (0, goals_1.loadGoals)(this.app, this.plugin.settings);
        // Best/worst months — guard empty array (year with no income)
        const withIncome = monthlySummaries.filter((m) => m.totalIncome > 0);
        const bestMonth = withIncome.length > 0
            ? withIncome.reduce((best, m) => m.savingsRate > best.savingsRate ? m : best, withIncome[0])
            : null;
        const worstMonth = withIncome.length > 0
            ? withIncome.reduce((worst, m) => m.savingsRate < worst.savingsRate ? m : worst, withIncome[0])
            : null;
        // Most improved
        let mostImproved = null;
        for (let i = 1; i < monthlySummaries.length; i++) {
            const delta = monthlySummaries[i].savingsRate - monthlySummaries[i - 1].savingsRate;
            if (!mostImproved || delta > mostImproved.delta) {
                mostImproved = { month: monthlySummaries[i].month, delta };
            }
        }
        const isPartial = parseInt(this.selectedYear) >= parseInt(window.moment().format("YYYY"));
        const lines = [
            `---`,
            `year: ${this.selectedYear}`,
            `generated: ${today}`,
            `tags: [finance, wrapped, annual]`,
            `---`,
            ``,
            `# ${this.selectedYear}${isPartial ? " — Year in Progress" : " in Review"}`,
            ``,
        ];
        if (isPartial) {
            const lastMonth = Object.keys(byMonth).sort().pop();
            lines.push(`> [!note] Partial year — data through ${window.moment(lastMonth).format("MMMM YYYY")}.`, ``);
        }
        lines.push(`---`, ``, `## The Year at a Glance`, ``, `| | ${this.selectedYear} |`, `|---|---:|`);
        lines.push(`| Total Income | ${fmt(yearSummary.totalIncome)} |`);
        lines.push(`| Total Expenses | ${fmt(yearSummary.totalExpenses)} |`);
        lines.push(`| **Net Period Result** | **${fmt(yearSummary.net)}** |`);
        lines.push(`| Annual Savings Rate (${yearSummary.savingsRateIsOCFBasis ? "operating income" : "all income"}) | **${yearSummary.savingsRate}%** |`);
        lines.push(``, `---`, ``);
        // Top categories
        const topCats = Object.entries(yearSummary.byCategory).sort((a, b) => b[1] - a[1]).slice(0, 5);
        if (topCats.length > 0) {
            lines.push(`## Where Your Money Went`, ``, `| Category | Total | % of Spending |`, `|---|---:|---:|`);
            topCats.forEach(([cat, amt]) => {
                const pct = Math.round((amt / yearSummary.totalExpenses) * 100);
                lines.push(`| ${cat} | ${fmt(amt)} | ${pct}% |`);
            });
            if (topCats.length >= 2) {
                const top2pct = Math.round(((topCats[0][1] + topCats[1][1]) / yearSummary.totalExpenses) * 100);
                lines.push(``, `> **${topCats[0][0]} and ${topCats[1][0]}** made up ${top2pct}% of all spending.`);
            }
            lines.push(``, `---`, ``);
        }
        // Highlights
        if (bestMonth) {
            lines.push(`## Your Best Month`, ``, `> **${window.moment(bestMonth.month).format("MMMM YYYY")}** — ${fmt(bestMonth.net)} saved · ${bestMonth.savingsRate}% savings rate`, ``);
            lines.push(`Your best savings month of the year.`);
            lines.push(``, `---`, ``);
        }
        if (worstMonth && worstMonth.month !== (bestMonth === null || bestMonth === void 0 ? void 0 : bestMonth.month)) {
            lines.push(`## Your Hardest Month`, ``, `> **${window.moment(worstMonth.month).format("MMMM YYYY")}** — ${worstMonth.net >= 0 ? fmt(worstMonth.net) + " saved" : fmt(Math.abs(worstMonth.net)) + " deficit"}`, ``);
            lines.push(`Savings rate: ${worstMonth.savingsRate}%.`);
            lines.push(``, `---`, ``);
        }
        if (mostImproved) {
            lines.push(`## Most Improved`, ``, `> **${window.moment(mostImproved.month).format("MMMM YYYY")}** — savings rate jumped +${mostImproved.delta} pts`, ``, `---`, ``);
        }
        // Monthly table
        lines.push(`## Month by Month`, ``, `| Month | Income | Expenses | Saved | Rate |`, `|---|---:|---:|---:|---|`);
        monthlySummaries.forEach((m) => {
            lines.push(`| ${window.moment(m.month).format("MMM")} | ${fmt(m.totalIncome)} | ${fmt(m.totalExpenses)} | ${fmt(m.net)} | ${m.savingsRate}% |`);
        });
        lines.push(``, `---`, ``);
        // Goals
        if (goalsStore.goals.length > 0) {
            lines.push(`## Savings Goals`, ``, `| Goal | Target | % |`, `|---|---:|---|`);
            const accountMap = new Map(((_a = netWorthData.accounts) !== null && _a !== void 0 ? _a : []).map((a) => [a.id, a]));
            const totalNonLiability = ((_b = netWorthData.accounts) !== null && _b !== void 0 ? _b : []).filter((a) => !a.isLiability)
                .reduce((s, a) => s + (0, reader_1.toBaseOrZero)(a.balance, a.currency, base, rates), 0);
            goalsStore.goals.forEach((g) => {
                // Use linked account if set and exists; fall back to total net worth if deleted or unset
                let current = 0;
                if (g.linkedAccountId) {
                    const linked = accountMap.get(g.linkedAccountId);
                    current = linked ? (0, reader_1.toBaseOrZero)(linked.balance, linked.currency, base, rates) : totalNonLiability;
                }
                else {
                    current = totalNonLiability;
                }
                const pct = Math.min(100, Math.round((current / g.targetAmount) * 100));
                lines.push(`| ${g.name} | ${g.currency} ${g.targetAmount.toLocaleString()} | ${pct}% |`);
            });
            lines.push(``, `---`, ``);
        }
        // One number
        lines.push(`## One Number`, ``);
        lines.push(`> **${fmt(yearSummary.net)}**`);
        lines.push(`>`);
        lines.push(`> That is what you kept of everything you earned this year.`);
        lines.push(``, `---`, ``);
        lines.push(`*Ledgr Wrapped · ${this.selectedYear}*`);
        const content = lines.join("\n");
        const existing = this.app.vault.getAbstractFileByPath(filePath);
        if (existing instanceof obsidian_1.TFile) {
            await this.app.vault.modify(existing, content);
        }
        else {
            await this.app.vault.create(filePath, content);
        }
        new obsidian_1.Notice(`Wrapped generated: ${this.selectedYear}-wrapped.md`);
        this.close();
        void this.app.workspace.openLinkText(filePath, "", false);
    }
    onClose() { this.contentEl.empty(); }
}
exports.WrappedModal = WrappedModal;
