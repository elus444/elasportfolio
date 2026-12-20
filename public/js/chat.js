import { appendMarkdown, el, icon, safeHttpUrl } from './dom.js';

const STORAGE_KEY = 'elham-portfolio-chat-v1';
const SESSION_KEY = 'elham-portfolio-session-v1';
const MAX_CHARS = 2000;
const MAX_STORED_MESSAGES = 24;
const MAX_SENT_MESSAGES = 12;
let profile;
let messages = [];
let sessionId = '';
let isStreaming = false;
let activeController = null;
let lastFailedPrompt = '';
let rateRemaining = 0;
let rateTimer = null;
let chatOpener = null;

const node = (id) => document.getElementById(id);

function newSessionId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return 'session-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function readStorage() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item) =>
          item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string',
      )
      .slice(-MAX_STORED_MESSAGES)
      .map((item) => ({
        role: item.role,
        content: item.content.slice(0, MAX_CHARS),
        cards: Array.isArray(item.cards) ? item.cards : [],
      }));
  } catch {
    return [];
  }
}

function persistChat() {
  messages = messages.slice(-MAX_STORED_MESSAGES);
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
  } catch {
    // Private browsing can disable sessionStorage; the active conversation still works.
  }
}

function startSession() {
  try {
    sessionId = sessionStorage.getItem(SESSION_KEY) || newSessionId();
    sessionStorage.setItem(SESSION_KEY, sessionId);
  } catch {
    sessionId = newSessionId();
  }
}

function safeLink(label, href, className, iconName) {
  const url = safeHttpUrl(href);
  if (!url) return null;
  const link = el('a', className, label);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  if (iconName) link.append(icon(iconName));
  return link;
}

function projectCard(data) {
  if (!data || typeof data !== 'object') return null;
  const card = el('article', 'chat-project-card');
  card.append(el('h3', '', data.name || 'Project'));
  card.append(el('p', 'chat-project-card__category', data.category || data.detailCategory || ''));
  if (data.description || data.detailDescription) {
    card.append(el('p', '', data.description || data.detailDescription));
  }
  const skills = Array.isArray(data.skills)
    ? data.skills
    : Array.isArray(data.stack)
      ? data.stack
      : [];
  if (skills.length) {
    const tags = el('div', 'chat-project-card__tags');
    skills.forEach((skill) => tags.append(el('span', 'project-tag', skill)));
    card.append(tags);
  }
  const links = el('div', 'chat-card-links');
  const repo = safeLink('View Repository', data.repository, 'chat-card-link', 'external');
  if (repo) links.append(repo);
  const demo = safeLink('Live Project', data.demo, 'chat-card-link', 'external');
  if (demo) links.append(demo);
  if (links.childNodes.length) card.append(links);
  return card;
}

async function copyToClipboard(value, label, button) {
  if (!value) return;
  try {
    await navigator.clipboard.writeText(value);
    const oldText = button.dataset.copyLabel || button.textContent;
    button.dataset.copyLabel = oldText;
    button.replaceChildren(icon('check'), document.createTextNode('Copied'));
    button.setAttribute('aria-label', label + ' copied');
    window.setTimeout(() => {
      button.replaceChildren(icon('copy'), document.createTextNode(oldText));
      button.setAttribute('aria-label', 'Copy ' + label);
    }, 1600);
  } catch {
    setStatus('Copy was unavailable in this browser. Select the contact text to copy it.', 'error');
  }
}

function contactCard(data) {
  if (!data || typeof data !== 'object') return null;
  const card = el('section', 'chat-contact-card');
  card.append(el('h3', '', data.name || profile.name));
  if (data.location) card.append(el('p', '', data.location));
  if (data.availability) card.append(el('p', '', 'Open to remote work ' + data.availability + '.'));
  const actions = el('div', 'chat-contact-actions');
  if (data.email) {
    const email = el('a', 'chat-card-link', data.email);
    email.href = 'mailto:' + data.email;
    email.append(icon('email'));
    actions.append(email);
    const copyEmail = el('button', 'chat-copy-button');
    copyEmail.type = 'button';
    copyEmail.setAttribute('aria-label', 'Copy email');
    copyEmail.append(icon('copy'), document.createTextNode('Copy email'));
    copyEmail.addEventListener('click', () => copyToClipboard(data.email, 'email', copyEmail));
    actions.append(copyEmail);
  }
  if (data.phone) {
    const phone = el('a', 'chat-card-link', data.phone);
    phone.href = 'tel:' + data.phone.replace(/[^\d+]/g, '');
    actions.append(phone);
    const copyPhone = el('button', 'chat-copy-button');
    copyPhone.type = 'button';
    copyPhone.setAttribute('aria-label', 'Copy phone');
    copyPhone.append(icon('copy'), document.createTextNode('Copy phone'));
    copyPhone.addEventListener('click', () =>
      copyToClipboard(data.phone, 'phone number', copyPhone),
    );
    actions.append(copyPhone);
  }
  const github = safeLink('GitHub', data.github, 'chat-card-link', 'github');
  if (github) actions.append(github);
  if (actions.childNodes.length) card.append(actions);
  return card;
}

