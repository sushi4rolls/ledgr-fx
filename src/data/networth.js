"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadNetWorth = loadNetWorth;
exports.saveNetWorth = saveNetWorth;
const obsidian_1 = require("obsidian");
const EMPTY = { accounts: [], brokerages: [], updatedAt: "" };
async function loadNetWorth(app, settings) {
    var _a;
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/networth.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    if (!(file instanceof obsidian_1.TFile))
        return EMPTY;
    try {
        const data = JSON.parse(await app.vault.read(file));
        // Migrate old holdings format
        if (!data.brokerages)
            data.brokerages = [];
        if (data.holdings)
            delete data.holdings;
        // Migrate old loan type to personal_loan
        for (const acc of (_a = data.accounts) !== null && _a !== void 0 ? _a : []) {
            if (acc.type === "loan")
                acc.type = "personal_loan";
            // Migrate legacy records missing the payments array — prevents TypeError on push()
            if (acc.liabilityDetails && !acc.liabilityDetails.payments) {
                acc.liabilityDetails.payments = [];
            }
        }
        return data;
    }
    catch {
        return EMPTY;
    }
}
async function saveNetWorth(app, settings, data) {
    const filePath = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/networth.json`);
    const file = app.vault.getAbstractFileByPath(filePath);
    const content = JSON.stringify(data, null, 2);
    if (file instanceof obsidian_1.TFile) {
        await app.vault.modify(file, content);
    }
    else {
        await app.vault.create(filePath, content);
    }
}
