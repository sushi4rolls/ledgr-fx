"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadTemplates = loadTemplates;
exports.saveTemplates = saveTemplates;
const obsidian_1 = require("obsidian");
const EMPTY = { templates: [] };
async function loadTemplates(app, settings) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/ledgr-templates.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof obsidian_1.TFile))
        return { ...EMPTY };
    try {
        const data = JSON.parse(await app.vault.read(file));
        if (!data.templates)
            data.templates = [];
        return data;
    }
    catch {
        return { ...EMPTY };
    }
}
async function saveTemplates(app, settings, store) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/ledgr-templates.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    const content = JSON.stringify(store, null, 2);
    if (file instanceof obsidian_1.TFile) {
        await app.vault.modify(file, content);
    }
    else {
        await app.vault.create(filePath, content);
    }
}
