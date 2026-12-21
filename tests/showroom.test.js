// tests/showroom.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Data = require('../js/showroom/showroom-data.js');
const State = require('../js/showroom/showroom-state.js');
const House = require('../js/showroom/house-model.js');

const parts = House.buildHouse();
const GF_ZONES = ['hall', 'living', 'kitchen', 'staircase'];

function inside(point, bounds, pad) {
  return [0, 1, 2].every(i => point[i] >= bounds.min[i] - pad && point[i] <= bounds.max[i] + pad);
}

// ---- products / URL contract ------------------------------------------------

// The configurator's 10 public product keys -- part of the URL contract, so
// they are pinned here rather than read from the calculator's code.
test('the showroom covers exactly the 10 product directions, with the configurator\'s public product keys', () => {
  const expected = ['lestnitsa', 'panno', 'podokonnik', 'pol', 'stena', 'fasad', 'stoleshnitsa_vannaya', 'stoleshnitsa_kuhnya', 'stupeni', 'kaminy'];
  assert.deepEqual(Data.PRODUCT_KEYS, expected);
});

test('every product has at least one object in the house and exactly one primary object', () => {
  Data.PRODUCTS.forEach(p => {
    const objects = Data.OBJECTS.filter(o => o.productKey === p.key);
    assert.ok(objects.length >= 1, p.key);
    assert.equal(objects.filter(o => o.primary).length, 1, p.key + ' primary');
    assert.equal(Data.primaryObjectFor(p.key).productKey, p.key);
  });
});

test('every product links to its existing category page', () => {
  Data.PRODUCTS.forEach(p => {
    const file = path.join(__dirname, '..', p.categoryHref.replace('/sayanmramor-site/', ''));
    assert.ok(fs.existsSync(file), p.categoryHref);
  });
});

test('buildConfiguratorUrl produces the unchanged site -> configurator contract', () => {
  assert.equal(Data.CONFIGURATOR_PATH, '/sayanmramor-calculator/sayanmramor-calculator.html');
  assert.equal(Data.buildConfiguratorUrl('stoleshnitsa_kuhnya'), '/sayanmramor-calculator/sayanmramor-calculator.html?product=stoleshnitsa_kuhnya');
  assert.equal(Data.buildConfiguratorUrl('stupeni', 'delicato-brown'), '/sayanmramor-calculator/sayanmramor-calculator.html?product=stupeni&stone=delicato-brown');
  assert.equal(Data.buildConfiguratorUrl('pol', 'a b&c'), '/sayanmramor-calculator/sayanmramor-calculator.html?product=pol&stone=a%20b%26c');
  Data.PRODUCT_KEYS.forEach(k => assert.equal(new URL(Data.buildConfiguratorUrl(k), 'http://x').searchParams.get('product'), k));
});

test('buildConfiguratorUrl refuses an unknown product key instead of sending the client to a default', () => {
  assert.throws(() => Data.buildConfiguratorUrl('kitchen'), /Unknown product key/);
});

// ---- objects on real geometry -------------------------------------------------

test('every showroom object is real geometry in the house, and its marker anchor sits on that geometry', () => {
  Data.OBJECTS.forEach(o => {
    const own = parts.filter(p => p.object === o.id);
    assert.ok(own.length > 0, o.id + ' has no parts in the house model');
    assert.ok(own.some(p => inside(o.anchor, House.partBounds(p), 0.1)), o.id + ' anchor is not on its object');
  });
});

test('every tagged part in the house belongs to a declared showroom object', () => {
  const ids = new Set(Data.OBJECTS.map(o => o.id));
  parts.filter(p => p.object).forEach(p => assert.ok(ids.has(p.object), p.object));
});

test('an object is never cut away in its own zone (the client can always see what the marker points at)', () => {
  Data.OBJECTS.forEach(o => {
    const hidden = Data.zoneById(o.zone).hide;
    parts.filter(p => p.object === o.id).forEach(p => assert.ok(!hidden.includes(p.group), o.id + ' is hidden in ' + o.zone));
  });
});

test('zones only hide groups that exist in the house model', () => {
  const groups = new Set(parts.map(p => p.group));
  Data.ZONES.forEach(z => z.hide.forEach(g => assert.ok(groups.has(g), z.id + ': ' + g)));
});

test('ground-floor interiors hide EVERYTHING of the upper floor (nothing floats above the cut)', () => {
  GF_ZONES.forEach(zoneId => {
    const hidden = Data.zoneById(zoneId).hide;
    parts.filter(p => p.kind === 'box' && !hidden.includes(p.group) && p.group !== 'site' && p.group !== 'stair')
      .forEach(p => assert.ok(p.min[1] < House.LEVELS.FF2 - 0.01, zoneId + ': ' + p.group + ' ' + p.mat + ' starts at ' + p.min[1]));
  });
});

test('no arrival or object camera starts inside a visible solid (no clipping into walls)', () => {
  const solids = zoneId => {
    const hidden = Data.zoneById(zoneId).hide;
    return parts.filter(p => p.kind === 'box' && !hidden.includes(p.group) && p.mat !== 'glass');
  };
  Data.ZONES.forEach(z => solids(z.id).forEach(p => assert.ok(!inside(z.view.position, p, 0.05), z.id + ' camera inside ' + p.mat)));
  Data.OBJECTS.forEach(o => {
    const cam = Data.objectView(o).position;
    solids(o.zone).forEach(p => assert.ok(!inside(cam, p, 0.05), o.id + ' camera inside ' + p.mat));
  });
});

test('house parts are well-formed boxes/beams with a material and a group', () => {
  parts.forEach(p => {
    assert.ok(p.group, JSON.stringify(p).slice(0, 80));
    if (p.kind === 'joints') assert.ok(['dark', 'light'].includes(p.tone));
    else assert.ok(p.mat, JSON.stringify(p).slice(0, 80));
    if (p.kind === 'box' || p.kind === 'slats') [0, 1, 2].forEach(i => assert.ok(p.max[i] > p.min[i], 'degenerate ' + p.mat));
  });
});

test('the house reads as one building: two storeys, a cantilevered upper floor, a plinth, a terrace, a stair', () => {
  const upper = parts.filter(p => p.group === 'uf-south' && p.kind === 'box');
  const ground = parts.filter(p => p.group === 'gf-south' && p.kind === 'box');
  assert.ok(Math.max(...upper.map(p => p.max[2])) > Math.max(...ground.map(p => p.max[2])) + 1, 'upper floor overhangs the street facade');
  assert.ok(parts.some(p => p.kind === 'box' && p.mat === 'steel-grey' && p.max[1] === House.LEVELS.FF1), 'a Steel Grey plinth');
  assert.equal(parts.filter(p => p.group === 'stair' && p.kind === 'box' && /^staircase/.test(p.object || '')).length, 36, '18 treads + 18 risers');
});

const FACADE_GROUPS = ['gf-south', 'gf-west', 'gf-north', 'gf-east', 'uf-south', 'uf-east', 'uf-north', 'uf-west'];

test('the facades are stone: the upper floor is clad in stone slabs, no timber cladding anywhere outside', () => {
  ['uf-south', 'uf-east', 'uf-north', 'uf-west'].forEach(g => {
    assert.ok(parts.some(p => p.group === g && p.kind === 'cladding' && p.mat === 'limestone'), g + ' stone panels');
  });
  ['gf-west', 'gf-north', 'gf-east'].forEach(g => {
    assert.ok(parts.some(p => p.group === g && p.kind === 'cladding' && p.mat === 'limestone'), g + ' stone panels');
  });
  parts.filter(p => FACADE_GROUPS.includes(p.group) && p.kind !== 'joints').forEach(p => {
    assert.ok(p.kind !== 'slats', 'no timber slats on ' + p.group);
    // The only timber on a facade is the entrance door, deep inside the niche.
    if (p.mat === 'wood' || p.mat === 'wood-dark') assert.ok(p.group === 'gf-south' && p.max[2] < 3.0, p.group + ' ' + p.mat);
  });
});

test('facade depth: stone surrounds stand proud of the wall, sills project, the entrance niche is deep', () => {
  const south = parts.filter(p => p.group === 'uf-south' && p.kind === 'box');
  const sills = parts.filter(p => p.object === 'exterior-sills');
  assert.ok(south.some(p => p.mat === 'limestone-light' && p.max[2] >= 6.5 + 0.3), 'upper window surrounds project >= 30 cm');
  sills.forEach(p => assert.ok(p.max[2] > Math.max(...south.filter(q => q.mat === 'limestone-light').map(q => q.max[2])), 'the sill projects past its frame'));
  const niche = parts.filter(p => p.group === 'gf-south' && p.kind === 'cladding' && p.mat === 'limestone' &&
    ((p.plane === 'x' && (Math.abs(p.at + 3.2) < 0.06 || Math.abs(p.at + 0.4) < 0.06)) || (p.plane === 'z' && Math.abs(p.at - 3.0) < 0.06)));
  assert.ok(niche.length >= 3, 'the niche is lined with stone');
  assert.ok(5.0 - Math.min(...niche.map(p => House.partBounds(p).min[2])) >= 1.9, 'the niche is ~2 m deep');
});

