import { App, Notice, TFile, normalizePath } from "obsidian";
import { ensureParentFolder } from "./vaultIO";
import { LedgrSettings } from "../settings";

export type CashFlowStream = "ocf" | "icf" | "fcf";

export interface Transaction {
  date: string;
  type: "expense" | "income";
  amount: number;
  currency: string;
  category: string;
  subcategory: string;
  note: string;
  stream?: CashFlowStream;
}

export async function saveTransaction(app: App, settings: LedgrSettings, tx: Transaction) {
  const month = tx.date.slice(0, 7); // YYYY-MM
  const folder = normalizePath(`${settings.financeFolder}/transactions`);
  const filePath = normalizePath(`${folder}/${month}.md`);

  if (!app.vault.getAbstractFileByPath(folder)) {
    await app.vault.adapter.mkdir(folder);
  }

  const stream = tx.stream ?? "ocf";
  // Table row (human-readable, used by Ledgr's own reader)
  const tableRow = `| ${tx.date} | ${tx.type} | ${tx.amount} | ${tx.currency} | ${tx.category} | ${tx.subcategory} | ${tx.note || "-"} | ${stream} |`;

  // Dataview inline fields — appended as a comment line so they don't disrupt table rendering
  // Users can query: TABLE amount, category FROM "Private/Finance/transactions"
  const dvLine = `%%[date:: ${tx.date}] [type:: ${tx.type}] [amount:: ${tx.amount}] [currency:: ${tx.currency}] [category:: ${tx.category}] [subcategory:: ${tx.subcategory}]${tx.note ? ` [note:: ${tx.note}]` : ""} [stream:: ${stream}]%%`;

  const entry = tableRow + "\n" + dvLine;

  const file = app.vault.getAbstractFileByPath(filePath);

  if (file instanceof TFile) {
    const content = await app.vault.read(file);
    await app.vault.modify(file, content + "\n" + entry);
  } else {
    const header = [
      `# Transactions — ${month}`,
      "",
      `%% Dataview queries: TABLE amount, category FROM "${settings.financeFolder}/transactions" WHERE type = "expense" %%`,
      "",
      "| Date | Type | Amount | Currency | Category | Subcategory | Note | Stream |",
      "|------|------|--------|----------|----------|-------------|------|--------|",
      entry,
    ].join("\n");
    await ensureParentFolder(app, filePath);
    await app.vault.create(filePath, header);
  }

  new Notice(`Saved: ${tx.currency} ${tx.amount} — ${tx.subcategory}`);
  app.workspace.trigger("ledgr:transaction-saved");
}

/**
 * Ledgr FX: when a bill's category changes, move its already-logged payments
 * (expense rows whose note is the bill's name and that still carry the old
 * category) to the new category — table row and Dataview line both.
 * Returns how many rows were updated.
 */
export async function recategorizeBillTransactions(
  app: App,
  settings: LedgrSettings,
  billName: string,
  from: { category: string; subcategory: string },
  to: { category: string; subcategory: string },
): Promise<number> {
  const folder = normalizePath(`${settings.financeFolder}/transactions`) + "/";
  const files = app.vault.getFiles().filter((f) => f.path.startsWith(folder) && /\d{4}-\d{2}\.md$/.test(f.name));
  let updated = 0;
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const file of files) {
    await app.vault.process(file, (content) => {
      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l.startsWith("| ") && !l.startsWith("| Date") && !l.startsWith("|--")) {
          const c = l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((x) => x.trim());
          if (c.length >= 7 && c[1] === "expense" && c[6] === billName && c[4] === from.category && c[5] === from.subcategory) {
            c[4] = to.category; c[5] = to.subcategory;
            lines[i] = `| ${c.join(" | ")} |`;
            updated++;
          }
        } else if (l.startsWith("%%[date::") && l.includes("[type:: expense]")
          && l.includes(`[note:: ${billName}]`)
          && l.includes(`[category:: ${from.category}]`) && l.includes(`[subcategory:: ${from.subcategory}]`)) {
          lines[i] = l
            .replace(new RegExp(`\\[category:: ${esc(from.category)}\\]`), `[category:: ${to.category}]`)
            .replace(new RegExp(`\\[subcategory:: ${esc(from.subcategory)}\\]`), `[subcategory:: ${to.subcategory}]`);
        }
      }
      return lines.join("\n");
    });
  }
  if (updated > 0) app.workspace.trigger("ledgr:transaction-saved");
  return updated;
}

