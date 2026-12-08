import { App, Events, Notice, Plugin, Platform } from "obsidian";
import { refreshExchangeRates, ratesAreStale } from "./data/fxRates";
import { ensureFolder } from "./data/vaultIO";
import { installHeaderOffset } from "./ui/headerOffset";
import { formatCurrency } from "./constants/currencies";

interface DailyNotesPluginInstance {
  internalPlugins?: {
    getPluginById: (id: string) => { instance?: { options?: { folder?: string; format?: string } } } | null;
  };
}
import { LedgrSettings, DEFAULT_SETTINGS } from "./settings";
import { LedgrSettingTab } from "./ui/SettingTab";
import { QuickCaptureModal } from "./ui/QuickCaptureModal";
import { DashboardView, DASHBOARD_VIEW_TYPE } from "./ui/DashboardView";
import { NetWorthView, NETWORTH_VIEW_TYPE } from "./ui/NetWorthView";
import { ConfigModal } from "./ui/ConfigModal";
import { OnboardingModal } from "./ui/OnboardingModal";
import { StatementsView, STATEMENTS_VIEW_TYPE } from "./ui/StatementsView";
import { CalendarView, CALENDAR_VIEW_TYPE } from "./ui/CalendarView";
import { ProjectionView, PROJECTION_VIEW_TYPE } from "./ui/ProjectionView";
import { TimelineView, TIMELINE_VIEW_TYPE } from "./ui/TimelineView";
import { MonthlyReviewModal } from "./ui/MonthlyReviewModal";
import { WrappedModal } from "./ui/WrappedModal";

export default class LedgrPlugin extends Plugin {
  settings: LedgrSettings;

