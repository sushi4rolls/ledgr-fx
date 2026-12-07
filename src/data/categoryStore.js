"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadCategories = loadCategories;
exports.saveCategories = saveCategories;
const obsidian_1 = require("obsidian");
const categories_1 = require("../constants/categories");
const DEFAULTS = {
    expense: categories_1.CATEGORIES,
    income: categories_1.INCOME_CATEGORIES,
};
async function loadCategories(app, settings) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/categories.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof obsidian_1.TFile))
        return structuredClone(DEFAULTS);
    try {
        const data = JSON.parse(await app.vault.read(file));
        // Ensure both keys exist
        if (!data.expense)
            data.expense = structuredClone(DEFAULTS.expense);
        if (!data.income)
            data.income = structuredClone(DEFAULTS.income);
        return data;
    }
    catch {
        return structuredClone(DEFAULTS);
    }
}
async function saveCategories(app, settings, store) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/categories.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    const content = JSON.stringify(store, null, 2);
    if (file instanceof obsidian_1.TFile) {
        await app.vault.modify(file, content);
    }
    else {
        await app.vault.create(filePath, content);
    }
}
