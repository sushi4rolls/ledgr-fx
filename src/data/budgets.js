"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadBudgets = loadBudgets;
exports.saveBudgets = saveBudgets;
const obsidian_1 = require("obsidian");
const EMPTY = { currency: "", limits: {} };
async function loadBudgets(app, settings) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/budgets.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof obsidian_1.TFile))
        return { ...EMPTY, currency: settings.baseCurrency };
    try {
        const data = JSON.parse(await app.vault.read(file));
        // Migrate old flat format: { "Food & Drink": 30000 } → new format
        if (!data.limits) {
            return { currency: settings.baseCurrency, limits: data };
        }
        return data;
    }
    catch {
        return { ...EMPTY, currency: settings.baseCurrency };
    }
}
async function saveBudgets(app, settings, budgets) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/budgets.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    const content = JSON.stringify(budgets, null, 2);
    if (file instanceof obsidian_1.TFile) {
        await app.vault.modify(file, content);
    }
    else {
        await app.vault.create(filePath, content);
    }
}