  async onload() {
    await this.loadSettings();

    this.registerView(DASHBOARD_VIEW_TYPE, (leaf) => new DashboardView(leaf, this));
    this.registerView(NETWORTH_VIEW_TYPE, (leaf) => new NetWorthView(leaf, this));
    this.registerView(STATEMENTS_VIEW_TYPE, (leaf) => new StatementsView(leaf, this));
    this.registerView(CALENDAR_VIEW_TYPE, (leaf) => new CalendarView(leaf, this));
    this.registerView(PROJECTION_VIEW_TYPE, (leaf) => new ProjectionView(leaf, this));
    this.registerView(TIMELINE_VIEW_TYPE, (leaf) => new TimelineView(leaf, this));

    this.addRibbonIcon("wallet", "Ledgr — Open dashboard", () => {
      void this.openDashboard();
    });

    // Auto-append to daily note when enabled
    this.registerEvent(
      (this.app.workspace as Events).on("ledgr:transaction-saved", async () => {
        if (this.settings.appendToDailyNote) {
          await this.appendToDailyNote();
        }
      })
    );
    this.registerEvent(
      (this.app.workspace as Events).on("ledgr:networth-updated", async () => {
        if (this.settings.appendToDailyNote) {
          await this.appendToDailyNote();
        }
      })
    );

    this.addSettingTab(new LedgrSettingTab(this.app, this));

    // Exchange rates: manual command + silent auto-refresh once the vault is ready
    this.addCommand({
      id: "update-exchange-rates",
      name: "Update exchange rates",
      callback: () => { void this.updateExchangeRates(true); },
    });
    this.app.workspace.onLayoutReady(() => {
      // Phone: keep the sticky tab bar clear of Obsidian's floating header
      installHeaderOffset(this);
      // Onboarding only for a genuinely new vault. On mobile (iCloud/Sync) the
      // plugin's data.json may not have arrived yet, so `firstRun` alone would
      // pop the modal over the restored note at every fresh start.
      const hasFinanceFolder = !!this.app.vault.getAbstractFileByPath(this.settings.financeFolder);
      if (this.settings.firstRun && !hasFinanceFolder && !Platform.isMobile) {
        window.setTimeout(() => new OnboardingModal(this.app, this).open(), 500);
      }
      // Create the finance folder up front so the first save of anything works
      void ensureFolder(this.app, this.settings.financeFolder).catch(() => { /* ignore */ });
      if (this.settings.autoFetchRates && ratesAreStale(this.settings)) {
        // Mobile: let Obsidian finish restoring the workspace and the vault
        // finish syncing before we read data files and rewrite data.json.
        const delay = Platform.isMobile ? 15000 : 0;
        const t = window.setTimeout(() => { void this.updateExchangeRates(false); }, delay);
        this.register(() => window.clearTimeout(t));
      }
    });

    this.addCommand({
      id: "log-transaction",
      name: "Log transaction",
      callback: () => {
        new QuickCaptureModal(this.app, this.settings).open();
      },
    });

    this.addCommand({
      id: "open-dashboard",
      name: "Open dashboard",
      callback: () => { void this.openDashboard(); },
    });
    this.addCommand({
      id: "open-networth",
      name: "Open net worth",
      callback: () => { void this.openView(NETWORTH_VIEW_TYPE); },
    });

    this.addCommand({
      id: "open-config",
      name: "Settings (exchange rates & categories)",
      callback: () => { new ConfigModal(this.app, this).open(); },
    });

    this.addCommand({
      id: "append-daily-note",
      name: "Append today's spending to daily note",
      callback: () => { void this.appendToDailyNote(); },
    });

    this.addCommand({
      id: "open-statements",
      name: "Open financial statements",
      callback: () => { void this.openView(STATEMENTS_VIEW_TYPE); },
    });

    this.addCommand({
      id: "open-calendar",
      name: "Open Calendar",
      callback: () => { void this.openView(CALENDAR_VIEW_TYPE); },
    });

    this.addCommand({
      id: "open-projection",
      name: "Open projection",
      callback: () => { void this.openView(PROJECTION_VIEW_TYPE); },
    });

    this.addCommand({
      id: "open-timeline",
      name: "Open timeline",
      callback: () => { void this.openView(TIMELINE_VIEW_TYPE); },
    });

    this.addCommand({
      id: "monthly-review",
      name: "Generate monthly review note",
      callback: () => { new MonthlyReviewModal(this.app, this).open(); },
    });

    this.addCommand({
      id: "wrapped",
      name: "Generate year-end summary (Wrapped)",
      callback: () => { new WrappedModal(this.app, this).open(); },
    });

  }

  async appendToDailyNote() {
    try {
    const today = window.moment().format("YYYY-MM-DD");
    const month = window.moment().format("YYYY-MM");

    // Find daily note — try Obsidian's built-in daily notes config first
    const dailyPlugin = (this.app as App & DailyNotesPluginInstance).internalPlugins;
    const dailyNotesPlugin = dailyPlugin?.getPluginById("daily-notes");
    const folder = this.settings.dailyNotePath ||
      dailyNotesPlugin?.instance?.options?.folder || "";
    const format = dailyNotesPlugin?.instance?.options?.format || "YYYY-MM-DD";
    const fileName = window.moment().format(format) + ".md";
    const filePath = folder ? `${folder}/${fileName}` : fileName;

    const { readMonthTransactions, summarize } = await import("./data/reader");
    const transactions = await readMonthTransactions(this.app, this.settings, month);
    const todayTxs = transactions.filter((t) => t.date === today);
    const summary = summarize(transactions, this.settings.baseCurrency, this.settings.exchangeRates);

    const base = this.settings.baseCurrency;
    const fmt = (n: number) => formatCurrency(n, base);

    const lines = [
      "",
      "## Ledgr — Today's Spending",
      "",
    ];

    if (todayTxs.length === 0) {
      lines.push("No transactions logged today.");
    } else {
      todayTxs.forEach((tx) => {
        const prefix = tx.type === "income" ? "+" : "-";
        lines.push(`- ${prefix}${tx.currency} ${tx.amount.toLocaleString()} — ${tx.subcategory}${tx.note ? ` (${tx.note})` : ""}`);
      });
    }

    lines.push("");
    lines.push(`**Month to date:** Income ${fmt(summary.totalIncome)} · Expenses ${fmt(summary.totalExpenses)} · Saved ${fmt(summary.net)}`);
    if (summary.savingsRate !== undefined && summary.totalIncome > 0) {
      lines.push(`**Savings rate:** ${summary.savingsRate}%`);
    }
    lines.push("");

    const section = lines.join("\n");

    const { TFile, normalizePath } = await import("obsidian");
    const file = this.app.vault.getAbstractFileByPath(normalizePath(filePath));

    if (file instanceof TFile) {
      const content = await this.app.vault.read(file);
      await this.app.vault.modify(file, content + section);
      const { Notice } = await import("obsidian");
      new Notice(`Ledgr summary appended to ${fileName}`);
    } else {
      const { Notice } = await import("obsidian");
      new Notice(`Daily note not found: ${filePath}. Set the path in Ledgr Settings.`);
    }
    } catch (e) {
      console.error("Ledgr: Failed to append to daily note", e);
    }
  }

