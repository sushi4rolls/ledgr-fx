"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BudgetModal = void 0;
const obsidian_1 = require("obsidian");
const budgets_1 = require("../data/budgets");
const categoryStore_1 = require("../data/categoryStore");
class BudgetModal extends obsidian_1.Modal {
    constructor(app, plugin) {
        super(app);
        this.budgets = { currency: "", limits: {} };
        this.expenseCategories = [];
        this.plugin = plugin;
    }
    async onOpen() {
        const [budgets, catStore] = await Promise.all([
            (0, budgets_1.loadBudgets)(this.app, this.plugin.settings),
            (0, categoryStore_1.loadCategories)(this.app, this.plugin.settings),
        ]);
        this.budgets = budgets;
        this.budgets.currency = this.plugin.settings.baseCurrency;
        this.expenseCategories = Object.keys(catStore.expense);
        this.render();
    }
    render() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass("ledgr-config-modal");
        contentEl.createEl("h2", { text: "Monthly Budgets" });
        contentEl.createEl("p", {
            text: `Amounts in ${this.plugin.settings.baseCurrency}. Leave blank for no limit.`,
            cls: "setting-item-description",
        });
        this.expenseCategories.forEach((cat) => {
            new obsidian_1.Setting(contentEl)
                .setName(cat)
                .addText((t) => t
                .setPlaceholder("No limit")
                .setValue(this.budgets.limits[cat] ? String(this.budgets.limits[cat]) : "")
                .onChange((v) => {
                const n = parseFloat(v);
                if (n > 0)
                    this.budgets.limits[cat] = n;
                else
                    delete this.budgets.limits[cat];
            }));
        });
        new obsidian_1.Setting(contentEl).addButton((btn) => btn
            .setButtonText("Save Budgets")
            .setCta()
            .onClick(() => {
            void (async () => {
                await (0, budgets_1.saveBudgets)(this.app, this.plugin.settings, this.budgets);
                this.app.workspace.trigger("ledgr:transaction-saved");
                new obsidian_1.Notice("Budgets saved");
                this.close();
            })();
        }));
    }
    onClose() {
        this.contentEl.empty();
    }
}
exports.BudgetModal = BudgetModal;