test('stone cladding: slabs tile each surface exactly, in whole courses, with no slivers', () => {
  const clad = parts.filter(p => p.kind === 'cladding');
  assert.ok(clad.length > 50);
  clad.forEach(p => {
    const slabs = House.claddingSlabs(p);
    const area = (p.a[1] - p.a[0]) * (p.b[1] - p.b[0]);
    const sum = slabs.reduce((s, q) => s + (q.a1 - q.a0) * (q.b1 - q.b0), 0);
    assert.ok(Math.abs(sum - area) < 1e-6, p.mat + ' ' + p.group + ' tiles its surface');
    slabs.forEach(q => {
      assert.ok(q.a0 >= p.a[0] - 1e-9 && q.a1 <= p.a[1] + 1e-9 && q.b0 >= p.b[0] - 1e-9 && q.b1 <= p.b[1] + 1e-9);
      const fullA = p.a[1] - p.a[0] < p.module[0] * 0.3, fullB = p.b[1] - p.b[0] < p.module[1] * 0.3;
      assert.ok(fullA || q.a1 - q.a0 >= p.module[0] * 0.3 - 1e-9, 'no sliver along ' + p.mat);
      assert.ok(fullB || q.b1 - q.b0 >= p.module[1] * 0.3 - 1e-9, 'no sliver across ' + p.mat);
    });
    assert.ok(p.gap > 0 && p.gap < 0.2 && p.depth > 0, 'real joints and thickness');
  });
  // Running bond: the vertical joints of neighbouring courses do not line up.
  const facade = parts.find(p => p.object === 'facade' && p.kind === 'cladding');
  const slabs = House.claddingSlabs(facade);
  const joints = b0 => slabs.filter(q => q.b0 === b0 && q.a0 > facade.a[0]).map(q => q.a0);
  const courses = Array.from(new Set(slabs.map(q => q.b0))).sort((x, y) => x - y);
  assert.ok(joints(courses[0]).every(a => !joints(courses[1]).some(b => Math.abs(a - b) < 0.01)));
});

test('an architectural model: the house on one plain base -- no lawn, trees, fence, path or water (2026-11-08)', () => {
  const { BASE } = House;
  assert.ok(!parts.some(p => p.mat === 'water'), 'no water');
  assert.ok(!parts.some(p => p.kind === 'tree'), 'no trees');
  ['lawn', 'meadow', 'foliage', 'grass', 'gravel', 'soil'].forEach(m => assert.ok(!parts.some(p => p.mat === m), 'no ' + m));
  assert.ok(!parts.some(p => p.kind === 'slats'), 'no fence fins');
  const base = parts.filter(p => p.mat === 'base');
  assert.equal(base.length, 1, 'one base');
  assert.deepEqual([base[0].min, base[0].max], [[BASE.x0, -BASE.depth, BASE.z0], [BASE.x1, 0, BASE.z1]]);
  // Everything else stands on the base, inside its edges.
  parts.filter(p => p.kind !== 'joints' && p.mat !== 'base').forEach(p => {
    const b = House.partBounds(p);
    assert.ok(b.min[1] >= -0.001, p.group + ' ' + p.mat + ' sunk below the base');
    assert.ok(b.min[0] >= BASE.x0 && b.max[0] <= BASE.x1 && b.min[2] >= BASE.z0 && b.max[2] <= BASE.z1, p.group + ' ' + p.mat + ' off the base');
  });
});

test('furnished as a design project: soft upholstered forms, turned pieces, every room lived in', () => {
  const soft = parts.filter(p => p.kind === 'rbox'), turned = parts.filter(p => p.kind === 'lathe');
  soft.forEach(p => { [0, 1, 2].forEach(i => assert.ok(p.max[i] > p.min[i], 'degenerate rbox')); assert.ok(p.radius > 0 && p.radius <= Math.min(...[0, 1, 2].map(i => (p.max[i] - p.min[i]) / 2)) + 1e-9, 'radius fits'); });
  turned.forEach(p => { assert.ok(p.profile.length >= 2 && p.segments >= 24); assert.equal(p.profile[0][0], 0, 'closed at the bottom'); assert.equal(p.profile[p.profile.length - 1][0], 0, 'closed at the top'); });
  const has = (group, min, max) => soft.concat(turned).some(p => { const b = House.partBounds(p); return p.group === group && b.min[0] >= min[0] && b.max[0] <= max[0] && b.min[2] >= min[1] && b.max[2] <= max[1]; });
  assert.ok(has('gf-interior', [4.2, 0.9], [5.5, 4.6]), 'the living-room sofa');
  assert.ok(has('gf-interior', [-3.5, -2.2], [-1.3, -0.8]), 'the dining table in the hall');
  assert.ok(has('uf-interior', [-0.95, 1.2], [1.9, 4.6]), 'the bed upstairs');
  assert.ok(has('uf-interior', [-8.2, -4.8], [-3.5, -4.0]), 'the dressing room');
  assert.ok(has('gf-roof', [3.6, -4.9], [6.9, 4.9]), 'the roof terrace');
  // The ground-floor rooms' furniture stays below the upper floor (it is cut away there).
  soft.concat(turned).filter(p => p.group === 'gf-interior').forEach(p => assert.ok(House.partBounds(p).max[1] < House.LEVELS.SLAB + 1e-9));
});

test('the terrace on the ground-floor roof has a balustrade on every open edge, standing on its coping', () => {
  const { FF2 } = House.LEVELS;
  const roof = parts.filter(p => p.group === 'gf-roof' && p.kind === 'box');
  const edges = {
    south: p => p.min[2] > 4.8, north: p => p.max[2] < -4.8, east: p => p.min[0] > 6.8 && p.max[2] - p.min[2] > 1,
  };
  const coping = roof.filter(p => p.mat === 'limestone-light');
  Object.entries(edges).forEach(([name, on]) => {
    const glass = roof.filter(p => p.mat === 'glass-smoke' && on(p));
    const metal = roof.filter(p => p.mat === 'metal-dark' && on(p));
    assert.ok(glass.length >= 2, name + ': glass panels');
    const shoe = metal.find(p => Math.abs(p.min[1] - (FF2 + 0.1)) < 1e-9);
    const top = metal.find(p => p.max[1] > FF2 + 1.0);
    assert.ok(shoe && top, name + ': a shoe and a top rail');
    assert.ok(top.max[1] - (FF2 + 0.02) >= 1.05, name + ': at least 1.05 m above the terrace floor');
    // The shoe sits on the coping (not in the air, not over the facade).
    const along = shoe.max[0] - shoe.min[0] > shoe.max[2] - shoe.min[2] ? 0 : 2, across = 2 - along;
    const mid = (shoe.min[across] + shoe.max[across]) / 2;
    for (let t = shoe.min[along]; t <= shoe.max[along] + 1e-9; t += 0.02) {
      const pt = []; pt[along] = t; pt[across] = mid;
      assert.ok(coping.some(c => Math.abs(c.max[1] - shoe.min[1]) < 1e-9 && pt[0] >= c.min[0] - 1e-9 && pt[0] <= c.max[0] + 1e-9 && pt[2] >= c.min[2] - 1e-9 && pt[2] <= c.max[2] + 1e-9),
        name + ': stone coping under the shoe at ' + t.toFixed(2));
    }
    glass.forEach(g => assert.ok(g.min[1] >= shoe.min[1] && g.min[1] < shoe.max[1] && g.max[1] <= top.min[1] + 1e-9, name + ': glass held by shoe and rail'));
  });
  // South and north runs reach the upper floor's wall; the terrace door opens onto the terrace only.
  ['south', 'north'].forEach(name => {
    const shoe = roof.find(p => p.mat === 'metal-dark' && edges[name](p) && Math.abs(p.min[1] - (FF2 + 0.1)) < 1e-9);
    assert.ok(Math.abs(shoe.min[0] - 3.5) < 1e-9, name + ' run starts at the wall');
  });
  const door = parts.filter(p => p.group === 'uf-east' && p.mat === 'glass').find(p => p.max[1] > 6.4 && p.min[1] <= FF2 + 0.03);
  assert.ok(door.max[2] < 4.9, 'the terrace door ends inside the balustrade');
});

test('entrance: wide monolithic steps up to the floor level, even risers, a landing in front of the niche', () => {
  const steps = parts.filter(p => p.object === 'entrance-steps' && p.kind === 'box').sort((a, b) => b.max[1] - a.max[1]);
  assert.equal(steps.length, 3);
  steps.forEach(p => assert.ok(p.max[0] - p.min[0] >= 4.5, 'wider than the niche'));
  assert.ok(Math.abs(steps[0].max[1] - (House.LEVELS.FF1 + 0.02)) < 1e-9, 'the landing is at the floor level');
  const risers = [steps[0].max[1] - steps[1].max[1], steps[1].max[1] - steps[2].max[1], steps[2].max[1]];
  risers.forEach(r => assert.ok(r >= 0.14 && r <= 0.18, 'riser ' + r));
  assert.ok(steps[0].max[2] - steps[0].min[2] >= 1.2, 'a real landing');
});

test('the main stair has a landing, a stone stringer and a balustrade', () => {
  const { landingAfter, landing } = House.STAIR;
  const treads = parts.filter(p => p.group === 'stair' && /^staircase/.test(p.object || '') && p.max[1] - p.min[1] < 0.06).sort((a, b) => a.max[1] - b.max[1]);
  treads.forEach(p => assert.equal(p.mat, 'sahara-noir', 'a marble stair: Sahara Noir treads (the owner, 2026-11-08)'));
  assert.equal(treads.length, 18);
  assert.ok(treads[landingAfter].max[2] - treads[landingAfter].min[2] >= landing, 'the landing is a deep tread');
  assert.ok(parts.some(p => p.group === 'stair' && p.mat === 'sahara-noir' && p.kind === 'beam'), 'a stone stringer');
  assert.ok(parts.some(p => p.group === 'stair' && p.mat === 'glass'), 'a balustrade');
});

