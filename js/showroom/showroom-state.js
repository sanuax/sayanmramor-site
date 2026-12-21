// js/showroom/showroom-state.js
//
// The showroom's UI state as a pure reducer: which zone the client is in,
// which object's card is open, whether «Все изделия» or «Связаться» is
// open (one sheet at a time). The renderer
// and the DOM only read describe(state) -- no business rules live in click
// handlers. Also: the layout mode for a viewport width and WebGL detection
// (fallback decision), both pure/injectable for tests.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./showroom-data.js'));
  } else {
    root.ShowroomState = factory(root.ShowroomData);
  }
})(typeof window !== 'undefined' ? window : globalThis, function (Data) {

  // stoneId: the stone the client arrived with from the configurator (or
  // null). It is context, not a selection: every "Создать изделие" link
  // carries it back, and it survives moving around the house.
  // tried: the stones tried on pieces of the house, object id -> stone id.
  const INITIAL = Object.freeze({ zone: 'exterior', selectedObjectId: null, panelOpen: false, contactOpen: false, stoneId: null, tried: Object.freeze({}) });

  function initialState(zoneId) {
    return Object.assign({}, INITIAL, Data.zoneById(zoneId) ? { zone: zoneId } : {});
  }

  function reduce(state, action) {
    switch (action.type) {
      case 'goToZone': {
        if (!Data.zoneById(action.zone)) return state;
        return Object.assign({}, state, { zone: action.zone, selectedObjectId: null, panelOpen: false, contactOpen: false });
      }
      case 'goOutside':
        return Object.assign({}, state, { zone: 'exterior', selectedObjectId: null, panelOpen: false, contactOpen: false });
      case 'selectObject': {
        const object = Data.objectById(action.id);
        if (!object) return state;
        // Selecting an object always takes the client to where it is.
        return Object.assign({}, state, { zone: object.zone, selectedObjectId: object.id, panelOpen: false, contactOpen: false });
      }
      case 'closeCard':
        return Object.assign({}, state, { selectedObjectId: null });
      case 'openPanel':
        return Object.assign({}, state, { panelOpen: true, contactOpen: false, selectedObjectId: null });
      case 'closePanel':
        return Object.assign({}, state, { panelOpen: false });
      // «Связаться»: the phone and Telegram, over the house wherever the client is.
      case 'openContact':
        return Object.assign({}, state, { contactOpen: true, panelOpen: false, selectedObjectId: null });
      case 'closeContact':
        return Object.assign({}, state, { contactOpen: false });
      case 'chooseProduct': {
        const object = Data.primaryObjectFor(action.productKey);
        if (!object) return state;
        return Object.assign({}, state, { zone: object.zone, selectedObjectId: object.id, panelOpen: false });
      }
      // A stone tried on a piece; null puts the house's own stone back.
      case 'tryStone': {
        const object = Data.objectById(action.objectId);
        if (!object || (action.stoneId && !Data.stonesFor(object).some(s => s.id === action.stoneId))) return state;
        if ((state.tried[object.id] || null) === (action.stoneId || null)) return state;
        const tried = Object.assign({}, state.tried);
        Data.OBJECTS.filter(o => o === object || (object.suite && o.suite === object.suite)).forEach(o => {
          if (action.stoneId) tried[o.id] = action.stoneId; else delete tried[o.id];
        });
        return Object.assign({}, state, { tried });
      }
      default:
        return state;
    }
  }

  // Everything the UI needs, derived -- the answer to "Где я? Что я вижу?
  // Что здесь можно создать?".
  function describe(state) {
    const zone = Data.zoneById(state.zone);
    const objects = Data.objectsInZone(zone.id);
    const products = [];
    objects.forEach(o => {
      const p = Data.productByKey(o.productKey);
      if (!products.includes(p)) products.push(p);
    });
    const object = state.selectedObjectId ? Data.objectById(state.selectedObjectId) : null;
    let card = null;
    if (object) {
      const product = Data.productByKey(object.productKey);
      const triedId = state.tried[object.id] || null;
      card = {
        objectId: object.id,
        title: object.title,
        description: object.description,
        productLabel: product.label,
        context: 'Натуральный камень · ' + zone.title,
        ctaLabel: 'Создать изделие',   // the arrow is drawn by css/showroom.css (.sr-go)
        ctaHref: Data.buildConfiguratorUrl(object.productKey, triedId || state.stoneId),
        categoryHref: product.categoryHref,
        stone: triedId ? Data.stoneById(triedId) : null,
        stones: Data.stonesFor(object).map(s => Object.assign({ selected: s.id === triedId }, s)),
      };
    }
    return {
      zone,
      markers: objects.map(o => ({ id: o.id, title: o.title, productLabel: Data.productByKey(o.productKey).label, anchor: o.anchor, selected: o.id === state.selectedObjectId })),
      productsHere: products,
      card,
      panelOpen: state.panelOpen,
      contactOpen: state.contactOpen,
      backVisible: zone.id !== 'exterior',
      cameraView: object ? Data.objectView(object) : zone.view,
    };
  }

  // Below 768 px wide: phone layout (bottom sheets, bottom zone bar, larger
  // touch targets). Everything else: floating card / side panel.
  const COMPACT_MAX_WIDTH = 767;
  function layoutMode(width) {
    return width <= COMPACT_MAX_WIDTH ? 'compact' : 'wide';
  }

  // Screen area covered by UI -- the renderer shifts the view so the house
  // (or the focused object) sits in the part of the canvas still visible.
  // On a phone the caption and zone bar always cover the bottom, and an
  // open card/panel sheet covers about half the screen.
  // On wide screens the zone caption always sits top-left (~350 px).
  const CAPTION_WIDTH = 350;
  function viewInsets(mode, { cardOpen, panelOpen, contactOpen }, size) {
    const sheet = panelOpen || contactOpen;
    if (mode === 'compact') return { left: 0, right: 0, bottom: Math.round(size.height * (cardOpen || sheet ? 0.5 : 0.24)) };
    return { left: CAPTION_WIDTH, right: sheet ? 380 : cardOpen ? 400 : 0, bottom: 0 };
  }

  // Views are composed for a landscape screen (aspect ~1.5, 38deg). On a
  // narrower screen the camera moves back along its own line of sight until
  // the horizontal coverage is close to the composed one -- capped, so on a
  // phone the house stays large enough to read (a slight side crop is fine,
  // the client can orbit).
  const BASE_ASPECT = 1.5;
  const BASE_FOV = 38;
  function distanceScale(aspect, fovDeg) {
    const halfH = (fov, a) => Math.atan(Math.tan((fov * Math.PI) / 360) * a);
    const want = halfH(BASE_FOV, BASE_ASPECT), have = halfH(fovDeg, aspect);
    const scale = (Math.tan(want) / Math.tan(have)) * 0.78;
    return Math.min(2.2, Math.max(1, scale));
  }

  function scaleView(view, factor) {
    if (factor === 1) return view;
    return {
      position: view.position.map((p, i) => view.target[i] + (p - view.target[i]) * factor),
      target: view.target.slice(),
    };
  }

  // Deep link: showroom.html#kitchen opens straight in that zone;
  // #kitchen/kitchen-island opens that object's card in it -- a link a
  // manager can send to a client, or a client to whoever decides with them.
  function zoneFromHash(hash) {
    const id = String(hash || '').replace(/^#/, '').split('/')[0];
    return Data.zoneById(id) ? id : null;
  }
  function objectFromHash(hash) {
    const parts = String(hash || '').replace(/^#/, '').split('/');
    const object = parts.length === 2 ? Data.objectById(parts[1]) : null;
    return object && object.zone === parts[0] ? object.id : null;
  }

  // Entry from the configurator: showroom.html?product=<key>[&stone=<id>].
  // A known product opens its main object in the house (its zone, camera
  // on it, its card open) -- only as the starting point, the client can go
  // anywhere from there. Anything unknown or malformed is ignored and the
  // showroom opens as usual (or at a #zone or #zone/object deep link).
  function initialStateFromLocation(search, hash) {
    const params = new URLSearchParams(search || '');
    const stone = params.get('stone');
    const stoneId = Data.isStoneId(stone) ? stone : null;
    const productKey = params.get('product');
    const objectId = objectFromHash(hash);
    const base = Data.productByKey(productKey)
      ? reduce(INITIAL, { type: 'chooseProduct', productKey })
      : objectId ? reduce(INITIAL, { type: 'selectObject', id: objectId })
      : initialState(zoneFromHash(hash));
    return Object.assign({}, base, { stoneId });
  }

  // The address bar while moving around: the zone as #hash (as before), the
  // open card as #zone/object, and the carried stone, so a reload -- or the
  // link sent to someone else -- keeps all three. The ?product entry is not
  // repeated: its object is already in the hash.
  function locationFor(state) {
    const hash = state.selectedObjectId ? '#' + state.zone + '/' + state.selectedObjectId : state.zone === 'exterior' ? '' : '#' + state.zone;
    return (state.stoneId ? '?stone=' + encodeURIComponent(state.stoneId) : '') + hash;
  }

  function canUseWebGL(doc) {
    try {
      const canvas = doc.createElement('canvas');
      return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
    } catch (e) {
      return false;
    }
  }

  return { INITIAL, initialState, initialStateFromLocation, locationFor, reduce, describe, layoutMode, viewInsets, zoneFromHash, objectFromHash, canUseWebGL, distanceScale, scaleView, COMPACT_MAX_WIDTH };
});