function renderCards(parent, cards = []) {
  if (!cards.length) return;
  const list = el('div', 'chat-message__cards');
  for (const item of cards) {
    if (item.type === 'contact') {
      const card = contactCard(item.contact);
      if (card) list.append(card);
    } else if (item.type === 'project') {
      const card = projectCard(item.project);
      if (card) list.append(card);
    } else if (item.type === 'projects' && Array.isArray(item.projects)) {
      item.projects.forEach((project) => {
        const card = projectCard(project);
        if (card) list.append(card);
      });
    }
  }
  if (list.childNodes.length) parent.append(list);
}

function renderMessageBubble(bubble, message) {
  bubble.replaceChildren();
  const text = el('div', 'chat-message__text');
  if (message.role === 'assistant') appendMarkdown(text, message.content);
  else text.append(el('p', '', message.content));
  bubble.append(text);
  renderCards(bubble, message.cards);
  if (message.streaming && !message.content && !(message.cards || []).length) {
    const typing = el('span', 'typing-indicator');
    typing.setAttribute('aria-label', 'Elham’s assistant is thinking');
    typing.append(el('span'), el('span'), el('span'));
    bubble.append(typing);
  }
}

function messageNode(message) {
  const wrapper = el('article', 'chat-message chat-message--' + message.role);
  const bubble = el('div', 'chat-message__bubble');
  renderMessageBubble(bubble, message);
  wrapper.append(bubble);
  return wrapper;
}

function renderConversation() {
  const list = node('chat-messages');
  const greeting = { role: 'assistant', content: profile.chat.greeting, cards: [] };
  list.replaceChildren(messageNode(greeting));
  for (const message of messages) list.append(messageNode(message));
  list.scrollTop = list.scrollHeight;
}

function updateLastMessage(message, { cardsChanged = false } = {}) {
  const list = node('chat-messages');
  const bubble = list.lastElementChild?.querySelector('.chat-message__bubble');
  if (!bubble) {
    renderConversation();
    return;
  }
  const text = bubble.querySelector('.chat-message__text');
  text.replaceChildren();
  if (message.role === 'assistant') appendMarkdown(text, message.content);
  else text.append(el('p', '', message.content));
  if (cardsChanged) {
    bubble.querySelector('.chat-message__cards')?.remove();
    renderCards(bubble, message.cards);
  }
  const typing = bubble.querySelector('.typing-indicator');
  if (message.streaming && !message.content && !(message.cards || []).length) {
    if (!typing) {
      const indicator = el('span', 'typing-indicator');
      indicator.setAttribute('aria-label', 'Elham’s assistant is thinking');
      indicator.append(el('span'), el('span'), el('span'));
      bubble.append(indicator);
    }
  } else {
    typing?.remove();
  }
  list.scrollTop = list.scrollHeight;
}

function setStatus(message = '', kind = '') {
  const status = node('chat-status');
  status.dataset.kind = kind;
  status.replaceChildren();
  if (message) status.append(document.createTextNode(message));
}

function removeEmptyAssistant() {
  const last = messages.at(-1);
  if (last?.role === 'assistant' && !last.content && !last.cards?.length) messages.pop();
  persistChat();
  renderConversation();
}
function addRetryButton(message, kind = 'error') {
  const status = node('chat-status');
  status.dataset.kind = kind;
  status.replaceChildren(document.createTextNode(message));
  if (lastFailedPrompt) {
    const retry = el('button', 'chat-status__retry', 'Retry');
    retry.type = 'button';
    retry.addEventListener('click', () => sendQuestion(lastFailedPrompt, false));
    status.append(retry);
  }
}

function setBusy(value) {
  isStreaming = value;
  node('chat-messages').setAttribute('aria-busy', String(value));
  node('chat-input').disabled = value;
  node('chat-send').hidden = value;
  node('chat-stop').hidden = !value;
  node('chat-suggestions').setAttribute('aria-disabled', String(value));
  node('chat-suggestions')
    .querySelectorAll('button')
    .forEach((button) => {
      button.disabled = value;
    });
}

function setRateLimit(seconds) {
  rateRemaining = Math.max(1, Math.floor(seconds));
  if (rateTimer) window.clearInterval(rateTimer);
  const tick = () => {
    if (rateRemaining <= 0) {
      window.clearInterval(rateTimer);
      rateTimer = null;
      addRetryButton('The rate limit has cleared.', '');
      return;
    }
    const minutes = Math.floor(rateRemaining / 60);
    const secondsLeft = String(rateRemaining % 60).padStart(2, '0');
    setStatus('Too many requests. Try again in ' + minutes + ':' + secondsLeft + '.', 'rate');
    rateRemaining -= 1;
  };
  tick();
  rateTimer = window.setInterval(tick, 1000);
}

