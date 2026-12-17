import { Notice, setIcon } from "obsidian";
import LedgrPlugin from "../main";
import { readMonthTransactions } from "../data/reader";
import { deleteTransactionAt } from "../data/transactions";
import { EditTransactionModal } from "./EditTransactionModal";

export interface TxRef { month: string; index: number }

/**
 * Ledgr FX: edit (pencil) + delete (✕, click twice to confirm) buttons for a
 * planned (future-dated) transaction shown in Projection / Timeline.
 */
export function renderPlannedActions(container: HTMLElement, plugin: LedgrPlugin, ref: TxRef): void {
  const app = plugin.app;
  const wrap = container.createDiv("ledgr-list-actions ledgr-planned-actions");

  const edit = wrap.createEl("button", { cls: "ledgr-edit-btn" });
  setIcon(edit, "pencil");
  edit.title = "Edit planned item";
  edit.onclick = async (ev) => {
    ev.stopPropagation();
    const txs = await readMonthTransactions(app, plugin.settings, ref.month);
    const tx = txs[ref.index];
    if (!tx) { new Notice("Couldn't find this item — it may have changed."); return; }
    new EditTransactionModal(app, plugin, tx, ref.month, ref.index, () => {
      app.workspace.trigger("ledgr:transaction-saved");
    }).open();
  };

  const del = wrap.createEl("button", { text: "✕", cls: "ledgr-del-btn" });
  del.title = "Delete planned item";
  let armed: number | null = null;
  del.onclick = async (ev) => {
    ev.stopPropagation();
    if (armed === null) {
      del.textContent = "Delete?";
      del.addClass("ledgr-del-confirm");
      armed = window.setTimeout(() => { del.textContent = "✕"; del.removeClass("ledgr-del-confirm"); armed = null; }, 3000);
      return;
    }
    window.clearTimeout(armed); armed = null;
    const ok = await deleteTransactionAt(app, plugin.settings, ref.month, ref.index);
    new Notice(ok ? "Planned item deleted" : "Couldn't delete — it may have changed.");
  };
}
