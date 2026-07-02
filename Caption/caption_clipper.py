#!/usr/bin/env python3
"""
Caption Clipper - Copy Windows Live Captions incrementally with Ctrl+Shift+C.

Reads caption text directly from Windows Live Captions via UI Automation.

Copy/paste rules:
  Ctrl+Shift+C  - Copy new caption text. First press since last paste replaces the
            clipboard. Further Ctrl+Shift+C presses (before Ctrl+V) append to it.
  Ctrl+V  - Detects paste; advances the internal pointer so the next Ctrl+Shift+C
            resumes from where you left off.
"""

from __future__ import annotations

import json
import re
import sys
import threading
import time
from pathlib import Path

sys.stdout.reconfigure(line_buffering=True)

import pyperclip
from pynput import keyboard
from pywinauto.application import Application
from pywinauto.findwindows import ElementNotFoundError

APP_DIR = Path(__file__).resolve().parent
CONFIG_PATH = APP_DIR / "config.json"
LIVE_CAPTIONS_PROCESS = "LiveCaptions.exe"
CAPTIONS_AUTO_ID = "CaptionsTextBlock"

DEFAULT_CONFIG = {
    "hotkey_copy": "ctrl+shift+c",
    "hotkey_reset": "ctrl+alt+shift+c",
    "beep_on_copy": True,
}


class CaptionState:
    """
    Tracks caption position across copy (Ctrl+Shift+C) and paste (Ctrl+V) cycles.

    committed_full_text   - caption window snapshot at last Ctrl+V
    committed_clipboard   - exact text the user pasted at last Ctrl+V
    last_copy_full_text   - caption snapshot at last Ctrl+Shift+C
    clipboard_accumulator - text built on clipboard since last Ctrl+V
    pending_copy          - True after Ctrl+Shift+C until Ctrl+V commits
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.committed_full_text = ""
        self.committed_clipboard = ""
        self.last_copy_full_text = ""
        self.clipboard_accumulator = ""
        self.pending_copy = False

    def copy_segment(self, current: str) -> tuple[str, str, bool]:
        """
        Process a Ctrl+Shift+C copy.

        Returns (new_segment, full_clipboard_text, was_append).
        new_segment is empty when there is nothing new to copy.
        """
        with self._lock:
            was_append = self.pending_copy
            anchor = (
                self.clipboard_accumulator
                if self.pending_copy
                else self.committed_clipboard
            )
            new_segment = extract_new_after_anchor(anchor, current)

            if new_segment:
                if self.pending_copy:
                    self.clipboard_accumulator = _append_text(
                        self.clipboard_accumulator, new_segment
                    )
                else:
                    self.clipboard_accumulator = new_segment

            if not new_segment:
                return "", self.clipboard_accumulator, was_append

            self.last_copy_full_text = current
            self.pending_copy = True
            return new_segment, self.clipboard_accumulator, was_append

    def commit_paste(self) -> bool:
        """Advance pointer on Ctrl+V. Returns True if a pending copy was committed."""
        with self._lock:
            if not self.pending_copy:
                return False
            self.committed_full_text = self.last_copy_full_text
            self.committed_clipboard = self.clipboard_accumulator
            self.pending_copy = False
            self.clipboard_accumulator = ""
            return True

    def set_baseline(self, current: str) -> None:
        """Mark current visible captions as already seen (used on startup/reset)."""
        with self._lock:
            self.committed_full_text = current
            self.committed_clipboard = normalize(current)
            self.last_copy_full_text = ""
            self.clipboard_accumulator = ""
            self.pending_copy = False


class LiveCaptionsReader:
    """UI Automation bridge to Windows Live Captions."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._app: Application | None = None
        self._text_block = None

    def _check_setup_state(self, win) -> None:
        if win.child_window(
            auto_id="PrivacyInfoTitleTextBlock", control_type="Text"
        ).exists(timeout=0):
            raise RuntimeError(
                "Live Captions needs first-run setup. "
                "Click 'Yes, continue' in the Live Captions window."
            )

        if win.child_window(auto_id="DownloadProgressText", control_type="Text").exists(
            timeout=0
        ):
            raise RuntimeError(
                "Live Captions is downloading language files. Wait for it to finish."
            )

    def _find_text_block(self, win):
        try:
            return win.child_window(auto_id=CAPTIONS_AUTO_ID, control_type="Text")
        except ElementNotFoundError:
            for ctrl in win.descendants(control_type="Text"):
                if ctrl.automation_id() == CAPTIONS_AUTO_ID:
                    return ctrl
            raise

    def _connect(self) -> None:
        self._app = Application(backend="uia").connect(
            path=LIVE_CAPTIONS_PROCESS, timeout=3
        )
        win = self._app.top_window()
        self._check_setup_state(win)
        self._text_block = self._find_text_block(win)

    def _disconnect(self) -> None:
        self._app = None
        self._text_block = None

    def read_text(self) -> str:
        with self._lock:
            if self._text_block is None:
                self._connect()

            try:
                return self._text_block.window_text() or ""
            except Exception:
                self._disconnect()
                self._connect()
                return self._text_block.window_text() or ""


