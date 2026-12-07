"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QuickCaptureModal = void 0;
const obsidian_1 = require("obsidian");
const settings_1 = require("../settings");
const transactions_1 = require("../data/transactions");
const categories_1 = require("../constants/categories");
const categoryStore_1 = require("../data/categoryStore");
const DatePicker_1 = require("./DatePicker");
class QuickCaptureModal extends obsidian_1.Modal {
    constructor(app, settings, contextMonth, initial) {
        super(app);
        this.type = "expense";
        this.amount = "";
        this.currency = "";
        this.category = "Food & Drink";
        this.subcategory = "Groceries";
        this.note = "";
        this.catStore = { expense: categories_1.CATEGORIES, income: categories_1.INCOME_CATEGORIES };
        this.amtInput = null;
        this.saveBtn = null;
        this._missingRateConfirmed = false;
        this.settings = settings;
        const today = window.moment().format("YYYY-MM");
        if (contextMonth && contextMonth < today) {
            this.date = window.moment(contextMonth).startOf("month").format("YYYY-MM-DD");
        }
        else {
            this.date = window.moment().format("YYYY-MM-DD");
        }
        if (initial) {
            if (initial.type)
                this.type = initial.type;
            if (initial.amount !== undefined)
                this.amount = String(initial.amount);
            if (initial.currency)
                this._initialCurrency = initial.currency;
            if (initial.category)
                this.category = initial.category;
            if (initial.subcategory)
                this.subcategory = initial.subcategory;
            if (initial.note)
                this.note = initial.note;
            if (initial.date)
                this.date = initial.date; // overrides contextMonth default
        }
    }
    async onOpen() {
        var _a, _b, _c;
        var _d, _e, _f, _g;
        this.currency = (_d = this._initialCurrency) !== null && _d !== void 0 ? _d : this.settings.baseCurrency;
        this.catStore = await (0, categoryStore_1.loadCategories)(this.app, this.settings);
        const catMap = this.type === "income" ? this.catStore.income : this.catStore.expense;
        const firstCat = (_e = Object.keys(catMap)[0]) !== null && _e !== void 0 ? _e : "Other";
        if (!catMap[this.category]) {
            this.category = firstCat;
            this.subcategory = (_f = (_a = catMap[firstCat]) === null || _a === void 0 ? void 0 : _a[0]) !== null && _f !== void 0 ? _f : "Other";
        }
        else if (!((_b = catMap[this.category]) === null || _b === void 0 ? void 0 : _b.includes(this.subcategory))) {
            this.subcategory = (_g = (_c = catMap[this.category]) === null || _c === void 0 ? void 0 : _c[0]) !== null && _g !== void 0 ? _g : "Other";
        }
        void this.render();
        if (!obsidian_1.Platform.isMobile) {
            this.contentEl.addEventListener("keydown", (e) => {
                const target = e.target;
                const isAmountInput = target === this.amtInput;
                const isOtherTextInput = (target.tagName === "INPUT" || target.tagName === "TEXTAREA") && !isAmountInput;
                const hasValidAmount = parseFloat(this.amount) > 0 && !isNaN(parseFloat(this.amount));
                if (e.key === "Enter" && !e.shiftKey && !isOtherTextInput && hasValidAmount) {
                    e.preventDefault();
                    void this.save();
                }
            });
        }
        if (!obsidian_1.Platform.isMobile) {
            window.setTimeout(() => { var _a; return (_a = this.amtInput) === null || _a === void 0 ? void 0 : _a.focus(); }, 50);
        }
    }
    render() {
        var _a, _b;
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass("ledgr-quick-capture");
        contentEl.createEl("h2", { text: "Log Transaction" });
        // Amount + currency — first and most prominent
        new obsidian_1.Setting(contentEl)
            .setName("Amount")
            .addText((t) => {
            t.setPlaceholder("0").setValue(this.amount).onChange((v) => (this.amount = v));
            this.amtInput = t.inputEl;
            t.inputEl.setAttribute("inputmode", "decimal");
            t.inputEl.setAttribute("enterkeyhint", "done");
            if (obsidian_1.Platform.isMobile) {
                t.inputEl.addEventListener("focus", () => {
                    window.setTimeout(() => t.inputEl.scrollIntoView({ behavior: "smooth", block: "center" }), 300);
                });
            }
            return t;
        })
            .addDropdown((d) => {
            const currencies = (0, settings_1.getSelectableCurrencies)(this.settings);
            currencies.forEach((c) => { d.addOption(c, c); });
            void d.setValue(this.currency).onChange((v) => { this.currency = v; this._missingRateConfirmed = false; });
        });
        contentEl.createEl("p", { cls: "ledgr-error ledgr-error-amount ledgr-hidden", text: "" });
        // ── Type toggle: Expense | Income — always visible at top, not buried in chip row ──
        const typeToggleRow = contentEl.createDiv("ledgr-qc-type-row");
        typeToggleRow.createSpan({ text: "type", cls: "ledgr-chip-row-label" });
        const typeToggleGroup = typeToggleRow.createDiv("ledgr-toggle-group");
        typeToggleGroup.setAttribute("role", "group");
        typeToggleGroup.setAttribute("aria-label", "Transaction type");
        const expTypeBtn = typeToggleGroup.createEl("button", {
            text: "Expense",
            cls: `ledgr-budget-btn ledgr-toggle-btn${this.type === "expense" ? " active" : ""}`,
        });
        expTypeBtn.setAttribute("aria-pressed", this.type === "expense" ? "true" : "false");
        const incTypeBtn = typeToggleGroup.createEl("button", {
            text: "Income",
            cls: `ledgr-budget-btn ledgr-toggle-btn${this.type === "income" ? " active" : ""}`,
        });
        incTypeBtn.setAttribute("aria-pressed", this.type === "income" ? "true" : "false");
        // ── Chip-based category selector ──
        const catSelector = contentEl.createDiv("ledgr-cat-selector");
        const catChipWrap = catSelector.createDiv("ledgr-cat-chip-row-wrap");
        catChipWrap.createSpan({ text: "category", cls: "ledgr-chip-row-label" });
        // Expense chip row — hidden when in income mode
        const catChipRow = catChipWrap.createDiv(`ledgr-cat-chip-row${this.type === "income" ? " ledgr-hidden" : ""}`);
        const subChipWrap = catSelector.createDiv("ledgr-sub-chip-row-wrap");
        const subLabel = subChipWrap.createSpan({
            text: this.type === "income" ? "subcategory" : `in: ${this.category}`,
            cls: "ledgr-chip-row-label ledgr-chip-sub-label",
        });
        const subChipRow = subChipWrap.createDiv("ledgr-sub-chip-row");
        // Inline add-input overlay — floats above the chip rows, hidden by default.
        // Renders outside the scroll container to avoid layout shift on mobile.
        const addInputOverlay = catSelector.createDiv("ledgr-cat-add-overlay ledgr-hidden");
        let addInputMode = "category";
        const showAddInput = (mode, placeholder, onCommit) => {
            addInputMode = mode;
            addInputOverlay.empty();
            addInputOverlay.removeClass("ledgr-hidden");
            const inp = addInputOverlay.createEl("input", {
                attr: {
                    type: "text",
                    placeholder,
                    class: "ledgr-inline-input ledgr-cat-add-input",
                    enterkeyhint: "done",
                },
            });
            const commit = () => {
                const val = inp.value.trim();
                // Minimum 2 characters to prevent accidental single-character categories
                if (val && val.length >= 2)
                    onCommit(val);
                else if (val && val.length < 2)
                    return; // stay open, let user keep typing
                addInputOverlay.addClass("ledgr-hidden");
                addInputOverlay.empty();
            };
            inp.onkeydown = (e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    commit();
                }
                if (e.key === "Escape") {
                    addInputOverlay.addClass("ledgr-hidden");
                    addInputOverlay.empty();
                }
            };
            inp.onblur = () => {
                // Small delay so a tap on another chip doesn't race with blur
                window.setTimeout(() => {
                    if (addInputOverlay.contains(document.activeElement))
                        return;
                    addInputOverlay.addClass("ledgr-hidden");
                    addInputOverlay.empty();
                }, 150);
            };
            const doneBtn = addInputOverlay.createEl("button", { text: "Add", cls: "ledgr-budget-btn" });
            doneBtn.onmousedown = (e) => e.preventDefault(); // prevent blur before click
            doneBtn.onclick = commit;
            window.setTimeout(() => inp.focus(), 50);
        };
        const renderSubChips = (subs) => {
            subChipRow.empty();
            subs.forEach((sub) => {
                const btn = subChipRow.createEl("button", {
                    text: sub,
                    cls: `ledgr-sub-chip${this.subcategory === sub ? " active" : ""}`,
                });
                btn.onclick = () => {
                    this.subcategory = sub;
                    subChipRow.querySelectorAll(".ledgr-sub-chip").forEach((b) => b.removeClass("active"));
                    btn.addClass("active");
                };
            });
            // + New sub chip — only for expense categories (income subs are fixed)
            if (this.type === "expense") {
                const newSubChip = subChipRow.createEl("button", { text: "+ New", cls: "ledgr-sub-chip ledgr-chip-new" });
                newSubChip.onclick = () => {
                    const cat = this.category;
                    showAddInput("subcategory", `New subcategory in ${cat}...`, (val) => {
                        void (async () => {
                            var _a;
                            if (this.catStore.expense[cat] && !this.catStore.expense[cat].includes(val)) {
                                // Optimistic: add to memory first so chip renders immediately
                                this.catStore.expense[cat].push(val);
                                this.subcategory = val;
                                try {
                                    await (0, categoryStore_1.saveCategories)(this.app, this.settings, this.catStore);
                                    this.app.workspace.trigger("ledgr:categories-updated");
                                    const undoNotice = new obsidian_1.Notice(`Subcategory "${val}" added.`, 4000);
                                    const noticeEl = undoNotice.noticeEl;
                                    const undoLink = noticeEl === null || noticeEl === void 0 ? void 0 : noticeEl.createEl("a", { text: " Undo", cls: "ledgr-rate-banner-link" });
                                    if (undoLink) {
                                        undoLink.onclick = async () => {
                                            var _a;
                                            this.catStore.expense[cat] = this.catStore.expense[cat].filter((s) => s !== val);
                                            this.subcategory = (_a = this.catStore.expense[cat][0]) !== null && _a !== void 0 ? _a : "Other";
                                            await (0, categoryStore_1.saveCategories)(this.app, this.settings, this.catStore);
                                            this.app.workspace.trigger("ledgr:categories-updated");
                                            undoNotice.hide();
                                            void this.render();
                                        };
                                    }
                                    renderSubChips(this.catStore.expense[cat]);
                                    window.setTimeout(() => {
                                        const chips = subChipRow.querySelectorAll(".ledgr-sub-chip");
                                        const last = chips[chips.length - 2];
                                        if (last)
                                            last.scrollIntoView({ behavior: "smooth", inline: "nearest" });
                                    }, 50);
                                }
                                catch {
                                    // Revert optimistic add — save failed
                                    this.catStore.expense[cat] = this.catStore.expense[cat].filter((s) => s !== val);
                                    this.subcategory = (_a = this.catStore.expense[cat][0]) !== null && _a !== void 0 ? _a : "Other";
                                    new obsidian_1.Notice("Failed to save subcategory. Check your vault settings.");
                                    renderSubChips(this.catStore.expense[cat]);
                                }
                            }
                        })();
                    });
                };
            }
        };
        // Expense categories — shown regardless of type (Income selected hides chip rows via CSS)
        const expCats = Object.keys(this.catStore.expense);
        expCats.forEach((cat) => {
            const btn = catChipRow.createEl("button", {
                text: cat,
                cls: `ledgr-cat-chip${this.type === "expense" && this.category === cat ? " active" : ""}`,
            });
            btn.dataset.cat = cat;
            btn.onclick = () => {
                var _a;
                var _b, _c;
                if (this.type !== "expense")
                    switchToExpense();
                this.category = cat;
                this.subcategory = (_b = (_a = this.catStore.expense[cat]) === null || _a === void 0 ? void 0 : _a[0]) !== null && _b !== void 0 ? _b : "Other";
                catChipRow.querySelectorAll(".ledgr-cat-chip").forEach((b) => b.removeClass("active"));
                btn.addClass("active");
                subLabel.textContent = `in: ${cat}`;
                renderSubChips((_c = this.catStore.expense[cat]) !== null && _c !== void 0 ? _c : ["Other"]);
            };
        });
        // + New category chip — before Income chip
        const newCatChip = catChipRow.createEl("button", { text: "+ New", cls: "ledgr-cat-chip ledgr-chip-new" });
        newCatChip.onclick = () => {
            showAddInput("category", "New category name...", (val) => {
                void (async () => {
                    var _a;
                    var _b, _c;
                    if (!this.catStore.expense[val]) {
                        // Optimistic add
                        this.catStore.expense[val] = ["Other"];
                        this.type = "expense";
                        this.category = val;
                        this.subcategory = "Other";
                        try {
                            await (0, categoryStore_1.saveCategories)(this.app, this.settings, this.catStore);
                            this.app.workspace.trigger("ledgr:categories-updated");
                            const undoNotice = new obsidian_1.Notice(`Category "${val}" added.`, 4000);
                            const noticeEl = undoNotice.noticeEl;
                            const undoLink = noticeEl === null || noticeEl === void 0 ? void 0 : noticeEl.createEl("a", { text: " Undo", cls: "ledgr-rate-banner-link" });
                            if (undoLink) {
                                undoLink.onclick = async () => {
                                    var _a;
                                    var _b, _c;
                                    delete this.catStore.expense[val];
                                    this.category = (_b = Object.keys(this.catStore.expense)[0]) !== null && _b !== void 0 ? _b : "Other";
                                    this.subcategory = (_c = (_a = this.catStore.expense[this.category]) === null || _a === void 0 ? void 0 : _a[0]) !== null && _c !== void 0 ? _c : "Other";
                                    await (0, categoryStore_1.saveCategories)(this.app, this.settings, this.catStore);
                                    this.app.workspace.trigger("ledgr:categories-updated");
                                    undoNotice.hide();
                                    void this.render();
                                };
                            }
                            void this.render();
                        }
                        catch {
                            // Revert optimistic add — save failed
                            delete this.catStore.expense[val];
                            this.category = (_b = Object.keys(this.catStore.expense)[0]) !== null && _b !== void 0 ? _b : "Other";
                            this.subcategory = (_c = (_a = this.catStore.expense[this.category]) === null || _a === void 0 ? void 0 : _a[0]) !== null && _c !== void 0 ? _c : "Other";
                            new obsidian_1.Notice("Failed to save category. Check your vault settings.");
                        }
                    }
                    else {
                        new obsidian_1.Notice(`Category "${val}" already exists`);
                    }
                })();
            });
        };
        // Income category chips — separate row, shown only in income mode
        const incCatChipWrap = catChipWrap.createDiv(`ledgr-cat-chip-row${this.type === "income" ? "" : " ledgr-hidden"}`);
        Object.keys(this.catStore.income).forEach((cat) => {
            const btn = incCatChipWrap.createEl("button", {
                text: cat,
                cls: `ledgr-cat-chip${this.type === "income" && this.category === cat ? " active" : ""}`,
            });
            btn.dataset.cat = cat;
            btn.onclick = () => {
                var _a;
                var _b, _c;
                this.category = cat;
                this.subcategory = (_b = (_a = this.catStore.income[cat]) === null || _a === void 0 ? void 0 : _a[0]) !== null && _b !== void 0 ? _b : "Other income";
                incCatChipWrap.querySelectorAll(".ledgr-cat-chip").forEach((b) => b.removeClass("active"));
                btn.addClass("active");
                subLabel.textContent = `in: ${cat}`;
                renderSubChips((_c = this.catStore.income[cat]) !== null && _c !== void 0 ? _c : ["Other income"]);
            };
        });
        // Wire the type toggle buttons — update chip rows and state
        const switchToExpense = () => {
            var _a, _b;
            var _c, _d, _e;
            this.type = "expense";
            expTypeBtn.addClass("active");
            incTypeBtn.removeClass("active");
            expTypeBtn.setAttribute("aria-pressed", "true");
            incTypeBtn.setAttribute("aria-pressed", "false");
            catChipRow.removeClass("ledgr-hidden");
            incCatChipWrap.addClass("ledgr-hidden");
            const firstCat = (_c = Object.keys(this.catStore.expense)[0]) !== null && _c !== void 0 ? _c : "Other";
            if (!this.catStore.expense[this.category]) {
                this.category = firstCat;
                this.subcategory = (_d = (_a = this.catStore.expense[firstCat]) === null || _a === void 0 ? void 0 : _a[0]) !== null && _d !== void 0 ? _d : "Other";
            }
            catChipRow.querySelectorAll(".ledgr-cat-chip").forEach((b) => b.removeClass("active"));
            (_b = catChipRow.querySelector(`.ledgr-cat-chip[data-cat="${this.category}"]`)) === null || _b === void 0 ? void 0 : _b.addClass("active");
            subLabel.textContent = `in: ${this.category}`;
            renderSubChips((_e = this.catStore.expense[this.category]) !== null && _e !== void 0 ? _e : ["Other"]);
        };
        const switchToIncome = () => {
            var _a, _b;
            var _c, _d, _e;
            this.type = "income";
            incTypeBtn.addClass("active");
            expTypeBtn.removeClass("active");
            incTypeBtn.setAttribute("aria-pressed", "true");
            expTypeBtn.setAttribute("aria-pressed", "false");
            catChipRow.addClass("ledgr-hidden");
            incCatChipWrap.removeClass("ledgr-hidden");
            const firstIncomeCat = (_c = Object.keys(this.catStore.income)[0]) !== null && _c !== void 0 ? _c : "Income";
            this.category = firstIncomeCat;
            this.subcategory = (_d = (_a = this.catStore.income[firstIncomeCat]) === null || _a === void 0 ? void 0 : _a[0]) !== null && _d !== void 0 ? _d : "Other income";
            incCatChipWrap.querySelectorAll(".ledgr-cat-chip").forEach((b) => b.removeClass("active"));
            (_b = incCatChipWrap.querySelector(`.ledgr-cat-chip[data-cat="${firstIncomeCat}"]`)) === null || _b === void 0 ? void 0 : _b.addClass("active");
            subLabel.textContent = `in: ${firstIncomeCat}`;
            renderSubChips((_e = this.catStore.income[firstIncomeCat]) !== null && _e !== void 0 ? _e : ["Other income"]);
        };
        expTypeBtn.onclick = switchToExpense;
        incTypeBtn.onclick = switchToIncome;
        // Render initial subcategory chips
        const currentSubs = this.type === "income"
            ? ((_a = this.catStore.income[this.category]) !== null && _a !== void 0 ? _a : ["Other income"])
            : ((_b = this.catStore.expense[this.category]) !== null && _b !== void 0 ? _b : ["Other"]);
        renderSubChips(currentSubs);
        // Note
        new obsidian_1.Setting(contentEl)
            .setName("Note")
            .addText((t) => t.setPlaceholder("Optional description").setValue(this.note).onChange((v) => (this.note = v)));
        // Date picker
        const dateSetting = new obsidian_1.Setting(contentEl).setName("Date");
        (0, DatePicker_1.createDateInput)(dateSetting.controlEl, this.date, (v) => (this.date = v));
        contentEl.createEl("p", { cls: "ledgr-error ledgr-error-date ledgr-hidden", text: "" });
        const btnLabel = obsidian_1.Platform.isMobile ? "Record" : "Record (Enter)";
        new obsidian_1.Setting(contentEl).addButton((btn) => {
            btn.setButtonText(btnLabel).setCta().onClick(() => void this.save());
            this.saveBtn = btn.buttonEl;
        });
    }
    async save() {
        var _a;
        const amtErr = this.contentEl.querySelector(".ledgr-error-amount");
        const dateErr = this.contentEl.querySelector(".ledgr-error-date");
        if (amtErr) {
            amtErr.addClass("ledgr-hidden");
            amtErr.textContent = "";
        }
        if (dateErr) {
            dateErr.addClass("ledgr-hidden");
            dateErr.textContent = "";
        }
        let hasError = false;
        const amt = parseFloat(this.amount);
        if (!amt || isNaN(amt) || amt <= 0) {
            if (amtErr) {
                amtErr.textContent = "Please enter a valid positive amount.";
                amtErr.removeClass("ledgr-hidden");
            }
            (_a = this.amtInput) === null || _a === void 0 ? void 0 : _a.focus();
            hasError = true;
        }
        if (!window.moment(this.date, "YYYY-MM-DD", true).isValid()) {
            if (dateErr) {
                dateErr.textContent = "Date must be YYYY-MM-DD (e.g. 2026-08-18).";
                dateErr.removeClass("ledgr-hidden");
            }
            hasError = true;
        }
        if (hasError)
            return;
        // Block save if currency has no exchange rate — require a second tap to confirm
        const base = this.settings.baseCurrency;
        if (this.currency !== base) {
            const rates = this.settings.exchangeRates.rates;
            const hasRate = rates[`${base}_${this.currency}`] || rates[`${this.currency}_${base}`];
            if (!hasRate) {
                if (!this._missingRateConfirmed) {
                    this._missingRateConfirmed = true;
                    if (amtErr) {
                        amtErr.textContent = `No exchange rate set for ${this.currency} → ${base}. Tap Record again to record anyway, or cancel and update rates in Settings → Exchange Rates.`;
                        amtErr.removeClass("ledgr-hidden");
                    }
                    return;
                }
                this._missingRateConfirmed = false;
            }
        }
        await (0, transactions_1.saveTransaction)(this.app, this.settings, {
            date: this.date,
            type: this.type,
            amount: amt,
            currency: this.currency,
            category: this.category,
            subcategory: this.subcategory,
            note: this.note,
        });
        // Brief "Recorded" confirmation before closing
        if (this.saveBtn) {
            this.saveBtn.textContent = "Recorded";
            this.saveBtn.disabled = true;
            window.setTimeout(() => this.close(), 600);
        }
        else {
            this.close();
        }
    }
    onClose() {
        this.contentEl.empty();
    }
}
exports.QuickCaptureModal = QuickCaptureModal;
