// js/showroom/showroom-data.js
//
// Declarative content of the showroom: the 10 product directions, the zones
// of the house, and the showroom objects (a real piece of stone in the
// house -> the product it can be configured as). No DOM, no Three.js --
// shared by the browser and the Node tests. Anchors are in the house
// model's coordinates (js/showroom/house-model.js): metres, Y up, the
// street side is +Z.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.ShowroomData = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  // The site -> configurator contract. Never change its shape here:
  // /sayanmramor-calculator/sayanmramor-calculator.html?product=<product-key>&stone=<stone-id>
  const CONFIGURATOR_PATH = '/sayanmramor-calculator/sayanmramor-calculator.html';

  // Product keys are the calculator's own public keys (product-types.js);
  // category pages are this site's existing pages.
  const PRODUCTS = [
    { key: 'lestnitsa', label: 'Лестницы', categoryHref: '/sayanmramor-site/categories/lestnitsy.html' },
    { key: 'panno', label: 'Панно', categoryHref: '/sayanmramor-site/categories/panno.html' },
    { key: 'podokonnik', label: 'Подоконники', categoryHref: '/sayanmramor-site/categories/podokonniki.html' },
    { key: 'pol', label: 'Полы', categoryHref: '/sayanmramor-site/categories/poly.html' },
    { key: 'stena', label: 'Стены', categoryHref: '/sayanmramor-site/categories/steny.html' },
    { key: 'fasad', label: 'Фасады', categoryHref: '/sayanmramor-site/categories/fasady.html' },
    { key: 'stoleshnitsa_vannaya', label: 'Ванная', categoryHref: '/sayanmramor-site/categories/stoleshnitsy-vannaya.html' },
    { key: 'stoleshnitsa_kuhnya', label: 'Кухня', categoryHref: '/sayanmramor-site/categories/stoleshnitsy-kuhnya.html' },
    { key: 'stupeni', label: 'Ступени', categoryHref: '/sayanmramor-site/categories/stupeni.html' },
    { key: 'kaminy', label: 'Камины', categoryHref: '/sayanmramor-site/categories/kaminy.html' },
  ];

  // Zones: where the client is, and how the camera frames it. `view` is the
  // arrival camera (position/target); `orbit` limits how far the client can
  // look around from there, so a cut-away interior is never seen from a side
  // where its walls are still standing. `hide` lists the house-model groups
  // removed to open the room up like a section model. `stones`: the stone
  // photographs the zone shows (stone-photos.js `stone`), in the order they
  // load when the client goes there -- the ground floor rooms see each
  // other through the cut-away, so they share theirs.
  const INTERIOR_GF_HIDE = ['roof', 'gf-roof', 'uf-floor', 'uf-south', 'uf-north', 'uf-east', 'uf-west', 'uf-interior', 'bath-south', 'gf-south'];
  const ZONES = [
    {
      id: 'exterior', label: 'Дом', title: 'Дом снаружи',
      caption: 'Каменный фасад, входная группа с монолитными ступенями, терраса и каменные подоконники второго этажа.',
      view: { position: [15.2, 5.0, 25.0], target: [-0.2, 2.5, 1.2] },
      orbit: { minDistance: 13, maxDistance: 40, minPolar: 0.3, maxPolar: 1.5, azimuthRange: null },
      hide: [],
      stones: ['steel-grey'],
    },
    {
      id: 'hall', label: 'Холл', title: 'Холл',
      caption: 'Вход, стена из оникса Onice Crystal Black в зеркальной раскладке из четырёх слэбов, пол из белого мрамора White Crystal и глубокий подоконник-скамья.',
      view: { position: [-0.6, 7.0, 6.2], target: [-1.5, 1.5, -2.8] },
      orbit: { minDistance: 5, maxDistance: 15, minPolar: 0.35, maxPolar: 1.2, azimuthRange: 1.0 },
      hide: INTERIOR_GF_HIDE,
      stones: ['onice-crystal-black', 'white-crystal', 'sahara-noir', 'majestic', 'viscont-white'],
    },
    {
      id: 'living', label: 'Гостиная', title: 'Гостиная',
      caption: 'Акцентная стена из мрамора Majestic в зеркальной раскладке, каменный камин, пол и широкий каменный подоконник у окна.',
      view: { position: [6.6, 8.2, 11.6], target: [3.9, 1.3, 2.3] },
      orbit: { minDistance: 5, maxDistance: 15, minPolar: 0.35, maxPolar: 1.2, azimuthRange: 0.9 },
      hide: INTERIOR_GF_HIDE,
      stones: ['majestic', 'viscont-white', 'steel-grey'],
    },
    {
      id: 'kitchen', label: 'Кухня', title: 'Кухня',
      caption: 'Столешница, остров с барной стойкой и каменный фартук.',
      view: { position: [5.2, 8.6, 6.2], target: [3.9, 1.2, -3.0] },
      orbit: { minDistance: 4.5, maxDistance: 14, minPolar: 0.35, maxPolar: 1.2, azimuthRange: 0.9 },
      hide: INTERIOR_GF_HIDE,
      stones: ['viscont-white', 'majestic', 'steel-grey'],
    },
    {
      id: 'staircase', label: 'Лестница', title: 'Лестница',
      caption: 'Главная лестница из мрамора Sahara Noir с площадкой: ступени, подступенки, каменный косоур и облицовка стены.',
      view: { position: [-1.6, 7.6, 9.6], target: [-5.9, 1.6, 0.4] },
      orbit: { minDistance: 5, maxDistance: 15, minPolar: 0.35, maxPolar: 1.2, azimuthRange: 0.9 },
      hide: INTERIOR_GF_HIDE,
      stones: ['sahara-noir', 'onice-crystal-black', 'white-crystal', 'majestic', 'viscont-white'],
    },
    {
      id: 'bathroom', label: 'Ванная', title: 'Ванная',
      caption: 'Подвесная столешница с двумя чашами, стены и пол из камня, душевая зона, подоконник.',
      view: { position: [7.6, 11.2, 0.6], target: [1.0, 4.2, -3.0] },
      orbit: { minDistance: 4.5, maxDistance: 14, minPolar: 0.35, maxPolar: 1.2, azimuthRange: 0.8 },
      hide: ['roof', 'uf-south', 'uf-east', 'bath-south'],
      stones: ['calacatta-nova', 'steel-grey'],
    },
    {
      id: 'bedroom', label: 'Спальня', title: 'Второй этаж',
      caption: 'Спальня со стеной из итальянского мрамора Panda крупным форматом и каменным подоконником, гардеробная, кабинет и выход на террасу.',
      view: { position: [10.5, 15.5, 13.5], target: [-1.6, 3.8, 0.8] },
      orbit: { minDistance: 6, maxDistance: 22, minPolar: 0.25, maxPolar: 1.1, azimuthRange: 0.9 },
      hide: ['roof', 'uf-south', 'uf-east', 'uf-west', 'uf-north', 'bath-south'],
      stones: ['panda', 'calacatta-nova', 'steel-grey'],
    },
  ];

  // Showroom objects. `anchor` sits on the object's visible surface (the
  // marker is drawn there); `offset` is the camera position relative to the
  // anchor when the object is focused. `primary` marks the object the
  // «Все изделия» panel flies to for that product. `suite`: pieces of
  // one stone -- a stone tried on one of them goes on all.
  const OBJECTS = [
    // Exterior
    { id: 'facade', productKey: 'fasad', zone: 'exterior', primary: true,
      title: 'Облицовка фасада', description: 'Плиты натурального камня на стенах и цоколе первого этажа.',
      anchor: [-5.1, 2.1, 5.02], offset: [3.6, 2.2, 8.5] },
    { id: 'entrance-steps', productKey: 'stupeni', zone: 'exterior', primary: true,
      title: 'Ступени входной группы', description: 'Цельные каменные ступени у входа в дом.',
      anchor: [-1.8, 0.32, 6.4], offset: [3.4, 2.4, 6.0] },
    { id: 'exterior-sills', productKey: 'podokonnik', zone: 'exterior',
      title: 'Подоконники второго этажа', description: 'Каменные подоконники и отливы окон на фасаде.',
      anchor: [-6.0, 4.6, 6.6], offset: [3.4, 1.4, 7.2] },
    { id: 'terrace-floor', productKey: 'pol', zone: 'exterior',
      title: 'Пол террасы', description: 'Мощение открытой террасы у гостиной каменными плитами.',
      anchor: [6.5, 0.47, 8.7], offset: [3.4, 4.2, 6.4] },
    // Hall
    { id: 'hall-floor', productKey: 'pol', zone: 'hall',
      title: 'Пол в холле', description: 'Пол холла из белого мрамора White Crystal: плиты крупного формата, нарезанные из трёх соседних слэбов. Любой камень и формат рассчитывается в конфигураторе.',
      anchor: [-0.4, 0.47, -1.2], offset: [-0.6, 5.0, 5.0] },
    { id: 'hall-wall', productKey: 'stena', zone: 'hall', primary: true,
      title: 'Стена из оникса', description: 'Стена холла из оникса Onice Crystal Black: четыре соседних слэба одной пачки в зеркальной раскладке (букматч), узор сходится в середине стены.',
      anchor: [-1.2, 2.1, -4.66], offset: [1.2, 1.6, 6.4] },
    { id: 'hall-sill', productKey: 'podokonnik', zone: 'hall',
      title: 'Подоконник-скамья', description: 'Глубокий каменный подоконник у окна холла - на нём можно сидеть.',
      anchor: [-4.6, 0.96, -4.4], offset: [1.8, 3.0, 4.6] },
    // Living room
    { id: 'living-floor', productKey: 'pol', zone: 'living', primary: true,
      title: 'Пол в гостиной', description: 'Пол гостиной и кухни. В шоуруме он деревянный; каменный пол любого формата рассчитывается в конфигураторе.',
      anchor: [1.8, 0.48, 4.2], offset: [2.4, 4.6, 5.2] },
    { id: 'living-panno', productKey: 'panno', zone: 'living', primary: true,
      title: 'Панно в гостиной', description: 'Стена из мрамора Majestic: две соседние плиты в зеркальной раскладке - главный акцент гостиной.',
      anchor: [1.13, 1.9, 2.6], offset: [5.4, 1.4, 2.6] },
    { id: 'living-sill', productKey: 'podokonnik', zone: 'living', primary: true,
      title: 'Подоконник', description: 'Широкий каменный подоконник у окна гостиной.',
      anchor: [6.37, 1.31, 3.6], offset: [-3.5, 2.0, 3.0] },
    { id: 'living-fireplace', productKey: 'kaminy', zone: 'living', primary: true,
      title: 'Каминный портал', description: 'Портал с полкой из светлого камня по центру стены из мрамора Majestic - напротив дивана.',
      anchor: [1.306, 1.21, 2.875], offset: [4.6, 1.6, 2.4] },
    // Kitchen
    { id: 'kitchen-counter', suite: 'worktop', productKey: 'stoleshnitsa_kuhnya', zone: 'kitchen', primary: true,
      title: 'Столешница на кухню', description: 'Рабочая столешница вдоль стены - с вырезом под мойку и варочную панель.',
      anchor: [3.2, 1.35, -4.35], offset: [1.2, 2.6, 4.6] },
    { id: 'kitchen-backsplash', suite: 'worktop', productKey: 'stoleshnitsa_kuhnya', zone: 'kitchen',
      title: 'Фартук', description: 'Каменный фартук над рабочей зоной - продолжение столешницы.',
      anchor: [2.3, 1.85, -4.68], offset: [0.8, 1.6, 4.6] },
    { id: 'kitchen-island', suite: 'island', productKey: 'stoleshnitsa_kuhnya', zone: 'kitchen',
      title: 'Кухонный остров', description: 'Остров из камня - отдельная рабочая поверхность в центре кухни.',
      anchor: [3.3, 1.35, -2.75], offset: [1.8, 2.8, 4.4] },
    { id: 'kitchen-bar', suite: 'island', productKey: 'stoleshnitsa_kuhnya', zone: 'kitchen',
      title: 'Барная стойка', description: 'Приподнятая барная стойка, продолжающая остров.',
      anchor: [4.9, 1.55, -1.95], offset: [2.2, 2.2, 4.0] },
    // Staircase
    { id: 'staircase', suite: 'stair', productKey: 'lestnitsa', zone: 'staircase', primary: true,
      title: 'Лестница', description: 'Лестница на второй этаж из чёрного мрамора Sahara Noir с белыми и золотистыми прожилками: ступени, подступенки, площадка.',
      anchor: [-5.95, 2.1, 0.55], offset: [5.2, 2.8, 4.2] },
    { id: 'staircase-steps', suite: 'stair', productKey: 'stupeni', zone: 'staircase',
      title: 'Ступени и подступенки', description: 'Отдельные каменные ступени с подступенками - прямые, забежные или радиусные.',
      anchor: [-5.95, 0.82, 2.98], offset: [4.0, 1.8, 3.8] },
    { id: 'staircase-wall', productKey: 'stena', zone: 'staircase',
      title: 'Облицовка стены', description: 'Каменная облицовка стены вдоль лестницы.',
      anchor: [-6.66, 2.5, 2.3], offset: [6.2, 1.2, 1.8] },
    // Bathroom
    { id: 'bath-counter', productKey: 'stoleshnitsa_vannaya', zone: 'bathroom', primary: true,
      title: 'Столешница в ванную', description: 'Подвесная каменная столешница с двумя чашами.',
      anchor: [1.8, 4.61, -4.3], offset: [2.0, 1.8, 3.4] },
    { id: 'bath-wall', productKey: 'stena', zone: 'bathroom',
      title: 'Стены ванной', description: 'Каменная облицовка стены за столешницей.',
      anchor: [1.6, 5.85, -4.7], offset: [2.4, 1.0, 4.2] },
    { id: 'bath-floor', productKey: 'pol', zone: 'bathroom',
      title: 'Пол в ванной', description: 'Каменный пол ванной - крупные плиты Calacatta Nova.',
      anchor: [0.3, 3.78, -2.0], offset: [3.2, 3.6, 2.6] },
    { id: 'bath-sill', productKey: 'podokonnik', zone: 'bathroom',
      title: 'Подоконник в ванной', description: 'Каменный подоконник у окна ванной.',
      anchor: [3.05, 4.61, -2.6], offset: [-2.8, 1.6, 2.4] },
    // Bedroom (the upper floor)
    { id: 'bedroom-wall', productKey: 'stena', zone: 'bedroom',
      title: 'Стена за кроватью', description: 'Стена спальни из итальянского мрамора Panda: букматч из двух соседних слэбов одной пачки, белая жила идёт через шов единым рисунком.',
      anchor: [-0.89, 5.6, 2.9], offset: [4.4, 1.4, 1.4] },
    { id: 'bedroom-sill', productKey: 'podokonnik', zone: 'bedroom',
      title: 'Подоконник в спальне', description: 'Каменный подоконник у южного окна спальни.',
      anchor: [0.8, 4.66, 6.1], offset: [1.2, 2.0, -3.4] },
  ];

  // Stones to try on a piece right in the house (2026-12-21): `id` as the configurator knows it,
  // the photograph in assets/showroom/try/. Which of them a product offers: hard ones outside and
  // on a worktop, the showy ones on walls.
  const TRY_PATH = '/sayanmramor-site/assets/showroom/try/';
  const STONES = [
    { id: 'blue-roma', name: 'Blue Roma', kind: 'кварцит' },
    { id: 'avocatus', name: 'Avocatus', kind: 'кварцит' },
    { id: 'patagonia', name: 'Patagonia', kind: 'кварцит' },
    { id: 'taj-mahal', name: 'Taj Mahal', kind: 'кварцит' },
    { id: 'cristallo', name: 'Cristallo', kind: 'кварцит' },
    { id: 'onice-miele', name: 'Onice Miele', kind: 'оникс' },
    { id: 'rosso-levanto', name: 'Rosso Levanto', kind: 'мрамор' },
    { id: 'arabescato-corchia', name: 'Arabescato Corchia', kind: 'мрамор' },
    { id: 'travertine-classic-romano', name: 'Travertine Classic Romano', kind: 'травертин' },
    { id: 'baltic-brown', name: 'Baltic Brown', kind: 'гранит' },
    { id: 'black-galaxy', name: 'Black Galaxy', kind: 'гранит' },
  ].map(s => Object.assign(s, { image: TRY_PATH + s.id + '.webp' }));
  const OUTSIDE = ['blue-roma', 'travertine-classic-romano', 'baltic-brown', 'black-galaxy', 'taj-mahal'];
  const WALL = ['blue-roma', 'onice-miele', 'avocatus', 'patagonia', 'rosso-levanto'];
  const WORKTOP = ['blue-roma', 'avocatus', 'patagonia', 'taj-mahal', 'black-galaxy'];
  const FLOOR = ['arabescato-corchia', 'rosso-levanto', 'travertine-classic-romano', 'taj-mahal', 'black-galaxy'];
  const STONES_FOR = {
    fasad: OUTSIDE, panno: WALL, stena: WALL, kaminy: WALL,
    stoleshnitsa_kuhnya: WORKTOP, stoleshnitsa_vannaya: ['blue-roma', 'onice-miele', 'avocatus', 'rosso-levanto', 'cristallo'],
    pol: FLOOR, lestnitsa: FLOOR, stupeni: FLOOR, podokonnik: ['blue-roma', 'rosso-levanto', 'taj-mahal', 'arabescato-corchia', 'black-galaxy'],
  };
  function stoneById(id) {
    return STONES.find(s => s.id === id) || null;
  }
  function stonesFor(object) {
    return (object.zone === 'exterior' ? OUTSIDE : STONES_FOR[object.productKey]).map(stoneById);
  }

  const PRODUCT_KEYS = PRODUCTS.map(p => p.key);

  function productByKey(key) {
    return PRODUCTS.find(p => p.key === key) || null;
  }

  function zoneById(id) {
    return ZONES.find(z => z.id === id) || null;
  }

  function objectById(id) {
    return OBJECTS.find(o => o.id === id) || null;
  }

  function objectsInZone(zoneId) {
    return OBJECTS.filter(o => o.zone === zoneId);
  }

  function primaryObjectFor(productKey) {
    return OBJECTS.find(o => o.productKey === productKey && o.primary) || OBJECTS.find(o => o.productKey === productKey) || null;
  }

  // Unknown product keys are refused rather than passed through: a typo
  // here would silently open the configurator on its default product.
  function buildConfiguratorUrl(productKey, stoneId) {
    if (!productByKey(productKey)) throw new Error('Unknown product key: ' + productKey);
    let url = CONFIGURATOR_PATH + '?product=' + encodeURIComponent(productKey);
    if (stoneId) url += '&stone=' + encodeURIComponent(stoneId);
    return url;
  }

  // A stone id as the configurator writes it (slabs.json `id`: lowercase
  // latin, digits, hyphens). The showroom has no stone catalog of its own,
  // so it only rejects what cannot be an id at all; the configurator's own
  // URL bootstrap ignores an id it does not know.
  const STONE_ID = /^[a-z0-9][a-z0-9-]{0,99}$/;
  function isStoneId(value) {
    return typeof value === 'string' && STONE_ID.test(value);
  }

  // Camera for a focused object: looking at the anchor from anchor + offset.
  function objectView(object) {
    const a = object.anchor, o = object.offset;
    return { position: [a[0] + o[0], a[1] + o[1], a[2] + o[2]], target: a.slice() };
  }

  return {
    CONFIGURATOR_PATH, PRODUCTS, PRODUCT_KEYS, ZONES, OBJECTS,
    STONES, stoneById, stonesFor,
    productByKey, zoneById, objectById, objectsInZone, primaryObjectFor, buildConfiguratorUrl, objectView, isStoneId,
  };
});