test('joint lines stay inside their surface and on the requested module', () => {
  const segs = House.jointSegments({ plane: 'y', at: 0.5, normal: 1, a: [0, 2.4], b: [0, 1.2], module: [1.2, 0.6], stagger: false });
  // 2 courses x 2 modules: one course line between them + one vertical joint in each course.
  assert.equal(segs.length, 3);
  segs.forEach(s => { assert.ok(s[0] >= 0 && s[3] <= 2.4 && s[2] >= 0 && s[5] <= 1.2); assert.ok(Math.abs(s[1] - 0.503) < 1e-9); });
});

// ---- state: navigation, marker -> card -> configurator ------------------------------

test('starting state is outside; an unknown hash falls back to outside', () => {
  assert.equal(State.initialState(null).zone, 'exterior');
  assert.equal(State.initialState(State.zoneFromHash('#kitchen')).zone, 'kitchen');
  assert.equal(State.zoneFromHash('#nope'), null);
});

test('marker -> card: selecting an object opens its card, in its own zone, with the configurator CTA', () => {
  const s = State.reduce(State.initialState(), { type: 'selectObject', id: 'kitchen-island' });
  assert.equal(s.zone, 'kitchen');
  const d = State.describe(s);
  assert.equal(d.card.title, 'Кухонный остров');
  assert.equal(d.card.productLabel, 'Кухня');
  assert.equal(d.card.ctaLabel, 'Создать изделие');
  assert.equal(d.card.ctaHref, '/sayanmramor-calculator/sayanmramor-calculator.html?product=stoleshnitsa_kuhnya');
  assert.equal(d.card.categoryHref, '/sayanmramor-site/categories/stoleshnitsy-kuhnya.html');
  assert.ok(d.markers.find(m => m.id === 'kitchen-island').selected);
  assert.deepEqual(d.cameraView, Data.objectView(Data.objectById('kitchen-island')));
});

test('card -> configurator for every object uses that object\'s real product key', () => {
  Data.OBJECTS.forEach(o => {
    const d = State.describe(State.reduce(State.initialState(), { type: 'selectObject', id: o.id }));
    assert.equal(d.card.ctaHref, Data.buildConfiguratorUrl(o.productKey));
  });
});

test('navigation: zones, back outside, close card, unknown actions change nothing', () => {
  let s = State.initialState();
  s = State.reduce(s, { type: 'goToZone', zone: 'bathroom' });
  assert.equal(s.zone, 'bathroom');
  assert.equal(State.describe(s).backVisible, true);
  assert.deepEqual(State.describe(s).markers.map(m => m.id), ['bath-counter', 'bath-wall', 'bath-floor', 'bath-sill']);
  s = State.reduce(s, { type: 'selectObject', id: 'bath-wall' });
  s = State.reduce(s, { type: 'closeCard' });
  assert.equal(s.selectedObjectId, null);
  assert.equal(s.zone, 'bathroom');
  s = State.reduce(s, { type: 'goOutside' });
  assert.equal(s.zone, 'exterior');
  assert.equal(State.describe(s).backVisible, false);
  assert.equal(State.reduce(s, { type: 'goToZone', zone: 'attic' }), s);
  assert.equal(State.reduce(s, { type: 'selectObject', id: 'nope' }), s);
  assert.equal(State.reduce(s, { type: 'whatever' }), s);
});

test('«Все изделия»: opening closes the card, choosing a product flies to its primary object and closes the panel', () => {
  let s = State.reduce(State.initialState(), { type: 'selectObject', id: 'facade' });
  s = State.reduce(s, { type: 'openPanel' });
  assert.equal(s.panelOpen, true);
  assert.equal(State.describe(s).card, null);
  s = State.reduce(s, { type: 'chooseProduct', productKey: 'stoleshnitsa_vannaya' });
  assert.deepEqual([s.zone, s.selectedObjectId, s.panelOpen], ['bathroom', 'bath-counter', false]);
  Data.PRODUCT_KEYS.forEach(k => {
    const d = State.describe(State.reduce(State.initialState(), { type: 'chooseProduct', productKey: k }));
    assert.equal(Data.objectById(d.card.objectId).productKey, k);
  });
});

test('"what can I make here" lists each product of the zone once', () => {
  const d = State.describe(State.reduce(State.initialState(), { type: 'goToZone', zone: 'kitchen' }));
  assert.deepEqual(d.productsHere.map(p => p.key), ['stoleshnitsa_kuhnya']);
  const ext = State.describe(State.initialState());
  assert.deepEqual(ext.productsHere.map(p => p.key), ['fasad', 'stupeni', 'podokonnik', 'pol']);
});

test('all 7 zones exist and every zone has something to create', () => {
  assert.deepEqual(Data.ZONES.map(z => z.id), ['exterior', 'hall', 'living', 'kitchen', 'staircase', 'bathroom', 'bedroom']);
  Data.ZONES.forEach(z => assert.ok(Data.objectsInZone(z.id).length >= 2, z.id));
});

// ---- mobile / layout / fallback ------------------------------------------------------

test('layout mode: phones are compact (bottom sheets), tablets and desktops are wide', () => {
  [375, 390, 430, 767].forEach(w => assert.equal(State.layoutMode(w), 'compact', String(w)));
  [768, 1280, 1440, 1920].forEach(w => assert.equal(State.layoutMode(w), 'wide', String(w)));
});

test('view insets keep the house clear of the UI: caption on wide screens, sheets on phones', () => {
  assert.deepEqual(State.viewInsets('wide', { cardOpen: false, panelOpen: false }, { width: 1440, height: 900 }), { left: 350, right: 0, bottom: 0 });
  assert.equal(State.viewInsets('wide', { cardOpen: true, panelOpen: false }, { width: 1440, height: 900 }).right, 400);
  assert.equal(State.viewInsets('compact', { cardOpen: false, panelOpen: false }, { width: 390, height: 844 }).bottom, 203);
  assert.equal(State.viewInsets('compact', { cardOpen: true, panelOpen: false }, { width: 390, height: 844 }).bottom, 422);
});

test('portrait screens pull the camera back (capped), landscape keeps the composed view', () => {
  assert.equal(State.distanceScale(1.6, 38), 1);
  const phone = State.distanceScale(390 / 844, 48);
  assert.ok(phone > 1.3 && phone <= 2.2);
  assert.ok(State.distanceScale(0.3, 48) <= 2.2);
  const v = State.scaleView({ position: [10, 10, 10], target: [0, 0, 0] }, 2);
  assert.deepEqual(v.position, [20, 20, 20]);
});

test('WebGL detection: available, unavailable and throwing canvases', () => {
  const doc = ctx => ({ createElement: () => ({ getContext: ctx }) });
  assert.equal(State.canUseWebGL(doc(() => ({}))), true);
  assert.equal(State.canUseWebGL(doc(() => null)), false);
  assert.equal(State.canUseWebGL({ createElement: () => { throw new Error('no canvas'); } }), false);
});

test('the no-3D fallback in showroom.html links all 10 directions to the configurator contract', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'showroom.html'), 'utf8');
  const fallback = html.slice(html.indexOf('id="srFallback"'), html.indexOf('</section>', html.indexOf('id="srFallback"')));
  Data.PRODUCTS.forEach(p => {
    assert.ok(fallback.includes('href="' + Data.buildConfiguratorUrl(p.key) + '"'), p.key);
    assert.ok(fallback.includes('href="' + p.categoryHref + '"'), p.categoryHref);
  });
  assert.ok(html.includes('<noscript>'));
});

test('every site page links to the showroom from its main navigation', () => {
  const root = path.join(__dirname, '..');
  const pages = ['index.html', 'katalog.html'].concat(fs.readdirSync(path.join(root, 'categories')).map(f => 'categories/' + f));
  pages.forEach(page => {
    const html = fs.readFileSync(path.join(root, page), 'utf8');
    // The home page's masthead (its own nav) or the other pages' header.
    const start = html.includes('<nav class="mast-nav"') ? html.indexOf('<nav class="mast-nav"') : html.indexOf('<nav class="site-nav"');
    const nav = html.slice(start, html.indexOf('</nav>', start));
    assert.ok(nav.includes('href="/sayanmramor-site/showroom.html"'), page);
  });
});

// ---- entry from the configurator (?product=&stone=) ------------------------------

test('entry: every product key opens its main object -- its zone, camera on it, its card open', () => {
  Data.PRODUCT_KEYS.forEach(key => {
    const state = State.initialStateFromLocation('?product=' + key, '');
    const primary = Data.primaryObjectFor(key);
    assert.equal(state.selectedObjectId, primary.id, key);
    assert.equal(state.zone, primary.zone, key);
    const d = State.describe(state);
    assert.equal(d.card.objectId, primary.id);
    assert.deepEqual(d.cameraView, Data.objectView(primary), key + ': the camera frames the object, not the zone');
    assert.ok(d.markers.find(m => m.id === primary.id).selected);
  });
});

test('entry: the product lands on the honest object for it', () => {
  const at = key => State.initialStateFromLocation('?product=' + key, '').selectedObjectId;
  assert.equal(at('stoleshnitsa_kuhnya'), 'kitchen-counter');
  assert.equal(at('stoleshnitsa_vannaya'), 'bath-counter');
  assert.equal(at('lestnitsa'), 'staircase');
  assert.equal(at('stupeni'), 'entrance-steps');
  assert.equal(at('podokonnik'), 'living-sill');
  assert.equal(at('panno'), 'living-panno');
  assert.equal(at('pol'), 'living-floor');
  assert.equal(at('stena'), 'hall-wall');
  assert.equal(at('fasad'), 'facade');
});

