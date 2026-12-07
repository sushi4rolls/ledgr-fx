"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BulkObligationsModal = exports.BILL_CATEGORIES = void 0;
const obsidian_1 = require("obsidian");
const networth_1 = require("../data/networth");
const bills_1 = require("../data/bills");
const liabilities_1 = require("../data/liabilities");
const settings_1 = require("../settings");
// Quick-select categories covering common real-world bills
exports.BILL_CATEGORIES = [
    { label: "Rent", category: "Housing", subcategory: "Rent" },
    { label: "Utilities", category: "Housing", subcategory: "Utilities" },
    { label: "Mobile / Internet", category: "Housing", subcategory: "Internet" },
    { label: "Subscriptions", category: "Subscriptions", subcategory: "Other subscription" },
    { label: "Transport", category: "Transport", subcategory: "Other" },
    { label: "Insurance", category: "Health", subcategory: "Other" },
    { label: "Other", category: "Other", subcategory: "Other" },
];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDINAL_LABELS = {
    "1st": 1, "2nd": 2, "3rd": 3, "4th": 4, "last": -1,
    "first": 1, "second": 2, "third": 3, "fourth": 4,
};
// Parse "2nd Wednesday" → { nth: 2, weekday: 3 } or number → day of month
function parseDueDay(raw) {
    const s = raw.trim().toLowerCase();
    if (!s)
        return null;
    // Nth weekday: "2nd wednesday", "3rd wed", "last friday"
    for (const [ord, nth] of Object.entries(ORDINAL_LABELS)) {
        for (let wd = 0; wd < 7; wd++) {
            const wdName = WEEKDAY_NAMES[wd].toLowerCase();
            const wdShort = wdName.slice(0, 3);
            if (s.includes(ord) && (s.includes(wdName) || s.includes(wdShort))) {
                return { type: "nth_weekday", nth, weekday: wd };
            }
        }
    }
    // Plain day number
    const n = parseInt(s);
    if (!isNaN(n) && n >= 1 && n <= 31) {
        return { type: "day_of_month", day: n };
    }
    return null;
}
class BulkObligationsModal extends obsidian_1.Modal {
    constructor(app, plugin, onComplete) {
        super(app);
        this.rows = [];
        this.lastCurrency = null; // new rows inherit the last picked currency
        this.plugin = plugin;
        this.onComplete = onComplete;
        // Start with 1 blank row — user adds more via Tab or + Add row
        this.rows = [this.blankRow()];
    }
    blankRow() {
        var _a;
        return { name: "", amount: "", currency: (_a = this.lastCurrency) !== null && _a !== void 0 ? _a : this.plugin.settings.baseCurrency, dueDay: "", type: "bill", liabType: "personal_loan", categoryIdx: 0, frequency: "monthly", dueMonth: new Date().getMonth() + 1 };
    }
    onOpen() { this.render(); }
    render() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass("ledgr-bulk-obligations");
        this.modalEl.addClass("ledgr-bulk-modal");
        contentEl.createEl("h2", { text: "Set Up Bills & Liabilities" });
        contentEl.createEl("p", {
            text: "Enter your bills, loans, and recurring payments. Use \"Varies\" for credit cards. For weekday schedules, type e.g. \"2nd Wednesday\".",
            cls: "ledgr-onboarding-sub",
        });
        // Column headers
        const headerRow = contentEl.createDiv("ledgr-bulk-header-row");
        // Column 4: "Category" for bills, liability sub-type for liabilities — label covers both
        ["Name", "Amount", "Due", "Category / Sub-type", "Type", "Frequency", ""].forEach((h) => {
            headerRow.createSpan({ text: h, cls: "ledgr-bulk-col-header" });
        });
        // Entry rows
        const rowsContainer = contentEl.createDiv("ledgr-bulk-rows");
        this.rows.forEach((row, idx) => this.renderRow(rowsContainer, row, idx));
        // Add row button
        const addRowBtn = contentEl.createEl("button", { text: "+ Add row", cls: "ledgr-budget-btn ledgr-bulk-add-row" });
        addRowBtn.onclick = () => {
            this.rows.push(this.blankRow());
            this.render();
        };
        // Help text
        const helpEl = contentEl.createEl("p", { cls: "ledgr-bulk-help" });
        helpEl.createSpan({ text: "Bill = subscription or utility (no running balance). " });
        helpEl.createSpan({ text: "Liability = loan or credit card (has a balance to pay down)." });
        // Split installment note
        contentEl.createEl("p", {
            text: "For payments split across multiple dates in the same month (e.g. paid twice), add a separate row for each date.",
            cls: "ledgr-bulk-help",
        });
        contentEl.createDiv("ledgr-bearing-rule-thin");
        // Add All button
        const addAllBtn = contentEl.createEl("button", {
            text: `Add All (${this.rows.filter((r) => r.name.trim()).length})`,
            cls: "ledgr-log-btn mod-cta",
        });
        addAllBtn.onclick = () => { void this.saveAll(); };
        const cancelBtn = contentEl.createEl("button", { text: "Cancel", cls: "ledgr-budget-btn" });
        cancelBtn.onclick = () => this.close();
    }
    renderRow(parent, row, idx) {
        const rowEl = parent.createDiv("ledgr-bulk-row");
        // Name
        const nameInput = rowEl.createEl("input", {
            attr: { type: "text", placeholder: "e.g. Netflix", class: "ledgr-inline-input ledgr-bulk-name" },
        });
        nameInput.value = row.name;
        nameInput.oninput = () => { row.name = nameInput.value; this.updateAddAllCount(); };
        nameInput.onkeydown = (e) => { if (e.key === "Tab" && idx === this.rows.length - 1) {
            e.preventDefault();
            this.rows.push(this.blankRow());
            this.render();
        } };
        // Amount + currency share one grid cell
        const amtCell = rowEl.createDiv("ledgr-bulk-amount ledgr-bulk-amount-cell");
        const amtInput = amtCell.createEl("input", {
            attr: { type: "text", placeholder: "e.g. 700 or Varies", class: "ledgr-inline-input" },
        });
        amtInput.value = row.amount;
        amtInput.oninput = () => { row.amount = amtInput.value; };
        const curSelect = amtCell.createEl("select", { cls: "ledgr-inline-input ledgr-bulk-currency" });
        (0, settings_1.getSelectableCurrencies)(this.plugin.settings).forEach((c) => {
            const opt = curSelect.createEl("option");
            opt.value = c;
            opt.textContent = c;
            if (c === row.currency)
                opt.selected = true;
        });
        curSelect.onchange = () => { row.currency = curSelect.value; this.lastCurrency = curSelect.value; };
        // Due day
        const dueInput = rowEl.createEl("input", {
            attr: { type: "text", placeholder: "e.g. 15 or 2nd Wed", class: "ledgr-inline-input ledgr-bulk-due" },
        });
        dueInput.value = row.dueDay;
        dueInput.oninput = () => { row.dueDay = dueInput.value; };
        // Category (only shown for bills)
        const catSelect = rowEl.createEl("select", { cls: "ledgr-inline-input ledgr-bulk-cat" });
        exports.BILL_CATEGORIES.forEach((c, i) => {
            const opt = catSelect.createEl("option");
            opt.value = String(i);
            opt.textContent = c.label;
            if (i === row.categoryIdx)
                opt.selected = true;
        });
        catSelect.onchange = () => { row.categoryIdx = parseInt(catSelect.value); };
        // Hide category select for liability rows — column 4 slot stays in layout
        if (row.type === "liability")
            catSelect.setCssStyles({ display: "none" });
        // Liability sub-type select inserted here (col 4, DOM position 4) BEFORE the type toggle
        // so CSS grid auto-placement puts it in col 4, toggle in col 5, remove in col 6 — no implicit row
        if (row.type === "liability") {
            const liabTypeSelect = rowEl.createEl("select", { cls: "ledgr-inline-input ledgr-bulk-liab-type" });
            liabilities_1.LIABILITY_TYPES.forEach(({ key, label }) => {
                const opt = liabTypeSelect.createEl("option");
                opt.value = key;
                opt.textContent = label;
                if (key === row.liabType)
                    opt.selected = true;
            });
            liabTypeSelect.onchange = () => { row.liabType = liabTypeSelect.value; };
        }
        // Type toggle: Bill | Liability — segmented selector (col 5)
        const typeToggle = rowEl.createDiv("ledgr-bulk-type-toggle ledgr-toggle-group ledgr-toggle-group--compact");
        const billBtn = typeToggle.createEl("button", {
            text: "Bill",
            cls: `ledgr-budget-btn ledgr-toggle-btn${row.type === "bill" ? " active" : ""}`,
        });
        const liabBtn = typeToggle.createEl("button", {
            text: "Liability",
            cls: `ledgr-budget-btn ledgr-toggle-btn${row.type === "liability" ? " active" : ""}`,
        });
        billBtn.onclick = () => { row.type = "bill"; this.render(); };
        liabBtn.onclick = () => { row.type = "liability"; this.render(); };
        // Frequency select + due-month (annual only) — stacked inside one grid cell
        if (row.type === "bill") {
            const freqCell = rowEl.createDiv("ledgr-bulk-freq-cell");
            const freqSelect = freqCell.createEl("select", { cls: "ledgr-inline-input ledgr-bulk-freq" });
            [["Monthly", "monthly"], ["Annual", "annual"], ["Once", "once"]].forEach(([label, val]) => {
                const opt = freqSelect.createEl("option");
                opt.value = val;
                opt.textContent = label;
                if (val === row.frequency)
                    opt.selected = true;
            });
            // Due month stacked below freq — only visible for annual
            const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
            const dueMonthSelect = freqCell.createEl("select", {
                cls: `ledgr-inline-input ledgr-bulk-due-month${row.frequency !== "annual" ? " ledgr-hidden" : ""}`,
            });
            dueMonthSelect.createEl("option", { value: "", text: "Due month…" }).disabled = true;
            if (!row.dueMonth)
                dueMonthSelect.value = "";
            MONTHS.forEach((m, i) => {
                const opt = dueMonthSelect.createEl("option");
                opt.value = String(i + 1);
                opt.textContent = m;
                if ((i + 1) === row.dueMonth)
                    opt.selected = true;
            });
            dueMonthSelect.onchange = () => { row.dueMonth = parseInt(dueMonthSelect.value); };
            freqSelect.onchange = () => {
                row.frequency = freqSelect.value;
                dueMonthSelect.toggleClass("ledgr-hidden", row.frequency !== "annual");
            };
        }
        // Liability rows have no frequency — keep the column so ✕ stays in place
        if (row.type === "liability")
            rowEl.createDiv("ledgr-bulk-freq-cell");
        // Remove row (last column — auto)
        const removeBtn = rowEl.createEl("button", { text: "✕", cls: "ledgr-del-btn ledgr-bulk-remove" });
        removeBtn.onclick = () => { this.rows.splice(idx, 1); this.render(); };
    }
    updateAddAllCount() {
        const btn = this.contentEl.querySelector(".ledgr-log-btn.mod-cta");
        if (btn)
            btn.textContent = `Add All (${this.rows.filter((r) => r.name.trim()).length})`;
    }
    async saveAll() {
        var _a, _b, _c, _d;
        const validRows = this.rows.filter((r) => r.name.trim());
        if (validRows.length === 0) {
            new obsidian_1.Notice("No items to add — enter at least one name.");
            return;
        }
        const nwData = await (0, networth_1.loadNetWorth)(this.app, this.plugin.settings);
        const billStore = await (0, bills_1.loadBills)(this.app, this.plugin.settings);
        const baseCurrency = this.plugin.settings.baseCurrency;
        // Derive country from base currency so non-Japan users get correct account grouping
        const CURRENCY_COUNTRY = {
            JPY: "JP", PHP: "PH", USD: "US", EUR: "EU", GBP: "GB",
            AUD: "AU", CAD: "CA", SGD: "SG", HKD: "HK", KRW: "KR",
            INR: "IN", MYR: "MY", THB: "TH", IDR: "ID", VND: "VN",
        };
        const countryFor = (cur) => { var _a, _b; return (_b = (_a = CURRENCY_COUNTRY[cur]) !== null && _a !== void 0 ? _a : CURRENCY_COUNTRY[baseCurrency]) !== null && _b !== void 0 ? _b : "OTHER"; };
        let added = 0;
        for (const row of validRows) {
            const isVariableRaw = row.amount.trim().toLowerCase() === "varies" || row.amount.trim() === "";
            const amountNum = isVariableRaw ? 0 : (parseFloat(row.amount) || 0);
            const amountType = isVariableRaw ? "variable" : "fixed";
            const dueParsed = parseDueDay(row.dueDay);
            const currency = row.currency || baseCurrency;
            if (row.type === "bill") {
                const cat = (_a = exports.BILL_CATEGORIES[row.categoryIdx]) !== null && _a !== void 0 ? _a : exports.BILL_CATEGORIES[exports.BILL_CATEGORIES.length - 1];
                // For annual bills: due day defaults to 1 if left blank, due month defaults to current month
                const resolvedDueParsed = dueParsed !== null && dueParsed !== void 0 ? dueParsed : (row.frequency === "annual" ? { type: "day_of_month", day: 1 } : null);
                const resolvedDueMonth = row.frequency === "annual" ? (row.dueMonth || new Date().getMonth() + 1) : undefined;
                const bill = {
                    id: `bill_${Date.now()}_${added}`,
                    name: row.name.trim(),
                    amount: amountNum,
                    amountType,
                    currency,
                    category: cat.category,
                    subcategory: cat.subcategory,
                    frequency: row.frequency,
                    dueMonth: resolvedDueMonth,
                    dueDateType: (_b = resolvedDueParsed === null || resolvedDueParsed === void 0 ? void 0 : resolvedDueParsed.type) !== null && _b !== void 0 ? _b : "day_of_month",
                    dueDay: (resolvedDueParsed === null || resolvedDueParsed === void 0 ? void 0 : resolvedDueParsed.type) === "day_of_month" ? resolvedDueParsed.day : undefined,
                    dueWeekOrdinal: (resolvedDueParsed === null || resolvedDueParsed === void 0 ? void 0 : resolvedDueParsed.type) === "nth_weekday" ? resolvedDueParsed.nth : undefined,
                    dueWeekday: (resolvedDueParsed === null || resolvedDueParsed === void 0 ? void 0 : resolvedDueParsed.type) === "nth_weekday" ? resolvedDueParsed.weekday : undefined,
                    reminderEnabled: true,
                    reminderDaysAhead: 3,
                    payments: [],
                };
                billStore.bills.push(bill);
            }
            else {
                // Liability
                nwData.accounts.push({
                    id: `lia_${Date.now()}_${added}`,
                    name: row.name.trim(),
                    type: (_c = row.liabType) !== null && _c !== void 0 ? _c : "personal_loan",
                    currency,
                    balance: 0,
                    country: countryFor(currency),
                    isLiability: true,
                    liabilityDetails: {
                        originalAmount: 0,
                        monthlyPayment: amountNum,
                        amountType,
                        paymentDueDay: (dueParsed === null || dueParsed === void 0 ? void 0 : dueParsed.type) === "day_of_month" ? dueParsed.day : 1,
                        dueDateType: (_d = dueParsed === null || dueParsed === void 0 ? void 0 : dueParsed.type) !== null && _d !== void 0 ? _d : "day_of_month",
                        dueWeekOrdinal: (dueParsed === null || dueParsed === void 0 ? void 0 : dueParsed.type) === "nth_weekday" ? dueParsed.nth : undefined,
                        dueWeekday: (dueParsed === null || dueParsed === void 0 ? void 0 : dueParsed.type) === "nth_weekday" ? dueParsed.weekday : undefined,
                        reminderEnabled: true,
                        reminderDaysAhead: 3,
                        payments: [],
                    },
                });
            }
            added++;
        }
        await (0, bills_1.saveBills)(this.app, this.plugin.settings, billStore);
        await (0, networth_1.saveNetWorth)(this.app, this.plugin.settings, nwData);
        this.app.workspace.trigger("ledgr:networth-updated");
        // Warn if any bill has a due date that already passed this month
        const today = window.moment();
        const currentMonth = today.format("YYYY-MM");
        const overdueNames = validRows
            .filter((r) => r.type === "bill")
            .filter((r) => {
            const parsed = parseDueDay(r.dueDay);
            if (!parsed || parsed.type !== "day_of_month")
                return false;
            const dueDate = window.moment(`${currentMonth}-${String(parsed.day).padStart(2, "0")}`);
            return dueDate.isValid() && dueDate.isBefore(today, "day");
        })
            .map((r) => r.name.trim());
        if (overdueNames.length > 0) {
            new obsidian_1.Notice(`Note: ${overdueNames.join(", ")} due date has already passed this month and will show as overdue.`);
        }
        const liabilityCount = validRows.filter((r) => r.type === "liability").length;
        const billCount = validRows.filter((r) => r.type === "bill").length;
        const parts = [];
        if (liabilityCount > 0)
            parts.push(`${liabilityCount} liabilit${liabilityCount !== 1 ? "ies" : "y"}`);
        if (billCount > 0)
            parts.push(`${billCount} bill${billCount !== 1 ? "s" : ""}`);
        new obsidian_1.Notice(`Added ${parts.join(" and ")}. ${liabilityCount > 0 ? "Go to Net Worth to set balances for your liabilities." : ""}`);
        this.close();
        this.onComplete();
    }
    onClose() { this.contentEl.empty(); }
}
exports.BulkObligationsModal = BulkObligationsModal;
