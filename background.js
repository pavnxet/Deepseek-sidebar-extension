// ─────────────────────────────────────────────────────────────────────────────
// DeepSeek Sidebar Extension
// Author: pavnxet
// Repository: https://github.com/pavnxet/Deepseek-sidebar-extension
// Made with love by pavnxet
// ─────────────────────────────────────────────────────────────────────────────

// background.js ─ DeepSeek Sidebar

const PANEL_PATH = "sidepanel/sidepanel.html";

// In-memory toggle state (synchronous — no await before open() breaks gesture chain)
const openTabs = new Set();

// ── Startup: pre-configure globally every time the SW starts ───────────────────
chrome.sidePanel
  .setOptions({ path: PANEL_PATH, enabled: true })
  .catch((e) => console.error("[DS] setOptions:", e));

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((e) => console.error("[DS] setPanelBehavior:", e));

// ── Alt+N keyboard shortcut ───────────────────────────────────────────────────
// FIX: Use in-memory Set for synchronous state check.
// Any await before open() breaks the user-gesture chain.
chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== "toggle-sidebar" || !tab?.id) return;

  if (openTabs.has(tab.id)) {
    // ── CLOSE ─────────────────────────────────────────────────────────────────
    // Save current iframe URL from the panel before destroying it
    // (sidepanel.js broadcasts its current URL via storage.session on pagehide)
    openTabs.delete(tab.id);
    chrome.sidePanel
      .setOptions({ tabId: tab.id, enabled: false })
      .catch((e) => console.error("[DS] close:", e));
  } else {
    // ── OPEN ──────────────────────────────────────────────────────────────────
    // Using windowId instead of tabId prevents "No active side panel for tabId"
    // while keeping the call synchronous to preserve user-gesture context.
    openTabs.add(tab.id);
    chrome.sidePanel.setOptions({ tabId: tab.id, path: PANEL_PATH, enabled: true });
    chrome.sidePanel.open({ windowId: tab.windowId }).catch((e) => {
      openTabs.delete(tab.id);
      console.error("[DS] open:", e);
    });
  }
});

// ── Sync state when side panel loads (toolbar native toggle) ──────────────────
// When the panel reloads (e.g., user opened via toolbar), sidepanel.js
// sends 'ds-panel-ready' so we add the tab to our Set.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Panel just loaded → mark as open
  if (msg.action === "ds-panel-ready" && msg.tabId) {
    openTabs.add(msg.tabId);
    // Re-enable in case it was previously disabled by Alt+N close
    chrome.sidePanel.setOptions({
      tabId: msg.tabId,
      path: PANEL_PATH,
      enabled: true,
    }).catch(() => {});
    sendResponse({ ok: true });
  }

  // YouTube transcript → open side panel
  if (msg.action === "open-for-yt-transcript") {
    const tabId = sender.tab?.id;
    const windowId = sender.tab?.windowId;
    if (tabId && windowId) {
      openTabs.add(tabId);
      // Synchronous open preserves the user gesture from the content script button click
      chrome.sidePanel.setOptions({ tabId, path: PANEL_PATH, enabled: true });
      chrome.sidePanel.open({ windowId }).catch(console.error);
    }
    sendResponse({ ok: true });
  }
});

// ── Clean up when tab closes ───────────────────────────────────────────────────
chrome.tabs.onRemoved.addListener((tabId) => openTabs.delete(tabId));
