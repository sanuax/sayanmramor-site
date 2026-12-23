// js/showroom/showroom-app.js
//
// Entry point: decides between the 3D showroom and the static fallback,
// then wires the pure state (ShowroomState) to the scene, camera, markers
// and DOM. Renders only while something moves (camera transition, damping,
// resize) -- an idle showroom costs nothing. The first frame waits until
// the scene is ready (textures painted, shaders compiled); the stone
// photographs follow one zone at a time, the zone in view first.
// The arrival (2026-12-21): the house comes together out of its slabs in the
// dark while the camera swings round it, then the light comes up; a touch
// hurries it. «Экскурсия по дому» walks through every room by itself.
import { createShowroomScene } from './showroom-scene.js';
import { createCameraRig } from './showroom-camera.js';
import { createMarkers } from './showroom-markers.js';
import { createUI } from './showroom-ui.js';
import { slidePill } from './slide-pill.js';

const Data = window.ShowroomData;
const State = window.ShowroomState;
const House = window.HouseModel;
const Photos = window.ShowroomStonePhotos;
const doc = document;

function showFallback(reason) {
  doc.getElementById('srFallback').hidden = false;
  ['srStage', 'srCaption', 'srZones', 'srBack', 'srCard', 'srPanel', 'srContact', 'srHint'].forEach(id => { doc.getElementById(id).hidden = true; });
  doc.getElementById('srPanelBtn').hidden = true;
  doc.getElementById('srContactBtn').hidden = true;   // the fallback lists the phone and Telegram itself
  if (reason === 'error') {
    doc.getElementById('srFallbackText').textContent = 'Не удалось загрузить 3D-дом. Все направления - ниже: выберите изделие и создайте своё.';
  }
}

