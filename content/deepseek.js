// ─────────────────────────────────────────────────────────────────────────────
// DeepSeek Sidebar Extension
// Author: pavnxet
// Repository: https://github.com/pavnxet/Deepseek-sidebar-extension
// Made with love by pavnxet
// ─────────────────────────────────────────────────────────────────────────────

// content/deepseek.js ─ DeepSeek Sidebar
// Runs inside the DeepSeek iframe to track URL changes (since it's an SPA)
// and save the current conversation URL to session storage. This allows the side panel
// to restore the exact chat when reopened.

(function () {
  "use strict";

  const URL_SESSION_KEY = "ds_iframe_url";
  let lastUrl = location.href;

  function reportUrl() {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      chrome.storage.session.set({ [URL_SESSION_KEY]: lastUrl });
    }
  }

  // Intercept History API for SPA navigation tracking
  const originalPushState = history.pushState;
  history.pushState = function (...args) {
    const result = originalPushState.apply(this, args);
    reportUrl();
    return result;
  };

  const originalReplaceState = history.replaceState;
  history.replaceState = function (...args) {
    const result = originalReplaceState.apply(this, args);
    reportUrl();
    return result;
  };

  window.addEventListener("popstate", reportUrl);

  // Initial report
  chrome.storage.session.set({ [URL_SESSION_KEY]: location.href });

  // Periodically check just in case (some SPAs do weird things)
  setInterval(() => {
    reportUrl();
  }, 2000);

})();
