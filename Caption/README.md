# Caption Clipper / Caption Stream

Two ways to get Windows Live Captions into ChatGPT.

---

## Option A — Real-time stream (recommended)

Captions are written **directly into the ChatGPT input** as the client speaks. No hotkeys, no copy/paste.

### Setup (one time)

1. Open Chrome → `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select folder: `e:\Project\Rorex\Caption\chrome-extension`

### Each interview

1. **Win+Ctrl+L** — open Live Captions
2. Double-click **`run_stream.bat`**
3. Open **https://chatgpt.com** and click in the message box
4. A green badge **Captions: live** appears — text streams in as the client talks

### Controls

- Extension icon → toggle **Stream captions to ChatGPT** on/off
- Badge bottom-right: green = live, red = waiting for `run_stream.bat`

---

## Option B — Hotkey copy (Ctrl+Shift+C)

Manual copy/paste workflow. Run **`run.bat`**.

See hotkey rules in the terminal when it starts.

---

## Requirements

- Windows 11 Live Captions
- Python 3.9+ (`py` launcher)
- Google Chrome
