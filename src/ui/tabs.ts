import LedgrPlugin from "../main";

export const LEDGR_TABS = [
  { key: "dashboard",  label: "Dashboard",  viewType: "ledgr-dashboard" },
  { key: "projection", label: "Projection", viewType: "ledgr-projection" },
  { key: "timeline",   label: "Timeline",   viewType: "ledgr-timeline" },
  { key: "networth",   label: "Net Worth",  viewType: "ledgr-networth" },
  { key: "statements", label: "Statements", viewType: "ledgr-statements" },
  { key: "calendar",   label: "Calendar",   viewType: "ledgr-calendar" },
];

/** Shared top tab bar — one place to add/remove tabs. */
export function renderTabNav(parent: HTMLElement, plugin: LedgrPlugin, activeKey: string): HTMLElement {
  const tabNav = parent.createDiv("ledgr-top-tabs");
  LEDGR_TABS.forEach(({ key, label, viewType }) => {
    const isActive = key === activeKey;
    const btn = tabNav.createEl("button", { text: label, cls: `ledgr-top-tab${isActive ? " active" : ""}` });
    if (isActive) {
      // Only scroll the tab strip itself (mobile overflow) — never the page
      window.setTimeout(() => {
        if (tabNav.scrollWidth > tabNav.clientWidth) {
          tabNav.scrollLeft = btn.offsetLeft - (tabNav.clientWidth - btn.offsetWidth) / 2;
        }
      }, 50);
    } else {
      btn.onclick = () => void plugin.openView(viewType);
    }
  });
  return tabNav;
}