function start() {
  const canvas = doc.getElementById('srCanvas');
  const stage = doc.getElementById('srStage');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // «Утро» or «Вечер»: the light the visitor chose last time (morning by default).
  const LIGHT_KEY = 'sayan-showroom-light';
  let look = 'morning';
  try { if (localStorage.getItem(LIGHT_KEY) === 'evening') look = 'evening'; } catch (e) { /* no storage */ }

  // A stone photograph arriving re-renders the view (the scene renders on demand).
  const view3d = createShowroomScene(canvas, { House, Photos, zones: Data.ZONES, look, onChange: () => { occlusionDue = true; requestRender(); }, onRedraw: () => requestRender() });
  const lightButtons = Array.from(doc.querySelectorAll('#srLight [data-look]'));
  const showLook = name => lightButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.look === name)));
  showLook(look);
  lightButtons.forEach(b => b.addEventListener('click', () => {
    view3d.setLook(b.dataset.look);
    const was = lightButtons.find(x => x.getAttribute('aria-pressed') === 'true');
    showLook(b.dataset.look);
    if (was && was !== b) slidePill(was, b);
    try { localStorage.setItem(LIGHT_KEY, b.dataset.look); } catch (e) { /* this visit only */ }
  }));
  const rig = createCameraRig(canvas, { reducedMotion });
  let state = State.initialStateFromLocation(location.search, location.hash);
  let size = { width: 1, height: 1 };
  let frame = null;
  let occlusionDue = true, glancedAt = 0;

  const markers = createMarkers(doc.getElementById('srMarkers'), { onSelect: id => act({ type: 'selectObject', id }) });
  const ui = createUI(doc, { Data, dispatch: act });
  doc.getElementById('srTour').addEventListener('click', () => { if (tour === null) startTour(); else endTour(); });

  function renderFrame(now) {
    frame = null;
    watchPace(now);
    const flying = rig.update(now), changing = view3d.update(now);
    const moving = flying || changing;
    view3d.render(rig.camera);
    // Occlusion rays only once the camera settles -- not every frame. While the house turns slowly
    // by itself (or by hand) it never settles: then one marker at a time, four a second.
    const check = !moving && occlusionDue;
    const glance = !check && flying && !changing && !rig.isMoving() && now - glancedAt > 250;
    if (glance) glancedAt = now;
    markers.update(rig.camera, size.width, size.height, check || glance ? (anchor, id) => view3d.isOccluded(rig.camera, anchor, id) : null, glance);
    if (check) occlusionDue = false;
    if (moving) { occlusionDue = true; requestRender(); }
  }
  // Frames that keep coming slowly: the picture gives up some of its finery (showroom-stage.js).
  // Only while something moves on its own, never while photographs are being unpacked.
  let paceAt = 0, slow = 0, counted = 0;
  function watchPace(now) {
    const dt = now - paceAt;
    paceAt = now;
    if (dt > 200 || doc.hidden) return;   // a pause, not a frame
    counted++;
    slow += dt;
    if (counted < 40) return;
    if (slow / counted > 36) view3d.lower();
    slow = counted = 0;
  }
  function requestRender() {
    if (frame === null) frame = requestAnimationFrame(renderFrame);
  }

  // A composed view, pulled back as needed for this screen's shape.
  function fit(view) {
    return State.scaleView(view, State.distanceScale(size.width / size.height, rig.camera.fov));
  }

  function layoutInsets() {
    const described = State.describe(state);
    return State.viewInsets(State.layoutMode(size.width), { cardOpen: !!described.card, panelOpen: described.panelOpen, contactOpen: described.contactOpen }, size);
  }

  function resize() {
    size = { width: stage.clientWidth, height: stage.clientHeight };
    view3d.resize(size.width, size.height);
    rig.resize(size.width, size.height);
    rig.setInsets(layoutInsets());
    occlusionDue = true;
    requestRender();
  }

  // ---- the tour ------------------------------------------------------------------
  const STOP_MS = 5200, FLIGHT_MS = 2100;
  let tour = null;   // the timer of the next step
  function tourStep(i) {
    if (i >= Data.ZONES.length) {
      endTour();
      dispatch({ type: 'goOutside' });
      return;
    }
    dispatch({ type: 'goToZone', zone: Data.ZONES[i].id });
    rig.setDrift(i % 2 ? 0.55 : -0.55);
    requestRender();
    tour = setTimeout(() => tourStep(i + 1), FLIGHT_MS + STOP_MS);
  }
  function startTour() {
    revealed();
    ui.hideHint();
    ui.setTour(true, FLIGHT_MS + STOP_MS);
    const here = Data.ZONES.findIndex(z => z.id === state.zone);
    tourStep(here === Data.ZONES.length - 1 ? 1 : here + 1);
  }
  function endTour() {
    if (tour === null) return;
    clearTimeout(tour);
    tour = null;
    rig.setDrift(0);
    ui.setTour(false);
  }

  // What the visitor does ends whatever the page was doing by itself.
  function act(action) {
    endTour();
    rest();
    dispatch(action);
  }

  function dispatch(action) {
    const prev = state;
    state = State.reduce(state, action);
    if (state === prev) return;
    const described = State.describe(state);
    const zoneChanged = state.zone !== prev.zone;
    const focusChanged = state.selectedObjectId !== prev.selectedObjectId;

    ui.render(described);
    if (zoneChanged) markers.setMarkers(described.markers);
    markers.setSelected(state.selectedObjectId);
    view3d.setHighlight(state.selectedObjectId);
    rig.setInsets(layoutInsets());

    if (state.tried !== prev.tried) {
      Data.OBJECTS.forEach(o => {
        const id = state.tried[o.id] || null;
        if (id !== (prev.tried[o.id] || null)) view3d.tryStone(o.id, id ? Data.stoneById(id).image : null, o.anchor).then(requestRender, () => {});
      });
    }

    // Move the camera when the client went somewhere: a new zone, or a new
    // object to look at. Closing a card leaves the camera where it is.
    if (zoneChanged || (focusChanged && state.selectedObjectId)) {
      const hide = described.zone.hide;
      rig.goTo(fit(described.cameraView), described.zone.orbit, {
        // The walls start to leave as the camera sets off, and come back once it is well on its way out.
        onMidpoint: zoneChanged ? () => view3d.setHiddenGroups(hide, { animate: true }) : null,
        midpoint: hide.length ? 0.08 : 0.3,
        swoop: zoneChanged ? 0.16 : 0,
        duration: zoneChanged ? 2100 : 1000,
      });
    }
    // The address bar follows the zone and the open card, so «Поделиться»
    // (and a reload) gives exactly this view.
    if (zoneChanged || focusChanged) history.replaceState(null, '', location.pathname + State.locationFor(state));
    if (zoneChanged && photosStarted) loadZonePhotos(state.zone, true);
    occlusionDue = true;
    requestRender();
  }

  // Stone photographs: the zone in view goes first (`first`: ahead of
  // anything still waiting), the others queue behind it.
  let photosStarted = false;
  function loadZonePhotos(zoneId, first) {
    const zone = Data.zoneById(zoneId);
    return view3d.loadPhotos(zone && zone.stones ? zone.stones : null, { first });
  }
  // Then, once the arrival flight is over and the page is idle, the rest,
  // zone by zone in the order of the zone bar -- usually done before the
  // client gets there.
  function preloadOtherZones() {
    const stones = [];
    Data.ZONES.forEach(z => (z.stones || []).forEach(s => { if (!stones.includes(s)) stones.push(s); }));
    const go = () => view3d.loadPhotos(stones);
    if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 2000 });
    else setTimeout(go, 200);
  }

  // Wiring.
  // A press or the wheel on the house mid-flight takes it over (showroom-camera.js interrupt).
  // Caught on the stage on its way down, before the controls see it, so they take this very drag.
  const takeOver = e => { if (e.target !== canvas) return; endTour(); rest(); if (rig.isMoving()) { rig.interrupt(); ui.hideHint(); requestRender(); } };
  // iOS Safari pinches the page whatever the viewport says: its own gesture events can be refused.
  ['gesturestart', 'gesturechange'].forEach(type => doc.addEventListener(type, e => e.preventDefault(), { passive: false }));
  stage.addEventListener('pointerdown', takeOver, true);
  stage.addEventListener('wheel', takeOver, { capture: true, passive: true });
  rig.controls.addEventListener('change', requestRender);
  rig.controls.addEventListener('start', () => { ui.hideHint(); requestRender(); });
  window.addEventListener('resize', resize);
  doc.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (state.contactOpen) act({ type: 'closeContact' });
    else if (state.panelOpen) act({ type: 'closePanel' });
    else if (state.selectedObjectId) act({ type: 'closeCard' });
  });
  // A #zone or #zone/object typed or pasted into the address bar.
  window.addEventListener('hashchange', () => {
    const object = State.objectFromHash(location.hash);
    const zone = State.zoneFromHash(location.hash);
    if (object) { if (object !== state.selectedObjectId) act({ type: 'selectObject', id: object }); }
    else if (zone && zone !== state.zone) act({ type: 'goToZone', zone });
    else if (zone && state.selectedObjectId) act({ type: 'closeCard' });
  });

  // The light comes up and the page's own words with it: at the end of the arrival, or at a touch.
  let arrivalTimer = null, restTimer = null;
  function revealed(byItself) {
    if (arrivalTimer === null) return;
    clearTimeout(arrivalTimer);
    arrivalTimer = null;
    view3d.hurry();
    view3d.lightUp(byItself ? 1900 : 900);
    doc.body.classList.remove('is-arriving');
    ui.showHint();
    // Untouched, the house goes on turning a little, then stands still (nothing is drawn any more).
    if (byItself && state.zone === 'exterior' && !state.selectedObjectId) {
      rig.setDrift(-0.35);
      restTimer = setTimeout(rest, 24000);
    }
    requestRender();
  }
  function rest() {
    revealed();
    if (restTimer === null) return;
    clearTimeout(restTimer);
    restTimer = null;
    if (tour === null) rig.setDrift(0);
  }

  // First frame: the arrival zone -- or, entering from the configurator,
  // the product's object with its card open -- then a gentle approach
  // from further out, while the house comes together.
  const initial = State.describe(state);
  view3d.setHiddenGroups(initial.zone.hide);
  resize();
  const arrival = fit(initial.cameraView);
  // From further out, low over the floor and well round to the side.
  const outside = state.zone === 'exterior' && !state.selectedObjectId;
  const turned = outside ? -1.15 : -0.35, back = outside ? 1.5 : 1.35;
  const away = arrival.position.map((p, i) => p - arrival.target[i]);
  const intro = {
    position: [
      arrival.target[0] + (away[0] * Math.cos(turned) + away[2] * Math.sin(turned)) * back,
      arrival.target[1] + away[1] * (outside ? 0.7 : back),
      arrival.target[2] + (away[2] * Math.cos(turned) - away[0] * Math.sin(turned)) * back,
    ],
    target: arrival.target,
  };
  rig.jumpTo(reducedMotion ? arrival : intro, initial.zone.orbit);
  ui.render(initial);
  markers.setMarkers(initial.markers);
  markers.setSelected(state.selectedObjectId);
  view3d.setHighlight(state.selectedObjectId);
  // The whole show once a visit, outside; a room, or the second time -- a short one.
  const SEEN_KEY = 'sayan-showroom-seen';
  let seen = false;
  try { seen = sessionStorage.getItem(SEEN_KEY) === '1'; sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* no storage */ }
  const pace = outside && !seen ? 1 : 0.42;
  view3d.ready.then(() => {
    let length = 0;
    if (!reducedMotion) {
      doc.body.classList.add('is-arriving');
      length = view3d.arrive(initial.zone.hide, pace);
      rig.goTo(arrival, initial.zone.orbit, { duration: length + 900 });
      arrivalTimer = setTimeout(() => revealed(true), length - 500 * pace);
    }
    requestRender();
    requestAnimationFrame(() => {
      doc.getElementById('srLoading').classList.add('is-done');
      // The house is up; now the stone photographs, in the background.
      photosStarted = true;
      const arrived = new Promise(resolve => setTimeout(resolve, length ? length + 900 : 0));
      arrived.then(() => loadZonePhotos(state.zone, true)).then(preloadOtherZones);
      if (reducedMotion) ui.showHint();
      requestRender();
    });
  }, () => showFallback('error'));
}

if (!Data || !State || !House || !State.canUseWebGL(doc)) {
  showFallback('no-webgl');
} else {
  try {
    start();
  } catch (e) {
    showFallback('error');
  }
}
