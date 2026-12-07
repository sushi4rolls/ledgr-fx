"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TemplatesModal = void 0;
const obsidian_1 = require("obsidian");
const settings_1 = require("../settings");
const templates_1 = require("../data/templates");
const transactions_1 = require("../data/transactions");
const categories_1 = require("../constants/categories");
const reader_1 = require("../data/reader");
class TemplatesModal extends obsidian_1.Modal {
    constructor(app, plugin) {
        super(app);
        this.store = { templates: [] };
        this.checked = new Set();
        this.tab = "apply";
        this.seededThisSession = false;
        this.seedCount = 0;
        this.plugin = plugin;
        this.selectedMonth = window.moment().format("YYYY-MM");
    }
    async onOpen() {
        this.store = await (0, templates_1.loadTemplates)(this.app, this.plugin.settings);
        if (this.store.templates.length === 0) {
            // Don't auto-save yet — show suggestions with disclosure first
            await this.seedSuggestions(false);
            this.seededThisSession = this.store.templates.length > 0;
            this.seedCount = this.store.templates.length;
        }
        this.render();
    }
    async seedSuggestions(save = true) {
        const prevMonth = window.moment().subtract(1, "month").format("YYYY-MM");
        const txs = await (0, reader_1.readMonthTransactions)(this.app, this.plugin.settings, prevMonth);
        const fixedTxs = txs.filter((t) => categories_1.FIXED_SUBCATEGORIES.has(t.subcategory) && t.type === "expense");
        // Deduplicate by subcategory — take last occurrence
        const seen = new Map();
        fixedTxs.forEach((t) => seen.set(t.subcategory, t));
        seen.forEach((t) => {
            var _a;
            this.store.templates.push({
                id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                name: t.subcategory,
                type: t.type,
                amount: t.amount,
                currency: t.currency,
                category: t.category,
                subcategory: t.subcategory,
                stream: (_a = t.stream) !== null && _a !== void 0 ? _a : (0, categories_1.getDefaultStream)(t.subcategory),
                note: t.note,
            });
        });
        if (save && this.store.templates.length > 0) {
            await (0, templates_1.saveTemplates)(this.app, this.plugin.settings, this.store);
        }
    }
    render() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl("h2", { text: "Transaction Templates" });
        // Tab toggle
        const tabRow = contentEl.createDiv("ledgr-opex-tabs");
        [{ key: "apply", label: "Apply" }, { key: "manage", label: "Manage" }].forEach(({ key, label }) => {
            const btn = tabRow.createEl("button", { text: label, cls: `ledgr-opex-tab${this.tab === key ? " active" : ""}` });
            btn.onclick = () => { this.tab = key; this.render(); };
        });
        if (this.tab === "apply")
            this.renderApply(contentEl);
        else
            this.renderManage(contentEl);
    }
    renderApply(parent) {
        if (this.store.templates.length === 0) {
            parent.createEl("p", { text: "No templates yet. Switch to Manage to create one.", cls: "ledgr-empty" });
            return;
        }
        // Disclosure banner when seeded this session (W2 fix)
        if (this.seededThisSession) {
            const banner = parent.createDiv("ledgr-rate-banner");
            banner.createSpan({ text: `${this.seedCount} template${this.seedCount > 1 ? "s" : ""} suggested from your fixed expenses last month. Review and uncheck any you don't want before applying.` });
        }
        // Month picker
        const monthRow = parent.createDiv("ledgr-month-row ledgr-row-spaced");
        monthRow.createSpan({ text: "Apply to:", cls: "ledgr-meta" });
        new obsidian_1.Setting(monthRow).addText((t) => {
            t.inputEl.setAttribute("type", "month");
            t.inputEl.value = this.selectedMonth;
            t.inputEl.addClass("ledgr-inline-input");
            t.onChange((v) => { this.selectedMonth = v; });
        });
        parent.createEl("p", { text: "Select templates to log as transactions:", cls: "ledgr-meta" });
        const list = parent.createDiv("ledgr-template-list");
        this.store.templates.forEach((tpl) => {
            const row = list.createDiv("ledgr-template-row");
            const cb = row.createEl("input", { attr: { type: "checkbox" } });
            cb.checked = this.checked.has(tpl.id);
            cb.onchange = () => { cb.checked ? this.checked.add(tpl.id) : this.checked.delete(tpl.id); };
            row.createSpan({ text: tpl.name, cls: "ledgr-template-name" });
            row.createSpan({ text: `${tpl.currency} ${tpl.amount.toLocaleString()}`, cls: "ledgr-template-amount" });
            row.createSpan({ text: tpl.type, cls: `ledgr-badge ledgr-badge-${tpl.type}` });
            row.createSpan({ text: tpl.stream.toUpperCase(), cls: `ledgr-template-stream ledgr-template-stream-${tpl.stream}` });
        });
        const selectAll = parent.createEl("a", { text: "Select all", cls: "ledgr-rate-banner-link" });
        selectAll.onclick = () => {
            this.store.templates.forEach((t) => this.checked.add(t.id));
            this.render();
        };
        new obsidian_1.Setting(parent).addButton((btn) => btn.setButtonText("Apply Selected").setCta().onClick(() => { void this.applyTemplates(); }));
    }
    async applyTemplates() {
        var _a;
        const toApply = this.store.templates.filter((t) => this.checked.has(t.id));
        if (toApply.length === 0) {
            new obsidian_1.Notice("No templates selected.");
            return;
        }
        const date = `${this.selectedMonth}-01`;
        // Deduplication: load existing transactions for the selected month
        const existing = await (0, reader_1.readMonthTransactions)(this.app, this.plugin.settings, this.selectedMonth);
        // Transactions on the 1st are likely template-applied entries
        const firstDayTxs = existing.filter((tx) => tx.date === date);
        let applied = 0;
        let skipped = 0;
        for (const tpl of toApply) {
            // Skip if a transaction with the same category + subcategory already exists on the 1st
            // Include amount in dedup key so two different salaries (same category) both apply
            const alreadyApplied = firstDayTxs.some((tx) => tx.category === tpl.category && tx.subcategory === tpl.subcategory
                && tx.type === tpl.type && tx.amount === tpl.amount);
            if (alreadyApplied) {
                skipped++;
                continue;
            }
            await (0, transactions_1.saveTransaction)(this.app, this.plugin.settings, {
                date,
                type: tpl.type,
                amount: tpl.amount,
                currency: tpl.currency,
                category: tpl.category,
                subcategory: tpl.subcategory,
                note: tpl.note || `Template: ${tpl.name}`,
                stream: tpl.stream,
            });
            applied++;
        }
        // Persist seeded templates to disk on first apply confirmation
        if (this.seededThisSession) {
            await (0, templates_1.saveTemplates)(this.app, this.plugin.settings, this.store);
            this.seededThisSession = false;
        }
        // Stamp this month so the dashboard nudge doesn't re-appear
        if (applied > 0) {
            const applied_months = (_a = this.plugin.settings.templatesAppliedMonths) !== null && _a !== void 0 ? _a : [];
            if (!applied_months.includes(this.selectedMonth)) {
                this.plugin.settings.templatesAppliedMonths = [...applied_months, this.selectedMonth];
                await this.plugin.saveSettings();
            }
        }
        const msg = skipped > 0
            ? `${applied} applied, ${skipped} skipped (already logged this month).`
            : `${applied} template${applied !== 1 ? "s" : ""} applied to ${this.selectedMonth}.`;
        new obsidian_1.Notice(msg);
        this.checked.clear();
        this.close();
    }
    renderManage(parent) {
        if (this.store.templates.length === 0) {
            parent.createEl("p", { text: "No templates yet.", cls: "ledgr-empty" });
        }
        else {
            this.store.templates.forEach((tpl) => {
                const row = parent.createDiv("ledgr-template-row ledgr-template-manage-row");
                row.createSpan({ text: tpl.name, cls: "ledgr-template-name" });
                row.createSpan({ text: `${tpl.currency} ${tpl.amount.toLocaleString()}`, cls: "ledgr-template-amount" });
                const removeBtn = row.createEl("button", { text: "Remove", cls: "ledgr-remove-btn" });
                removeBtn.onclick = async () => {
                    this.store.templates = this.store.templates.filter((t) => t.id !== tpl.id);
                    await (0, templates_1.saveTemplates)(this.app, this.plugin.settings, this.store);
                    this.render();
                };
            });
        }
        // Add new template form
        parent.createEl("h3", { text: "Add Template" });
        const form = parent.createDiv("ledgr-edit-card");
        // Type toggle: Expense / Income
        let newType = "expense";
        const typeRow = form.createDiv("ledgr-edit-card-row");
        typeRow.createSpan({ text: "Type", cls: "ledgr-meta" });
        const typeToggleRow = typeRow.createDiv("ledgr-btn-row ledgr-toggle-group");
        const expenseBtn = typeToggleRow.createEl("button", { text: "Expense", cls: "ledgr-budget-btn ledgr-toggle-btn active" });
        const incomeBtn = typeToggleRow.createEl("button", { text: "Income", cls: "ledgr-budget-btn ledgr-toggle-btn" });
        const incomeNote = form.createEl("p", { text: "Income templates do not affect the Forecast projection until real transactions are recorded.", cls: "ledgr-empty ledgr-hidden" });
        expenseBtn.onclick = () => { newType = "expense"; expenseBtn.addClass("active"); incomeBtn.removeClass("active"); incomeNote.addClass("ledgr-hidden"); };
        incomeBtn.onclick = () => { newType = "income"; incomeBtn.addClass("active"); expenseBtn.removeClass("active"); incomeNote.removeClass("ledgr-hidden"); };
        const nameInput = form.createEl("input", { attr: { type: "text", placeholder: "Name (e.g. Rent or Salary)" } });
        nameInput.className = "ledgr-inline-input";
        const amtInput = form.createEl("input", { attr: { type: "number", placeholder: "Amount" } });
        amtInput.className = "ledgr-inline-input";
        const curSelect = form.createEl("select", { cls: "ledgr-inline-input" });
        (0, settings_1.getSelectableCurrencies)(this.plugin.settings).forEach((c) => {
            const opt = curSelect.createEl("option");
            opt.value = c;
            opt.textContent = c;
        });
        curSelect.value = this.plugin.settings.baseCurrency;
        const catInput = form.createEl("input", { attr: { type: "text", placeholder: "Category" } });
        catInput.className = "ledgr-inline-input";
        const subInput = form.createEl("input", { attr: { type: "text", placeholder: "Subcategory" } });
        subInput.className = "ledgr-inline-input";
        const addBtn = form.createEl("button", { text: "Add", cls: "ledgr-log-btn mod-cta" });
        addBtn.onclick = async () => {
            const sub = subInput.value.trim() || "Other";
            this.store.templates.push({
                id: `tpl_${Date.now()}`,
                name: nameInput.value.trim() || sub,
                type: newType,
                amount: parseFloat(amtInput.value) || 0,
                currency: curSelect.value || this.plugin.settings.baseCurrency,
                category: catInput.value.trim() || (newType === "income" ? "Income" : "Other"),
                subcategory: sub,
                stream: (0, categories_1.getDefaultStream)(sub),
                note: "",
            });
            await (0, templates_1.saveTemplates)(this.app, this.plugin.settings, this.store);
            this.render();
        };
    }
    onClose() { this.contentEl.empty(); }
}
exports.TemplatesModal = TemplatesModal;