export const BUDGET_ADJUSTMENT_NOTE = "Budget adjustment";

/**
 * Ledgr FX: replace this month's "Budget adjustment" for a category with one
 * new expense row (or remove it when amount is 0). Idempotent — setting the
 * remaining amount twice never stacks adjustments.
 */
export async function setBudgetAdjustment(
  app: App,
  settings: LedgrSettings,
  month: string,          // YYYY-MM
  category: string,
  amount: number,         // >= 0, in `currency`
  currency: string,
  date: string,           // YYYY-MM-DD
): Promise<void> {
  const folder = normalizePath(`${settings.financeFolder}/transactions`);
  const filePath = normalizePath(`${folder}/${month}.md`);
  const isAdjRow = (l: string) => {
    if (!l.startsWith("| ") || l.startsWith("| Date") || l.startsWith("|--")) return false;
    const c = l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((x) => x.trim());
    return c.length >= 7 && c[1] === "expense" && c[4] === category && c[6] === BUDGET_ADJUSTMENT_NOTE;
  };
  const isAdjDv = (l: string) => l.startsWith("%%[date::") && l.includes(`[note:: ${BUDGET_ADJUSTMENT_NOTE}]`)
    && l.includes(`[category:: ${category}]`) && l.includes("[type:: expense]");

  const sub = BUDGET_ADJUSTMENT_NOTE;
  const amt = Math.round(amount * 100) / 100;
  const entry = amt > 0
    ? `| ${date} | expense | ${amt} | ${currency} | ${category} | ${sub} | ${BUDGET_ADJUSTMENT_NOTE} | ocf |\n` +
      `%%[date:: ${date}] [type:: expense] [amount:: ${amt}] [currency:: ${currency}] [category:: ${category}] [subcategory:: ${sub}] [note:: ${BUDGET_ADJUSTMENT_NOTE}] [stream:: ocf]%%`
    : "";

  const file = app.vault.getAbstractFileByPath(filePath);
  if (file instanceof TFile) {
    await app.vault.process(file, (content) => {
      const kept = content.split("\n").filter((l) => !isAdjRow(l) && !isAdjDv(l));
      while (kept.length && kept[kept.length - 1].trim() === "") kept.pop();
      return entry ? kept.join("\n") + "\n" + entry : kept.join("\n");
    });
  } else if (entry) {
    const header = [
      `# Transactions — ${month}`, "",
      `%% Dataview queries: TABLE amount, category FROM "${settings.financeFolder}/transactions" WHERE type = "expense" %%`, "",
      "| Date | Type | Amount | Currency | Category | Subcategory | Note | Stream |",
      "|------|------|--------|----------|----------|-------------|------|--------|",
      entry,
    ].join("\n");
    await ensureParentFolder(app, filePath);
    await app.vault.create(filePath, header);
  }
  app.workspace.trigger("ledgr:transaction-saved");
}

/**
 * Delete the n-th transaction (0-based, file order) of a month file — removes
 * the table row and its Dataview line. Same indexing as readMonthTransactions.
 */
export async function deleteTransactionAt(app: App, settings: LedgrSettings, month: string, index: number): Promise<boolean> {
  const filePath = normalizePath(`${settings.financeFolder}/transactions/${month}.md`);
  const file = app.vault.getAbstractFileByPath(filePath);
  if (!(file instanceof TFile)) return false;
  const lines = (await app.vault.read(file)).split("\n");
  const dataLineIndices: number[] = [];
  lines.forEach((l, i) => { if (l.startsWith("| 20")) dataLineIndices.push(i); });
  const target = dataLineIndices[index];
  if (target === undefined) return false;
  lines.splice(target, lines[target + 1]?.startsWith("%%") ? 2 : 1);
  await app.vault.modify(file, lines.join("\n"));
  app.workspace.trigger("ledgr:transaction-saved");
  return true;
}
