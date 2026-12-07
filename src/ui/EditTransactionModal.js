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
exports.EditTransactionModal = void 0;
const obsidian_1 = require("obsidian");
const settings_1 = require("../settings");
const categories_1 = require("../constants/categories");
const categoryStore_1 = require("../data/categoryStore");
class EditTransactionModal extends obsidian_1.Modal {
    constructor(app, plugin, tx, month, lineIndex, onSaved) {
        var _a;
        super(app);
        this.catStore = { expense: categories_1.CATEGORIES, income: categories_1.INCOME_CATEGORIES };
        this.plugin = plugin;
        this.tx = tx;
        this.month = month;
        this.lineIndex = lineIndex;
        this.onSaved = onSaved;
        this.type = tx.type;
        this.amount = String(tx.amount);
        this.currency = tx.currency;
        this.category = tx.category;
        this.subcategory = tx.subcategory;
        this.note = tx.note;
        this.date = tx.date;
        // Preserve stream — never drop it on edit
        this.stream = (_a = tx.stream) !== null && _a !== void 0 ? _a : "ocf";
    }
    async onOpen() {
        this.catStore = await (0, categoryStore_1.loadCategories)(this.app, this.plugin.settings);
        void this.render().catch(console.error);
        this.contentEl.addEventListener("keydown", (e) => {
            if (e.key === "Enter" && !e.shiftKey) {
                // Guard: don't save when focus is in a text/textarea field other than the amount
                const target = e.target;
                const isTextInput = (target.tagName === "INPUT" && target.type === "text")
                    || target.tagName === "TEXTAREA";
                if (isTextInput)
                    return; // let Enter behave normally in text fields
                e.preventDefault();
                void this.save();
            }
        });
    }
    async render() {
        var _a;
        const { contentEl } = this;
        contentEl.empty();
        contentEl.createEl("h2", { text: "Edit Transaction" });
        // Type toggle (Expense | Income) — allows fixing miscategorised type
        const typeRow = contentEl.createDiv("ledgr-edit-type-row");
        typeRow.createSpan({ text: "Type", cls: "ledgr-meta" });
        const typeToggle = typeRow.createDiv("ledgr-btn-row ledgr-toggle-group");
        const expBtn = typeToggle.createEl("button", { text: "Expense", cls: `ledgr-budget-btn ledgr-toggle-btn${this.type === "expense" ? " active" : ""}` });
        const incBtn = typeToggle.createEl("button", { text: "Income", cls: `ledgr-budget-btn ledgr-toggle-btn${this.type === "income" ? " active" : ""}` });
        expBtn.onclick = () => {
            var _a;
            var _b, _c;
            this.type = "expense";
            const firstCat = (_b = Object.keys(this.catStore.expense)[0]) !== null && _b !== void 0 ? _b : "Other";
            this.category = firstCat;
            this.subcategory = (_c = (_a = this.catStore.expense[firstCat]) === null || _a === void 0 ? void 0 : _a[0]) !== null && _c !== void 0 ? _c : "Other";
            void this.render().catch(console.error);
        };
        incBtn.onclick = () => {
            var _a;
            var _b, _c;
            this.type = "income";
            const firstCat = (_b = Object.keys(this.catStore.income)[0]) !== null && _b !== void 0 ? _b : "Income";
            this.category = firstCat;
            this.subcategory = (_c = (_a = this.catStore.income[firstCat]) === null || _a === void 0 ? void 0 : _a[0]) !== null && _c !== void 0 ? _c : "Other income";
            void this.render().catch(console.error);
        };
        const catMap = this.type === "income" ? this.catStore.income : this.catStore.expense;
        new obsidian_1.Setting(contentEl)
            .setName("Amount")
            .addText((t) => t.setValue(this.amount).onChange((v) => (this.amount = v)))
            .addDropdown((d) => {
            const currencies = (0, settings_1.getSelectableCurrencies)(this.plugin.settings);
            if (this.currency && !currencies.includes(this.currency))
                currencies.push(this.currency);
            currencies.forEach((c) => { d.addOption(c, c); });
            void d.setValue(this.currency).onChange((v) => (this.currency = v));
        });
        new obsidian_1.Setting(contentEl)
            .setName("Category")
            .addDropdown((d) => {
            Object.keys(catMap).forEach((c) => { d.addOption(c, c); });
            void d.setValue(this.category).onChange((v) => {
                var _a;
                var _b;
                this.category = v;
                this.subcategory = (_b = (_a = catMap[v]) === null || _a === void 0 ? void 0 : _a[0]) !== null && _b !== void 0 ? _b : "Other";
                void this.render().catch(console.error);
            });
        });
        const subs = (_a = catMap[this.category]) !== null && _a !== void 0 ? _a : ["Other"];
        new obsidian_1.Setting(contentEl)
            .setName("Subcategory")
            .addDropdown((d) => {
            subs.forEach((s) => { d.addOption(s, s); });
            void d.setValue(this.subcategory).onChange((v) => (this.subcategory = v));
        });
        new obsidian_1.Setting(contentEl)
            .setName("Note")
            .addText((t) => t.setValue(this.note).onChange((v) => (this.note = v)));
        const dateSetting = new obsidian_1.Setting(contentEl).setName("Date");
        (await Promise.resolve().then(() => __importStar(require("./DatePicker")))).createDateInput(dateSetting.controlEl, this.date, (v) => (this.date = v));
        // Stream selector — lets users correct misclassified cash flow streams
        const streamRow = contentEl.createDiv("ledgr-edit-stream-row");
        streamRow.createSpan({ text: "Cash flow", cls: "ledgr-meta" });
        const streamToggle = streamRow.createDiv("ledgr-btn-row ledgr-toggle-group");
        ["ocf", "icf", "fcf"].forEach((s) => {
            const labels = { ocf: "Operating", icf: "Investing", fcf: "Financing" };
            const btn = streamToggle.createEl("button", {
                text: labels[s],
                cls: `ledgr-budget-btn ledgr-toggle-btn ledgr-stream-btn${this.stream === s ? " active" : ""}`,
            });
            btn.onclick = () => { this.stream = s; void this.render().catch(console.error); };
        });
        contentEl.createEl("p", { cls: "ledgr-error ledgr-error-edit ledgr-hidden", text: "" });
        new obsidian_1.Setting(contentEl).addButton((btn) => btn.setButtonText("Record (Enter)").setCta().onClick(() => void this.save()));
    }
    async save() {
        var _a;
        const errEl = this.contentEl.querySelector(".ledgr-error-edit");
        if (errEl) {
            errEl.addClass("ledgr-hidden");
            errEl.textContent = "";
        }
        const amt = parseFloat(this.amount);
        if (!amt || isNaN(amt) || amt <= 0) {
            if (errEl) {
                errEl.textContent = "Please enter a valid amount.";
                errEl.removeClass("ledgr-hidden");
            }
            return;
        }
        if (!window.moment(this.date, "YYYY-MM-DD", true).isValid()) {
            if (errEl) {
                errEl.textContent = "Date must be YYYY-MM-DD.";
                errEl.removeClass("ledgr-hidden");
            }
            return;
        }
        const filePath = (0, obsidian_1.normalizePath)(`${this.plugin.settings.financeFolder}/transactions/${this.month}.md`);
        const file = this.app.vault.getAbstractFileByPath(filePath);
        if (!(file instanceof obsidian_1.TFile))
            return;
        const content = await this.app.vault.read(file);
        const lines = content.split("\n");
        const dataLineIndices = [];
        lines.forEach((l, i) => { if (l.startsWith("| 20"))
            dataLineIndices.push(i); });
        const targetIdx = dataLineIndices[this.lineIndex];
        if (targetIdx === undefined)
            return;
        // Preserve stream in both table row and DV line
        const stream = this.stream;
        const newRow = `| ${this.date} | ${this.type} | ${amt} | ${this.currency} | ${this.category} | ${this.subcategory} | ${this.note || "-"} | ${stream} |`;
        const dvLine = `%%[date:: ${this.date}] [type:: ${this.type}] [amount:: ${amt}] [currency:: ${this.currency}] [category:: ${this.category}] [subcategory:: ${this.subcategory}]${this.note ? ` [note:: ${this.note}]` : ""} [stream:: ${stream}]%%`;
        lines[targetIdx] = newRow;
        if ((_a = lines[targetIdx + 1]) === null || _a === void 0 ? void 0 : _a.startsWith("%%")) {
            lines[targetIdx + 1] = dvLine;
        }
        await this.app.vault.modify(file, lines.join("\n"));
        new obsidian_1.Notice("Transaction updated");
        this.app.workspace.trigger("ledgr:transaction-saved");
        this.close();
    }
    onClose() {
        this.contentEl.empty();
    }
}
exports.EditTransactionModal = EditTransactionModal;
