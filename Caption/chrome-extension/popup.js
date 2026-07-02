const enabledEl = document.getElementById('enabled');
const statusEl = document.getElementById('status');

chrome.storage.local.get(['captionStreamEnabled'], (result) => {
  enabledEl.checked = result.captionStreamEnabled !== false;
  refreshStatus();
});

enabledEl.addEventListener('change', () => {
  const enabled = enabledEl.checked;
  chrome.storage.local.set({ captionStreamEnabled: enabled });
  chrome.runtime.sendMessage({ action: 'setEnabled', enabled });
  chrome.tabs.query({ url: ['https://chatgpt.com/*', 'https://chat.openai.com/*'] }, (tabs) => {
    for (const tab of tabs) {
      chrome.tabs.sendMessage(tab.id, { action: 'setContentEnabled', enabled }).catch(() => {});
    }
  });
  refreshStatus();
});

function refreshStatus() {
  chrome.runtime.sendMessage({ action: 'getStatus' }, (resp) => {
    if (chrome.runtime.lastError || !resp) {
      statusEl.textContent = 'Start run_stream.bat on your PC';
      statusEl.className = 'status bad';
      return;
    }
    if (!resp.enabled) {
      statusEl.textContent = 'Streaming paused';
      statusEl.className = 'status';
      return;
    }
    statusEl.textContent = resp.connected
      ? 'Connected — captions go to ChatGPT input'
      : 'Run run_stream.bat, then reload ChatGPT';
    statusEl.className = 'status ' + (resp.connected ? 'ok' : 'bad');
  });
}

setInterval(refreshStatus, 1500);
