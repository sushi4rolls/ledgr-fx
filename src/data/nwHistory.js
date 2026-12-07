"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadNwHistory = loadNwHistory;
exports.saveNwHistory = saveNwHistory;
exports.recordNwSnapshot = recordNwSnapshot;
const obsidian_1 = require("obsidian");
const EMPTY = { snapshots: {} };
async function loadNwHistory(app, settings) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/ledgr-nw-history.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof obsidian_1.TFile))
        return { ...EMPTY };
    try {
        const data = JSON.parse(await app.vault.read(file));
        if (!data.snapshots)
            data.snapshots = {};
        return data;
    }
    catch {
        return { ...EMPTY };
    }
}
async function saveNwHistory(app, settings, data) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/ledgr-nw-history.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    const content = JSON.stringify(data, null, 2);
    if (file instanceof obsidian_1.TFile) {
        await app.vault.modify(file, content);
    }
    else {
        await app.vault.create(filePath, content);
    }
}
async function recordNwSnapshot(app, settings, netWorthInBase) {
    const month = window.moment().format("YYYY-MM");
    const history = await loadNwHistory(app, settings);
    history.snapshots[month] = Math.round(netWorthInBase);
    await saveNwHistory(app, settings, history);
}