function handleStreamEvent(eventName, payload, assistant) {
  if (eventName === 'status') {
    setStatus('');
    return;
  }
  if (eventName === 'token') {
    assistant.content += String(payload.text || '');
    updateLastMessage(assistant);
    persistChat();
    return;
  }
  if (eventName === 'replace') {
    assistant.content = String(payload.text || '');
    assistant.cards = [];
    updateLastMessage(assistant, { cardsChanged: true });
    persistChat();
    return;
  }
  if (eventName === 'card') {
    assistant.cards.push(payload);
    updateLastMessage(assistant, { cardsChanged: true });
    persistChat();
    return;
  }
  if (eventName === 'error') {
    assistant.streaming = false;
    setBusy(false);
    removeEmptyAssistant();
    if (payload.error === 'timeout')
      addRetryButton(payload.message || 'The answer took too long. Please try again.');
    else addRetryButton(payload.message || 'The assistant could not respond. Please try again.');
    return;
  }
  if (eventName === 'done') {
    assistant.streaming = false;
    setBusy(false);
    setStatus('');
    lastFailedPrompt = '';
    persistChat();
    updateLastMessage(assistant);
  }
}

function parseSseBlock(block) {
  let event = 'message';
  const data = [];
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith('event:')) event = line.slice(6).trim();
    if (line.startsWith('data:')) data.push(line.slice(5).trim());
  }
  if (!data.length) return null;
  try {
    return { event, data: JSON.parse(data.join('\n')) };
  } catch {
    return null;
  }
}

async function consumeSse(response, assistant) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('missing_stream');
  const decoder = new TextDecoder();
  let buffer = '';
  let completed = false;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      let boundary = buffer.search(/\r?\n\r?\n/);
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0];
        buffer = buffer.slice(boundary + separator.length);
        const message = parseSseBlock(block);
        if (message) {
          handleStreamEvent(message.event, message.data, assistant);
          if (message.event === 'done') completed = true;
          if (message.event === 'error') {
            await reader.cancel();
            return completed;
          }
        }
        boundary = buffer.search(/\r?\n\r?\n/);
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
  return completed;
}

async function sendQuestion(question, appendUser = true) {
  const input = node('chat-input');
  const prompt = String(question || '').trim();
  if (!prompt || isStreaming || rateRemaining > 0) return;
  if (prompt.length > MAX_CHARS) {
    setStatus('Keep your message under 2,000 characters.', 'error');
    return;
  }
  if (!navigator.onLine) {
    setStatus('You appear to be offline. Check your connection and try again.', 'error');
    return;
  }

  setStatus('');
  if (appendUser) messages.push({ role: 'user', content: prompt, cards: [] });
  lastFailedPrompt = prompt;
  const assistant = { role: 'assistant', content: '', cards: [], streaming: true };
  messages.push(assistant);
  persistChat();
  renderConversation();
  setBusy(true);
  input.value = '';
  node('chat-char-count').textContent = '0 / ' + MAX_CHARS;
  resizeInput();
  input.focus();

  activeController = new AbortController();
  let timedOut = false;
  const timeout = window.setTimeout(() => {
    timedOut = true;
    activeController?.abort();
  }, 32000);

  try {
    const requestMessages = messages
      .filter((message) => message !== assistant)
      .slice(-MAX_SENT_MESSAGES)
      .map(({ role, content }) => ({ role, content }));
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify({ messages: requestMessages, sessionId }),
      signal: activeController.signal,
    });

    if (response.status === 429) {
      const data = await response.json().catch(() => ({}));
      assistant.streaming = false;
      removeEmptyAssistant();
      setRateLimit(Number(data.retryAfterSeconds) || 60);
      return;
    }
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      assistant.streaming = false;
      removeEmptyAssistant();
      if (response.status >= 500)
        addRetryButton('The assistant is having trouble right now. Please try again.');
      else addRetryButton(data.message || 'Please check your message and try again.');
      return;
    }

    const completed = await consumeSse(response, assistant);
    if (!completed && isStreaming) {
      assistant.streaming = false;
      setBusy(false);
      removeEmptyAssistant();
      addRetryButton('The connection ended before the answer finished. Please try again.');
    }
  } catch (error) {
    assistant.streaming = false;
    setBusy(false);
    if (error?.name === 'AbortError') {
      if (userStopped) {
        userStopped = false;
        setStatus('Generation stopped.', '');
        persistChat();
        renderConversation();
      } else if (timedOut) {
        removeEmptyAssistant();
        addRetryButton('The answer took too long. Please try again.');
      }
    } else {
      removeEmptyAssistant();
      if (!navigator.onLine)
        addRetryButton('You appear to be offline. Check your connection and try again.');
      else addRetryButton('The assistant could not connect. Please try again.');
    }
  } finally {
    window.clearTimeout(timeout);
    activeController = null;
    userStopped = false;
    if (isStreaming) setBusy(false);
  }
}

