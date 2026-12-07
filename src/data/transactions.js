"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.saveTransaction = saveTransaction;
const obsidian_1 = require("obsidian");
async function saveTransaction(app, settings, tx) {
    var _a;
    const month = tx.date.slice(0, 7); // YYYY-MM
    const folder = (0, obsidian_1.normalizePath)(`${settings.financeFolder}/transactions`);
    const filePath = (0, obsidian_1.normalizePath)(`${folder}/${month}.md`);
    if (!app.vault.getAbstractFileByPath(folder)) {
        await app.vault.adapter.mkdir(folder);
    }
    const stream = (_a = tx.stream) !== null && _a !== void 0 ? _a : "ocf";
    // Table row (human-readable, used by Ledgr's own reader)
    const tableRow = `| ${tx.date} | ${tx.type} | ${tx.amount} | ${tx.currency} | ${tx.category} | ${tx.subcategory} | ${tx.note || "-"} | ${stream} |`;
    // Dataview inline fields — appended as a comment line so they don't disrupt table rendering
    // Users can query: TABLE amount, category FROM "Private/Finance/transactions"
    const dvLine = `%%[date:: ${tx.date}] [type:: ${tx.type}] [amount:: ${tx.amount}] [currency:: ${tx.currency}] [category:: ${tx.category}] [subcategory:: ${tx.subcategory}]${tx.note ? ` [note:: ${tx.note}]` : ""} [stream:: ${stream}]%%`;
    const entry = tableRow + "\n" + dvLine;
    const file = app.vault.getAbstractFileByPath(filePath);
    if (file instanceof obsidian_1.TFile) {
        const content = await app.vault.read(file);
        await app.vault.modify(file, content + "\n" + entry);
    }
    else {
        const header = [
            `# Transactions — ${month}`,
            "",
            `%% Dataview queries: TABLE amount, category FROM "${settings.financeFolder}/transactions" WHERE type = "expense" %%`,
            "",
            "| Date | Type | Amount | Currency | Category | Subcategory | Note | Stream |",
            "|------|------|--------|----------|----------|-------------|------|--------|",
            entry,
        ].join("\n");
        await app.vault.create(filePath, header);
    }
    new obsidian_1.Notice(`Saved: ${tx.currency} ${tx.amount} — ${tx.subcategory}`);
    app.workspace.trigger("ledgr:transaction-saved");
}