test('entry: a valid stone is carried into every "Создать изделие" link, and survives moving around', () => {
  let state = State.initialStateFromLocation('?product=stoleshnitsa_kuhnya&stone=delicato-brown', '');
  assert.equal(state.stoneId, 'delicato-brown');
  assert.equal(State.describe(state).card.ctaHref, '/sayanmramor-calculator/sayanmramor-calculator.html?product=stoleshnitsa_kuhnya&stone=delicato-brown');
  state = State.reduce(state, { type: 'goOutside' });
  state = State.reduce(state, { type: 'selectObject', id: 'staircase' });
  assert.equal(State.describe(state).card.ctaHref, '/sayanmramor-calculator/sayanmramor-calculator.html?product=lestnitsa&stone=delicato-brown');
});

test('entry: no stone means none is invented; a malformed stone is dropped', () => {
  assert.equal(State.initialStateFromLocation('?product=pol', '').stoneId, null);
  ['', 'Delicato Brown', '../x', '<script>', 'a'.repeat(200), 'UPPER'].forEach(stone => {
    const state = State.initialStateFromLocation('?product=pol&stone=' + encodeURIComponent(stone), '');
    assert.equal(state.stoneId, null, stone);
    assert.equal(State.describe(state).card.ctaHref, '/sayanmramor-calculator/sayanmramor-calculator.html?product=pol');
  });
});

test('entry: an unknown/empty product opens the showroom as usual; a #zone deep link still works', () => {
  ['', '?product=', '?product=unknown', '?product=garbage&stone=delicato-brown', '?product=__proto__', '?foo=bar'].forEach(search => {
    const state = State.initialStateFromLocation(search, '');
    assert.equal(state.zone, 'exterior', search);
    assert.equal(state.selectedObjectId, null, search);
    assert.equal(State.describe(state).card, null, search);
  });
  assert.equal(State.initialStateFromLocation('', '#kitchen').zone, 'kitchen');
  assert.equal(State.initialStateFromLocation('?product=nope', '#bathroom').zone, 'bathroom');
  assert.equal(State.initialStateFromLocation('?product=lestnitsa', '#kitchen').zone, 'staircase', 'a valid product wins over the hash');
});

test('entry is only a starting point: the client can leave the object, the zone and go outside', () => {
  let state = State.initialStateFromLocation('?product=stoleshnitsa_vannaya&stone=delicato-brown', '');
  state = State.reduce(state, { type: 'closeCard' });
  assert.equal(state.selectedObjectId, null);
  state = State.reduce(state, { type: 'goToZone', zone: 'living' });
  assert.equal(state.zone, 'living');
  state = State.reduce(state, { type: 'goOutside' });
  assert.equal(state.zone, 'exterior');
  assert.equal(state.stoneId, 'delicato-brown');
});

test('locationFor: zone as #hash, the carried stone as ?stone, the product entry not repeated', () => {
  assert.equal(State.locationFor(Object.assign({}, State.INITIAL)), '');
  assert.equal(State.locationFor(Object.assign({}, State.INITIAL, { zone: 'kitchen' })), '#kitchen');
  assert.equal(State.locationFor(Object.assign({}, State.INITIAL, { zone: 'kitchen', stoneId: 'delicato-brown' })), '?stone=delicato-brown#kitchen');
  const back = State.initialStateFromLocation('?stone=delicato-brown', '#kitchen');
  assert.equal(back.zone, 'kitchen');
  assert.equal(back.stoneId, 'delicato-brown', 'a reload keeps the zone and the stone');
});

test('deep link to an object: #zone/object opens its card there; the address bar follows the open card', () => {
  assert.equal(State.objectFromHash('#kitchen/kitchen-island'), 'kitchen-island');
  assert.equal(State.zoneFromHash('#kitchen/kitchen-island'), 'kitchen');
  assert.equal(State.objectFromHash('#kitchen'), null);
  assert.equal(State.objectFromHash('#bathroom/kitchen-island'), null, 'an object is only found in its own zone');
  assert.equal(State.objectFromHash('#kitchen/nope'), null);
  const s = State.initialStateFromLocation('?stone=delicato-brown', '#kitchen/kitchen-island');
  assert.deepEqual([s.zone, s.selectedObjectId, s.stoneId], ['kitchen', 'kitchen-island', 'delicato-brown']);
  assert.equal(State.describe(s).card.objectId, 'kitchen-island');
  assert.equal(State.locationFor(s), '?stone=delicato-brown#kitchen/kitchen-island');
  assert.equal(State.locationFor(State.reduce(s, { type: 'closeCard' })), '?stone=delicato-brown#kitchen');
  assert.equal(State.locationFor(State.reduce(State.INITIAL, { type: 'selectObject', id: 'facade' })), '#exterior/facade');
  assert.equal(State.initialStateFromLocation('', '#exterior/facade').selectedObjectId, 'facade');
  assert.equal(State.initialStateFromLocation('?product=lestnitsa', '#kitchen/kitchen-island').zone, 'staircase', 'a valid product still wins');
  // Every object's own link brings it back.
  Data.OBJECTS.forEach(o => {
    const at = State.initialStateFromLocation('', State.locationFor(State.reduce(State.INITIAL, { type: 'selectObject', id: o.id })));
    assert.equal(at.selectedObjectId, o.id, o.id);
  });
});

test('«Связаться»: one sheet at a time with the card and «Все изделия»; moving around closes it; it keeps the house clear', () => {
  let s = State.reduce(State.initialStateFromLocation('', '#kitchen/kitchen-island'), { type: 'openContact' });
  assert.deepEqual([s.contactOpen, s.selectedObjectId, s.panelOpen, s.zone], [true, null, false, 'kitchen']);
  assert.equal(State.describe(s).contactOpen, true);
  assert.equal(State.reduce(s, { type: 'openPanel' }).contactOpen, false);
  assert.equal(State.reduce(State.reduce(State.INITIAL, { type: 'openPanel' }), { type: 'openContact' }).panelOpen, false);
  assert.equal(State.reduce(s, { type: 'selectObject', id: 'bath-sill' }).contactOpen, false);
  assert.equal(State.reduce(s, { type: 'goToZone', zone: 'hall' }).contactOpen, false);
  assert.equal(State.reduce(s, { type: 'goOutside' }).contactOpen, false);
  assert.equal(State.reduce(s, { type: 'closeContact' }).contactOpen, false);
  assert.equal(State.INITIAL.contactOpen, false);
  assert.equal(State.viewInsets('wide', { cardOpen: false, panelOpen: false, contactOpen: true }, { width: 1440, height: 900 }).right, 380);
  assert.equal(State.viewInsets('compact', { cardOpen: false, panelOpen: false, contactOpen: true }, { width: 390, height: 844 }).bottom, 422);
});

test('showroom.html: «Связаться» with the phone and Telegram, «Поделиться» in the card, the contacts in the no-3D fallback too', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'showroom.html'), 'utf8');
  assert.match(html, /<button type="button" class="sr-btn sr-btn-ghost sr-btn-contact" id="srContactBtn" aria-controls="srContact" aria-expanded="false" aria-label="Связаться">/);
  const sheet = html.slice(html.indexOf('id="srContact"'), html.indexOf('</aside>', html.indexOf('id="srContact"')));
  assert.match(sheet, /href="tel:\+74952155145"/);
  assert.match(sheet, /href="https:\/\/t\.me\/TeaN_SayanMramor" target="_blank" rel="noopener"/);
  assert.match(html, /<button type="button" class="sr-share" id="srCardShare">/);
  const fallback = html.slice(html.indexOf('id="srFallback"'), html.indexOf('</section>', html.indexOf('id="srFallback"')));
  assert.match(fallback, /tel:\+74952155145[\s\S]*t\.me\/TeaN_SayanMramor/);
});

// ---- the stone palette ---------------------------------------------------------

const Photos = require('../js/showroom/stone-photos.js');
const STONE_FAMILY = {
  limestone: 'limestone', 'limestone-light': 'limestone', paving: 'limestone',
  'steel-grey': 'steel-grey', 'steel-grey-honed': 'steel-grey',
  'viscont-white': 'viscont-white', 'calacatta-nova': 'calacatta-nova', majestic: 'majestic',
  'onice-crystal-black': 'onice-crystal-black', panda: 'panda', 'white-crystal': 'white-crystal', 'sahara-noir': 'sahara-noir',
};
const NOT_STONE = new Set(['graphite', 'poche', 'grout', 'plaster', 'wood', 'wood-dark', 'wood-floor', 'cabinet', 'fabric', 'fabric-light', 'rug', 'shade',
  'metal', 'metal-dark', 'steel', 'hob-ring', 'glass', 'glass-smoke', 'glass-black', 'ceramic', 'basin', 'mirror', 'lamp', 'decor', 'base',
  // the furniture of 2026-12-21 (furniture.js)
  'oak', 'walnut', 'boucle', 'boucle-light', 'linen', 'sheet', 'velvet', 'leather', 'clay', 'ink', 'rug-dark', 'concrete', 'earth', 'leaf', 'blade', 'twig', 'flame', 'bronze']);
const ofObject = id => parts.filter(p => p.object === id);

test('one house, one set of stones: our limestone, Steel Grey, Viscont White, Calacatta Nova, Majestic, and (2026-11-08) Onice Crystal Black, Panda, White Crystal, Sahara Noir', () => {
  const families = new Set();
  parts.filter(p => p.mat).forEach(p => {
    assert.ok(STONE_FAMILY[p.mat] || NOT_STONE.has(p.mat), 'unexpected material ' + p.mat);
    if (STONE_FAMILY[p.mat]) families.add(STONE_FAMILY[p.mat]);
  });
  assert.deepEqual(Array.from(families).sort(), ['calacatta-nova', 'limestone', 'majestic', 'onice-crystal-black', 'panda', 'sahara-noir', 'steel-grey', 'viscont-white', 'white-crystal']);
});

