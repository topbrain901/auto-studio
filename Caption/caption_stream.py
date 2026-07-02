#!/usr/bin/env python3
"""
Caption Stream — push Windows Live Captions into ChatGPT in real time.

Runs a local WebSocket server. The Chrome extension connects and appends
new caption text directly into the ChatGPT input box.
"""

from __future__ import annotations

import asyncio
import json
import sys
import time
from pathlib import Path

sys.stdout.reconfigure(line_buffering=True)

try:
    import websockets
except ImportError:
    print("[!] Missing websockets. Run: py -m pip install websockets")
    sys.exit(1)

from caption_clipper import (
    LiveCaptionsReader,
    extract_new_after_anchor,
    normalize,
)

WS_HOST = "127.0.0.1"
WS_PORT = 17888
POLL_INTERVAL = 0.35

reader = LiveCaptionsReader()
clients: set = set()
last_snapshot = ""
stream_anchor = ""


def detect_tail_revision(previous: str, current: str) -> dict | None:
    """AI captions often revise the last few words — send a correction."""
    p_words = normalize(previous).split()
    c_words = normalize(current).split()
    if len(p_words) < 4 or len(c_words) < 4:
        return None

    common = 0
    for a, b in zip(p_words, c_words):
        if a.lower() != b.lower():
            break
        common += 1

    if common < max(3, len(p_words) - 4):
        return None

    old_tail = p_words[common:]
    new_tail = c_words[common:]
    if not old_tail or not new_tail:
        return None
    if " ".join(old_tail).lower() == " ".join(new_tail).lower():
        return None

    return {
        "type": "replace_tail",
        "remove_words": len(old_tail),
        "text": " ".join(new_tail),
    }


def compute_update(current: str) -> dict | None:
    global last_snapshot, stream_anchor

    if not current:
        return None

    if not stream_anchor:
        stream_anchor = normalize(current)
        last_snapshot = current
        return None

    delta = extract_new_after_anchor(stream_anchor, current)
    if delta:
        last_snapshot = current
        spaced = delta if delta.startswith(" ") else f" {delta}"
        stream_anchor = normalize(stream_anchor + spaced)
        return {"type": "append", "text": spaced}

    if last_snapshot and last_snapshot != current:
        revision = detect_tail_revision(last_snapshot, current)
        if revision:
            last_snapshot = current
            p_words = normalize(last_snapshot).split()
            c_words = normalize(current).split()
            common = 0
            for a, b in zip(p_words, c_words):
                if a.lower() != b.lower():
                    break
                common += 1
            stream_anchor = " ".join(c_words[:common] + c_words[common:])
            return revision

    last_snapshot = current
    return None


async def broadcast(message: dict) -> None:
    if not clients:
        return
    payload = json.dumps(message)
    dead = set()
    for ws in clients:
        try:
            await ws.send(payload)
        except Exception:
            dead.add(ws)
    clients.difference_update(dead)


async def poll_captions() -> None:
    global stream_anchor, last_snapshot

    while True:
        try:
            current = reader.read_text()
            update = compute_update(current)
            if update:
                preview = update.get("text", "")[:70]
                print(f"[>] {update['type']}: {preview}")
                await broadcast(update)
        except Exception as exc:
            print(f"[!] poll error: {exc}")
            reader._disconnect()
        await asyncio.sleep(POLL_INTERVAL)


async def ws_handler(websocket) -> None:
    clients.add(websocket)
    print(f"[+] Chrome connected ({len(clients)} client(s))")
    try:
        await websocket.send(json.dumps({"type": "status", "connected": True}))
        async for _message in websocket:
            pass
    finally:
        clients.discard(websocket)
        print(f"[-] Chrome disconnected ({len(clients)} client(s))")


async def wait_for_captions() -> None:
    print("Waiting for Windows Live Captions (Win+Ctrl+L)...")
    while True:
        try:
            current = reader.read_text()
            global stream_anchor, last_snapshot
            stream_anchor = normalize(current)
            last_snapshot = current
            print("[+] Live Captions ready. Baseline set.")
            return
        except Exception as exc:
            print(f"  ... {exc}")
            reader._disconnect()
            await asyncio.sleep(2)


async def main() -> None:
    await wait_for_captions()

    print()
    print("=" * 56)
    print("  Caption Stream — WebSocket server running")
    print("=" * 56)
    print(f"  URL       : ws://{WS_HOST}:{WS_PORT}")
    print(f"  Poll rate : {POLL_INTERVAL}s")
    print("  1. Load the Caption Stream Chrome extension")
    print("  2. Open https://chatgpt.com and focus the input box")
    print("  3. Captions appear in the input as the client speaks")
    print("=" * 56)
    print()

    async with websockets.serve(ws_handler, WS_HOST, WS_PORT):
        await poll_captions()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nBye.")
