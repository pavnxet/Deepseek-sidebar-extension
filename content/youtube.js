// ─────────────────────────────────────────────────────────────────────────────
// DeepSeek Sidebar Extension
// Author: pavnxet
// Repository: https://github.com/pavnxet/Deepseek-sidebar-extension
// Made with love by pavnxet
// ─────────────────────────────────────────────────────────────────────────────

// content/youtube.js ─ DeepSeek Sidebar × YouTube Integration
// Injects "Send to DeepSeek" button on YouTube video pages.
// When clicked: extracts transcript → assembles with the Notes Maker prompt
// → copies to clipboard → stores in session → opens the side panel.

(function () {
  "use strict";

  // ── System prompt ─────────────────────────────────────────────────────────
  // Stored externally in yt_transcript_prompt.md and loaded before processing.

  // ── State ─────────────────────────────────────────────────────────────────
  let retryInterval = null;
  let sendButton = null;
  let transcriptPanelTimeout = null;
  let transcriptButtonTimeout = null;
  let includeTimestamps = true; // include timestamps for better notes

  // ── SPA navigation ─────────────────────────────────────────────────────────
  function handleNavigation() {
    resetState();
    if (window.location.pathname === "/watch") {
      if (!createSendButton()) {
        retryInterval = setInterval(() => {
          if (createSendButton()) {
            clearInterval(retryInterval);
            retryInterval = null;
          }
        }, 600);
      }
    }
  }

  window.addEventListener("yt-navigate-finish", handleNavigation);
  handleNavigation();

  // ── Create button ─────────────────────────────────────────────────────────
  function createSendButton() {
    if (document.getElementById("ds-yt-send-btn")) return true;

    sendButton = document.createElement("button");
    sendButton.id = "ds-yt-send-btn";
    sendButton.className = "ds-yt-btn";
    sendButton.title = "Extract transcript and send to DeepSeek Sidebar";

    // Icon SVG
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("width", "16");
    icon.setAttribute("height", "16");
    icon.innerHTML = '<path fill="currentColor" d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 3c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm-4 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm8 0c.55 0 1 .45 1 1s-.45 1-1 1-1-.45-1-1 .45-1 1-1zm-8 5h8v1.5H9V10zm0 3h5v1.5H9V13z"/>';

    const label = document.createElement("span");
    label.id = "ds-yt-btn-label";
    label.textContent = "Send to DeepSeek";

    // Timestamp toggle pill
    const tsPill = document.createElement("span");
    tsPill.id = "ds-yt-ts-toggle";
    tsPill.textContent = "⏱ Timestamps";
    tsPill.className = "ds-yt-ts-pill ds-yt-ts-on";
    tsPill.title = "Toggle timestamps in transcript";
    tsPill.addEventListener("click", (e) => {
      e.stopPropagation();
      includeTimestamps = !includeTimestamps;
      tsPill.textContent = includeTimestamps ? "⏱ Timestamps" : "No Timestamps";
      tsPill.classList.toggle("ds-yt-ts-on", includeTimestamps);
      tsPill.classList.toggle("ds-yt-ts-off", !includeTimestamps);
    });

    sendButton.append(icon, label, tsPill);
    sendButton.addEventListener("click", handleSendClick);

    injectStyles();
    return insertButton(sendButton);
  }

  function insertButton(btn) {
    const targets = [
      "#owner",
      "#above-the-fold #actions-inner",
      "#top-row.ytd-watch-metadata",
      "#meta-contents",
      "#above-the-fold",
    ];
    for (const sel of targets) {
      const el = document.querySelector(sel);
      if (el && el.offsetParent !== null) {
        el.parentNode.insertBefore(btn, el.nextSibling);
        return true;
      }
    }
    return false;
  }

  // ── Main click handler ────────────────────────────────────────────────────
  function handleSendClick() {
    setStatus("loading", "Extracting transcript…");

    // Open side panel IMMEDIATELY before starting any async timers/intervals.
    // This strictly preserves the user gesture context required by Chrome to open the panel.
    chrome.runtime.sendMessage({ action: "open-for-yt-transcript" });

    const playlistPanel = document.querySelector("ytd-playlist-panel-renderer#playlist");
    if (playlistPanel) playlistPanel.style.display = "none";

    function cleanupUI() {
      if (playlistPanel) playlistPanel.style.display = "";
    }

    // 1. Open "More actions" menu
    const moreActions = document.querySelector('button[aria-label="More actions"]');
    if (!moreActions) {
      setStatus("error", "Error: More actions not found");
      cleanupUI();
      return;
    }
    moreActions.click();

    // 2. Wait for "Show transcript" button
    const btnInterval = setInterval(() => {
      const transcriptBtn = document.querySelector('[aria-label="Show transcript"]');
      if (!transcriptBtn) return;
      transcriptBtn.click();
      clearInterval(btnInterval);
      clearTimeout(transcriptButtonTimeout);

      setStatus("loading", "Loading transcript…");

      // 3. Wait for transcript segments
      const panelInterval = setInterval(() => {
        const panel = document.querySelector(
          'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"] #content'
        );
        if (panel && panel.querySelector("ytd-transcript-segment-renderer")) {
          clearInterval(panelInterval);
          clearTimeout(transcriptPanelTimeout);
          processTranscript(panel, cleanupUI);
        }
      }, 100);

      transcriptPanelTimeout = setTimeout(() => {
        clearInterval(panelInterval);
        setStatus("error", "Transcript not found");
        cleanupUI();
      }, 15000);
    }, 300);

    transcriptButtonTimeout = setTimeout(() => {
      clearInterval(btnInterval);
      setStatus("error", "Transcript not available");
      cleanupUI();
    }, 10000);
  }

  // ── Extract and assemble message ──────────────────────────────────────────
  function processTranscript(panel, cleanupCallback) {
    setStatus("loading", "Assembling message…");

    let transcriptText = "";

    if (includeTimestamps) {
      panel.querySelectorAll("ytd-transcript-segment-renderer").forEach((line) => {
        const ts = line.querySelector(".segment-timestamp");
        const text = line.querySelector(".segment-text");
        if (ts && text) {
          transcriptText += `${ts.textContent.trim()}  ${text.textContent.trim()}\n`;
        }
      });
    } else {
      panel.querySelectorAll(".segment-text").forEach((seg) => {
        transcriptText += seg.textContent.trim() + " ";
      });
    }

    if (!transcriptText.trim()) {
      setStatus("error", "No transcript text found");
      if (cleanupCallback) cleanupCallback();
      return;
    }

    // Get video title for context
    const videoTitle = document.querySelector("h1.ytd-video-primary-info-renderer, #title h1")
      ?.textContent?.trim() || "This video";

    // ── Assemble the full message ──────────────────────────────────────────
    fetch(chrome.runtime.getURL("yt_transcript_prompt.md"))
      .then(res => res.text())
      .then(promptText => {
        const assembledMessage =
          `${promptText}\n\n` +
          `---\n\n` +
          `📹 **Video:** ${videoTitle}\n\n` +
          `**Transcript:**\n\n${transcriptText.trim()}`;

        // Store in session storage for the side panel to pick up
        chrome.storage.session.set({
          ds_yt_pending: {
            message: assembledMessage,
            videoTitle,
            timestamp: Date.now(),
          },
        });

        // Copy to clipboard
        navigator.clipboard.writeText(assembledMessage)
          .then(() => {
            setStatus("success", "Sent to DeepSeek! ✓");
            if (cleanupCallback) cleanupCallback();
          })
          .catch(() => {
            // Clipboard failed but message is stored; still open panel
            setStatus("success", "Opening DeepSeek…");
            if (cleanupCallback) cleanupCallback();
          });
      })
      .catch(err => {
        console.error("Failed to load prompt:", err);
        setStatus("error", "Error loading prompt");
        if (cleanupCallback) cleanupCallback();
      });
  }

  // ── Button state helpers ────────────────────────────────────────────────
  function setStatus(state, text) {
    if (!sendButton) return;
    const label = document.getElementById("ds-yt-btn-label");
    if (label) label.textContent = text;

    sendButton.className = "ds-yt-btn";
    if (state === "loading") sendButton.classList.add("ds-yt-loading");
    if (state === "success") {
      sendButton.classList.add("ds-yt-success");
      setTimeout(() => {
        if (label) label.textContent = "Send to DeepSeek";
        sendButton.className = "ds-yt-btn";
      }, 3000);
    }
    if (state === "error") {
      sendButton.classList.add("ds-yt-error");
      setTimeout(() => {
        if (label) label.textContent = "Send to DeepSeek";
        sendButton.className = "ds-yt-btn";
      }, 4000);
    }
  }

  // ── Styles ─────────────────────────────────────────────────────────────────
  function injectStyles() {
    if (document.getElementById("ds-yt-styles")) return;
    const style = document.createElement("style");
    style.id = "ds-yt-styles";
    style.textContent = `
      .ds-yt-btn {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        background: linear-gradient(135deg, #4f8cf7dd, #7c6af6dd);
        border: none;
        color: white;
        padding: 9px 16px;
        border-radius: 22px;
        font-size: 14px;
        font-weight: 500;
        font-family: 'Roboto', sans-serif;
        cursor: pointer;
        margin: 4px 6px;
        box-shadow: 0 2px 12px rgba(79,140,247,0.35);
        transition: all 0.2s ease;
        position: relative;
        overflow: hidden;
        vertical-align: middle;
      }
      .ds-yt-btn:hover {
        transform: translateY(-1px);
        box-shadow: 0 4px 18px rgba(79,140,247,0.5);
        background: linear-gradient(135deg, #4f8cf7, #7c6af6);
      }
      .ds-yt-btn:active { transform: translateY(0); }

      .ds-yt-loading {
        background: linear-gradient(135deg, #666, #888) !important;
        animation: ds-pulse 1.5s ease-in-out infinite;
      }
      @keyframes ds-pulse {
        0%,100% { opacity:1; }
        50% { opacity:0.7; }
      }

      .ds-yt-success {
        background: linear-gradient(135deg, #28a745dd, #20c997dd) !important;
        box-shadow: 0 2px 12px rgba(40,167,69,0.4) !important;
      }
      .ds-yt-error {
        background: linear-gradient(135deg, #dc3545dd, #c82333dd) !important;
        box-shadow: 0 2px 12px rgba(220,53,69,0.4) !important;
      }

      .ds-yt-ts-pill {
        font-size: 11px;
        padding: 2px 8px;
        border-radius: 12px;
        border: 1px solid rgba(255,255,255,0.4);
        background: rgba(0,0,0,0.15);
        cursor: pointer;
        transition: all 0.2s;
        user-select: none;
      }
      .ds-yt-ts-on  { color: white; border-color: rgba(255,255,255,0.7); background: rgba(0,0,0,0.25); }
      .ds-yt-ts-off { color: rgba(255,255,255,0.5); border-color: rgba(255,255,255,0.2); }
      .ds-yt-ts-pill:hover { background: rgba(0,0,0,0.3); }
    `;
    document.head.appendChild(style);
  }

  // ── Reset on navigation ────────────────────────────────────────────────────
  function resetState() {
    const btn = document.getElementById("ds-yt-send-btn");
    if (btn) btn.remove();
    clearInterval(retryInterval);
    clearTimeout(transcriptPanelTimeout);
    clearTimeout(transcriptButtonTimeout);
    retryInterval = transcriptPanelTimeout = transcriptButtonTimeout = null;
    sendButton = null;
  }
})();
