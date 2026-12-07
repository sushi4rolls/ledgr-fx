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
exports.OnboardingModal = void 0;
const obsidian_1 = require("obsidian");
class OnboardingModal extends obsidian_1.Modal {
    constructor(app, plugin) {
        super(app);
        this.step = 1;
        this.path = "spending";
        this.plugin = plugin;
    }
    async onOpen() {
        if (this.plugin.settings.firstRun) {
            this.plugin.settings.firstRun = false;
            await this.plugin.saveSettings();
        }
        this.render();
    }
    render() {
        const { contentEl } = this;
        contentEl.empty();
        contentEl.addClass("ledgr-onboarding");
        const totalSteps = 3;
        const progress = contentEl.createDiv("ledgr-onboarding-progress");
        for (let i = 1; i <= totalSteps; i++) {
            progress.createSpan({
                cls: `ledgr-onboarding-dot ${i === this.step ? "active" : i < this.step ? "done" : ""}`,
            });
        }
        if (this.step === 1)
            this.renderStep1();
        else if (this.step === 2)
            this.renderStep2();
        else if (this.step === 3)
            this.renderStep3();
    }
    renderStep1() {
        const { contentEl } = this;
        contentEl.createEl("h2", { text: "Welcome to Ledgr" });
        contentEl.createEl("p", {
            text: "Track your money, your way. Let's get set up.",
            cls: "ledgr-onboarding-sub",
        });
        contentEl.createEl("h3", { text: "Step 1 — Where are you saving your notes?" });
        contentEl.createEl("p", {
            text: "Ledgr stores your financial data in your vault. Choose a folder:",
            cls: "setting-item-description",
        });
        new obsidian_1.Setting(contentEl)
            .setName("Finance folder")
            .addText((t) => t
            .setValue(this.plugin.settings.financeFolder)
            .onChange(async (v) => {
            this.plugin.settings.financeFolder = v;
            await this.plugin.saveSettings();
        }));
        contentEl.createEl("p", {
            text: "Your data stays on your device — no accounts, no cloud.",
            cls: "ledgr-onboarding-trust",
        });
        this.addNextBtn("Next →");
    }
    renderStep2() {
        const { contentEl } = this;
        contentEl.createEl("h2", { text: "Step 2 — Exchange rates" });
        contentEl.createEl("p", {
            text: "Set your exchange rates so Ledgr converts correctly.",
            cls: "ledgr-onboarding-sub",
        });
        const base = this.plugin.settings.baseCurrency;
        const secondaries = this.plugin.settings.secondaryCurrencies;
        if (secondaries.length > 0) {
            contentEl.createEl("p", {
                text: `Base currency: ${base}. Enter how many units of each secondary currency equal 1 ${base}.`,
                cls: "setting-item-description",
            });
            secondaries.forEach((sec) => {
                var _a;
                const key = `${base}_${sec}`;
                const current = (_a = this.plugin.settings.exchangeRates.rates[key]) !== null && _a !== void 0 ? _a : 0;
                new obsidian_1.Setting(contentEl)
                    .setName(`${base} → ${sec}`)
                    .setDesc(`How many ${sec} per 1 ${base}?`)
                    .addText((t) => t
                    .setPlaceholder("e.g. 0.0065")
                    .setValue(current > 0 ? String(current) : "")
                    .onChange(async (v) => {
                    this.plugin.settings.exchangeRates.rates[key] = parseFloat(v) || 0;
                    this.plugin.settings.exchangeRates.updatedAt = new Date().toISOString();
                    await this.plugin.saveSettings();
                }));
            });
        }
        else {
            contentEl.createEl("p", {
                text: `Using ${base} only. You can add secondary currencies in Settings later.`,
                cls: "setting-item-description",
            });
        }
        contentEl.createEl("p", {
            text: "You can update rates anytime from the Settings button on the dashboard.",
            cls: "setting-item-description",
        });
        this.addBackBtn();
        this.addNextBtn("Next →");
    }
    renderStep3() {
        const { contentEl } = this;
        contentEl.createEl("h2", { text: "Step 3 — What do you want to do first?" });
        contentEl.createEl("p", {
            text: "Choose the path that fits your situation right now.",
            cls: "ledgr-onboarding-sub",
        });
        // Path selector cards
        const pathRow = contentEl.createDiv("ledgr-onboarding-path-row");
        const makePathCard = (pathKey, title, desc) => {
            const card = pathRow.createDiv(`ledgr-onboarding-path-card${this.path === pathKey ? " active" : ""}`);
            card.setAttribute("role", "radio");
            card.setAttribute("tabindex", "0");
            card.setAttribute("aria-checked", String(this.path === pathKey));
            card.setAttribute("aria-label", title);
            card.createDiv({ text: title, cls: "ledgr-onboarding-path-title" });
            card.createDiv({ text: desc, cls: "ledgr-onboarding-path-desc" });
            const select = () => { this.path = pathKey; this.render(); };
            card.onclick = select;
            card.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                select();
            } };
            return card;
        };
        makePathCard("spending", "Track my spending", "Log daily expenses and income, set budgets, watch your savings rate.");
        makePathCard("obligations", "Set up bills & liabilities", "Enter your recurring bills, loans, and payments. See what's due each week.");
        this.addBackBtn();
        if (this.path === "spending") {
            const doneBtn = contentEl.createEl("button", {
                text: "Start logging →",
                cls: "ledgr-log-btn mod-cta ledgr-onboarding-cta",
            });
            doneBtn.onclick = async () => {
                this.close();
                const { QuickCaptureModal } = await Promise.resolve().then(() => __importStar(require("./QuickCaptureModal")));
                new QuickCaptureModal(this.app, this.plugin.settings).open();
            };
        }
        else {
            const doneBtn = contentEl.createEl("button", {
                text: "Set up bills →",
                cls: "ledgr-log-btn mod-cta ledgr-onboarding-cta",
            });
            doneBtn.onclick = async () => {
                this.close();
                // Open bulk obligations entry, then land on Calendar
                const { BulkObligationsModal } = await Promise.resolve().then(() => __importStar(require("./BulkObligationsModal")));
                new BulkObligationsModal(this.app, this.plugin, () => {
                    void this.plugin.openView("ledgr-dashboard");
                }).open();
            };
        }
    }
    addNextBtn(label) {
        const btn = this.contentEl.createEl("button", {
            text: label,
            cls: "ledgr-log-btn mod-cta ledgr-onboarding-cta",
        });
        btn.onclick = () => { this.step++; this.render(); };
    }
    addBackBtn() {
        const btn = this.contentEl.createEl("button", {
            text: "← Back",
            cls: "ledgr-budget-btn ledgr-onboarding-back",
        });
        btn.onclick = () => { this.step--; this.render(); };
    }
    onClose() {
        this.contentEl.empty();
    }
}
exports.OnboardingModal = OnboardingModal;
