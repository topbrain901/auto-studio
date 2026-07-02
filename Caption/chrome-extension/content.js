let streamConnected = false;
let streamEnabled = true;
let streamedWordCount = 0;

function findChatInput() {
  return (
    document.querySelector('#prompt-textarea') ||
    document.querySelector('div#prompt-textarea[contenteditable="true"]') ||
    document.querySelector('div.ProseMirror[contenteditable="true"]') ||
    document.querySelector('textarea[placeholder*="Message"]') ||
    document.querySelector('textarea')
  );
}

function getText(el) {
  if (!el) return '';
  return el.tagName === 'TEXTAREA' ? el.value : (el.innerText || el.textContent || '');
}

function setCaretToEnd(el) {
  el.focus();
  if (el.tagName === 'TEXTAREA') {
    const len = el.value.length;
    el.setSelectionRange(len, len);
    return;
  }
  const sel = window.getSelection();
  if (!sel) return;
  sel.selectAllChildren(el);
  sel.collapseToEnd();
}

function insertText(text) {
  const el = findChatInput();
  if (!el || !text) return false;

  setCaretToEnd(el);
  el.focus();

  const ok = document.execCommand('insertText', false, text);
  if (!ok) {
    if (el.tagName === 'TEXTAREA') {
      el.value += text;
    } else {
      el.textContent = getText(el) + text;
    }
  }

  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  streamedWordCount += text.trim().split(/\s+/).filter(Boolean).length;
  return true;
}

function deleteLastWords(count) {
  const el = findChatInput();
  if (!el || count <= 0) return;

  setCaretToEnd(el);
  const text = getText(el);
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length < count) return;

  const keep = words.slice(0, -count).join(' ');
  const suffix = keep ? keep + ' ' : '';

  if (el.tagName === 'TEXTAREA') {
    el.value = suffix;
  } else {
    el.textContent = suffix;
  }

  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  streamedWordCount = Math.max(0, streamedWordCount - count);
  setCaretToEnd(el);
}

function handleUpdate(msg) {
  if (!streamEnabled) return;

  if (msg.type === 'append' && msg.text) {
    insertText(msg.text);
    return;
  }

  if (msg.type === 'replace_tail' && msg.text) {
    deleteLastWords(msg.remove_words || 0);
    insertText(msg.text.startsWith(' ') ? msg.text : ' ' + msg.text);
  }
}

function showBadge(connected) {
  let badge = document.getElementById('caption-stream-badge');
  if (!badge) {
    badge = document.createElement('div');
    badge.id = 'caption-stream-badge';
    badge.style.cssText = [
      'position:fixed', 'bottom:16px', 'right:16px', 'z-index:99999',
      'padding:6px 10px', 'border-radius:8px', 'font:12px/1.4 Segoe UI,sans-serif',
      'color:#fff', 'pointer-events:none', 'opacity:0.85'
    ].join(';');
    document.body.appendChild(badge);
  }
  if (!streamEnabled) {
    badge.style.background = '#666';
    badge.textContent = 'Captions: off';
  } else if (connected) {
    badge.style.background = '#0a7';
    badge.textContent = 'Captions: live';
  } else {
    badge.style.background = '#c30';
    badge.textContent = 'Captions: waiting for stream…';
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === 'streamStatus') {
    streamConnected = !!msg.connected;
    showBadge(streamConnected);
  }
  if (msg.action === 'captionUpdate') {
    handleUpdate(msg);
  }
  if (msg.action === 'setContentEnabled') {
    streamEnabled = !!msg.enabled;
    showBadge(streamConnected);
  }
});

showBadge(false);
