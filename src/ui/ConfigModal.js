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
exports.ConfigModal = void 0;
const obsidian_1 = require("obsidian");
const categoryStore_1 = require("../data/categoryStore");
const MigrationModal_1 = require("./MigrationModal");
class ConfigModal extends obsidian_1.Modal {
    constructor(app, plugin) {
        super(app);
        this.activeTab = "exchange";
        this.categories = null;
        // Track new category/subcategory input state
        this.newCatName = "";
        this.newSubInputs = {};
        // Snapshot of category names before editing — taken once when the tab first loads, not on re-render
        this.originalCategoryNames = { expense: [], income: [] };
        this._categorySnapshotTaken = false;
        this.plugin = plugin;
    }
    async onOpen() {
        this.categories = await (0, categoryStore_1.loadCategories)(this.app, this.plugin.settings);
        this.render();
    }
    render() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass("ledgr-config-modal");
        contentEl.createEl("h2", { text: "Ledgr Settings" });
        // Tabs
        const tabRow = contentEl.createDiv("ledgr-tab-row");
        const tabs = [
            { key: "exchange", label: "Exchange Rates" },
            { key: "categories", label: "Categories" },
            { key: "features", label: "Features" },
            { key: "advanced", label: "Advanced" },
            { key: "danger", label: "New Ledger", danger: true },
        ];
        tabs.forEach(({ key, label, danger }) => {
            const btn = tabRow.createEl("button", {
                text: label,
                cls: `ledgr-tab-btn ${this.activeTab === key ? "active" : ""}${danger ? " ledgr-tab-btn--danger" : ""}`,
            });
            btn.onclick = () => { this.activeTab = key; this.render(); };
        });
        const body = contentEl.createDiv("ledgr-config-body");
        if (this.activeTab === "exchange") {
            this.renderExchangeTab(body);
        }
        else if (this.activeTab === "categories") {
            this.renderCategoriesTab(body);
        }
        else if (this.activeTab === "features") {
            this.renderFeaturesTab(body);
        }
        else if (this.activeTab === "advanced") {
            this.renderAdvancedTab(body);
        }
        else {
            this.renderDangerTab(body);
        }
    }
    renderExchangeTab(parent) {
        var _a;
        const settings = this.plugin.settings;
        const rates = settings.exchangeRates;
        const base = settings.baseCurrency;
        const secondary = settings.secondaryCurrencies;
        parent.createEl("p", {
            text: "Rates can be downloaded automatically (European Central Bank reference rates) or entered by hand. All views recalculate when you save.",
            cls: "setting-item-description",
        });
        if (rates.updatedAt) {
            const days = window.moment().diff(window.moment(rates.updatedAt), "days");
            const msg = days === 0 ? "Updated today" : `Last updated ${days} day${days === 1 ? "" : "s"} ago`;
            parent.createEl("p", { text: msg, cls: days > 7 ? "ledgr-stale-warning" : "ledgr-stale-ok" });
        }
        else {
            parent.createEl("p", { text: "Not yet set.", cls: "ledgr-stale-warning" });
        }
        // Base currency selector
        new obsidian_1.Setting(parent)
            .setName("Base currency")
            .setDesc("Your primary currency — all reports are denominated in this")
            .addText((t) => t.setPlaceholder("JPY").setValue(base).onChange((v) => {
            this.plugin.settings.baseCurrency = v.toUpperCase().trim();
        }));
        // Secondary currencies
        new obsidian_1.Setting(parent)
            .setName("Secondary currencies")
            .setDesc("Shown in currency toggle (comma-separated, e.g. PHP, USD)")
            .addText((t) => t.setPlaceholder("PHP, USD").setValue(secondary.join(", ")).onChange((v) => {
            this.plugin.settings.secondaryCurrencies = v
                .split(",").map((c) => c.trim().toUpperCase()).filter(Boolean);
        }));
        // Extra currencies (need a rate, but not shown in the toggle)
        new obsidian_1.Setting(parent)
            .setName("Other currencies")
            .setDesc("Currencies you spend in but don't need in the toggle (comma-separated, e.g. USD, GBP). Currencies used in your accounts, bills and templates are picked up automatically when rates are downloaded.")
            .addText((t) => { var _a; return t.setPlaceholder("USD").setValue(((_a = settings.extraRateCurrencies) !== null && _a !== void 0 ? _a : []).join(", ")).onChange((v) => {
            this.plugin.settings.extraRateCurrencies = v
                .split(",").map((c) => c.trim().toUpperCase()).filter(Boolean);
        }); });
        new obsidian_1.Setting(parent)
            .setName("Update rates automatically")
            .setDesc("Download fresh rates when Obsidian starts (at most every 12 hours). Requires internet; manual rates for currencies the ECB doesn't publish are kept.")
            .addToggle((t) => t.setValue(settings.autoFetchRates).onChange(async (v) => {
            this.plugin.settings.autoFetchRates = v;
            await this.plugin.saveSettings();
        }));
        new obsidian_1.Setting(parent)
            .setName("Download rates now")
            .addButton((btn) => btn.setButtonText("Update now").onClick(() => {
            void (async () => {
                btn.setDisabled(true).setButtonText("Updating…");
                await this.plugin.saveSettings(); // persist currency lists typed above first
                await this.plugin.updateExchangeRates(true);
                this.render();
            })();
        }));
        parent.createEl("h3", { text: "Exchange Rates" });
        parent.createEl("p", {
            text: `1 ${base} = how much of each currency?`,
            cls: "setting-item-description",
        });
        // One field per currency that needs a rate: toggle currencies, extra
        // currencies, and anything that already has a stored rate against base.
        const rateCurrencies = new Set([...secondary, ...((_a = settings.extraRateCurrencies) !== null && _a !== void 0 ? _a : [])]);
        Object.keys(rates.rates).forEach((k) => {
            const [from, to] = k.split("_");
            if (from === base && to)
                rateCurrencies.add(to);
        });
        rateCurrencies.delete(base);
        Array.from(rateCurrencies).sort().forEach((sec) => {
            var _a;
            const key = `${base}_${sec}`;
            const current = (_a = rates.rates[key]) !== null && _a !== void 0 ? _a : 0;
            new obsidian_1.Setting(parent)
                .setName(`${base} → ${sec}`)
                .addText((t) => t
                .setPlaceholder("0")
                .setValue(current > 0 ? String(current) : "")
                .onChange((v) => {
                const n = parseFloat(v.replace(",", "."));
                if (n > 0)
                    this.plugin.settings.exchangeRates.rates[key] = n;
                else
                    delete this.plugin.settings.exchangeRates.rates[key];
            }));
        });
        new obsidian_1.Setting(parent).addButton((btn) => btn.setButtonText("Save").setCta().onClick(() => {
            void (async () => {
                this.plugin.settings.exchangeRates.updatedAt = new Date().toISOString();
                await this.plugin.saveSettings();
                this.app.workspace.trigger("ledgr:transaction-saved");
                this.app.workspace.trigger("ledgr:settings-changed");
                new obsidian_1.Notice("Settings saved");
                this.render();
            })();
        }));
    }
    renderCategoriesTab(parent) {
        if (!this.categories)
            return;
        // Take snapshot only once — re-renders (e.g. from adding a subcategory) must not reset the baseline
        if (!this._categorySnapshotTaken) {
            this.originalCategoryNames = {
                expense: Object.keys(this.categories.expense),
                income: Object.keys(this.categories.income),
            };
            this._categorySnapshotTaken = true;
        }
        parent.createEl("p", {
            text: "Add, rename, or remove expense categories and subcategories.",
            cls: "setting-item-description",
        });
        // Expense categories
        parent.createEl("h3", { text: "Expense Categories" });
        this.renderCategoryGroup(parent, "expense");
        // Income categories
        parent.createEl("h3", { text: "Income Categories" });
        this.renderCategoryGroup(parent, "income");
        // Save button
        new obsidian_1.Setting(parent).addButton((btn) => btn
            .setButtonText("Save Categories")
            .setCta()
            .onClick(() => {
            void (async () => {
                await (0, categoryStore_1.saveCategories)(this.app, this.plugin.settings, this.categories);
                this.app.workspace.trigger("ledgr:categories-updated");
                // Migrate renamed categories in transaction files
                await this.migrateRenamedCategories();
                new obsidian_1.Notice("Categories saved");
                this.close();
            })();
        }));
    }
    async migrateRenamedCategories() {
        if (!this.categories)
            return;
        const newExpense = Object.keys(this.categories.expense);
        const oldNames = this.originalCategoryNames.expense;
        // Detect renames by set diff: names removed from old set paired with names added to new set.
        // Only proceed when counts are equal (no additions or deletions) — position-based pairing is
        // unreliable when the list length changed, and would silently corrupt historical data.
        const removed = oldNames.filter((n) => !newExpense.includes(n));
        const added = newExpense.filter((n) => !oldNames.includes(n));
        if (removed.length === 0 || added.length === 0)
            return; // no renames detected
        if (removed.length !== added.length) {
            // Mixed add/rename session — skip migration to avoid incorrect pairing
            new obsidian_1.Notice(`Categories saved. Rename migration skipped — please rename categories one at a time to update historical transactions.`, 6000);
            return;
        }
        // Build rename pairs: removed[i] → added[i] (order-stable within each diff)
        const renames = removed.map((o, i) => ({ old: o, new: added[i] }));
        // Show confirmation modal before touching any transaction files
        const summary = renames.map((r) => `"${r.old}" → "${r.new}"`).join(", ");
        const confirmed = await new Promise((resolve) => {
            const modal = new ConfirmRenameModal(this.app, summary, resolve);
            modal.open();
        });
        if (!confirmed) {
            new obsidian_1.Notice("Rename migration cancelled — categories saved, transactions unchanged.");
            return;
        }
        const folder = (0, obsidian_1.normalizePath)(`${this.plugin.settings.financeFolder}/transactions`);
        const txFiles = this.app.vault.getFiles().filter((f) => f.path.startsWith(folder) && f.extension === "md");
        new obsidian_1.Notice(`Updating ${txFiles.length} transaction file${txFiles.length !== 1 ? "s" : ""}…`);
        let count = 0;
        for (const file of txFiles) {
            let content = await this.app.vault.read(file);
            let changed = false;
            for (const { old: oldCat, new: newCat } of renames) {
                const escaped = oldCat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
                // Replace in pipe-delimited rows (category is col 5)
                const rowRegex = new RegExp(`(\\| [^|]+ \\| [^|]+ \\| [^|]+ \\| [^|]+ \\| )${escaped}( \\|)`, "g");
                const dvRegex = new RegExp(`\\[category:: ${escaped}\\]`, "g");
                const newContent = content.replace(rowRegex, `$1${newCat}$2`).replace(dvRegex, `[category:: ${newCat}]`);
                if (newContent !== content) {
                    content = newContent;
                    changed = true;
                    count++;
                }
            }
            if (changed)
                await this.app.vault.modify(file, content);
        }
        if (count > 0)
            new obsidian_1.Notice(`Renamed category in ${count} transaction${count !== 1 ? "s" : ""}.`);
    }
    renderCategoryGroup(parent, type) {
        const group = this.categories[type];
        Object.entries(group).forEach(([cat, subs]) => {
            var _a;
            const catBlock = parent.createDiv("ledgr-cat-block");
            // Category header row
            const catHeader = catBlock.createDiv("ledgr-cat-header");
            catHeader.createEl("strong", { text: cat });
            const delCatBtn = catHeader.createEl("button", { text: "Remove category", cls: "ledgr-remove-btn" });
            delCatBtn.onclick = () => {
                delete group[cat];
                this.render();
            };
            // Subcategories
            const subList = catBlock.createDiv("ledgr-sub-list");
            subs.forEach((sub, idx) => {
                const subRow = subList.createDiv("ledgr-sub-row");
                const input = subRow.createEl("input", { attr: { type: "text", value: sub, class: "ledgr-inline-input" } });
                input.oninput = (e) => { group[cat][idx] = e.target.value; };
                const delSubBtn = subRow.createEl("button", { text: "✕", cls: "ledgr-del-btn" });
                delSubBtn.onclick = () => {
                    group[cat].splice(idx, 1);
                    this.render();
                };
            });
            // Add subcategory input
            const addSubRow = catBlock.createDiv("ledgr-sub-row");
            const subInput = addSubRow.createEl("input", { attr: { type: "text", placeholder: "New subcategory...", class: "ledgr-inline-input" } });
            subInput.value = (_a = this.newSubInputs[cat]) !== null && _a !== void 0 ? _a : "";
            subInput.oninput = (e) => { this.newSubInputs[cat] = e.target.value; };
            const addSubBtn = addSubRow.createEl("button", { text: "+ Add", cls: "ledgr-budget-btn" });
            addSubBtn.onclick = () => {
                var _a;
                const val = (_a = this.newSubInputs[cat]) === null || _a === void 0 ? void 0 : _a.trim();
                if (val) {
                    group[cat].push(val);
                    delete this.newSubInputs[cat];
                    this.render();
                }
            };
        });
        // Add new category
        if (type === "expense") {
            const addCatRow = parent.createDiv("ledgr-sub-row ledgr-row-spaced");
            const catInput = addCatRow.createEl("input", { attr: { type: "text", placeholder: "New category name...", class: "ledgr-inline-input" } });
            catInput.value = this.newCatName;
            catInput.oninput = (e) => { this.newCatName = e.target.value; };
            const addCatBtn = addCatRow.createEl("button", { text: "+ Add Category", cls: "ledgr-log-btn mod-cta" });
            addCatBtn.onclick = () => {
                const val = this.newCatName.trim();
                if (val && !group[val]) {
                    group[val] = ["Other"];
                    this.newCatName = "";
                    this.render();
                }
            };
        }
    }
    renderFeaturesTab(parent) {
        var _a;
        // Pay cycle start day
        new obsidian_1.Setting(parent)
            .setName("Pay cycle start day")
            .setDesc("Day of the month your pay period begins (1 = calendar month, the default). Set to 25 if you're paid on the 25th — the daily countdown will reflect your actual cycle.")
            .addDropdown((d) => {
            var _a;
            d.addOption("1", "1st (calendar month)");
            for (let i = 2; i <= 28; i++)
                d.addOption(String(i), `${i}th`);
            d.setValue(String((_a = this.plugin.settings.payDay) !== null && _a !== void 0 ? _a : 1));
            d.onChange(async (v) => {
                this.plugin.settings.payDay = parseInt(v);
                await this.plugin.saveSettings();
                this.app.workspace.trigger("ledgr:settings-changed");
            });
        });
        // Calendar week start
        new obsidian_1.Setting(parent)
            .setName("Calendar week start")
            .setDesc("Choose whether your calendar week begins on Monday (ISO) or Sunday.")
            .addDropdown((d) => {
            var _a;
            d.addOption("monday", "Monday");
            d.addOption("sunday", "Sunday");
            d.setValue((_a = this.plugin.settings.calendarWeekStart) !== null && _a !== void 0 ? _a : "monday");
            d.onChange(async (v) => {
                this.plugin.settings.calendarWeekStart = v;
                await this.plugin.saveSettings();
                this.app.workspace.trigger("ledgr:settings-changed");
            });
        });
        // Composure exclusions
        const excluded = new Set((_a = this.plugin.settings.composureExcludedCategories) !== null && _a !== void 0 ? _a : []);
        const allCats = this.categories ? Object.keys(this.categories.expense) : [];
        new obsidian_1.Setting(parent)
            .setName("Exclude from Composure")
            .setDesc("Categories excluded from spending volatility (Composure pillar). Use for business expenses that are irregular by nature.");
        if (allCats.length === 0) {
            parent.createEl("p", { text: "Load categories first.", cls: "ledgr-empty" });
        }
        else {
            const listWrap = parent.createDiv("ledgr-composure-exclusion-list");
            allCats.forEach((cat) => {
                const row = listWrap.createDiv("ledgr-composure-exclusion-row");
                const cb = row.createEl("input", { attr: { type: "checkbox" } });
                cb.checked = excluded.has(cat);
                cb.onchange = async () => {
                    if (cb.checked)
                        excluded.add(cat);
                    else
                        excluded.delete(cat);
                    this.plugin.settings.composureExcludedCategories = Array.from(excluded);
                    await this.plugin.saveSettings();
                };
                row.createEl("label", { text: cat, cls: "ledgr-meta" });
            });
        }
    }
    renderAdvancedTab(parent) {
        parent.createEl("h3", { text: "Fix Legacy Transactions" });
        parent.createEl("p", {
            text: "Before v0.3.3, loan and mortgage payments were classified as Operating cash flow instead of Financing. Run this scan to correct the history.",
            cls: "setting-item-description",
        });
        const migrateBtn = parent.createEl("button", { text: "Scan & Fix loan history", cls: "ledgr-log-btn mod-cta" });
        migrateBtn.onclick = () => new MigrationModal_1.MigrationModal(this.app, this.plugin).open();
        parent.createEl("p", {
            text: "This is safe to run multiple times. It only rewrites rows that are still incorrect.",
            cls: "ledgr-meta",
        });
    }
    renderDangerTab(parent) {
        // ── New Ledger ───────────────────────────────────────────────────────────
        parent.createEl("h3", { text: "New Ledger" });
        parent.createEl("p", {
            text: "Start completely fresh. All financial data below will be permanently deleted. Your settings — currency, folder, exchange rates — are preserved.",
            cls: "setting-item-description",
        });
        // File list preview
        const folder = this.plugin.settings.financeFolder;
        const files = [
            `${folder}/transactions/  (all monthly files)`,
            `${folder}/networth.json`,
            `${folder}/goals.json`,
            `${folder}/budgets.json`,
            `${folder}/ledgr-bills.json`,
            `${folder}/ledgr-bearing.json`,
            `${folder}/ledgr-templates.json`,
            `${folder}/ledgr-nw-history.json`,
            `${folder}/remittances.json`,
        ];
        const fileList = parent.createEl("ul", { cls: "ledgr-danger-file-list" });
        files.forEach((f) => fileList.createEl("li", { text: f, cls: "ledgr-empty" }));
        parent.createEl("p", {
            text: "Categories you created are preserved. Monthly OCF targets are cleared.",
            cls: "ledgr-meta",
        });
        parent.createDiv("ledgr-bearing-rule-thin");
        // Confirmation — case-insensitive, mobile-safe
        parent.createEl("p", { text: 'Type "NEW LEDGER" to confirm:', cls: "ledgr-meta" });
        const confirmInput = parent.createEl("input", {
            attr: {
                type: "text",
                placeholder: "NEW LEDGER",
                class: "ledgr-inline-input",
                autocapitalize: "characters",
                autocorrect: "off",
                spellcheck: "false",
            },
        });
        confirmInput.setCssStyles({ width: "140px", marginBottom: "var(--ledgr-spacing-sm)" });
        const resetBtn = parent.createEl("button", {
            text: "Begin New Ledger",
            cls: "ledgr-log-btn mod-cta ledgr-danger-btn",
        });
        resetBtn.setAttribute("disabled", "true");
        confirmInput.oninput = () => {
            // Case-insensitive comparison — defensive against iOS auto-capitalise
            if (confirmInput.value.trim().toUpperCase() === "NEW LEDGER") {
                resetBtn.removeAttribute("disabled");
            }
            else {
                resetBtn.setAttribute("disabled", "true");
            }
        };
        resetBtn.onclick = () => { void this.executeReset(); };
    }
    async executeReset() {
        const folder = this.plugin.settings.financeFolder;
        // Files to delete
        const filePaths = [
            `${folder}/networth.json`,
            `${folder}/goals.json`,
            `${folder}/budgets.json`,
            `${folder}/ledgr-bills.json`,
            `${folder}/ledgr-bearing.json`,
            `${folder}/ledgr-templates.json`,
            `${folder}/ledgr-nw-history.json`,
            `${folder}/remittances.json`,
        ];
        // Permanently delete data files (vault.delete is compatible with all minAppVersion targets)
        for (const path of filePaths) {
            try {
                const file = this.app.vault.getAbstractFileByPath((0, obsidian_1.normalizePath)(path));
                if (file instanceof obsidian_1.TFile)
                    await this.app.vault.delete(file);
            }
            catch { /* file may not exist — continue */ }
        }
        // Delete all transaction files in the transactions folder
        try {
            const txFolder = (0, obsidian_1.normalizePath)(`${folder}/transactions`);
            const txFiles = this.app.vault.getFiles().filter((f) => f.path.startsWith(txFolder) && f.extension === "md");
            for (const file of txFiles) {
                try {
                    await this.app.vault.delete(file);
                }
                catch { /* continue */ }
            }
        }
        catch { /* folder may not exist */ }
        // Reset firstRun to trigger onboarding
        this.plugin.settings.firstRun = true;
        // Clear session-specific settings that don't belong to the new ledger
        this.plugin.settings.ocfCommitments = {};
        this.plugin.settings.templatesAppliedMonths = [];
        this.plugin.settings.standingNudgeDismissed = false;
        this.plugin.settings.spendingOCFOnly = false;
        this.plugin.settings.targetMonthlyIncome = null;
        this.plugin.settings.payDay = 1;
        await this.plugin.saveSettings();
        new obsidian_1.Notice("All Ledgr data deleted. Starting your new ledger.");
        this.close();
        // Close all open Ledgr view tabs so no stale data is visible after reset
        const ledgrViewTypes = [
            "ledgr-dashboard",
            "ledgr-networth",
            "ledgr-statements",
            "ledgr-standing",
            "ledgr-calendar",
            "ledgr-projection",
        ];
        for (const viewType of ledgrViewTypes) {
            this.app.workspace.getLeavesOfType(viewType).forEach((leaf) => leaf.detach());
        }
        // Open onboarding via dynamic import (avoids circular dependency and require())
        window.setTimeout(() => {
            void Promise.resolve().then(() => __importStar(require("./OnboardingModal"))).then(({ OnboardingModal }) => {
                new OnboardingModal(this.app, this.plugin).open();
            })
                .catch(() => {
                new obsidian_1.Notice("Setup wizard failed to open. Click the wallet icon or restart Obsidian to begin.");
            });
        }, 500); // 500ms matches plugin startup delay — ensures ConfigModal fully closes first
    }
    onClose() {
        this.contentEl.empty();
    }
}
exports.ConfigModal = ConfigModal;
class ConfirmRenameModal extends obsidian_1.Modal {
    constructor(app, summary, resolve) {
        super(app);
        this.summary = summary;
        this.resolve = resolve;
    }
    onOpen() {
        const { contentEl } = this;
        contentEl.createEl("h2", { text: "Update historical transactions?" });
        contentEl.createEl("p", {
            text: "The following category renames will be applied to all your transaction files:",
            cls: "setting-item-description",
        });
        contentEl.createEl("p", { text: this.summary, cls: "ledgr-meta" });
        contentEl.createEl("p", {
            text: "This rewrites your transaction markdown files. It cannot be undone from within Ledgr (use git or your vault backup to revert).",
            cls: "setting-item-description",
        });
        const btnRow = contentEl.createDiv("ledgr-btn-row");
        const applyBtn = btnRow.createEl("button", { text: "Apply rename", cls: "ledgr-log-btn mod-cta" });
        const cancelBtn = btnRow.createEl("button", { text: "Skip", cls: "ledgr-log-btn" });
        applyBtn.onclick = () => { this.resolve(true); this.close(); };
        cancelBtn.onclick = () => { this.resolve(false); this.close(); };
    }
    onClose() {
        this.contentEl.empty();
    }
}