test('each stone is where the concept puts it', () => {
  // The facades are our own limestone -- never a supplier photo.
  ['gf-south', 'gf-west', 'gf-north', 'gf-east', 'uf-south', 'uf-east', 'uf-north', 'uf-west'].forEach(g => {
    const clad = parts.filter(p => p.group === g && p.kind === 'cladding' && STONE_FAMILY[p.mat] === 'limestone');
    assert.ok(clad.length > 0, g);
    clad.forEach(p => assert.ok(!p.photos && !p.photo, g + ' facade uses no photo'));
  });
  ofObject('facade').filter(p => p.kind === 'cladding').forEach(p => assert.equal(p.mat, 'limestone'));
  // Steel Grey: plinth, outside steps, outside sills.
  ofObject('entrance-steps').forEach(p => assert.equal(STONE_FAMILY[p.mat], 'steel-grey', 'entrance steps'));
  ofObject('exterior-sills').forEach(p => assert.equal(p.mat, 'steel-grey'));
  // Viscont White: the kitchen; Calacatta Nova: the bathroom; Majestic: the feature wall only.
  ['kitchen-counter', 'kitchen-island', 'kitchen-bar', 'kitchen-backsplash'].forEach(id => ofObject(id).forEach(p => assert.equal(p.mat, 'viscont-white', id)));
  ['bath-counter', 'bath-wall', 'bath-sill'].forEach(id => ofObject(id).filter(p => p.mat !== 'grout').forEach(p => assert.equal(p.mat, 'calacatta-nova', id)));
  parts.filter(p => p.mat === 'majestic').forEach(p => assert.equal(p.object, 'living-panno', 'Majestic stays the one accent'));
  assert.ok(ofObject('living-panno').some(p => p.mat === 'majestic'));
  // Floors: warm oak boards in the living room and upstairs, never the facade limestone; the hall's is White Crystal
  // (2026-11-08), the bathroom's Calacatta Nova.
  ofObject('living-floor').forEach(p => assert.equal(p.mat, 'wood-floor', 'living-floor'));
  ofObject('hall-floor').forEach(p => assert.equal(p.mat, 'white-crystal', 'hall-floor'));
  ofObject('bath-floor').forEach(p => assert.equal(p.mat, 'calacatta-nova'));
  parts.filter(p => p.kind === 'cladding' && p.plane === 'y' && p.normal > 0 && ['gf-floors', 'uf-interior'].includes(p.group))
    .forEach(p => assert.ok(['wood-floor', 'calacatta-nova', 'white-crystal'].includes(p.mat), 'indoor floor ' + p.mat));
  // The owner's stones, each where he asked (2026-11-08): the hall wall in onyx, the bedroom wall in Panda, the stair in Sahara Noir.
  ofObject('hall-wall').filter(p => p.mat !== 'grout').forEach(p => assert.equal(p.mat, 'onice-crystal-black', 'hall-wall'));
  ofObject('bedroom-wall').filter(p => p.mat !== 'grout').forEach(p => assert.equal(p.mat, 'panda', 'bedroom-wall'));
  ['staircase', 'staircase-steps'].forEach(id => ofObject(id).forEach(p => assert.equal(p.mat, 'sahara-noir', id)));
});

// The w x h a photo is laid over, as the renderer measures it.
function photoUses() {
  const uses = [];
  parts.forEach(p => {
    if (p.kind === 'box' && p.photo) {
      const area = p.photo.area || p;
      const d = [0, 1, 2].map(i => area.max[i] - area.min[i]), plane = p.photo.plane || 'y';
      const [w, h] = plane === 'y' ? [d[0], d[2]] : plane === 'x' ? [d[2], d[1]] : [d[0], d[1]];
      uses.push({ part: p, spec: p.photo, w, h });
    }
    if (p.kind === 'cladding' && p.photos) {
      const slabs = House.claddingSlabs(p);
      assert.equal(p.photos.length, slabs.length, 'one photo per slab: ' + p.mat);
      slabs.forEach((r, i) => uses.push({ part: p, spec: p.photos[i], w: r.a1 - r.a0, h: r.b1 - r.b0 }));
    }
  });
  return uses;
}

test('slab photos: real Venezia Stone slabs of the agreed bundles, each region lies on the stone at true scale', () => {
  const uses = photoUses();
  assert.ok(uses.length >= 15);
  uses.forEach(({ part, spec, w, h }) => {
    const photo = Photos.PHOTOS[spec.src];
    assert.ok(photo && photo.kind === 'slab', spec.src);
    assert.equal(photo.stone, part.mat, spec.src + ' is ' + part.mat);
    const { region, size } = Photos.photoMap(spec, w, h);
    assert.ok(region[0] >= -1e-6 && region[1] >= -1e-6 && region[2] <= size[0] + 1e-6 && region[3] <= size[1] + 1e-6,
      spec.src + ' region ' + region.map(x => x.toFixed(3)) + ' outside ' + size.map(x => x.toFixed(3)));
    const s = spec.scale || 1;
    assert.ok(s > 0.9 && s <= 1, 'true scale (within 10%)');
  });
  const bundles = mat => new Set(uses.filter(u => u.part.mat === mat).map(u => Photos.PHOTOS[u.spec.src].bundle));
  assert.deepEqual(Array.from(bundles('viscont-white')), ['BLK10421']);
  assert.deepEqual(Array.from(bundles('calacatta-nova')), ['BLP03755']);
  assert.deepEqual(Array.from(bundles('majestic')), ['BLM17290']);
  assert.deepEqual(Array.from(bundles('onice-crystal-black')), ['BLM21003']);
  assert.deepEqual(Array.from(bundles('panda')), ['BLP02711']);
  assert.deepEqual(Array.from(bundles('white-crystal')), ['BLM25352']);
  assert.deepEqual(Array.from(bundles('sahara-noir')), ['BLM23430']);
  // The kitchen's waves all run along the worktop and the island.
  uses.filter(u => u.part.mat === 'viscont-white' && (u.spec.plane || 'y') === 'y').forEach(u => assert.ok([0, 180].includes(u.spec.rotate || 0)));
});

test('the Majestic bookmatch: two consecutive slabs, full height, their mirrored top edges meeting on the axis', () => {
  const wall = ofObject('living-panno').find(p => p.kind === 'cladding');
  const slabs = House.claddingSlabs(wall);
  assert.equal(slabs.length, 2);
  assert.ok(Math.abs((slabs[0].a1 - slabs[0].a0) - (slabs[1].a1 - slabs[1].a0)) < 1e-9, 'two equal halves');
  slabs.forEach(r => assert.ok(r.b1 - r.b0 > 2.9, 'full height'));
  const [right, left] = wall.photos;   // slab 0 is on the viewer's right (+x wall, seen looking toward -x)
  assert.deepEqual([left.src, right.src], ['majestic-M0491372', 'majestic-M0491373']);
  assert.deepEqual([left.rotate, right.rotate], [90, 270], 'turned opposite ways');
  assert.equal(Photos.PHOTOS[left.src].party, Photos.PHOTOS[right.src].party);
  assert.equal(Photos.PHOTOS[left.src].bundle, Photos.PHOTOS[right.src].bundle);
  // Both slabs' top edges (photo y = 0, texture v = 1) run along the axis.
  const w = slabs[0].a1 - slabs[0].a0, h = slabs[0].b1 - slabs[0].b0;
  const L = Photos.photoMap(left, w, h), R = Photos.photoMap(right, w, h);
  [0.1, 0.5, 0.9].forEach(t => {
    assert.ok(Math.abs(L.uv(w, h * t)[1] - 1) < 1e-9, 'left half: top edge at the axis');
    assert.ok(Math.abs(R.uv(0, h * t)[1] - 1) < 1e-9, 'right half: top edge at the axis');
  });
});

test('stone assets: every shipped photo is in the manifest and used, with its source recorded', () => {
  const dir = path.join(__dirname, '..', 'assets', 'showroom', 'stone');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.webp')).sort();
  assert.deepEqual(files, Object.keys(Photos.PHOTOS).map(k => k + '.webp').sort());
  const used = new Set(photoUses().map(u => u.spec.src));
  Object.entries(Photos.PHOTOS).forEach(([key, p]) => {
    assert.ok(p.source.startsWith('https://storage.yandexcloud.net/venezia-photo/') && p.page.startsWith('https://veneziastone.com/'), key);
    if (p.kind === 'slab') assert.ok(used.has(key), key + ' is laid somewhere');
    const size = fs.statSync(path.join(dir, key + '.webp')).size;
    assert.ok(size < 2.5 * 1024 * 1024, key + ' is optimised');
  });
  const sources = fs.readFileSync(path.join(dir, 'SOURCES.md'), 'utf8');
  Object.keys(Photos.PHOTOS).forEach(key => assert.ok(sources.includes(key), 'SOURCES.md lists ' + key));
});

test('stone photos load zone by zone: the outside needs only Steel Grey, every zone lists the stones of its objects', () => {
  const photoStones = new Set(Object.values(Photos.PHOTOS).map(p => p.stone));
  const listed = new Set();
  Data.ZONES.forEach(z => {
    assert.ok(Array.isArray(z.stones) && z.stones.length > 0, z.id);
    z.stones.forEach(s => { assert.ok(photoStones.has(s), z.id + ': ' + s); listed.add(s); });
    Data.objectsInZone(z.id).forEach(o => ofObject(o.id).forEach(p => {
      const family = STONE_FAMILY[p.mat];
      if (family && family !== 'limestone') assert.ok(z.stones.includes(family), z.id + ' / ' + o.id + ': ' + family);
    }));
  });
  assert.deepEqual(Data.zoneById('exterior').stones, ['steel-grey']);
  // Every stone the house shows is reached by some zone (the background preload loads them all).
  parts.forEach(p => { const f = STONE_FAMILY[p.mat]; if (f && f !== 'limestone') assert.ok(listed.has(f), f); });
});

