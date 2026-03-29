/* ── state ── */
let username = '';
let typingTimer = null;
let isTyping = false;
let typingUsers = new Set();
let typingClearTimers = {}; // per-user timers to auto-clear typing indicator
let toastTimer = null;
let windowFocused = true;

/* ── DOM refs ── */
const nameOverlay = document.getElementById('name-overlay');
const nameInput   = document.getElementById('name-input');
const nameBtn     = document.getElementById('name-btn');
const app         = document.getElementById('app');
const messagesEl  = document.getElementById('messages');
const msgInput    = document.getElementById('msg-input');
const sendBtn     = document.getElementById('send-btn');
const typingBar   = document.getElementById('typing-bar');
const toast       = document.getElementById('toast');

/* ── socket connection ── */
const socket = io({ transports: ['websocket', 'polling'] });

/* ── helpers ── */
function scrollToBottom(force) {
  const el = messagesEl;
  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  if (force || nearBottom) {
    el.scrollTop = el.scrollHeight;
  }
}

function showToast(msg) {
  // Don't show toast if window is focused
  if (windowFocused) return;
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3500);
}

function renderMessage(msg) {
  // Avoid duplicate renders
  if (document.getElementById('msg-' + msg.id)) return;

  const wrap = document.createElement('div');
  wrap.className = 'msg';
  wrap.id = 'msg-' + msg.id;

  const meta = document.createElement('div');
  meta.className = 'msg-meta';

  const uname = document.createElement('span');
  uname.className = 'msg-username';
  uname.textContent = msg.username;

  const time = document.createElement('span');
  time.className = 'msg-time';
  time.textContent = msg.time;

  meta.appendChild(uname);
  meta.appendChild(time);

  const text = document.createElement('div');
  text.className = 'msg-text';
  // Use textContent to prevent XSS
  text.textContent = msg.text;

  const delBtn = document.createElement('button');
  delBtn.className = 'delete-btn';
  delBtn.textContent = 'delete';
  delBtn.addEventListener('click', () => {
    socket.emit('delete_message', { id: msg.id });
  });

  wrap.appendChild(meta);
  wrap.appendChild(text);
  wrap.appendChild(delBtn);

  messagesEl.appendChild(wrap);
}

function deleteMessage(id) {
  const el = document.getElementById('msg-' + id);
  if (el) {
    el.style.transition = 'opacity 0.15s, transform 0.15s';
    el.style.opacity = '0';
    el.style.transform = 'translateX(-8px)';
    setTimeout(() => el.remove(), 150);
  }
}

function updateTypingBar() {
  const users = [...typingUsers];
  if (users.length === 0) {
    typingBar.textContent = '';
  } else if (users.length === 1) {
    typingBar.textContent = users[0] + ' is typing...';
  } else if (users.length === 2) {
    typingBar.textContent = users[0] + ' and ' + users[1] + ' are typing...';
  } else {
    typingBar.textContent = 'several people are typing...';
  }
}

/* ── name setup ── */
function joinChat() {
  const val = nameInput.value.trim();
  if (!val) { nameInput.focus(); return; }
  username = val.slice(0, 24);
  nameOverlay.classList.add('hidden');
  app.classList.remove('hidden');
  msgInput.focus();
}

nameBtn.addEventListener('click', joinChat);
nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinChat();
});

/* ── send message ── */
function sendMessage() {
  const text = msgInput.value.trim();
  if (!text || !username) return;
  socket.emit('send_message', { username, text });
  msgInput.value = '';
  // Stop typing
  if (isTyping) {
    isTyping = false;
    socket.emit('stop_typing', { username });
  }
}

sendBtn.addEventListener('click', sendMessage);
msgInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

/* ── typing indicator emission ── */
msgInput.addEventListener('input', () => {
  if (!username) return;

  if (!isTyping) {
    isTyping = true;
    socket.emit('typing', { username });
  }

  // Reset debounce timer
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    if (isTyping) {
      isTyping = false;
      socket.emit('stop_typing', { username });
    }
  }, 2000);
});

/* ── window focus tracking (for notifications) ── */
window.addEventListener('focus', () => { windowFocused = true; });
window.addEventListener('blur',  () => { windowFocused = false; });

/* ── socket events ── */
socket.on('connect', () => {
  const dot = document.getElementById('online-dot');
  if (dot) dot.style.background = 'var(--accent)';
});

socket.on('disconnect', () => {
  const dot = document.getElementById('online-dot');
  if (dot) dot.style.background = '#555';
});

socket.on('load_messages', (msgs) => {
  messagesEl.innerHTML = '';
  msgs.forEach(renderMessage);
  scrollToBottom(true);
});

socket.on('new_message', (msg) => {
  renderMessage(msg);
  scrollToBottom(false);

  // Show notification if window not focused and it's not our own message
  if (msg.username !== username) {
    showToast(msg.username + ': ' + msg.text.slice(0, 80));

    // Browser notification (if permission granted)
    if (Notification.permission === 'granted') {
      new Notification(msg.username, {
        body: msg.text.slice(0, 100),
        silent: true
      });
    }
  }
});

socket.on('message_deleted', (data) => {
  deleteMessage(data.id);
});

socket.on('user_typing', (data) => {
  const u = data.username;
  typingUsers.add(u);
  updateTypingBar();

  // Auto-clear this user's typing state after 3s (fallback)
  clearTimeout(typingClearTimers[u]);
  typingClearTimers[u] = setTimeout(() => {
    typingUsers.delete(u);
    updateTypingBar();
  }, 3000);
});

socket.on('user_stop_typing', (data) => {
  const u = data.username;
  clearTimeout(typingClearTimers[u]);
  typingUsers.delete(u);
  updateTypingBar();
});

/* ── request browser notification permission ── */
if ('Notification' in window && Notification.permission === 'default') {
  // Ask after a short delay so it doesn't pop instantly on load
  setTimeout(() => Notification.requestPermission(), 2000);
}