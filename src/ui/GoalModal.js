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
exports.GoalModal = void 0;
const obsidian_1 = require("obsidian");
const settings_1 = require("../settings");
const goals_1 = require("../data/goals");
class GoalModal extends obsidian_1.Modal {
    constructor(app, plugin, store, netWorth, onSaved, editGoal) {
        var _a, _b;
        super(app);
        this.name = "";
        this.targetAmount = "";
        this.deadline = "";
        this.linkedAccountId = "";
        this.plugin = plugin;
        this.store = store;
        this.netWorth = netWorth;
        this.onSaved = onSaved;
        this.editGoal = editGoal !== null && editGoal !== void 0 ? editGoal : null;
        this.currency = plugin.settings.baseCurrency;
        if (editGoal) {
            this.name = editGoal.name;
            this.targetAmount = String(editGoal.targetAmount);
            this.currency = editGoal.currency;
            this.deadline = (_a = editGoal.deadline) !== null && _a !== void 0 ? _a : "";
            this.linkedAccountId = (_b = editGoal.linkedAccountId) !== null && _b !== void 0 ? _b : "";
        }
    }
    onOpen() { void this.render().catch(console.error); }
    async render() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass("ledgr-config-modal"); // ensures token variables + mobile label sizing
        contentEl.createEl("h2", { text: this.editGoal ? "Edit Goal" : "New Savings Goal" });
        new obsidian_1.Setting(contentEl)
            .setName("Goal name")
            .addText((t) => t.setPlaceholder("e.g. Emergency Fund").setValue(this.name).onChange((v) => (this.name = v)));
        new obsidian_1.Setting(contentEl)
            .setName("Target amount")
            .addText((t) => t.setPlaceholder("0").setValue(this.targetAmount).onChange((v) => (this.targetAmount = v)))
            .addDropdown((d) => {
            (0, settings_1.getSelectableCurrencies)(this.plugin.settings)
                .forEach((c) => { d.addOption(c, c); });
            void d.setValue(this.currency).onChange((v) => (this.currency = v));
        });
        const deadlineSetting = new obsidian_1.Setting(contentEl)
            .setName("Deadline")
            .setDesc("Optional target date");
        (await Promise.resolve().then(() => __importStar(require("./DatePicker")))).createDateInput(deadlineSetting.controlEl, this.deadline, (v) => (this.deadline = v));
        // Account link
        const accounts = this.netWorth.accounts.filter((a) => !a.isLiability);
        if (accounts.length > 0) {
            new obsidian_1.Setting(contentEl)
                .setName("Link to account")
                .setDesc("Optional — track goal from a specific account balance")
                .addDropdown((d) => {
                d.addOption("", "None");
                accounts.forEach((a) => { d.addOption(a.id, `${a.name} (${a.currency})`); });
                void d.setValue(this.linkedAccountId).onChange((v) => (this.linkedAccountId = v));
            });
        }
        contentEl.createEl("p", { cls: "ledgr-error ledgr-error-goal ledgr-hidden", text: "" });
        new obsidian_1.Setting(contentEl).addButton((btn) => btn.setButtonText(this.editGoal ? "Save Changes" : "Add Goal").setCta().onClick(() => void this.save()));
    }
    async save() {
        var _a;
        var _b;
        const errEl = this.contentEl.querySelector(".ledgr-error-goal");
        if (errEl) {
            errEl.addClass("ledgr-hidden");
            errEl.textContent = "";
        }
        if (!this.name.trim()) {
            if (errEl) {
                errEl.textContent = "Please enter a goal name.";
                errEl.removeClass("ledgr-hidden");
            }
            return;
        }
        const amt = parseFloat(this.targetAmount);
        if (!amt || isNaN(amt) || amt <= 0) {
            if (errEl) {
                errEl.textContent = "Please enter a valid target amount.";
                errEl.removeClass("ledgr-hidden");
            }
            return;
        }
        const goal = {
            id: (_b = (_a = this.editGoal) === null || _a === void 0 ? void 0 : _a.id) !== null && _b !== void 0 ? _b : `goal_${Date.now()}`,
            name: this.name.trim(),
            targetAmount: amt,
            currency: this.currency,
            deadline: this.deadline || undefined,
            linkedAccountId: this.linkedAccountId || undefined,
        };
        if (this.editGoal) {
            const idx = this.store.goals.findIndex((g) => g.id === goal.id);
            if (idx >= 0)
                this.store.goals[idx] = goal;
        }
        else {
            this.store.goals.push(goal);
        }
        await (0, goals_1.saveGoals)(this.app, this.plugin.settings, this.store);
        new obsidian_1.Notice(`Goal "${goal.name}" saved`);
        this.onSaved();
        this.close();
    }
    onClose() { this.contentEl.empty(); }
}
exports.GoalModal = GoalModal;
