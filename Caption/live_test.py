#!/usr/bin/env python3
"""Live test harness for Caption Clipper — polls Live Captions and simulates copy/paste."""

import sys
import time

sys.path.insert(0, ".")
from caption_clipper import CaptionState, LiveCaptionsReader, extract_new_text

reader = LiveCaptionsReader()
state = CaptionState()

print("=" * 60)
print("  LIVE CAPTION TEST — play your video now")
print("=" * 60)
print("Waiting for Live Captions text block...")

for _ in range(60):
    try:
        text = reader.read_text()
        if text.strip():
            state.set_baseline(text)
            print(f"[+] Got captions ({len(text)} chars), baseline set")
            break
    except Exception as e:
        print(f"  waiting... {e}")
        reader._disconnect()
    time.sleep(2)
else:
    print("[!] No captions after 2 min. Is Live Captions open with audio?")
    sys.exit(1)

print("\nPolling every 2s for 60s. Simulating: copy -> wait -> copy -> paste -> copy")
print("-" * 60)

history = []
last_text = ""
polls = 0

while polls < 30:
    polls += 1
    try:
        current = reader.read_text()
    except Exception as e:
        print(f"  read error: {e}")
        reader._disconnect()
        time.sleep(2)
        continue

    changed = current != last_text
    if changed:
        tail = current[-80:].replace("\n", " | ") if len(current) > 80 else current.replace("\n", " | ")
        print(f"\n[{polls:02d}] CAPTION CHANGED (len={len(current)})")
        print(f"     tail: ...{tail}")

    # Simulate user actions at specific polls
    if polls == 3:
        seg, clip, append = state.copy_segment(current)
        print(f"  >> SIM Ctrl+Shift+C #1: seg={repr(seg[:100] if seg else '')}")
        print(f"     clip={repr(clip[:100] if clip else '')}")
        history.append(("copy1", seg, clip))

    elif polls == 6:
        seg, clip, append = state.copy_segment(current)
        print(f"  >> SIM Ctrl+Shift+C #2: seg={repr(seg[:60] if seg else '')} append={append}")
        history.append(("copy2", seg, clip))

    elif polls == 9:
        committed = state.commit_paste()
        print(f"  >> SIM Ctrl+V: committed={committed}")
        history.append(("paste", committed, state.committed_clipboard[:60] if state.committed_clipboard else ""))

    elif polls == 12:
        seg, clip, append = state.copy_segment(current)
        print(f"  >> SIM Ctrl+Shift+C after paste: seg={repr(seg[:80] if seg else '')}")
        history.append(("copy3", seg, clip))

    elif polls == 15:
        seg, clip, append = state.copy_segment(current)
        print(f"  >> SIM Ctrl+Shift+C #4: seg={repr(seg[:80] if seg else '')} append={append}")
        history.append(("copy4", seg, clip))

    last_text = current
    time.sleep(2)

print("\n" + "=" * 60)
print("SUMMARY")
for action, a, b in history:
    print(f"  {action}: {repr(str(a)[:70])} | {repr(str(b)[:70])}")

print("\nDone.")
