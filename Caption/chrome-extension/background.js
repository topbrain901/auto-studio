const WS_URL = 'ws://127.0.0.1:17888';
const RECONNECT_MS = 2000;

let socket = null;
let reconnectTimer = null;
let enabled = true;

chrome.storage.local.get(['captionStreamEnabled'], (result) => {
  enabled = result.captionStreamEnabled !== false;
  if (enabled) connect();
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'setEnabled') {
    enabled = !!msg.enabled;
    chrome.storage.local.set({ captionStreamEnabled: enabled });
    if (enabled) connect();
    else disconnect();
    sendResponse({ ok: true });
    return true;
  }
  if (msg.action === 'getStatus') {
    sendResponse({
      connected: socket?.readyState === WebSocket.OPEN,
      enabled
    });
    return true;
  }
});

function connect() {
  if (!enabled || socket?.readyState === WebSocket.OPEN) return;
  disconnect();

  try {
    socket = new WebSocket(WS_URL);
  } catch (_) {
    scheduleReconnect();
    return;
  }

  socket.onopen = () => {
    console.log('[Caption Stream] connected');
    broadcastToTabs({ action: 'streamStatus', connected: true });
  };

  socket.onmessage = (event) => {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch (_) {
      return;
    }
    broadcastToTabs({ action: 'captionUpdate', ...data });
  };

  socket.onclose = () => {
    broadcastToTabs({ action: 'streamStatus', connected: false });
    scheduleReconnect();
  };

  socket.onerror = () => socket?.close();
}

function disconnect() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }
}

function scheduleReconnect() {
  if (!enabled || reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, RECONNECT_MS);
}

function broadcastToTabs(message) {
  chrome.tabs.query({ url: ['https://chatgpt.com/*', 'https://chat.openai.com/*'] }, (tabs) => {
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, message).catch(() => {});
    }
  });
}
