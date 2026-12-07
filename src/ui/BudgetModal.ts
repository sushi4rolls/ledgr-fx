import { App, Modal, Setting, Notice } from "obsidian";
import { getSelectableCurrencies } from "../settings";
import LedgrPlugin from "../main";
import { loadBudgets, saveBudgets, BudgetConfig } from "../data/budgets";
import { loadCategories } from "../data/categoryStore";

export class BudgetModal extends Modal {
  plugin: LedgrPlugin;
  budgets: BudgetConfig = { currency: "", limits: {} };
  expenseCategories: string[] = [];

  constructor(app: App, plugin: LedgrPlugin) {
    super(app);
    this.modalEl.addClass("ledgr-modal");
    this.plugin = plugin;
  }

  async onOpen() {
    const [budgets, catStore] = await Promise.all([
      loadBudgets(this.app, this.plugin.settings),
      loadCategories(this.app, this.plugin.settings),
    ]);
    this.budgets = budgets;
    // Ledgr FX: keep the currency the budgets were saved in (don't silently reinterpret)
    if (!this.budgets.currency) this.budgets.currency = this.plugin.settings.baseCurrency;
    this.expenseCategories = Object.keys(catStore.expense);
    this.render();
  }

  render() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("ledgr-config-modal");
    contentEl.createEl("h2", { text: "Monthly Budgets" });
    contentEl.createEl("p", {
      text: "Monthly spending limit per category. Leave blank for no limit. Bills in the same category count toward its limit.",
      cls: "setting-item-description",
    });

    new Setting(contentEl)
      .setName("Currency")
      .setDesc("All limits below are in this currency.")
      .addDropdown((d) => {
        const opts = getSelectableCurrencies(this.plugin.settings);
        if (this.budgets.currency && !opts.includes(this.budgets.currency)) opts.push(this.budgets.currency);
        opts.forEach((c) => d.addOption(c, c));
        d.setValue(this.budgets.currency).onChange((v) => { this.budgets.currency = v; });
      });

    this.expenseCategories.forEach((cat) => {
      new Setting(contentEl)
        .setName(cat)
        .addText((t) =>
          t
            .setPlaceholder("No limit")
            .setValue(this.budgets.limits[cat] ? String(this.budgets.limits[cat]) : "")
            .onChange((v) => {
              const n = parseFloat(v);
              if (n > 0) this.budgets.limits[cat] = n;
              else delete this.budgets.limits[cat];
            })
        );
    });

    new Setting(contentEl).addButton((btn) =>
      btn
        .setButtonText("Save Budgets")
        .setCta()
        .onClick(() => {
          void (async () => {
            await saveBudgets(this.app, this.plugin.settings, this.budgets);
            this.app.workspace.trigger("ledgr:transaction-saved");
            new Notice("Budgets saved");
            this.close();
          })();
        })
    );
  }

  onClose() {
    this.contentEl.empty();
  }
}