test('floors: wide oak boards in the living room and upstairs, large marble slabs in the hall and the bathroom', () => {
  const boards = parts.filter(p => p.kind === 'cladding' && p.mat === 'wood-floor');
  assert.ok(boards.some(p => p.object === 'living-floor') && boards.some(p => p.group === 'uf-interior') && !boards.some(p => p.object === 'hall-floor'));
  // The hall (2026-11-08): large-format White Crystal, every piece from its own region of one of three consecutive slabs.
  const hall = ofObject('hall-floor').filter(p => p.kind === 'cladding');
  assert.ok(hall.length >= 3);
  hall.forEach(p => {
    assert.ok(p.module[0] >= 1.2 && p.module[1] >= 0.8, 'large format: ' + p.module);
    assert.equal(p.photos.length, House.claddingSlabs(p).length, 'one photo per piece');
    assert.deepEqual([...new Set(p.photos.map(ph => ph.src))].sort(), ['white-crystal-M0632071', 'white-crystal-M0632072', 'white-crystal-M0632073']);
  });
  boards.forEach(p => {
    assert.ok(p.module[0] >= 1.8 && p.module[1] >= 0.18 && p.module[1] <= 0.25, 'wide long boards');
    assert.ok(p.stagger > 0 && p.stagger !== 0.5, 'a loose running bond');
  });
  const bath = ofObject('bath-floor').find(p => p.kind === 'cladding');
  assert.ok(bath.module[0] >= 1.2 && bath.module[1] >= 1.2, 'large-format slabs, few joints');
  assert.equal(House.claddingSlabs(bath).length, 9);
  bath.photos.forEach(ph => assert.equal(Photos.PHOTOS[ph.src].bundle, 'BLP03755'));
});

test('outside window sills: Steel Grey pieces with real thickness, a projection and visible ends', () => {
  const faces = { 'gf-north': ['z', -5, -1], 'gf-east': ['x', 7, 1], 'uf-south': ['z', 6.5, 1], 'uf-east': ['x', 3.5, 1], 'uf-west': ['x', -8.5, -1] };
  Object.entries(faces).forEach(([group, [axis, face, out]]) => {
    const sills = parts.filter(p => p.group === group && p.kind === 'box' && p.mat === 'steel-grey');
    assert.ok(sills.length >= 1, group + ' has stone sills');
    const frames = parts.filter(p => p.group === group && p.kind === 'box' && p.mat === 'limestone-light');
    sills.forEach(sill => {
      const t = sill.max[1] - sill.min[1];
      assert.ok(t >= 0.06 && t <= 0.1, group + ' sill thickness ' + t);
      const i = axis === 'z' ? 2 : 0, along = axis === 'z' ? 0 : 2;
      const proj = out > 0 ? sill.max[i] - face : face - sill.min[i];
      assert.ok(proj >= 0.35, group + ' sill projects ' + proj.toFixed(2));
      const jambs = frames.filter(f => f.min[1] <= sill.max[1] + 0.01 && f.min[1] >= sill.max[1] - 0.01 && f.max[1] - f.min[1] > 0.5 &&
        f.min[along] >= sill.min[along] - 1e-9 && f.max[along] <= sill.max[along] + 1e-9);
      assert.ok(jambs.length >= 2, group + ': the jambs stand on the sill');
      const frameFront = Math.max(...jambs.map(f => (out > 0 ? f.max[i] : -f.min[i])));
      assert.ok((out > 0 ? sill.max[i] : -sill.min[i]) > frameFront + 0.05, group + ': the sill stands proud of its frame');
      assert.ok(Math.min(...jambs.map(f => f.min[along])) - sill.min[along] >= 0.05, group + ': its end shows past the frame');
    });
  });
});

test('kitchen: an undermount sink cut into the worktop, a flush hob, real fronts, proper bar stools', () => {
  const top = ofObject('kitchen-counter').filter(p => p.max[1] === 1.35);
  // Nothing covers the sink opening: the stone is cut round it.
  const sink = { x: 4.1, z: -4.37 };
  assert.ok(!top.some(p => sink.x > p.min[0] && sink.x < p.max[0] && sink.z > p.min[2] && sink.z < p.max[2]), 'the worktop is open over the sink');
  const areaPieces = top.filter(p => p.photo && p.photo.area);
  assert.ok(areaPieces.length >= 4 && areaPieces.every(p => p.photo.area === areaPieces[0].photo.area), 'one pattern across the cut');
  const steel = parts.filter(p => p.mat === 'steel' && p.kind === 'box' && p.min[0] >= 3.68 && p.max[0] <= 4.52 && p.min[2] >= -4.57 && p.max[2] <= -4.18);
  assert.ok(steel.length >= 5, 'a steel bowl: four walls and a bottom');
  assert.ok(Math.min(...steel.map(p => p.min[1])) < 1.2, 'a deep bowl under the stone');
  const hob = parts.find(p => p.mat === 'glass-black' && p.kind === 'box' && p.max[1] - p.min[1] < 0.01 && p.min[1] === 1.35);
  assert.ok(hob, 'a thin glass-ceramic hob on the stone');
  assert.equal(parts.filter(p => p.kind === 'cyl' && p.mat === 'hob-ring').length, 4, 'four cooking zones');
  const doors = parts.filter(p => p.group === 'gf-interior' && p.kind === 'box' && ['walnut', 'cabinet'].includes(p.mat) && Math.abs((p.max[2] - p.min[2]) - 0.02) < 1e-9);
  assert.ok(doors.length >= 15, 'separate fronts, not one block');
  // Four slim legs from the floor to each seat (2026-12-21: turned bronze, in the stool's own frame).
  const legs = parts.filter(p => p.kind === 'sweep' && p.mat === 'bronze' && p.piece && Math.abs(p.piece[2] + 1.36) < 0.02 && p.path.length === 2 && p.path[0][1] === 0);
  assert.equal(legs.length, 12, 'three stools on four legs');
  assert.ok(!parts.some(p => p.kind === 'cyl' && p.group === 'gf-interior' && p.base[2] === -1.35), 'no cylinder stools left');
});

test('every marker is in plain view from its zone camera on a phone, a tablet and a desktop', () => {
  Data.ZONES.forEach(zone => {
    const solids = parts.filter(p => !zone.hide.includes(p.group) && ['box', 'cladding'].includes(p.kind) && !['glass', 'glass-smoke', 'lamp'].includes(p.mat));
    Data.objectsInZone(zone.id).forEach(obj => [390 / 760, 0.95, 1.6].forEach(aspect => {
      const o = State.scaleView(zone.view, State.distanceScale(aspect, 38)).position, a = obj.anchor;
      const d = a.map((x, i) => x - o[i]), len = Math.hypot(...d);
      const blocker = solids.find(p => {
        if (p.object === obj.id) return false;
        const b = House.partBounds(p);
        let t0 = 0, t1 = 1;
        for (let i = 0; i < 3; i++) {
          if (Math.abs(d[i]) < 1e-12) { if (o[i] < b.min[i] || o[i] > b.max[i]) return false; continue; }
          let ta = (b.min[i] - o[i]) / d[i], tb = (b.max[i] - o[i]) / d[i];
          if (ta > tb) [ta, tb] = [tb, ta];
          t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
          if (t0 > t1) return false;
        }
        return t0 < 1 - 0.12 / len;
      });
      assert.ok(!blocker, obj.id + ' hidden by ' + (blocker && blocker.group + ' ' + blocker.mat) + ' at aspect ' + aspect.toFixed(2));
    }));
  });
});

// Two faces in one plane, facing the same way, overlapping, and not covered
// by a third solid: the geometric cause of flickering (z-fighting).
function coplanarFaces() {
  const solids = parts.filter(p => p.kind === 'box' || p.kind === 'cladding');
  const bounds = solids.map(p => House.partBounds(p));
  const faces = new Map();
  solids.forEach((p, idx) => {
    const b = bounds[idx];
    for (let ax = 0; ax < 3; ax++) {
      [[-1, b.min[ax]], [1, b.max[ax]]].forEach(([dir, at]) => {
        // A cladding shows only its face; its back sits on its bed.
        if (p.kind === 'cladding' && (ax !== { x: 0, y: 1, z: 2 }[p.plane] || dir !== p.normal)) return;
        const key = ax + '|' + dir + '|' + Math.round(at * 1e4);
        if (!faces.has(key)) faces.set(key, []);
        faces.get(key).push({ idx, ax, dir, at });
      });
    }
  });
  const covered = (pt, skip) => bounds.some((b, i) => !skip.includes(i) && [0, 1, 2].every(k => pt[k] > b.min[k] + 1e-6 && pt[k] < b.max[k] - 1e-6));
  const found = [];
  faces.forEach(list => {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const A = list[i], C = list[j];
        const o = [0, 1, 2].filter(k => k !== A.ax);
        const lo = o.map(k => Math.max(bounds[A.idx].min[k], bounds[C.idx].min[k]));
        const hi = o.map(k => Math.min(bounds[A.idx].max[k], bounds[C.idx].max[k]));
        if (hi[0] - lo[0] < 1e-4 || hi[1] - lo[1] < 1e-4) continue;
        // Sample the overlap just in front of the faces; a point no third solid covers is visible.
        const fr = [0.13, 0.37, 0.61, 0.89];
        const visible = fr.some(s => fr.some(t => {
          const pt = [0, 0, 0];
          pt[A.ax] = A.at + A.dir * 0.002;
          pt[o[0]] = lo[0] + (hi[0] - lo[0]) * s;
          pt[o[1]] = lo[1] + (hi[1] - lo[1]) * t;
          return !covered(pt, [A.idx, C.idx]);
        }));
        if (visible) found.push(solids[A.idx].group + ':' + solids[A.idx].mat + ' / ' + solids[C.idx].group + ':' + solids[C.idx].mat + ' at ' + 'xyz'[A.ax] + '=' + A.at.toFixed(3));
      }
    }
  });
  return found;
}

