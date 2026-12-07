"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadGoals = loadGoals;
exports.saveGoals = saveGoals;
const obsidian_1 = require("obsidian");
const EMPTY = { goals: [] };
async function loadGoals(app, settings) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/goals.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof obsidian_1.TFile))
        return EMPTY;
    try {
        const data = JSON.parse(await app.vault.read(file));
        if (!data.goals)
            data.goals = [];
        return data;
    }
    catch {
        return EMPTY;
    }
}
async function saveGoals(app, settings, store) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/goals.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    const content = JSON.stringify(store, null, 2);
    if (file instanceof obsidian_1.TFile) {
        await app.vault.modify(file, content);
    }
    else {
        await app.vault.create(filePath, content);
    }
}
