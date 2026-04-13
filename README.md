# DeepSeek Sidebar Extension 🚀

A premium, feature-rich Chrome extension that integrates **DeepSeek** directly into your browser's side panel. Chat seamlessly with AI while browsing, manage your most-used prompts, and transform YouTube content into beautifully formatted notes with a single click.

---

## 🌟 Key Features

### 💻 DeepSeek Side Panel
- **Always Accessible**: Chat with DeepSeek without losing your place on any website.
- **Alt+N Keyboard Toggle**: A lightning-fast shortcut to summon or dismiss the side panel instantly.
- **Context Persistence**: The panel remembers your chat session state even if closed or if you navigate to other tabs.

### 🎥 YouTube Smart Integration
- **One-Click Notes**: A custom "Send to DeepSeek" button injected directly into the YouTube player interface.
- **Automated Extraction**: Scrapes video transcripts (with or without timestamps) and video metadata automatically.
- **Intelligent Prompting**: Uses a sophisticated system prompt to guide DeepSeek in creating structured, color-coded educational notes in Hindi/English.
- **Customizable Prompt**: Modify the AI's behavior easily by editing the external `yt_transcript_prompt.md` file without touching a single line of code.

### 📋 Advanced Prompt Manager
- **Quick Access**: Built-in tray to save your favorite prompts for frequent tasks.
- **Drag-and-Drop**: Easily reorder your prompt list.
- **One-Click Inject**: Copy prompts to your clipboard or inject them directly into your workflow.

### ✨ Premium Experience
- **Modern UI**: Dark-mode aesthetic featuring glassmorphism (backdrop filters), smooth CSS animations, and a sleek, intuitive layout.
- **User Gesture Optimized**: Engineered to respond perfectly to native browser interactions, ensuring maximum reliability.

---

## 🛠️ Installation

1.  **Download/Clone** this repository to your local machine.
2.  Open **Google Chrome** and navigate to `chrome://extensions/`.
3.  Enable **Developer mode** in the top right corner.
4.  Click **Load unpacked** and select the extension directory.

---

## 📖 How to Use

### 1. General Browsing
Press **`Alt + N`** on any website to open the DeepSeek sidebar. You can also click the extension icon in your toolbar.

### 2. YouTube Notes Maker
- Navigate to any **YouTube Watch page**.
- Click the **"Send to DeepSeek"** button next to the YouTube channel name.
- The extension will automatically open the side panel and copy the processed transcript + instructions to your clipboard.
- Paste into DeepSeek and watch the magic happen!

### 3. Customizing the AI Behavior
Want the AI to format notes differently?
- Open the extension folder.
- Locate and edit `yt_transcript_prompt.md`.
- Save the file and restart your browser or reload the extension. The next time you click the YouTube button, your new instructions will be used!

---

## 🏗️ Technology Stack

- **Core**: Vanilla JavaScript (MV3), HTML5, CSS3.
- **Styling**: Modern CSS with Glassmorphism, Flexbox, and CSS Gradients.
- **Storage**: `chrome.storage.local` and `storage.session` for state persistence.
- **Network**: Fetch API for dynamic resource loading.

---

## 🤝 Contribution & Feedback

This extension is built with **love** and designed to be as developer-friendly as possible. If you encounter any issues or have feature requests, please check the [GitHub Repository](https://github.com/pavnxet/Deepseek-sidebar-extension).

**Made with ❤️ by [pavnxet](https://github.com/pavnxet)**

---
*Note: This extension is not officially affiliated with DeepSeek.*