test('no two visible surfaces share a plane (walls meet at corners, cladding, niche, belt, frames)', () => {
  assert.deepEqual(coplanarFaces(), []);
});

test('the coplanar-face check catches a wall face laid over another', () => {
  const { FF1, SLAB } = House.LEVELS;
  const extra = { kind: 'box', min: [-6.94, FF1, 4.7], max: [-6.7, SLAB, 5.0], mat: 'plaster', group: 'gf-south' };
  parts.push(extra);
  try { assert.ok(coplanarFaces().length > 0); } finally { parts.pop(); }
});

// ---- the fireplace in the living room ---------------------------------------------

test('the fireplace: a showroom object in the living room, «Камины», its card opens the configurator on kaminy', () => {
  const o = Data.objectById('living-fireplace');
  assert.deepEqual([o.productKey, o.zone, o.primary], ['kaminy', 'living', true]);
  assert.equal(Data.primaryObjectFor('kaminy'), o);
  const d = State.describe(State.reduce(State.initialState(), { type: 'selectObject', id: 'living-fireplace' }));
  assert.equal(d.zone.id, 'living');
  assert.equal(d.card.productLabel, 'Камины');
  assert.equal(d.card.title, 'Каминный портал');
  assert.equal(d.card.ctaHref, '/sayanmramor-calculator/sayanmramor-calculator.html?product=kaminy');
  assert.equal(d.card.categoryHref, '/sayanmramor-site/categories/kaminy.html');
  // The other living-room objects are all still there.
  assert.deepEqual(Data.objectsInZone('living').map(x => x.id), ['living-floor', 'living-panno', 'living-sill', 'living-fireplace']);
});

test('the fireplace stands on the floor, centred on the Majestic wall, in front of it -- the panno stays visible around it', () => {
  const { FF1 } = House.LEVELS;
  const box = ids => {
    const b = ids.map(p => House.partBounds(p));
    return { min: [0, 1, 2].map(i => Math.min(...b.map(x => x.min[i]))), max: [0, 1, 2].map(i => Math.max(...b.map(x => x.max[i]))) };
  };
  const fire = box(ofObject('living-fireplace'));
  const panno = box(ofObject('living-panno'));
  const pannoFace = panno.max[0];
  // Centred on the wall's axis (the bookmatch axis), standing on the floor boards.
  const axis = (panno.min[2] + panno.max[2]) / 2;
  assert.ok(Math.abs((fire.min[2] + fire.max[2]) / 2 - axis) < 1e-6, 'centred on the panno axis');
  assert.ok(Math.abs(fire.min[1] - (FF1 + 0.02)) < 1e-9, 'on the floor');
  // In front of the panno, touching it, never inside it.
  assert.ok(Math.abs(fire.min[0] - pannoFace) < 1e-9, 'against the panno face');
  ofObject('living-fireplace').forEach(p => assert.ok(House.partBounds(p).min[0] >= pannoFace - 1e-9, 'nothing inside the wall'));
  // Not massive: the Majestic shows above it and on both sides.
  assert.ok(panno.max[1] - fire.max[1] > 1.8, 'panno visible above the shelf');
  assert.ok(fire.min[2] - panno.min[2] > 0.9 && panno.max[2] - fire.max[2] > 0.9, 'panno visible on both sides');
  assert.ok(fire.max[2] - fire.min[2] < 1.7, 'about 1.5 m wide');
  // Our light limestone round a dark firebox; the Majestic stays the one accent.
  assert.deepEqual([...new Set(ofObject('living-fireplace').map(p => p.mat))].sort(), ['limestone-light', 'poche']);
});

test('the fireplace replaced the low stone console, and the sofa faces it', () => {
  // No limestone box is left floating on the feature wall where the console was.
  const console = parts.filter(p => p.kind === 'box' && p.group === 'gf-interior' && p.mat === 'limestone-light' && !p.object &&
    House.partBounds(p).min[0] < 1.2 && House.partBounds(p).min[2] > 1.05 && House.partBounds(p).max[2] < 4.7);
  assert.deepEqual(console, []);
  // The sofa: the upholstered base across the room, its middle on the fireplace's axis.
  const fire = ofObject('living-fireplace').map(p => House.partBounds(p));
  const zc = (Math.min(...fire.map(b => b.min[2])) + Math.max(...fire.map(b => b.max[2]))) / 2;
  // It is one long bend (2026-12-21): the widest upholstered sweep of the living room.
  const seat = parts.filter(p => p.mat === 'boucle' && p.kind === 'sweep' && p.group === 'gf-interior' && p.piece[0] > 1.2 && p.piece[2] > 0)
    .sort((p, q) => (House.partBounds(q).max[2] - House.partBounds(q).min[2]) - (House.partBounds(p).max[2] - House.partBounds(p).min[2]))[0];
  const b = House.partBounds(seat);
  assert.ok(b.min[0] > Math.max(...fire.map(x => x.max[0])), 'across the room');
  assert.ok(Math.abs((b.min[2] + b.max[2]) / 2 - zc) < 0.15, 'facing the fireplace');
});

test('«Утро | Вечер»: two lights to choose from in the showroom\'s header, morning first (2026-11-08)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'showroom.html'), 'utf8');
  const group = html.slice(html.indexOf('<div class="sr-light"'), html.indexOf('</div>', html.indexOf('<div class="sr-light"')));
  assert.match(group, /role="group" aria-label="Освещение"/);
  const buttons = [...group.matchAll(/<button type="button" class="sr-light-btn" data-look="(\w+)" aria-pressed="(true|false)" aria-label="([^"]+)">/g)].map(m => m.slice(1));
  assert.deepEqual(buttons, [['morning', 'true', 'Утро'], ['evening', 'false', 'Вечер']]);
  const scene = fs.readFileSync(path.join(__dirname, '..', 'js', 'showroom', 'showroom-scene.js'), 'utf8');
  assert.match(scene, /export const LOOKS = \{\s*morning: \{/);
  assert.match(scene, /look = 'morning'/, 'morning by default');
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'showroom', 'showroom-app.js'), 'utf8');
  assert.match(app, /localStorage\.getItem\(LIGHT_KEY\) === 'evening'/, 'the last choice is remembered');
});

