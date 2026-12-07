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
exports.BillsModal = void 0;
const obsidian_1 = require("obsidian");
const bills_1 = require("../data/bills");
const networth_1 = require("../data/networth");
const liabilities_1 = require("../data/liabilities");
const currencies_1 = require("../constants/currencies");
const BulkObligationsModal_1 = require("./BulkObligationsModal");
class BillsModal extends obsidian_1.Modal {
    constructor(app, plugin) {
        super(app);
        this.billStore = { bills: [] };
        this.plugin = plugin;
    }
    async onOpen() {
        this.billStore = await (0, bills_1.loadBills)(this.app, this.plugin.settings);
        void this.render();
    }
    async render() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass("ledgr-config-modal");
        contentEl.createEl("h2", { text: "Bills" });
        contentEl.createEl("p", {
            text: "Bills and recurring payments you track each month. Liabilities (loans, credit cards) are managed in Net Worth.",
            cls: "setting-item-description",
        });
        const currentMonth = window.moment().format("YYYY-MM");
        // ── Recurring Bills ──────────────────────────────────────────────────────
        const billHdr = contentEl.createDiv("ledgr-section-header");
        billHdr.createEl("h3", { text: "Recurring Bills" });
        const activeBills = this.billStore.bills.filter((b) => !b.closedAt);
        const archivedBills = this.billStore.bills.filter((b) => b.closedAt);
        if (activeBills.length === 0) {
            contentEl.createEl("p", {
                text: "No bills yet. Add subscriptions, utilities, and fixed monthly bills.",
                cls: "ledgr-empty-state",
            });
        }
        else {
            const billsTableWrap = contentEl.createDiv("ledgr-tx-table-wrap");
            const table = billsTableWrap.createEl("table", { cls: "ledgr-tx-table" });
            const hrow = table.createEl("thead").createEl("tr");
            ["Name", "Amount", "Due", ""].forEach((h) => hrow.createEl("th", { text: h }));
            const tbody = table.createEl("tbody");
            activeBills.forEach((bill) => {
                const tr = tbody.createEl("tr");
                const nameCell = tr.createEl("td");
                nameCell.createDiv({ text: bill.name });
                nameCell.createDiv({ text: `${bill.category} / ${bill.subcategory}`, cls: "ledgr-tx-subcat" });
                const amtText = bill.amountType === "variable"
                    ? "Varies"
                    : bill.amountMax
                        ? `${(0, currencies_1.formatCurrency)(bill.amount, bill.currency)}–${(0, currencies_1.formatCurrency)(bill.amountMax, bill.currency)}`
                        : (0, currencies_1.formatCurrency)(bill.amount, bill.currency);
                tr.createEl("td", { text: amtText, cls: "ledgr-text-right" });
                const dueDay = (0, bills_1.resolveBillDueDay)(bill, currentMonth);
                const dueText = dueDay !== null
                    ? window.moment(`${currentMonth}-${String(dueDay).padStart(2, "0")}`).format("MMM D")
                    : "—";
                tr.createEl("td", { text: dueText, cls: "ledgr-liability-due" });
                const actionTd = tr.createEl("td", { cls: "ledgr-tx-actions" });
                // Edit button — opens inline edit row
                const editBtn = actionTd.createEl("button", { text: "Edit", cls: "ledgr-budget-btn" });
                editBtn.onclick = () => this.renderInlineEditRow(tr, bill);
                const archiveBtn = actionTd.createEl("button", { text: "Archive", cls: "ledgr-remove-btn" });
                archiveBtn.onclick = async () => {
                    const fresh = await (0, bills_1.loadBills)(this.app, this.plugin.settings);
                    const b = fresh.bills.find((x) => x.id === bill.id);
                    if (b)
                        b.closedAt = window.moment().format("YYYY-MM-DD");
                    await (0, bills_1.saveBills)(this.app, this.plugin.settings, fresh);
                    this.app.workspace.trigger("ledgr:networth-updated");
                    this.billStore = fresh;
                    void this.render();
                    new obsidian_1.Notice(`"${bill.name}" archived`);
                };
            });
        }
        // Add bill button
        const addBillBtn = contentEl.createEl("button", { text: "+ Add Bill", cls: "ledgr-log-btn mod-cta" });
        addBillBtn.setCssStyles({ marginTop: "var(--ledgr-spacing-md)" });
        addBillBtn.onclick = () => {
            this.close();
            new BulkObligationsModal_1.BulkObligationsModal(this.app, this.plugin, () => {
                void (0, bills_1.loadBills)(this.app, this.plugin.settings)
                    .then((store) => {
                    this.billStore = store;
                    this.open();
                })
                    .catch(() => {
                    new obsidian_1.Notice("Failed to reload bills. Please reopen Bills.");
                });
            }).open();
        };
        // Archived bills
        if (archivedBills.length > 0) {
            let showArchived = false;
            const toggleLink = contentEl.createEl("a", {
                text: `Show archived (${archivedBills.length})`,
                cls: "ledgr-bearing-guidance-link",
            });
            toggleLink.setCssStyles({ display: "block", marginTop: "var(--ledgr-spacing-sm)" });
            const archivedSection = contentEl.createDiv("ledgr-hidden");
            archivedBills.forEach((bill) => {
                var _a;
                const row = archivedSection.createDiv("ledgr-scheduled-row ledgr-scheduled-paid");
                row.createSpan({ text: bill.name, cls: "ledgr-scheduled-name ledgr-text-faint" });
                row.createSpan({ text: `Archived ${(_a = bill.closedAt) !== null && _a !== void 0 ? _a : ""}`, cls: "ledgr-scheduled-due ledgr-text-faint" });
                const restoreBtn = row.createEl("button", { text: "Restore", cls: "ledgr-budget-btn" });
                restoreBtn.onclick = async () => {
                    const fresh = await (0, bills_1.loadBills)(this.app, this.plugin.settings);
                    const b = fresh.bills.find((x) => x.id === bill.id);
                    if (b)
                        delete b.closedAt;
                    await (0, bills_1.saveBills)(this.app, this.plugin.settings, fresh);
                    this.billStore = fresh;
                    void this.render();
                };
            });
            toggleLink.onclick = () => {
                showArchived = !showArchived;
                archivedSection.toggleClass("ledgr-hidden", !showArchived);
                toggleLink.textContent = showArchived
                    ? `Hide archived (${archivedBills.length})`
                    : `Show archived (${archivedBills.length})`;
            };
        }
        // ── Liabilities summary (read-only, link to Net Worth) ───────────────────
        contentEl.createDiv("ledgr-bearing-rule-thin").setCssStyles({ margin: "var(--ledgr-spacing-md) 0" });
        const liabHdr = contentEl.createDiv("ledgr-section-header");
        liabHdr.createEl("h3", { text: "Liabilities" });
        try {
            const nwData = await (0, networth_1.loadNetWorth)(this.app, this.plugin.settings);
            const activeLiabs = nwData.accounts.filter((a) => { var _a; return a.isLiability && !((_a = a.liabilityDetails) === null || _a === void 0 ? void 0 : _a.closedAt); });
            if (activeLiabs.length === 0) {
                contentEl.createEl("p", { text: "No liabilities tracked.", cls: "ledgr-empty-state" });
            }
            else {
                const tableWrap = contentEl.createDiv("ledgr-tx-table-wrap");
                const liabTable = tableWrap.createEl("table", { cls: "ledgr-tx-table" });
                const lhrow = liabTable.createEl("thead").createEl("tr");
                ["Name", "Type", "Balance", "Monthly"].forEach((h) => lhrow.createEl("th", { text: h }));
                const ltbody = liabTable.createEl("tbody");
                activeLiabs.forEach((acc) => {
                    var _a;
                    var _b;
                    const tr = ltbody.createEl("tr");
                    tr.createEl("td", { text: acc.name });
                    const typeLabel = (_b = (_a = liabilities_1.LIABILITY_TYPES.find((t) => t.key === acc.type)) === null || _a === void 0 ? void 0 : _a.label) !== null && _b !== void 0 ? _b : acc.type;
                    tr.createEl("td", { text: typeLabel, cls: "ledgr-empty" });
                    const balCell = tr.createEl("td", { cls: "ledgr-text-right" });
                    if (acc.balance === 0) {
                        balCell.createSpan({ text: "¥0", cls: "ledgr-text-secondary" });
                        balCell.createEl("a", { text: " set →", cls: "ledgr-bearing-guidance-link" }).onclick = () => {
                            this.close();
                            void this.plugin.openView("ledgr-networth");
                        };
                    }
                    else {
                        balCell.createSpan({ text: (0, currencies_1.formatCurrency)(acc.balance, acc.currency), cls: "ledgr-expense" });
                    }
                    const ld = acc.liabilityDetails;
                    const monthlyText = (ld === null || ld === void 0 ? void 0 : ld.amountType) === "variable"
                        ? "Varies"
                        : (ld === null || ld === void 0 ? void 0 : ld.monthlyPayment)
                            ? (0, currencies_1.formatCurrency)(ld.monthlyPayment, acc.currency) + " / mo"
                            : "—";
                    tr.createEl("td", { text: monthlyText, cls: "ledgr-liability-monthly" });
                });
            }
        }
        catch { /* no networth data */ }
        const nwLink = contentEl.createEl("a", {
            text: "Manage liabilities in Net Worth →",
            cls: "ledgr-bearing-guidance-link",
        });
        nwLink.setCssStyles({ display: "block", marginTop: "var(--ledgr-spacing-sm)" });
        nwLink.onclick = () => {
            this.close();
            void this.plugin.openView("ledgr-networth");
        };
    }
    async renderInlineEditRow(originalRow, bill) {
        var _a, _b, _c;
        // Replace the table row with an inline edit form, restore on cancel
        const editRow = originalRow.createEl("tr", { cls: "ledgr-bill-edit-row" });
        originalRow.replaceWith(editRow);
        const cell = editRow.createEl("td", { attr: { colspan: "4" } });
        cell.setCssStyles({ padding: "var(--ledgr-spacing-sm)" });
        const form = cell.createDiv("ledgr-edit-card");
        form.setCssStyles({ margin: "0" });
        // Name
        const nameRow = form.createDiv("ledgr-edit-card-row");
        nameRow.createSpan({ text: "Name", cls: "ledgr-meta" });
        const nameInput = nameRow.createEl("input", { attr: { type: "text", class: "ledgr-inline-input" } });
        nameInput.value = bill.name;
        // Amount
        const amtRow = form.createDiv("ledgr-edit-card-row");
        amtRow.createSpan({ text: "Amount", cls: "ledgr-meta" });
        const amtInput = amtRow.createEl("input", {
            attr: { type: "text", placeholder: "e.g. 700 or Varies", class: "ledgr-inline-input" },
        });
        amtInput.value = bill.amountType === "variable" ? "Varies" : String(bill.amount);
        const { getSelectableCurrencies } = await Promise.resolve().then(() => __importStar(require("../settings")));
        const curSelect = amtRow.createEl("select", { cls: "ledgr-inline-input" });
        const curOptions = getSelectableCurrencies(this.plugin.settings);
        if (bill.currency && !curOptions.includes(bill.currency))
            curOptions.push(bill.currency);
        curOptions.forEach((c) => {
            const opt = curSelect.createEl("option");
            opt.value = c;
            opt.textContent = c;
            if (c === bill.currency)
                opt.selected = true;
        });
        // Frequency
        const freqRow = form.createDiv("ledgr-edit-card-row");
        freqRow.createSpan({ text: "Frequency", cls: "ledgr-meta" });
        const freqSelect = freqRow.createEl("select", { cls: "ledgr-inline-input" });
        const currentFreq = (_a = bill.frequency) !== null && _a !== void 0 ? _a : "monthly";
        [["Monthly", "monthly"], ["Annual", "annual"], ["Once", "once"]].forEach(([label, val]) => {
            const opt = freqSelect.createEl("option");
            opt.value = val;
            opt.textContent = label;
            if (val === currentFreq)
                opt.selected = true;
        });
        // Show dueMonth input when annual
        const dueMonthRow = form.createDiv(`ledgr-edit-card-row${currentFreq !== "annual" ? " ledgr-hidden" : ""}`);
        dueMonthRow.createSpan({ text: "Due month", cls: "ledgr-meta" });
        const dueMonthInput = dueMonthRow.createEl("input");
        dueMonthInput.setAttribute("type", "number");
        dueMonthInput.min = "1";
        dueMonthInput.max = "12";
        dueMonthInput.className = "ledgr-inline-input";
        dueMonthInput.setCssStyles({ width: "56px" });
        dueMonthInput.value = String((_b = bill.dueMonth) !== null && _b !== void 0 ? _b : 1);
        freqSelect.onchange = () => { dueMonthRow.toggleClass("ledgr-hidden", freqSelect.value !== "annual"); };
        // Category — quick-select same as BulkObligationsModal
        const { BILL_CATEGORIES } = await Promise.resolve().then(() => __importStar(require("./BulkObligationsModal")));
        const catRow = form.createDiv("ledgr-edit-card-row");
        catRow.createSpan({ text: "Category", cls: "ledgr-meta" });
        const catSelect = catRow.createEl("select", { cls: "ledgr-inline-input" });
        let currentCatIdx = BILL_CATEGORIES.findIndex((c) => c.category === bill.category && c.subcategory === bill.subcategory);
        if (currentCatIdx < 0)
            currentCatIdx = BILL_CATEGORIES.length - 1;
        BILL_CATEGORIES.forEach((c, i) => {
            const opt = catSelect.createEl("option");
            opt.value = String(i);
            opt.textContent = c.label;
            if (i === currentCatIdx)
                opt.selected = true;
        });
        // Due date — Date/Weekday segmented toggle
        const dueRow = form.createDiv("ledgr-edit-card-row ledgr-due-spec-row");
        dueRow.createSpan({ text: "Due", cls: "ledgr-meta" });
        const isNthWeekday = bill.dueDateType === "nth_weekday";
        const dueTypeToggle = dueRow.createDiv("ledgr-toggle-group");
        const dayBtn = dueTypeToggle.createEl("button", { text: "Date", cls: `ledgr-budget-btn ledgr-toggle-btn${!isNthWeekday ? " active" : ""}` });
        const wdBtn = dueTypeToggle.createEl("button", { text: "Weekday", cls: `ledgr-budget-btn ledgr-toggle-btn${isNthWeekday ? " active" : ""}` });
        const dayInputWrap = dueRow.createDiv(`ledgr-due-day-wrap${isNthWeekday ? " ledgr-hidden" : ""}`);
        const dueInput = dayInputWrap.createEl("input");
        dueInput.setAttribute("type", "number");
        dueInput.min = "1";
        dueInput.max = "31";
        dueInput.className = "ledgr-inline-input";
        dueInput.setCssStyles({ width: "56px" });
        dueInput.value = bill.dueDay ? String(bill.dueDay) : "1";
        const ORDINALS = [["1st", 1], ["2nd", 2], ["3rd", 3], ["4th", 4], ["Last", -1]];
        const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
        const nthWrap = dueRow.createDiv(`ledgr-due-nth-wrap${!isNthWeekday ? " ledgr-hidden" : ""}`);
        const ordSel = nthWrap.createEl("select", { cls: "ledgr-inline-input" });
        ORDINALS.forEach(([label, val]) => {
            var _a;
            const o = ordSel.createEl("option");
            o.value = String(val);
            o.textContent = label;
            if (val === ((_a = bill.dueWeekOrdinal) !== null && _a !== void 0 ? _a : 1))
                o.selected = true;
        });
        const wdSel = nthWrap.createEl("select", { cls: "ledgr-inline-input" });
        WEEKDAYS.forEach((label, i) => { var _a; const o = wdSel.createEl("option"); o.value = String(i); o.textContent = label; if (i === ((_a = bill.dueWeekday) !== null && _a !== void 0 ? _a : 1))
            o.selected = true; });
        let editDueDateType = (_c = bill.dueDateType) !== null && _c !== void 0 ? _c : "day_of_month";
        dayBtn.onclick = () => { editDueDateType = "day_of_month"; dayBtn.addClass("active"); wdBtn.removeClass("active"); dayInputWrap.removeClass("ledgr-hidden"); nthWrap.addClass("ledgr-hidden"); };
        wdBtn.onclick = () => { editDueDateType = "nth_weekday"; wdBtn.addClass("active"); dayBtn.removeClass("active"); nthWrap.removeClass("ledgr-hidden"); dayInputWrap.addClass("ledgr-hidden"); };
        // Buttons
        const btnRow = form.createDiv("ledgr-btn-row");
        const saveBtn = btnRow.createEl("button", { text: "Save", cls: "ledgr-log-btn mod-cta" });
        const cancelBtn = btnRow.createEl("button", { text: "Cancel", cls: "ledgr-budget-btn" });
        saveBtn.onclick = async () => {
            var _a;
            const fresh = await (0, bills_1.loadBills)(this.app, this.plugin.settings);
            const b = fresh.bills.find((x) => x.id === bill.id);
            if (!b)
                return;
            b.name = nameInput.value.trim() || b.name;
            const isVariables = amtInput.value.trim().toLowerCase() === "varies" || amtInput.value.trim() === "";
            if (isVariables) {
                b.amountType = "variable";
                b.amount = 0;
            }
            else {
                b.amountType = "fixed";
                b.amount = parseFloat(amtInput.value) || b.amount;
            }
            b.currency = curSelect.value || b.currency;
            // Frequency
            b.frequency = freqSelect.value;
            if (b.frequency === "annual")
                b.dueMonth = Math.min(12, Math.max(1, parseInt(dueMonthInput.value) || 1));
            // Category
            const cat = (_a = BILL_CATEGORIES[parseInt(catSelect.value)]) !== null && _a !== void 0 ? _a : BILL_CATEGORIES[BILL_CATEGORIES.length - 1];
            b.category = cat.category;
            b.subcategory = cat.subcategory;
            // Due date
            b.dueDateType = editDueDateType;
            if (editDueDateType === "day_of_month") {
                b.dueDay = Math.min(31, Math.max(1, parseInt(dueInput.value) || 1));
                b.dueWeekOrdinal = undefined;
                b.dueWeekday = undefined;
            }
            else {
                b.dueWeekOrdinal = parseInt(ordSel.value);
                b.dueWeekday = parseInt(wdSel.value);
                b.dueDay = undefined;
            }
            await (0, bills_1.saveBills)(this.app, this.plugin.settings, fresh);
            this.app.workspace.trigger("ledgr:networth-updated");
            this.billStore = fresh;
            new obsidian_1.Notice(`"${b.name}" updated`);
            void this.render();
        };
        cancelBtn.onclick = () => void this.render();
    }
    onClose() { this.contentEl.empty(); }
}
exports.BillsModal = BillsModal;
