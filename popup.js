document.getElementById("toggle-btn").addEventListener("click", () => {
  chrome.runtime.sendMessage({ action: "toggle-sidebar-from-popup" }, () => {
    window.close();
  });
});