let userStopped = false;

function resizeInput() {
  const input = node('chat-input');
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 116) + 'px';
}

function openChat(opener) {
  const drawer = node('ai-drawer');
  if (!drawer.hidden) {
    node('chat-input').focus();
    return;
  }
  chatOpener = opener || document.activeElement;
  drawer.hidden = false;
  drawer.classList.remove('is-closing');
  drawer.setAttribute('aria-hidden', 'false');
  node('chat-launcher').classList.add('is-hidden');
  node('chat-launcher').setAttribute('aria-expanded', 'true');
  renderConversation();
  window.requestAnimationFrame(() => node('chat-input').focus());
}

function closeChat() {
  const drawer = node('ai-drawer');
  if (drawer.hidden) return;
  drawer.classList.add('is-closing');
  drawer.setAttribute('aria-hidden', 'true');
  node('chat-launcher').classList.remove('is-hidden');
  node('chat-launcher').setAttribute('aria-expanded', 'false');
  window.setTimeout(() => {
    drawer.hidden = true;
    drawer.classList.remove('is-closing', 'is-expanded');
    node('chat-expand').setAttribute('aria-pressed', 'false');
    node('chat-expand').setAttribute('aria-label', 'Expand chat');
  }, 210);
  if (chatOpener && typeof chatOpener.focus === 'function') chatOpener.focus();
}

function clearConversation() {
  if (activeController) {
    userStopped = false;
    activeController.abort();
  }
  setBusy(false);
  messages = [];
  lastFailedPrompt = '';
  setStatus('');
  if (rateTimer) window.clearInterval(rateTimer);
  rateTimer = null;
  rateRemaining = 0;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // The panel still resets when storage is not available.
  }
  renderConversation();
  node('chat-input').focus();
}
export function initChat(profileData) {
  profile = profileData;
  startSession();
  messages = readStorage();
  renderConversation();

  const suggestions = node('chat-suggestions');
  for (const prompt of profile.chat.starterPrompts) {
    const button = el('button', 'suggestion-chip', prompt);
    button.type = 'button';
    button.addEventListener('click', () => sendQuestion(prompt));
    suggestions.append(button);
  }

  node('chat-launcher').addEventListener('click', (event) => openChat(event.currentTarget));
  node('header-chat').addEventListener('click', (event) => openChat(event.currentTarget));
  node('chat-close').addEventListener('click', closeChat);
  node('chat-clear').addEventListener('click', clearConversation);
  node('chat-expand').addEventListener('click', (event) => {
    const expanded = node('ai-drawer').classList.toggle('is-expanded');
    event.currentTarget.setAttribute('aria-pressed', String(expanded));
    event.currentTarget.setAttribute('aria-label', expanded ? 'Restore chat size' : 'Expand chat');
    event.currentTarget.title = expanded ? 'Restore chat size' : 'Expand chat';
  });

  document.querySelectorAll('[data-open-chat]').forEach((button) => {
    button.addEventListener('click', (event) => {
      const intent = event.currentTarget.dataset.openChat;
      const promptByIntent = {
        about: profile.chat.starterPrompts[0],
        projects: profile.chat.starterPrompts[1],
        contact: profile.chat.starterPrompts[2],
      };
      openChat(event.currentTarget);
      const prompt = promptByIntent[intent];
      if (prompt) window.setTimeout(() => sendQuestion(prompt), 180);
    });
  });

  node('chat-form').addEventListener('submit', (event) => {
    event.preventDefault();
    sendQuestion(node('chat-input').value);
  });
  node('chat-input').addEventListener('input', () => {
    const count = node('chat-input').value.length;
    node('chat-char-count').textContent = count + ' / ' + MAX_CHARS;
    resizeInput();
    node('chat-send').disabled = count === 0 || count > MAX_CHARS;
  });
  node('chat-input').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendQuestion(node('chat-input').value);
    }
  });
  node('chat-stop').addEventListener('click', () => {
    if (!activeController) return;
    userStopped = true;
    activeController.abort();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !node('ai-drawer').hidden) closeChat();
  });
  window.addEventListener('offline', () => {
    if (!node('ai-drawer').hidden)
      setStatus('You appear to be offline. Check your connection before sending.', 'error');
  });
  window.addEventListener('online', () => {
    if (!node('ai-drawer').hidden && !isStreaming) setStatus('');
  });
}

export function closeChatPanel() {
  closeChat();
}

export function isChatOpen() {
  return !node('ai-drawer').hidden;
}
