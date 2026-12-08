import { App, Platform } from "obsidian";
import { LEDGR_TABS } from "./tabs";

/**
 * Obsidian 1.11+ on phones draws a floating view header over the top of the
 * view content and slides it away while scrolling. Our sticky tab bar uses
 * `top: 0`, so it ends up partly underneath that header (or the status bar).
 *
 * We measure how much of each Ledgr view's scroll container is covered and
 * expose it as `--ledgr-top-overlap` on the container; the CSS uses it for the
 * sticky offset and for initial padding. Re-measured on scroll/resize/layout
 * changes, because the header moves.
 */
const VIEW_TYPES = new Set(LEDGR_TABS.map((t) => t.viewType));

let safeAreaProbe: HTMLElement | null = null;
function safeAreaTop(): number {
  if (!safeAreaProbe) {
    safeAreaProbe = document.body.createDiv();
    safeAreaProbe.setAttr(
      "style",
      "position:fixed;top:0;left:0;width:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top, 0px);"
    );
  }
  return safeAreaProbe.getBoundingClientRect().height;
}

function measure(app: App): void {
  const safeTop = safeAreaTop();
  for (const type of VIEW_TYPES) {
    for (const leaf of app.workspace.getLeavesOfType(type)) {
      const container = leaf.view.containerEl;
      const content = container.querySelector<HTMLElement>(":scope > .view-content");
      if (!content || !content.isShown()) continue;
      const contentTop = content.getBoundingClientRect().top;

      let coveredUntil = safeTop;
      const header = container.querySelector<HTMLElement>(":scope > .view-header");
      if (header && header.isShown()) {
        const r = header.getBoundingClientRect();
        const style = getComputedStyle(header);
        const visible = r.height > 0 && parseFloat(style.opacity || "1") > 0.05 && style.visibility !== "hidden";
        if (visible) coveredUntil = Math.max(coveredUntil, r.bottom);
      }

      const overlap = Math.max(0, Math.round(coveredUntil - contentTop));
      content.style.setProperty("--ledgr-top-overlap", `${overlap}px`);

      // Initial gap above the tab bar: based on the largest overlap seen (the
      // header is fully shown at the top), minus the padding Obsidian already
      // reserves. Kept stable so content doesn't jump while the header hides.
      const maxOverlap = Math.max(overlap, Number(content.dataset.ledgrMaxOverlap ?? 0));
      content.dataset.ledgrMaxOverlap = String(maxOverlap);
      const reserved = parseFloat(getComputedStyle(content).paddingTop) || 0;
      content.style.setProperty("--ledgr-top-pad", `${Math.max(0, maxOverlap - reserved)}px`);
    }
  }
}

export function installHeaderOffset(plugin: { app: App; registerEvent: (e: any) => void; registerDomEvent: (...a: any[]) => void; register: (cb: () => void) => void }): void {
  if (!Platform.isMobile) return;
  const app = plugin.app;

  let frame = 0;
  let settle = 0;
  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(() => { frame = 0; measure(app); });
    // The header animates in/out; measure once more after it has settled.
    window.clearTimeout(settle);
    settle = window.setTimeout(() => measure(app), 350);
  };

  plugin.registerEvent(app.workspace.on("layout-change", schedule));
  plugin.registerEvent(app.workspace.on("active-leaf-change", schedule));
  plugin.registerEvent(app.workspace.on("resize", schedule));
  plugin.registerDomEvent(document, "scroll", schedule, { capture: true, passive: true });
  plugin.registerDomEvent(document, "transitionend", schedule, { capture: true, passive: true });
  plugin.register(() => {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(settle);
    safeAreaProbe?.remove();
    safeAreaProbe = null;
  });
  schedule();
}
