import { el, icon, safeHttpUrl } from './dom.js';

function makeButtonLink(label, href, variant, iconName) {
  const link = el('a', 'button button--' + variant + ' magnetic');
  link.href = href;
  if (href.startsWith('http')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  link.append(el('span', '', label));
  if (iconName) link.append(icon(iconName));
  return link;
}

function makeHero(profile) {
  const section = el('section', 'hero-section');
  section.id = 'top';
  const wrap = el('div', 'wrap hero-grid');
  const copy = el('div', 'hero-copy');
  const intro = el('div', 'hero-copy__intro');
  intro.append(el('p', 'hero-kicker', profile.heroKicker));
  const title = el('h1', 'hero-title');
  const firstName = profile.name.split(' ')[0] || profile.name;
  const lastName = profile.name.slice(firstName.length).trim();
  title.append(el('span', 'hero-title__line', firstName.toUpperCase()));
  if (lastName) title.append(el('span', 'hero-title__line', lastName.toUpperCase()));
  intro.append(title);
  intro.append(el('p', 'hero-role', profile.role));
  copy.append(intro);
  copy.append(el('p', 'hero-description', profile.heroIntro));

  const chips = el('div', 'hero-skills');
  for (const [index, skill] of profile.heroSkills.entries()) {
    const chip = el('span', 'skill-chip', skill);
    chip.tabIndex = 0;
    chip.style.animationDelay = 220 + index * 75 + 'ms';
    chips.append(chip);
  }
  copy.append(chips);

  const actions = el('div', 'hero-actions');
  actions.append(makeButtonLink('View My Work', '#work', 'primary', 'arrow'));
  const ask = el('button', 'button button--secondary magnetic', 'Chat With My AI');
  ask.type = 'button';
  ask.dataset.openChat = 'about';
  actions.append(ask);
  copy.append(actions);

  const portrait = el('figure', 'hero-portrait');
  portrait.dataset.tilt = 'true';
  const frame = el('div', 'portrait-frame');
  const image = el('img');
  image.src = profile.avatar.src;
  image.alt = profile.avatar.alt;
  image.fetchPriority = 'high';
  frame.append(image, el('span', 'portrait-glare'));
  portrait.append(frame);

  const stamp = el('div', 'portrait-stamp');
  const stampSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  stampSvg.setAttribute('viewBox', '0 0 120 120');
  stampSvg.setAttribute('aria-hidden', 'true');
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.id = 'stamp-circle';
  path.setAttribute('d', 'M60 60m-42 0a42 42 0 1 1 84 0a42 42 0 1 1-84 0');
  defs.append(path);
  const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  const textPath = document.createElementNS('http://www.w3.org/2000/svg', 'textPath');
  textPath.setAttribute('href', '#stamp-circle');
  textPath.textContent = 'SYSTEMS THINKING • MAKES IDEAS REAL • ';
  text.append(textPath);
  stampSvg.append(defs, text);
  stamp.append(stampSvg, el('span', 'portrait-stamp__center', '✦'));
  portrait.append(stamp);
  wrap.append(copy, portrait);
  section.append(wrap);
  return section;
}

function makeMetrics(profile) {
  const section = el('section', 'metrics-section');
  section.setAttribute('aria-label', 'Experience highlights');
  const grid = el('div', 'wrap metrics-grid');
  for (const metric of profile.metrics) {
    const item = el('div', 'metric');
    const symbol = el('span', 'metric__icon');
    symbol.append(icon(metric.icon));
    const label = el('div');
    label.append(el('strong', 'metric__value', metric.value));
    label.append(el('span', 'metric__label', metric.label));
    item.append(symbol, label);
    grid.append(item);
  }
  section.append(grid);
  return section;
}

function makeProjectCard(project) {
  const article = el('article', 'project-card reveal');
  const top = el('div', 'project-card__top');
  const monogram = el('span', 'project-card__monogram', project.name.slice(0, 2).toUpperCase());
  monogram.setAttribute('aria-hidden', 'true');
  const inspect = el('button', 'project-card__inspect magnetic');
  inspect.type = 'button';
  inspect.dataset.projectId = project.id;
  inspect.setAttribute('aria-label', 'Inspect ' + project.name + ' details');
  inspect.append(icon('external'));
  top.append(monogram, inspect);
  article.append(top);
  article.append(el('h3', 'project-card__title', project.name));
  article.append(el('p', 'project-card__category', project.category));
  article.append(el('p', 'project-card__description', project.description));
  const tags = el('div', 'project-card__skills');
  for (const skill of project.cardSkills) tags.append(el('span', 'project-tag', skill));
  article.append(tags);
  return article;
}

function makeProjects(profile) {
  const section = el('section', 'section');
  section.id = 'work';
  const wrap = el('div', 'wrap');
  const heading = el('div', 'section-heading reveal');
  heading.append(el('h2', 'section-title', profile.projectsHeading));
  const explore = el('button', 'text-link magnetic', profile.projectsPrompt);
  explore.type = 'button';
  explore.dataset.openChat = 'projects';
  explore.append(icon('arrow'));
  heading.append(explore);
  const grid = el('div', 'project-grid');
  profile.projects.forEach((project) => grid.append(makeProjectCard(project)));
  wrap.append(heading, grid);
  section.append(wrap);
  return section;
}

function makeSkillsPanel(profile) {
  const panel = el('section', 'skills-panel reveal');
  panel.id = 'expertise';
  panel.append(el('h2', 'section-title', profile.skillsHeading));
  const grid = el('div', 'skill-grid');
  const symbolNames = [
    'server',
    'code',
    'code',
    'hub',
    'server',
    'server',
    'bolt',
    'hub',
    'code',
    'hub',
    'server',
    'hub',
  ];
  profile.skills.forEach((skill, index) => {
    const item = el('div', 'skill-item');
    const badge = el('span', 'skill-item__icon');
    badge.append(icon(symbolNames[index % symbolNames.length]));
    item.append(badge, el('span', 'skill-item__label', skill));
    grid.append(item);
  });
  panel.append(grid);
  return panel;
}

function makeAbout(profile) {
  const section = el('section', 'about-panel reveal');
  section.id = 'about';
  const copy = el('div', 'about-panel__copy');
  const title = el('div', 'about-heading');
  title.append(
    el('h2', 'section-title', profile.aboutHeading),
    el('span', 'about-heading__spark', '✦'),
  );
  copy.append(title, el('p', 'about-text', profile.about), el('p', 'signature', profile.name));
  const photoFrame = el('div', 'about-photo');
  const photo = el('img');
  photo.src = profile.avatar.src;
  photo.alt = '';
  photo.loading = 'lazy';
  photoFrame.append(photo);
  section.append(copy, photoFrame);
  return section;
}

function makeExpertise(profile) {
  const section = el('section', 'section expertise-section');
  const grid = el('div', 'wrap expertise-grid');
  grid.append(makeSkillsPanel(profile), makeAbout(profile));
  section.append(grid);
  return section;
}

function makeProcess(profile) {
  const section = el('section', 'section process-section');
  section.id = 'process';
  const wrap = el('div', 'wrap');
  wrap.append(el('h2', 'section-title', profile.processHeading));
  const grid = el('div', 'process-grid');
  for (const item of profile.process) {
    const step = el('article', 'process-step reveal');
    const badge = el('span', 'process-step__icon');
    badge.append(icon(item.icon));
    step.append(badge, el('h3', '', item.name), el('p', '', item.description));
    grid.append(step);
  }
  wrap.append(grid);
  section.append(wrap);
  return section;
}

function makeContact(profile) {
  const section = el('section', 'contact-section');
  section.id = 'contact';
  const grid = el('div', 'wrap contact-grid');
  const quote = el('blockquote', 'experience-quote reveal');
  quote.append(document.createTextNode(profile.experienceQuote));
  quote.append(el('cite', '', profile.experienceAttribution));
  const copy = el('div', 'contact-copy reveal');
  const mark = el('span', 'contact-mark');
  mark.append(icon('email'));
  const text = el('div');
  text.append(el('h2', '', profile.contactHeading));
  text.append(el('p', '', profile.availability));
  const button = el('button', 'button magnetic', profile.contactButton);
  button.type = 'button';
  button.dataset.openChat = 'contact';
  button.append(icon('arrow'));
  text.append(button);
  copy.append(mark, text);
  grid.append(quote, copy);
  section.append(grid);
  return section;
}

function renderFooter(profile) {
  const footer = document.getElementById('site-footer');
  footer.replaceChildren();
  const inner = el('div', 'wrap site-footer__inner');
  const brand = el('div', 'footer-brand');
  brand.append(el('span', 'footer-brand__initials', profile.initials));
  brand.append(el('p', 'footer-brand__role', profile.footerRole));
  const contact = el('div', 'footer-contact');
  const email = el('a', '');
  email.href = 'mailto:' + profile.contact.email;
  email.append(icon('email'), document.createTextNode(profile.contact.email));
  const location = el('span', '');
  location.append(icon('pin'), document.createTextNode(profile.contact.location));
  contact.append(email, location);
  const social = el('div', 'footer-social');
  const github = el('a', 'icon-button magnetic');
  github.href = safeHttpUrl(profile.contact.github) || '#';
  github.target = '_blank';
  github.rel = 'noopener noreferrer';
  github.setAttribute('aria-label', 'GitHub profile');
  github.append(icon('github'));
  social.append(github);
  inner.append(brand, contact, social);
  footer.append(inner);
}

export function renderPortfolio(profile) {
  document.getElementById('brand-initials').textContent = profile.initials;
  document.title = profile.name + ' — ' + profile.role;
  document.getElementById('chat-title').textContent = profile.chat.title;
  document.getElementById('chat-subtitle').textContent = profile.chat.subtitle;
  document.getElementById('chat-input').placeholder = profile.chat.inputPlaceholder;
  const content = document.getElementById('page-content');
  content.replaceChildren(
    makeHero(profile),
    makeMetrics(profile),
    makeProjects(profile),
    makeExpertise(profile),
    makeProcess(profile),
    makeContact(profile),
  );
  renderFooter(profile);
}
