// ─────────────────────────────────────────────────────────────────────────────
// DeepSeek Sidebar Extension
// Author: pavnxet
// Repository: https://github.com/pavnxet/Deepseek-sidebar-extension
// Made with love by pavnxet
// ─────────────────────────────────────────────────────────────────────────────

/* sidepanel.js ─ DeepSeek Sidebar with Custom Prompts */
(function () {
  "use strict";

  // ── DOM refs ────────────────────────────────────────────────────────────────
  const frame       = document.getElementById("ds-frame");
  const loading     = document.getElementById("loading");
  const errorScr    = document.getElementById("error-screen");
  const promptTray  = document.getElementById("prompt-tray");
  const promptGrid  = document.getElementById("prompt-grid");
  const traySearch  = document.getElementById("tray-search");
  const editorOv    = document.getElementById("editor-overlay");
  const editorTitle = document.getElementById("editor-title-label");
  const editorName  = document.getElementById("editor-name");
  const editorBody  = document.getElementById("editor-body");
  const charCount   = document.getElementById("char-count");
  const toast       = document.getElementById("toast");
  const toastMsg    = document.getElementById("toast-msg");
  const toastIcon   = document.getElementById("toast-icon");

  const STORAGE_KEY   = "ds_custom_prompts";
  const DEEPSEEK_URL  = "https://chat.deepseek.com";
  const URL_SESSION_KEY = "ds_iframe_url";
  const TAB_SESSION_KEY = "ds_panel_tabid";

  let allPrompts   = [];   // [{id, title, body}]
  let editingId    = null; // null = new, string = edit existing
  let toastTimer   = null;

  // Drag-and-drop state
  let dragSrcId    = null;  // id of tile being dragged
  let dropTargetId = null;  // id of tile we're hovering over

  // ── Default starter prompts ─────────────────────────────────────────────────
  const DEFAULT_PROMPTS = [
    { id: uid(), title: "Explain Code",       body: "Please explain the following code step by step, including what each part does and why:\n\n" },
    { id: uid(), title: "Debug This",         body: "Find bugs in this code and explain each issue and how to fix it:\n\n" },
    { id: uid(), title: "Improve & Refactor", body: "Refactor this code to be cleaner, more efficient, and follow best practices. Explain each change:\n\n" },
    { id: uid(), title: "Write Unit Tests",   body: "Write comprehensive unit tests for the following code. Cover edge cases:\n\n" },
    { id: uid(), title: "Summarize",          body: "Summarize the following in clear, concise bullet points:\n\n" },
    { id: uid(), title: "Rewrite Formally",   body: "Rewrite the following in a professional, formal tone:\n\n" },
    { id: uid(), title: "Rewrite Simply",     body: "Rewrite the following in simple, easy-to-understand language:\n\n" },
    { id: uid(), title: "Translate → EN",     body: "Translate the following text to English:\n\n" },
    { id: uid(), title: "ELI5",               body: "Explain this like I'm 5 years old:\n\n" },
    { id: uid(), title: "Pros & Cons",        body: "List the pros and cons of the following:\n\n" },
  ];

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // ── Persist prompts ─────────────────────────────────────────────────────────

  async function loadPrompts() {
    return new Promise((resolve) => {
      chrome.storage.sync.get(STORAGE_KEY, (data) => {
        if (data[STORAGE_KEY] && data[STORAGE_KEY].length > 0) {
          resolve(data[STORAGE_KEY]);
        } else {
          // First run: save defaults
          chrome.storage.sync.set({ [STORAGE_KEY]: DEFAULT_PROMPTS });
          resolve(DEFAULT_PROMPTS);
        }
      });
    });
  }

  async function savePrompts(prompts) {
    return new Promise((resolve) => {
      chrome.storage.sync.set({ [STORAGE_KEY]: prompts }, resolve);
    });
  }

  // ── Render prompt grid ──────────────────────────────────────────────────────

  function renderGrid(filter = "") {
    const term = filter.toLowerCase().trim();
    const isSearching = term.length > 0;
    const filtered = isSearching
      ? allPrompts.filter(p => p.title.toLowerCase().includes(term) || p.body.toLowerCase().includes(term))
      : allPrompts;

    promptGrid.innerHTML = "";

    if (filtered.length === 0) {
      promptGrid.innerHTML = `
        <div class="tray-empty">
          <div class="tray-empty-icon">${isSearching ? "🔍" : "✨"}</div>
          ${isSearching
            ? `No prompts match "<strong>${escHtml(term)}</strong>"`
            : `No prompts yet.<br>Click <strong>New</strong> to add your first one.`}
        </div>`;
      return;
    }

    filtered.forEach((p) => {
      const tile = document.createElement("div");
      tile.className = "prompt-tile";
      tile.dataset.id = p.id;
      // Draggable only when not searching (order only makes sense on full list)
      if (!isSearching) tile.draggable = true;

      tile.innerHTML = `
        ${!isSearching ? `<div class="tile-grip" title="Drag to reorder">
          <svg viewBox="0 0 24 24"><path d="M9 20a2 2 0 100-4 2 2 0 000 4zm6 0a2 2 0 100-4 2 2 0 000 4zM9 14a2 2 0 100-4 2 2 0 000 4zm6 0a2 2 0 100-4 2 2 0 000 4zM9 8a2 2 0 100-4 2 2 0 000 4zm6 0a2 2 0 100-4 2 2 0 000 4z"/></svg>
        </div>` : ""}
        <div class="prompt-tile-title">${escHtml(p.title)}</div>
        <div class="prompt-tile-preview">${escHtml(p.body)}</div>
        <div class="prompt-tile-actions">
          <button class="tile-action-btn edit" data-id="${p.id}" title="Edit">
            <svg viewBox="0 0 24 24"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 000-1.41l-2.34-2.34a1 1 0 00-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
          </button>
          <button class="tile-action-btn del" data-id="${p.id}" title="Delete">
            <svg viewBox="0 0 24 24"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
          </button>
        </div>`;

      // Click tile body → copy (ignore grip and action buttons)
      tile.addEventListener("click", (e) => {
        if (e.target.closest(".tile-action-btn") || e.target.closest(".tile-grip")) return;
        copyPrompt(p);
      });

      // Edit button
      tile.querySelector(".tile-action-btn.edit").addEventListener("click", (e) => {
        e.stopPropagation();
        openEditor(p.id);
      });

      // Delete button
      tile.querySelector(".tile-action-btn.del").addEventListener("click", async (e) => {
        e.stopPropagation();
        if (!confirm(`Delete "${p.title}"?`)) return;
        allPrompts = allPrompts.filter(x => x.id !== p.id);
        await savePrompts(allPrompts);
        renderGrid(traySearch.value);
        showToast("🗑️", "Prompt deleted");
      });

      // ── Drag-and-drop events (only when not filtering) ──────────────────────
      if (!isSearching) {
        tile.addEventListener("dragstart", (e) => {
          dragSrcId = p.id;
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", p.id);
          // Delay class add so the drag ghost captures the normal look
          requestAnimationFrame(() => tile.classList.add("dragging"));
        });

        tile.addEventListener("dragend", () => {
          dragSrcId = null;
          dropTargetId = null;
          // Clean up all indicators
          promptGrid.querySelectorAll(".prompt-tile").forEach(t => {
            t.classList.remove("dragging", "drag-over-before", "drag-over-after");
          });
        });

        tile.addEventListener("dragover", (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          if (dragSrcId === p.id) return;

          // Determine insertion side (top or bottom half of tile)
          const rect = tile.getBoundingClientRect();
          const midY = rect.top + rect.height / 2;
          const before = e.clientY < midY;

          // Clear all indicators first
          promptGrid.querySelectorAll(".prompt-tile").forEach(t => {
            t.classList.remove("drag-over-before", "drag-over-after");
          });
          tile.classList.add(before ? "drag-over-before" : "drag-over-after");
          dropTargetId = p.id;
        });

        tile.addEventListener("drop", async (e) => {
          e.preventDefault();
          if (!dragSrcId || dragSrcId === p.id) return;

          const rect = tile.getBoundingClientRect();
          const insertBefore = e.clientY < rect.top + rect.height / 2;

          const srcIdx = allPrompts.findIndex(x => x.id === dragSrcId);
          const tgtIdx = allPrompts.findIndex(x => x.id === p.id);
          if (srcIdx === -1 || tgtIdx === -1) return;

          // Remove dragged item
          const [moved] = allPrompts.splice(srcIdx, 1);
          // Recalculate target index after removal
          const newTgtIdx = allPrompts.findIndex(x => x.id === p.id);
          const insertIdx = insertBefore ? newTgtIdx : newTgtIdx + 1;
          allPrompts.splice(insertIdx, 0, moved);

          await savePrompts(allPrompts);
          renderGrid(); // re-render full list (no filter during drag)
          showToast("↕️", `"${moved.title}" reordered`, 2000);
        });
      }

      promptGrid.appendChild(tile);
    });
  }

  // ── Copy prompt ─────────────────────────────────────────────────────────────

  async function copyPrompt(prompt) {
    try {
      await navigator.clipboard.writeText(prompt.body);
      // Flash the tile
      const tile = promptGrid.querySelector(`[data-id="${prompt.id}"]`);
      if (tile) {
        tile.style.background = "rgba(124,106,246,0.25)";
        tile.style.borderColor = "rgba(124,106,246,0.6)";
        setTimeout(() => {
          tile.style.background = "";
          tile.style.borderColor = "";
        }, 600);
      }
      showToast("📋", `"${prompt.title}" copied — click chat box, press Ctrl+V`);
    } catch (_) {
      // Clipboard may be blocked; show fallback
      showToast("⚠️", "Copy failed — right-click to copy the prompt text");
    }
  }

  // ── Toast ────────────────────────────────────────────────────────────────────

  function showToast(icon, msg, duration = 3200) {
    toastIcon.textContent = icon;
    toastMsg.innerHTML = msg;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), duration);
  }

  // ── Editor overlay ───────────────────────────────────────────────────────────

  function openEditor(id = null) {
    editingId = id;
    if (id) {
      const p = allPrompts.find(x => x.id === id);
      if (!p) return;
      editorTitle.textContent = "Edit Prompt";
      editorName.value = p.title;
      editorBody.value = p.body;
    } else {
      editorTitle.textContent = "New Prompt";
      editorName.value = "";
      editorBody.value = "";
    }
    updateCharCount();
    editorOv.classList.add("open");
    setTimeout(() => editorName.focus(), 120);
  }

  function closeEditor() {
    editorOv.classList.remove("open");
    editingId = null;
  }

  function updateCharCount() {
    const n = editorBody.value.length;
    charCount.textContent = `${n} / 2000`;
    charCount.style.color = n > 1800 ? "#ef9a9a" : "#3d4470";
  }

  document.getElementById("btn-add-prompt").addEventListener("click", () => openEditor(null));
  document.getElementById("editor-cancel").addEventListener("click", closeEditor);

  editorBody.addEventListener("input", updateCharCount);

  document.getElementById("editor-save").addEventListener("click", async () => {
    const title = editorName.value.trim();
    const body  = editorBody.value.trim();
    if (!title) { editorName.focus(); editorName.style.borderColor = "rgba(239,83,80,0.6)"; return; }
    if (!body)  { editorBody.focus();  editorBody.style.borderColor  = "rgba(239,83,80,0.6)"; return; }
    editorName.style.borderColor = "";
    editorBody.style.borderColor  = "";

    if (editingId) {
      allPrompts = allPrompts.map(p => p.id === editingId ? { ...p, title, body } : p);
    } else {
      allPrompts.push({ id: uid(), title, body });
    }
    await savePrompts(allPrompts);
    closeEditor();
    renderGrid(traySearch.value);
    showToast("✅", editingId ? "Prompt updated!" : "Prompt saved!");
  });

  // Dismiss overlay on backdrop click
  editorOv.addEventListener("click", (e) => {
    if (e.target === editorOv) closeEditor();
  });

  // ── Prompt tray toggle ───────────────────────────────────────────────────────

  let trayOpen = false;

  function toggleTray() {
    trayOpen = !trayOpen;
    promptTray.classList.toggle("open", trayOpen);
    document.getElementById("btn-prompts").classList.toggle("active", trayOpen);
    if (trayOpen) setTimeout(() => traySearch.focus(), 200);
  }

  document.getElementById("btn-prompts").addEventListener("click", toggleTray);
  document.getElementById("btn-close-tray").addEventListener("click", () => {
    trayOpen = false;
    promptTray.classList.remove("open");
    document.getElementById("btn-prompts").classList.remove("active");
  });

  traySearch.addEventListener("input", () => renderGrid(traySearch.value));

  // ── Frame lifecycle ──────────────────────────────────────────────────────────

  let loadTimer = null;
  let hasLoaded = false;

  function showLoading() {
    loading.classList.remove("hidden");
    errorScr.classList.remove("visible");
    frame.classList.remove("loaded");
  }

  function hideLoading() {
    loading.classList.add("hidden");
    frame.classList.add("loaded");
    clearTimeout(loadTimer);
  }

  function showError() {
    loading.classList.add("hidden");
    errorScr.classList.add("visible");
    frame.classList.remove("loaded");
    clearTimeout(loadTimer);
  }

  function navigate(url) {
    hasLoaded = false;
    showLoading();
    frame.src = url;
    clearTimeout(loadTimer);
    loadTimer = setTimeout(() => { if (!hasLoaded) showError(); }, 15000);
  }

  frame.addEventListener("load", () => {
    hasLoaded = true;
    hideLoading();
  });

  frame.addEventListener("error", () => {
    hasLoaded = false;
    showError();
  });

  // ── Header buttons ───────────────────────────────────────────────────────────

  document.getElementById("btn-refresh").addEventListener("click", () => navigate(frame.src || DEEPSEEK_URL));
  document.getElementById("btn-new").addEventListener("click", () => navigate(DEEPSEEK_URL));
  document.getElementById("btn-opentab").addEventListener("click", () => window.open(DEEPSEEK_URL, "_blank"));
  document.getElementById("btn-retry").addEventListener("click", () => navigate(DEEPSEEK_URL));

  // ── Utils ────────────────────────────────────────────────────────────────────

  function escHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ── YouTube Pending Message Banner ────────────────────────────────────────────

  const ytBanner      = document.getElementById("yt-banner");
  const ytBannerVideo = document.getElementById("yt-banner-video");
  const ytBannerPrev  = document.getElementById("yt-banner-preview");
  const ytBannerClose = document.getElementById("yt-banner-close");
  const ytBannerCopy  = document.getElementById("yt-banner-copy");

  let pendingYtMessage = null;

  function showYtBanner(data) {
    pendingYtMessage = data.message;
    ytBannerVideo.textContent = data.videoTitle || "YouTube Video";
    // Show first ~300 chars of the assembled message as preview
    ytBannerPrev.textContent = data.message.slice(0, 300);
    ytBanner.classList.add("show");

    // Auto-copy to clipboard immediately
    navigator.clipboard.writeText(data.message).then(() => {
      showToast("📹", `Transcript ready! Click DeepSeek chat box → <span class="toast-kbd">Ctrl+V</span> → <span class="toast-kbd">Enter</span>`, 5000);
    }).catch(() => {
      showToast("📹", "Transcript ready! Click <strong>Copy Message</strong> then paste into DeepSeek", 5000);
    });

    // Clear from storage (one-time use)
    chrome.storage.session.remove("ds_yt_pending");
  }

  function hideYtBanner() {
    ytBanner.classList.remove("show");
    pendingYtMessage = null;
  }

  ytBannerClose.addEventListener("click", hideYtBanner);

  ytBannerCopy.addEventListener("click", () => {
    if (!pendingYtMessage) return;
    navigator.clipboard.writeText(pendingYtMessage).then(() => {
      ytBannerCopy.textContent = "✓ Copied!";
      ytBannerCopy.classList.add("copied");
      showToast("📋", `Pasted in clipboard! Click DeepSeek chat box → <span class="toast-kbd">Ctrl+V</span> → <span class="toast-kbd">Enter</span>`, 4000);
      setTimeout(() => {
        ytBannerCopy.innerHTML = `<svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg> Copy Message`;
        ytBannerCopy.classList.remove("copied");
      }, 2000);
    });
  });

  // Check for pending YT message on panel load
  function checkYtPending() {
    chrome.storage.session.get("ds_yt_pending", (data) => {
      if (data.ds_yt_pending && data.ds_yt_pending.message) {
        // Only show if it's fresh (within last 30 seconds)
        const age = Date.now() - (data.ds_yt_pending.timestamp || 0);
        if (age < 30000) {
          showYtBanner(data.ds_yt_pending);
        } else {
          chrome.storage.session.remove("ds_yt_pending");
        }
      }
    });
  }

  // Also listen for storage changes (in case panel was already open when YT button clicked)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session" && changes.ds_yt_pending?.newValue) {
      showYtBanner(changes.ds_yt_pending.newValue);
    }
  });

  // ── Init ─────────────────────────────────────────────────────────────────────

  async function init() {
    allPrompts = await loadPrompts();
    renderGrid();

    // ── Restore last iframe URL (preserves running chat across close/reopen) ──
    // We also try to figure out our associated tab so background can sync state.
    const sessionData = await new Promise((res) =>
      chrome.storage.session.get([URL_SESSION_KEY, TAB_SESSION_KEY], res)
    );

    // Notify background: panel just loaded. Background uses this to add the
    // tab to its openTabs Set so Alt+N can now close it correctly.
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (tab?.id) {
        chrome.storage.session.set({ [TAB_SESSION_KEY]: tab.id });
        chrome.runtime.sendMessage({ action: "ds-panel-ready", tabId: tab.id }).catch(() => {});
      }
    });

    // Restore the last URL the user was on (e.g., mid-conversation page)
    const savedUrl = sessionData[URL_SESSION_KEY];
    if (savedUrl && savedUrl.startsWith("https://chat.deepseek.com")) {
      // Navigate to the saved URL instead of the default home page
      frame.src = savedUrl;
    }

    // Check for a YouTube transcript pending from before the panel opened
    checkYtPending();

    // Initial iframe load timeout
    loadTimer = setTimeout(() => { if (!hasLoaded) showError(); }, 15000);
  }

  init();
})();
