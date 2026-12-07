"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEDGR_TABS = void 0;
exports.renderTabNav = renderTabNav;
exports.LEDGR_TABS = [
    { key: "dashboard", label: "Dashboard", viewType: "ledgr-dashboard" },
    { key: "projection", label: "Projection", viewType: "ledgr-projection" },
    { key: "networth", label: "Net Worth", viewType: "ledgr-networth" },
    { key: "statements", label: "Statements", viewType: "ledgr-statements" },
    { key: "calendar", label: "Calendar", viewType: "ledgr-calendar" },
];
/** Shared top tab bar — one place to add/remove tabs. */
function renderTabNav(parent, plugin, activeKey) {
    const tabNav = parent.createDiv("ledgr-top-tabs");
    exports.LEDGR_TABS.forEach(({ key, label, viewType }) => {
        const isActive = key === activeKey;
        const btn = tabNav.createEl("button", { text: label, cls: `ledgr-top-tab${isActive ? " active" : ""}` });
        if (isActive) {
            window.setTimeout(() => btn.scrollIntoView({ behavior: "instant", block: "nearest", inline: "nearest" }), 150);
        }
        else {
            btn.onclick = () => void plugin.openView(viewType);
        }
    });
    return tabNav;
}