reader = LiveCaptionsReader()
state = CaptionState()
capture_lock = threading.Lock()


def load_config() -> dict:
    if CONFIG_PATH.exists():
        with CONFIG_PATH.open(encoding="utf-8") as f:
            data = json.load(f)
        merged = DEFAULT_CONFIG.copy()
        merged.update(data)
        return merged
    return DEFAULT_CONFIG.copy()


def normalize(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _clean_word(word: str) -> str:
    return re.sub(r"[^\w]", "", word).lower()


def _append_text(existing: str, addition: str) -> str:
    if not existing:
        return addition
    if not addition:
        return existing
    if existing[-1].isspace() or addition[0].isspace():
        return existing + addition
    return existing + " " + addition


def _word_suffix_prefix_overlap(previous: str, current: str) -> int:
    """Count of words: longest suffix of previous matching prefix of current."""
    prev_words = normalize(previous).split()
    curr_words = normalize(current).split()
    for overlap in range(min(len(prev_words), len(curr_words)), 0, -1):
        if prev_words[-overlap:] == curr_words[:overlap]:
            return overlap
    return 0


def _shares_substantial_overlap(a: str, b: str, min_words: int = 4) -> bool:
    """True if a multi-word phrase from b already appears in a."""
    a_norm = normalize(a)
    b_words = normalize(b).split()
    if len(b_words) < min_words:
        return _word_suffix_prefix_overlap(a, b) > 0

    padded = f" {a_norm} "
    for i in range(len(b_words) - min_words + 1):
        phrase = " ".join(b_words[i : i + min_words])
        if f" {phrase} " in padded:
            return True
    return False


def _words_equal(a: list[str], b: list[str]) -> bool:
    if len(a) != len(b):
        return False
    return all(x.lower() == y.lower() for x, y in zip(a, b))


def _word_fuzzy_equal(a: str, b: str) -> bool:
    """Match words that AI captions revise in real time (infrast -> infrastructure)."""
    a, b = _clean_word(a), _clean_word(b)
    if not a or not b:
        return a == b
    if a == b:
        return True
    if len(a) >= 3 and len(b) >= 3:
        return a.startswith(b) or b.startswith(a)
    return False


def _find_prefix_alignment(a_words: list[str], c_words: list[str]) -> int:
    """Words in c_words consumed matching a_words from the start of current."""
    if not a_words:
        return 0

    a_idx = 0
    c_idx = 0
    fuzzy_tail = 2

    while a_idx < len(a_words) and c_idx < len(c_words):
        in_fuzzy = a_idx >= len(a_words) - fuzzy_tail
        if in_fuzzy:
            if not _word_fuzzy_equal(a_words[a_idx], c_words[c_idx]):
                break
        elif a_words[a_idx].lower() != c_words[c_idx].lower():
            break
        a_idx += 1
        c_idx += 1

    if a_idx == len(a_words):
        return c_idx
    return 0


def _find_best_sequence_alignment(a_words: list[str], c_words: list[str]) -> int:
    """Position in c_words after the last full end-anchored match for a_words."""
    if not a_words:
        return 0

    last_end = 0
    fuzzy_tail = 2

    for start in range(len(c_words)):
        a_idx = 0
        c_idx = start

        while a_idx < len(a_words) and c_idx < len(c_words):
            in_fuzzy = a_idx >= len(a_words) - fuzzy_tail
            if in_fuzzy:
                if not _word_fuzzy_equal(a_words[a_idx], c_words[c_idx]):
                    break
            elif a_words[a_idx].lower() != c_words[c_idx].lower():
                break
            a_idx += 1
            c_idx += 1

        if a_idx == len(a_words):
            last_end = max(last_end, c_idx)

    return last_end


def _align_skip_words(anchor: str, current: str, ignore_tail_words: int = 2) -> int:
    """
    How many words at the start of `current` are already covered by `anchor`.
    """
    a_words = normalize(anchor).split()
    c_words = normalize(current).split()
    if not c_words or not a_words:
        return 0

    # 1) Current extends anchor from the start (most common while speech continues).
    prefix_end = _find_prefix_alignment(a_words, c_words)
    if prefix_end:
        return prefix_end

    # 2) Rolling window: suffix of anchor matches prefix of current.
    for n in range(min(len(a_words), len(c_words)), 0, -1):
        if _words_equal(a_words[-n:], c_words[:n]):
            return n
        if all(_word_fuzzy_equal(a_words[-n + i], c_words[i]) for i in range(n)):
            return n

    stable_len = max(1, len(a_words) - ignore_tail_words)
    stable = a_words[:stable_len]
    for n in range(min(len(stable), len(c_words)), 0, -1):
        if _words_equal(stable[-n:], c_words[:n]):
            return n

    # 3) Anchor appears later inside current (caption window rolled).
    return _find_best_sequence_alignment(a_words, c_words)


def _find_anchor_end_position(anchor: str, current: str) -> int:
    """Word index in `current` after the best full-sequence match for `anchor`."""
    a_words = normalize(anchor).split()
    c_words = normalize(current).split()
    if not a_words or not c_words:
        return 0
    return _find_best_sequence_alignment(a_words, c_words)


def extract_new_after_anchor(anchor: str, current: str) -> str:
    """
    Words in `current` not yet on the clipboard.

    Uses clipboard/pasted text as the single source of truth — not window
    snapshots — so AI caption revisions at the live tail do not break alignment.
    """
    cur_words = normalize(current).split()
    if not cur_words:
        return ""
    if not anchor:
        return normalize(current)

    skip = _align_skip_words(anchor, current)

    if skip >= len(cur_words):
        return ""

    if skip == 0:
        if not _shares_substantial_overlap(anchor, current, min_words=4):
            return normalize(current)
        skip = _find_anchor_end_position(anchor, current)
        if skip >= len(cur_words):
            return ""
        if skip == 0:
            return ""

    return " ".join(cur_words[skip:]).strip()


def extract_new_text(
    previous_snapshot: str, current: str, pasted_text: str = ""
) -> str:
    """Backward-compatible wrapper."""
    anchor = pasted_text or previous_snapshot
    return extract_new_after_anchor(anchor, current)


def beep() -> None:
    try:
        import winsound

        winsound.MessageBeep(winsound.MB_OK)
    except Exception:
        print("\a", end="", flush=True)


def copy_new_captions(config: dict) -> None:
    if not capture_lock.acquire(blocking=False):
        return

    try:
        t0 = time.perf_counter()
        current = reader.read_text()
        new_segment, clipboard_text, was_append = state.copy_segment(current)
        elapsed = (time.perf_counter() - t0) * 1000

        if not new_segment:
            print(f"[.] No new caption text ({elapsed:.0f} ms)")
            return

        pyperclip.copy(clipboard_text)

        if config.get("beep_on_copy", True):
            beep()

        mode = "appended" if was_append else "copied"
        preview = new_segment if len(new_segment) <= 80 else new_segment[:77] + "..."
        print(f"[+] {mode.capitalize()} ({elapsed:.0f} ms): {preview}")

    except ElementNotFoundError:
        print("[!] Live Captions not ready. Press Win+Ctrl+L and finish setup.")
    except RuntimeError as exc:
        print(f"[!] {exc}")
    except Exception as exc:
        print(f"[!] Failed to read captions: {exc}")
    finally:
        capture_lock.release()


def on_paste() -> None:
    if state.commit_paste():
        print("[*] Paste detected — next Ctrl+Shift+C resumes from here.")


def reset_state() -> None:
    try:
        current = reader.read_text()
        state.set_baseline(current)
        beep()
        preview = normalize(current)
        if len(preview) > 60:
            preview = preview[:57] + "..."
        print(f"[*] Reset — baseline set at: {preview}")
    except Exception as exc:
        state.set_baseline("")
        beep()
        print(f"[*] Reset — pointer cleared ({exc}).")


def to_pynput_hotkey(hotkey: str) -> str:
    parts = hotkey.lower().replace(" ", "").split("+")
    mapped: list[str] = []

    for part in parts:
        if part in ("ctrl", "control"):
            mapped.append("<ctrl>")
        elif part == "alt":
            mapped.append("<alt>")
        elif part == "shift":
            mapped.append("<shift>")
        elif part == "win":
            mapped.append("<cmd>")
        elif len(part) == 1:
            mapped.append(part)
        else:
            mapped.append(f"<{part}>")

    return "+".join(mapped)


def wait_for_live_captions() -> None:
    print("Waiting for Windows Live Captions...")
    print("  1. Press Win+Ctrl+L to open Live Captions")
    print("  2. Complete first-run setup if prompted (Yes, continue)")
    print("  3. Wait for language download to finish")
    print()

    last_error = ""
    while True:
        try:
            current = reader.read_text()
            state.set_baseline(current)
            print("[+] Connected to Live Captions.")
            print("[+] Baseline set — Ctrl+Shift+C copies only new speech from here.")
            return
        except ElementNotFoundError:
            last_error = "CaptionsTextBlock not found — is Live Captions fully started?"
        except RuntimeError as exc:
            last_error = str(exc)
        except Exception as exc:
            last_error = f"{type(exc).__name__}: {exc}"

        print(f"  ... {last_error}")
        reader._disconnect()
        time.sleep(2)


def main() -> None:
    config = load_config()
    wait_for_live_captions()

    copy_key = config["hotkey_copy"].upper()

    print()
    print("=" * 56)
    print("  Caption Clipper - running in background")
    print("=" * 56)
    print(f"  Copy captions     : {copy_key}")
    print(f"  Paste (detect)    : CTRL+V  (advances pointer)")
    print(f"  Reset pointer     : {config['hotkey_reset'].upper()}")
    print("=" * 56)
    print(f"  {copy_key}  -> copy new text (appends if you haven't pasted yet)")
    print("  Ctrl+V  -> paste into ChatGPT, then pointer moves forward")
    print("  Keep this window open while interviewing.")
    print()

    hotkeys = keyboard.GlobalHotKeys(
        {
            to_pynput_hotkey(config["hotkey_copy"]): lambda: copy_new_captions(config),
            "<ctrl>+v": on_paste,
            to_pynput_hotkey(config["hotkey_reset"]): reset_state,
        }
    )

    try:
        with hotkeys:
            hotkeys.join()
    except KeyboardInterrupt:
        print("\nBye.")


if __name__ == "__main__":
    main()