test('«Утро» and «Вечер» flow into each other (2026-11-08): everything moves a little every frame, the reflections too -- one studio for both, no step', () => {
  const scene = fs.readFileSync(path.join(__dirname, '..', 'js', 'showroom', 'showroom-scene.js'), 'utf8');
  assert.match(scene, /const LOOK_FADE_MS = \d{3,4};/);
  const share = name => +scene.match(new RegExp(name + ': \\{\\s*envScale: ([\\d.]+)'))[1];
  assert.ok(share('evening') < share('morning'), 'the evening is the same studio, dimmer');
  assert.equal((scene.match(/= buildEnvironment\(/g) || []).length, 1, 'one studio is built, not one per look or per step');
  assert.doesNotMatch(scene, /scene\.environment = studio\w*\(/, 'the studio is never swapped');
  assert.match(scene, /prefers-reduced-motion: reduce/, 'a visitor who asks for less motion gets the change at once');
  assert.match(scene, /requestAnimationFrame\(lookStep\)/);
  // The flow asks for frames only; the markers are not asked about occlusion on every frame of it.
  const app = fs.readFileSync(path.join(__dirname, '..', 'js', 'showroom', 'showroom-app.js'), 'utf8');
  assert.match(app, /onRedraw: \(\) => requestRender\(\)/);
});

test('the hall wall is onyx in a four-way bookmatch, the bedroom wall two large Panda slabs (the owner, 2026-11-08)', () => {
  const wall = ofObject('hall-wall').find(p => p.kind === 'cladding');
  const slabs = House.claddingSlabs(wall);
  assert.equal(slabs.length, 4, 'four slabs, two by two');
  assert.deepEqual([...new Set(slabs.map(r => r.a0.toFixed(3)))].length, 2);
  assert.deepEqual(wall.photos.map(ph => ph.src), ['onice-crystal-black-M0553069', 'onice-crystal-black-M0553068', 'onice-crystal-black-M0553066', 'onice-crystal-black-M0553067']);
  // Four consecutive slabs of one bundle...
  assert.deepEqual(wall.photos.map(ph => Photos.PHOTOS[ph.src].bundle), ['BLM21003', 'BLM21003', 'BLM21003', 'BLM21003']);
  assert.deepEqual(wall.photos.map(ph => ph.src.slice(-7)).sort(), ['0553066', '0553067', '0553068', '0553069']);
  // ...mirrored across both joints: the lower row is turned over top to bottom, the right column left to right,
  // and every piece is taken from the same place (the photo's lower right corner), so the pattern meets in the middle.
  const flips = wall.photos.map(ph => [(ph.rotate === 180) !== !!ph.mirror, (ph.rotate === 180)]);   // [left-right flipped, top-bottom flipped]
  // lower left, lower right, upper left, upper right (claddingSlabs lays the lower row first)
  assert.deepEqual(flips, [[false, true], [true, true], [false, false], [true, false]]);
  assert.deepEqual(wall.photos.map(ph => ph.offset), [['end', 'end'], ['end', 'end'], ['end', 'end'], ['end', 'end']]);

  const panda = ofObject('bedroom-wall').find(p => p.kind === 'cladding');
  assert.equal(House.claddingSlabs(panda).length, 2, 'two large slabs, not pieces');
  House.claddingSlabs(panda).forEach(r => assert.ok(r.a1 - r.a0 > 1.8 && r.b1 - r.b0 > 2.4, 'each slab is large format'));
  assert.deepEqual(panda.photos.map(ph => ph.src), ['panda-P0471513', 'panda-P0471514']);
  // A bookmatch with one picture across the joint: the first slab (at the viewer's right, the lower z) turned 270 degrees,
  // the second (at the left) 90, their photographed edges meeting at the joint -- the pair was chosen by comparing the
  // edge columns of the photographs over every turn and flip (2026-11-08, the owner: «единый рисунок»).
  assert.deepEqual(panda.photos.map(ph => [ph.rotate, !!ph.mirror]), [[270, false], [90, false]]);
  assert.deepEqual(panda.photos.map(ph => ph.offset), [[0.115, 0], [0, 0]]);
});

test('the hall-floor marker stands on the marble, not on the rug (the owner, 2026-11-08)', () => {
  const o = Data.objectById('hall-floor');
  const rugs = parts.filter(p => /^rug/.test(p.mat) && p.group === 'gf-interior').map(p => House.partBounds(p));
  assert.ok(rugs.length >= 1);
  rugs.forEach(r => assert.ok(!(o.anchor[0] > r.min[0] - 0.15 && o.anchor[0] < r.max[0] + 0.15 && o.anchor[2] > r.min[2] - 0.15 && o.anchor[2] < r.max[2] + 0.15), 'the marker is over a rug'));
  // and clear of the furniture standing on the floor
  parts.filter(p => p.group === 'gf-interior' && p.kind !== 'joints' && p.kind !== 'cladding').map(p => Object.assign({ mat: p.mat }, House.partBounds(p)))
    .filter(p => p.min[1] < 0.6 && p.max[1] > 0.55 && p.min[0] > -7 && p.max[0] < 1)
    .forEach(f => assert.ok(!(o.anchor[0] > f.min[0] - 0.1 && o.anchor[0] < f.max[0] + 0.1 && o.anchor[2] > f.min[2] - 0.1 && o.anchor[2] < f.max[2] + 0.1), 'the marker stands under ' + f.mat));
});

// ---- 2026-12-21: the arrival, the stones tried on, the tour --------------------------

test('a stone tried on a piece: the card offers real stones, the link carries the chosen one, the house\'s own comes back', () => {
  Data.OBJECTS.forEach(o => {
    const own = Data.stonesFor(o);
    assert.equal(own.length, 5, o.id);
    own.forEach(s => {
      assert.ok(Data.isStoneId(s.id) && s.name && s.kind, o.id);
      assert.ok(fs.existsSync(path.join(__dirname, '..', s.image.replace('/sayanmramor-site/', ''))), s.image);
    });
  });
  const open = State.reduce(State.INITIAL, { type: 'selectObject', id: 'living-panno' });
  assert.equal(State.describe(open).card.stone, null);
  const tried = State.reduce(open, { type: 'tryStone', objectId: 'living-panno', stoneId: 'blue-roma' });
  const card = State.describe(tried).card;
  assert.equal(card.stone.name, 'Blue Roma');
  assert.deepEqual(card.stones.filter(s => s.selected).map(s => s.id), ['blue-roma']);
  assert.equal(card.ctaHref, Data.buildConfiguratorUrl('panno', 'blue-roma'));
  // It stays on the wall while the client walks about, and does not follow them to other pieces.
  const away = State.reduce(State.reduce(tried, { type: 'goToZone', zone: 'hall' }), { type: 'selectObject', id: 'hall-wall' });
  assert.equal(away.tried['living-panno'], 'blue-roma');
  assert.equal(State.describe(away).card.ctaHref, Data.buildConfiguratorUrl('stena'));
  const back = State.reduce(tried, { type: 'tryStone', objectId: 'living-panno', stoneId: null });
  assert.deepEqual(back.tried, {});
  // Not offered for this piece, or no such piece: nothing happens.
  assert.equal(State.reduce(open, { type: 'tryStone', objectId: 'living-panno', stoneId: 'baltic-brown' }), open);
  assert.equal(State.reduce(open, { type: 'tryStone', objectId: 'nope', stoneId: 'blue-roma' }), open);
});

test('pieces of one stone change together: the island with its bar, the worktop with its splashback, the stair with its steps', () => {
  const s = State.reduce(State.INITIAL, { type: 'tryStone', objectId: 'kitchen-island', stoneId: 'patagonia' });
  assert.deepEqual(s.tried, { 'kitchen-island': 'patagonia', 'kitchen-bar': 'patagonia' });
  assert.deepEqual(State.reduce(s, { type: 'tryStone', objectId: 'kitchen-bar', stoneId: null }).tried, {});
  Data.OBJECTS.filter(o => o.suite).forEach(o => Data.OBJECTS.filter(q => q.suite === o.suite).forEach(q =>
    assert.deepEqual(Data.stonesFor(q).map(x => x.id), Data.stonesFor(o).map(x => x.id), o.suite)));
});

test('the house comes together: every group has its number in the shader and its turn in the arrival', () => {
  const motion = fs.readFileSync(path.join(__dirname, '..', 'js', 'showroom', 'showroom-motion.js'), 'utf8');
  const groups = [...new Set(parts.map(p => p.group))];
  assert.ok(groups.length <= +motion.match(/MAX_GROUPS = (\d+)/)[1]);
  const arrive = motion.slice(motion.indexOf('const ARRIVE'), motion.indexOf('const LAST'));
  groups.forEach(g => assert.match(arrive, new RegExp("['\\s{]" + g + "'?: [\\d.]+"), g));
});

test('showroom.html: the tour button, the stones in the card', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'showroom.html'), 'utf8');
  assert.match(html, /<button type="button" class="sr-tour" id="srTour">/);
  assert.match(html, /id="srTryTitle">Примерьте камень</);
});

// ---- 2026-12-21: the house and its furniture modelled anew ------------------------------

const Furniture = require('../js/showroom/furniture.js');

test('the furniture: soft forms of real materials, every piece whole, on its floor and inside its room', () => {
  const soft = parts.filter(p => ['form', 'sweep', 'pillow', 'cover', 'drape', 'flute', 'leaves', 'blades'].includes(p.kind));
  assert.ok(soft.length > 300, 'soft forms, not boxes');
  parts.forEach(p => {
    if (p.kind === 'joints') return;
    const b = House.partBounds(p);
    assert.ok(b && b.min.concat(b.max).every(Number.isFinite) && b.min.every((v, i) => v <= b.max[i]), p.kind + ' ' + p.mat);
  });
  // A piece never sinks through the floor it stands on, nor through the ceiling over it.
  soft.concat(parts.filter(p => p.piece)).forEach(p => {
    const b = House.partBounds(p);
    if (p.group === 'gf-interior') assert.ok(b.min[1] > 0.44 && b.max[1] < House.LEVELS.SLAB + 0.02, p.kind + ' ' + p.mat);
    if (p.group === 'uf-interior') assert.ok(b.min[1] > 3.74 && b.max[1] < House.LEVELS.TOP + 0.02, p.kind + ' ' + p.mat);
  });
  // Rugs lie under the soft-shadow layer, so the shadow of what stands on them falls on them.
  parts.filter(p => /^rug/.test(p.mat)).forEach(p => { const b = House.partBounds(p); assert.ok(b.max[1] - b.min[1] < 0.013, 'a thin rug'); });
  ['boucle', 'walnut', 'leather', 'bronze', 'linen', 'flame', 'leaf'].forEach(m => assert.ok(parts.some(p => p.mat === m), m));
});

test('a turned piece: its front looks where it is told, its bounds follow it', () => {
  const near = (p, q) => p.forEach((v, i) => assert.ok(Math.abs(v - q[i]) < 1e-9, p + ' / ' + q));
  near(Furniture.turnPoint([0, 0, 1], { yaw: Math.PI / 2, move: [2, 0, 3] }), [3, 0, 3]);
  const b = Furniture.turnBounds({ min: [-1, 0, -0.5], max: [1, 1, 0.5] }, [{ yaw: Math.PI / 2, move: [5, 1, 0] }]);
  near(b.min, [4.5, 1, -1]); near(b.max, [5.5, 2, 1]);
});

test('the house outside (2026-12-21): a deep stone frame round the upper windows, a pergola over the terrace, fire and planting', () => {
  assert.ok(House.FRAME - 6.5 >= 0.9, 'the glass stands well back in its frame');
  const roof = parts.filter(p => p.group === 'roof').map(p => House.partBounds(p));
  assert.ok(Math.max(...roof.map(b => b.max[2])) > House.FRAME, 'the roof runs out over it');
  assert.ok(parts.filter(p => p.group === 'gf-roof' && p.mat === 'bronze' && p.kind === 'box').length > 20, 'the pergola');
  assert.ok(parts.some(p => p.kind === 'flute' && p.group === 'uf-south' && p.mat === 'limestone'), 'fluted limestone under the windows');
  ['showroom.html'].forEach(f => {
    const html = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    assert.ok(html.indexOf('furniture.js') > 0 && html.indexOf('furniture.js') < html.indexOf('house-model.js'), 'the furniture is loaded before the house');
  });
});
