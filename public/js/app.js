import { el, safeHttpUrl } from './dom.js';
import { renderPortfolio } from './profile.js';
import { initChat } from './chat.js';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let projectOpener = null;

function currentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

function applyTheme(theme, { persist = true } = {}) {
  document.documentElement.dataset.theme = theme;
  const toggle = document.getElementById('theme-toggle');
  const isDark = theme === 'dark';
  toggle.setAttribute('aria-pressed', String(isDark));
  toggle.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  document.querySelector('meta[name="theme-color"]').content = isDark ? '#131312' : '#fcf9f5';
  if (persist) {
    try {
      localStorage.setItem('elham-theme', theme);
    } catch {
      // The current document theme still changes if storage is disabled.
    }
  }
}

function themePoint(button) {
  const bounds = button.getBoundingClientRect();
  return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
}

function revealWithViewTransition(theme, point) {
  document.documentElement.style.setProperty('--reveal-x', point.x + 'px');
  document.documentElement.style.setProperty('--reveal-y', point.y + 'px');
  if (!reducedMotion.matches && typeof document.startViewTransition === 'function') {
    document.startViewTransition(() => applyTheme(theme));
    return;
  }
  if (reducedMotion.matches) {
    applyTheme(theme);
    return;
  }

  const reveal = el('span', 'theme-reveal');
  const size = Math.ceil(Math.hypot(window.innerWidth, window.innerHeight) * 2);
  const nextSurface = theme === 'dark' ? '#131312' : '#fcf9f5';
  reveal.style.setProperty('--reveal-x', point.x + 'px');
  reveal.style.setProperty('--reveal-y', point.y + 'px');
  reveal.style.setProperty('--reveal-size', size + 'px');
  reveal.style.backgroundColor = nextSurface;
  document.body.append(reveal);
  void reveal.offsetWidth;
  window.requestAnimationFrame(() => reveal.classList.add('is-open'));
  window.setTimeout(() => {
    applyTheme(theme);
    reveal.remove();
  }, 600);
}

function initTheme() {
  const toggle = document.getElementById('theme-toggle');
  applyTheme(currentTheme(), { persist: false });
  toggle.addEventListener('click', (event) => {
    const nextTheme = currentTheme() === 'dark' ? 'light' : 'dark';
    revealWithViewTransition(nextTheme, themePoint(event.currentTarget));
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (event) => {
    let hasSavedChoice = false;
    try {
      hasSavedChoice = Boolean(localStorage.getItem('elham-theme'));
    } catch {
      hasSavedChoice = false;
    }
    if (!hasSavedChoice) applyTheme(event.matches ? 'dark' : 'light', { persist: false });
  });
}

function observeReveals() {
  const items = [...document.querySelectorAll('.reveal')];
  if (reducedMotion.matches || !('IntersectionObserver' in window)) {
    items.forEach((item) => item.classList.add('is-visible'));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.14 },
  );
  items.forEach((item, index) => {
    item.style.transitionDelay = (index % 5) * 45 + 'ms';
    observer.observe(item);
  });
}

function initMagnetic() {
  if (reducedMotion.matches || !window.matchMedia('(hover: hover) and (pointer: fine)').matches)
    return;
  document.querySelectorAll('.magnetic').forEach((element) => {
    if (element.dataset.magneticReady) return;
    element.dataset.magneticReady = 'true';
    element.addEventListener('pointermove', (event) => {
      const bounds = element.getBoundingClientRect();
      const x = (event.clientX - (bounds.left + bounds.width / 2)) / Math.max(bounds.width, 1);
      const y = (event.clientY - (bounds.top + bounds.height / 2)) / Math.max(bounds.height, 1);
      const strength = element.classList.contains('chat-launcher') ? 5 : 3;
      element.style.translate =
        (x * strength).toFixed(2) + 'px ' + (y * strength).toFixed(2) + 'px';
    });
    element.addEventListener('pointerleave', () => {
      element.style.translate = '';
    });
  });
}

function initTilt() {
  const canTilt =
    window.matchMedia('(hover: hover) and (pointer: fine)').matches && !reducedMotion.matches;
  if (!canTilt) return;
  document.querySelectorAll('[data-tilt]').forEach((figure) => {
    const frame = figure.querySelector('.portrait-frame');
    figure.addEventListener('pointerenter', () => {
      frame.style.willChange = 'transform';
    });
    figure.addEventListener('pointermove', (event) => {
      const rect = figure.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      const rotateY = (x - 0.5) * 8;
      const rotateX = (0.5 - y) * 7;
      frame.style.transform =
        'rotateX(' + rotateX.toFixed(2) + 'deg) rotateY(' + rotateY.toFixed(2) + 'deg)';
      frame.style.setProperty('--glare-x', (x * 100).toFixed(1) + '%');
      frame.style.setProperty('--glare-y', (y * 100).toFixed(1) + '%');
    });
    figure.addEventListener('pointerleave', () => {
      frame.style.transform = '';
      frame.style.willChange = '';
    });
  });
}

function openProject(project) {
  const dialog = document.getElementById('project-dialog');
  projectOpener = document.activeElement;
  document.getElementById('project-dialog-category').textContent = project.detailCategory;
  document.getElementById('project-dialog-title').textContent = project.name;
  document.getElementById('project-dialog-description').textContent = project.detailDescription;
  document.getElementById('project-dialog-stack').textContent = project.stack.join(' • ');
  const link = document.getElementById('project-dialog-link');
  link.href = safeHttpUrl(project.repository) || '#';
  dialog.showModal();
  initMagnetic();
}

function initProjectDialog(profile) {
  const dialog = document.getElementById('project-dialog');
  const close = () => dialog.close();
  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-project-id]');
    if (!trigger) return;
    const project = profile.projects.find((item) => item.id === trigger.dataset.projectId);
    if (project) openProject(project);
  });
  document.getElementById('project-dialog-close').addEventListener('click', close);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener('close', () => {
    if (projectOpener && typeof projectOpener.focus === 'function') projectOpener.focus();
  });
}

async function start() {
  initTheme();
  try {
    const response = await fetch('/api/profile', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Profile request failed.');
    const profile = await response.json();
    renderPortfolio(profile);
    initChat(profile);
    initProjectDialog(profile);
    observeReveals();
    initMagnetic();
    initTilt();
    document.getElementById('main-content').setAttribute('aria-busy', 'false');
  } catch {
    document.getElementById('main-content').setAttribute('aria-busy', 'false');
    document.getElementById('load-error').hidden = false;
  }
}

start();
