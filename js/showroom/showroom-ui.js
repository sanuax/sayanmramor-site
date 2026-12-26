// js/showroom/showroom-ui.js
//
// The DOM around the 3D stage, rendered from ShowroomState.describe():
// zone bar, "where am I" caption, «На улицу», the object card (with
// «Поделиться»), the «Все изделия» panel and the «Связаться» sheet. Sends intents back as reducer actions -- no product
// logic lives in these handlers.
import { slidePill } from './slide-pill.js';

export function createUI(doc, { Data, dispatch }) {
  const $ = id => doc.getElementById(id);
  const el = {
    zones: $('srZones'), back: $('srBack'),
    captionTitle: $('srCaptionTitle'), captionText: $('srCaptionText'), chips: $('srChips'),
    card: $('srCard'), cardProduct: $('srCardProduct'), cardTitle: $('srCardTitle'), cardText: $('srCardText'),
    cardContext: $('srCardContext'), cardCta: $('srCardCta'), cardExamples: $('srCardExamples'), cardClose: $('srCardClose'),
    cardShare: $('srCardShare'), cardShareLabel: $('srCardShareLabel'),
    panel: $('srPanel'), panelBtn: $('srPanelBtn'), panelClose: $('srPanelClose'), panelList: $('srPanelList'),
    contact: $('srContact'), contactBtn: $('srContactBtn'), contactClose: $('srContactClose'),
    hint: $('srHint'), tour: $('srTour'), tourLabel: $('srTourLabel'),
    stones: $('srStones'), stoneName: $('srStoneName'),
  };

  // Zone bar.
  const zoneButtons = Data.ZONES.map(zone => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'sr-zone';
    b.textContent = zone.label;
    b.addEventListener('click', () => dispatch({ type: 'goToZone', zone: zone.id }));
    el.zones.appendChild(b);
    return { b, zone };
  });

  // «Все изделия»: every direction, and where it lives in the house.
  Data.PRODUCTS.forEach(product => {
    const object = Data.primaryObjectFor(product.key);
    const li = doc.createElement('li');
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'sr-panel-item';
    const name = doc.createElement('span');
    name.className = 'sr-panel-name';
    name.textContent = product.label;
    const where = doc.createElement('span');
    where.className = 'sr-panel-where';
    where.textContent = Data.zoneById(object.zone).label;
    const arrow = doc.createElement('span');
    arrow.className = 'sr-panel-arrow';
    arrow.setAttribute('aria-hidden', 'true');   // the site's arrow, drawn by css/showroom.css
    b.append(name, where, arrow);
    b.addEventListener('click', () => dispatch({ type: 'chooseProduct', productKey: product.key }));
    li.appendChild(b);
    el.panelList.appendChild(li);
  });

  el.back.addEventListener('click', () => dispatch({ type: 'goOutside' }));
  el.cardClose.addEventListener('click', () => dispatch({ type: 'closeCard' }));
  // «Примерьте камень»: the house's own stone, then the ones to try. The buttons are made once per
  // piece, so the keyboard stays where it is while a stone is changed.
  let stonesOf = null;
  function renderStones(card) {
    if (stonesOf !== card.objectId) {
      stonesOf = card.objectId;
      el.stones.replaceChildren(...[null, ...card.stones].map(stone => {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'sr-stone' + (stone ? '' : ' sr-stone-own');
        b.dataset.stone = stone ? stone.id : '';
        b.setAttribute('aria-label', stone ? stone.name + ', ' + stone.kind : 'Как в доме');
        if (stone) b.style.backgroundImage = 'url(' + stone.image + ')';
        b.addEventListener('click', () => dispatch({ type: 'tryStone', objectId: card.objectId, stoneId: stone ? stone.id : null }));
        return b;
      }));
    }
    const chosen = card.stone ? card.stone.id : '';
    Array.from(el.stones.children).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.stone === chosen)));
    el.stoneName.textContent = card.stone ? card.stone.name + ', ' + card.stone.kind : 'Как в доме';
  }

  // By the state the button says, not by the panel: a panel still leaving is already closed.
  const isOpen = b => b.getAttribute('aria-expanded') === 'true';
  el.panelBtn.addEventListener('click', () => dispatch({ type: isOpen(el.panelBtn) ? 'closePanel' : 'openPanel' }));
  el.panelClose.addEventListener('click', () => dispatch({ type: 'closePanel' }));
  el.contactBtn.addEventListener('click', () => dispatch({ type: isOpen(el.contactBtn) ? 'closeContact' : 'openContact' }));
  el.contactClose.addEventListener('click', () => dispatch({ type: 'closeContact' }));

  // «Поделиться»: the address bar already names the zone and the open card
  // (ShowroomState.locationFor), so the link is the page's own. A phone
  // offers its share sheet; elsewhere the link is copied, and the button
  // says so for a moment.
  let shareTimer = null;
  function shareDone(text) {
    el.cardShareLabel.textContent = text;
    clearTimeout(shareTimer);
    shareTimer = setTimeout(() => { el.cardShareLabel.textContent = 'Поделиться'; }, 2400);
  }
  // The Clipboard API first; where it is missing or refused, the old way.
  function copyLink(url) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(url).catch(() => copyByCommand(url));
    return copyByCommand(url);
  }
  function copyByCommand(url) {
    const field = doc.createElement('textarea');
    field.value = url;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    doc.body.appendChild(field);
    field.select();
    const ok = doc.execCommand('copy');
    field.remove();
    el.cardShare.focus({ preventScroll: true });
    return ok ? Promise.resolve() : Promise.reject(new Error('copy'));
  }
  el.cardShare.addEventListener('click', () => {
    const url = window.location.href;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.share) {
      navigator.share({ title: el.cardTitle.textContent + ' - Саянмрамор', url }).catch(() => {});
      return;
    }
    copyLink(url).then(() => shareDone('Ссылка скопирована'), () => shareDone('Ссылка - в адресной строке'));
  });

  // A card or a sheet leaves as it came, only quicker (css/showroom.css .is-leaving): it is
  // hidden once its leaving is over -- or at once where nothing would play it.
  function setShown(node, on) {
    if (on) { node.classList.remove('is-leaving'); node.hidden = false; return; }
    if (node.hidden || node.classList.contains('is-leaving')) return;
    if (!window.getComputedStyle || !node.getAnimations) { node.hidden = true; return; }
    node.classList.add('is-leaving');
    if (!node.getAnimations().length) { node.classList.remove('is-leaving'); node.hidden = true; return; }
    const done = () => { if (!node.classList.contains('is-leaving')) return; node.classList.remove('is-leaving'); node.hidden = true; };
    node.addEventListener('animationend', done, { once: true });
    setTimeout(done, 400);   // a page not being drawn sends no animationend
  }

  let lastCardId = null;
  let lastZoneId = null;
  let lastPanelOpen = false;
  let lastContactOpen = false;

  // What opened the card, so that closing it (✕ or Escape) puts the keyboard
  // back there instead of on <body>. Kept as a way to find that control
  // again, not the node: chips are re-rendered on every change, and the
  // «Все изделия» panel closes when a product is chosen from it.
  let cardOpener = null;
  const escape = s => (window.CSS && CSS.escape ? CSS.escape(s) : s);
  const markerFor = id => doc.querySelector('.sr-marker[data-object-id="' + escape(id) + '"]');
  function openerOf(active) {
    if (!active || active === doc.body || el.card.contains(active)) return null;
    if (active.classList.contains('sr-marker')) { const id = active.dataset.objectId; return () => markerFor(id); }
    if (active.classList.contains('sr-chip')) {
      const key = active.dataset.productKey;
      return () => el.chips.querySelector('.sr-chip[data-product-key="' + escape(key) + '"]');
    }
    if (el.panel.contains(active)) return () => el.panelBtn;
    return () => active;
  }
  function focusable(target) {
    return target && target.isConnected && !target.closest('[hidden]') && !target.classList.contains('is-offscreen');
  }
  function restoreFocus(closedObjectId) {
    // No known opener (entry from the configurator, or a browser that does
    // not focus clicked buttons): the closed object's own marker.
    const candidates = [cardOpener && cardOpener(), markerFor(closedObjectId)];
    const target = candidates.find(focusable);
    if (target) target.focus({ preventScroll: true });
  }

  function render(view) {
    // Where the keyboard is, read before anything below re-renders the chips
    // or hides the card.
    const active = doc.activeElement;
    const wasZone = zoneButtons.find(({ b }) => b.getAttribute('aria-current') === 'true');
    zoneButtons.forEach(({ b, zone }) => b.setAttribute('aria-current', zone.id === view.zone.id ? 'true' : 'false'));
    const nowZone = zoneButtons.find(({ b }) => b.getAttribute('aria-current') === 'true');
    if (wasZone && nowZone && wasZone !== nowZone) slidePill(wasZone.b, nowZone.b);
    el.back.hidden = !view.backVisible;
    doc.body.classList.toggle('is-interior', view.backVisible);

    el.captionTitle.textContent = view.zone.title;
    el.captionText.textContent = view.zone.caption;
    el.chips.replaceChildren(...view.productsHere.map(product => {
      const chip = doc.createElement('button');
      chip.type = 'button';
      chip.className = 'sr-chip';
      chip.dataset.productKey = product.key;
      chip.textContent = product.label;
      const here = view.markers.find(m => Data.objectById(m.id).productKey === product.key);
      chip.addEventListener('click', () => dispatch({ type: 'selectObject', id: here.id }));
      return chip;
    }));

    const card = view.card;
    // Only when the card closed in place (✕, Escape); moving to another zone
    // replaces its markers, and the client is already somewhere else.
    const focusWasInCard = !card && lastCardId !== null && view.zone.id === lastZoneId &&
      (!active || active === doc.body || el.card.contains(active));
    if (card && card.objectId !== lastCardId) cardOpener = openerOf(active);
    setShown(el.card, !!card);
    if (card) {
      el.cardProduct.textContent = card.productLabel;
      el.cardTitle.textContent = card.title;
      el.cardText.textContent = card.description;
      el.cardContext.textContent = card.context;
      renderStones(card);
      el.cardCta.textContent = card.ctaLabel;
      el.cardCta.href = card.ctaHref;
      el.cardExamples.href = card.categoryHref;
      if (card.objectId !== lastCardId) {
        el.cardCta.focus({ preventScroll: true });
        clearTimeout(shareTimer);
        el.cardShareLabel.textContent = 'Поделиться';
      }
    }
    if (focusWasInCard) restoreFocus(lastCardId);
    if (!card) cardOpener = null;
    lastCardId = card ? card.objectId : null;
    lastZoneId = view.zone.id;

    setShown(el.panel, view.panelOpen);
    setShown(el.contact, view.contactOpen);
    doc.body.classList.toggle('has-sheet', !!card || view.panelOpen || view.contactOpen);
    el.panelBtn.setAttribute('aria-expanded', view.panelOpen ? 'true' : 'false');
    if (view.panelOpen && !lastPanelOpen) el.panelList.querySelector('button').focus({ preventScroll: true });
    if (!view.panelOpen && lastPanelOpen && !card && !view.contactOpen) el.panelBtn.focus({ preventScroll: true });
    lastPanelOpen = view.panelOpen;

    el.contactBtn.setAttribute('aria-expanded', view.contactOpen ? 'true' : 'false');
    if (view.contactOpen && !lastContactOpen) el.contact.querySelector('.sr-contact-item').focus({ preventScroll: true });
    if (!view.contactOpen && lastContactOpen && !card && !view.panelOpen) el.contactBtn.focus({ preventScroll: true });
    lastContactOpen = view.contactOpen;
  }

  // First-visit hint; fades after the first real interaction.
  let hintTimer = null;
  // A finger has no wheel (2026-12-26, the owner's design audit).
  if (window.matchMedia('(pointer: coarse)').matches) el.hint.textContent = 'Ведите пальцем, чтобы осмотреться · двумя пальцами - ближе';
  function showHint() {
    el.hint.hidden = false;
    hintTimer = setTimeout(hideHint, 6000);
  }
  function hideHint() {
    if (el.hint.hidden || el.hint.classList.contains('is-fading')) return;
    clearTimeout(hintTimer);
    el.hint.classList.add('is-fading');
    setTimeout(() => { el.hint.hidden = true; }, 700);
  }

  // The tour: the button says what a press does, the zone in view fills up while it is shown.
  function setTour(on, stopMs) {
    doc.body.classList.toggle('is-touring', on);
    if (stopMs) el.zones.style.setProperty('--sr-stop', stopMs + 'ms');
    el.tourLabel.textContent = on ? 'Остановить' : 'Экскурсия по дому';
  }

  return { render, showHint, hideHint, setTour };
}