  async openDashboard() {
    await this.openView(DASHBOARD_VIEW_TYPE);
  }

  async openView(viewType: string, anchor?: string) {
    const existing = this.app.workspace.getLeavesOfType(viewType);
    if (existing.length > 0) {
      this.app.workspace.setActiveLeaf(existing[0], { focus: true });
      if (anchor) {
        window.setTimeout(() => {
          (this.app.workspace as import("obsidian").Events).trigger("ledgr:focus-section", { viewType, anchor });
        }, 150);
      }
      return;
    }
    // On mobile, use the active leaf instead of opening a new tab
    const leaf = Platform.isMobile
      ? this.app.workspace.getLeaf(false)
      : this.app.workspace.getLeaf("tab");
    await leaf.setViewState({ type: viewType, active: true });
    if (anchor) {
      window.setTimeout(() => {
        (this.app.workspace as import("obsidian").Events).trigger("ledgr:focus-section", { viewType, anchor });
      }, 300);
    }
    this.app.workspace.setActiveLeaf(leaf, { focus: true });
  }

  onunload() {
  }

  async loadSettings() {
    const saved = (await this.loadData() ?? {}) as Record<string, unknown>;

    // Migrate old exchangeRates format: { JPY_PHP, JPY_USD } → { rates: {...} }
    const oldRates = saved.exchangeRates as Record<string, unknown> | undefined;
    if (oldRates && !oldRates.rates) {
      saved.exchangeRates = {
        rates: {
          JPY_PHP: (oldRates.JPY_PHP as number | undefined) ?? 0.38,
          JPY_USD: (oldRates.JPY_USD as number | undefined) ?? 0.0065,
        },
        updatedAt: (oldRates.updatedAt as string | undefined) ?? "",
      };
    }

    // Migrate old field names

    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved);
  }

  async updateExchangeRates(verbose: boolean): Promise<boolean> {
    try {
      const res = await refreshExchangeRates(this.app, this.settings);
      await this.saveSettings();
      // Only settings changed — NOT a transaction. Triggering
      // "ledgr:transaction-saved" here also fired the daily-note append on
      // every startup refresh and re-rendered every open view twice.
      this.app.workspace.trigger("ledgr:settings-changed");
      if (verbose) {
        const extra = res.unsupported.length > 0
          ? ` Not available, enter manually: ${res.unsupported.join(", ")}.`
          : "";
        new Notice(`Ledgr: ${res.updated} exchange rate${res.updated === 1 ? "" : "s"} updated (ECB ${res.date}).${extra}`);
      } else if (res.unsupported.length > 0) {
        new Notice(`Ledgr: no automatic rate for ${res.unsupported.join(", ")} — set it in Settings → Exchange rates.`);
      }
      return true;
    } catch (e) {
      if (verbose) new Notice(`Ledgr: couldn't update exchange rates (${e instanceof Error ? e.message : "offline?"}). Existing rates kept.`);
      return false;
    }
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }
}
