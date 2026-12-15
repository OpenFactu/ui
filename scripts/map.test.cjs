const test = require('node:test');
const assert = require('node:assert/strict');
const { near } = require('./test-support.cjs');
const geo = require('../src/map/geo.ts');

test('project/unproject are inverse at every zoom, including fractional', () => {
  for (const zoom of [0, 3, 7.5, 14, 18.25]) {
    for (const p of [{ lat: 40.4168, lng: -3.7038 }, { lat: -33.8688, lng: 151.2093 }, { lat: 0, lng: 0 }, { lat: 64.1466, lng: -21.9426 }]) {
      const back = geo.unproject(geo.project(p, zoom), zoom);
      near(back.lat, p.lat, 1e-7); near(back.lng, p.lng, 1e-7);
    }
  }
});

test('known Web Mercator values', () => {
  const origin = geo.project({ lat: 0, lng: 0 }, 0);
  near(origin.x, 128); near(origin.y, 128);
  const madrid = geo.project({ lat: 40.4168, lng: -3.7038 }, 10);
  // Fórmula estándar de teselas (wiki de OSM), independiente de la nuestra.
  const lat = 40.4168; const lng = -3.7038; const n = 2 ** 10;
  const tx = Math.floor(((lng + 180) / 360) * n);
  const ty = Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n);
  assert.equal(Math.floor(madrid.x / 256), tx);
  assert.equal(Math.floor(madrid.y / 256), ty);
  near(geo.worldSize(3), 2048);
});

test('latitude is clamped to the projection limits', () => {
  const top = geo.project({ lat: 90, lng: 0 }, 5);
  assert.ok(Number.isFinite(top.y) && Math.abs(top.y) < 1e-3);
  const bottom = geo.project({ lat: -90, lng: 0 }, 5);
  near(bottom.y, geo.worldSize(5), 1e-3);
});

test('wrapLng and wrapTileX repeat the world', () => {
  near(geo.wrapLng(190), -170); near(geo.wrapLng(-190), 170); near(geo.wrapLng(180), -180); near(geo.wrapLng(0), 0);
  assert.equal(geo.wrapTileX(-1, 3), 7); assert.equal(geo.wrapTileX(8, 3), 0); assert.equal(geo.wrapTileX(5, 3), 5);
});

test('visibleTiles covers the viewport and clips latitude', () => {
  const tiles = geo.visibleTiles({ lat: 40.4168, lng: -3.7038 }, 10, 10, 800, 600);
  assert.ok(tiles.length >= 12 && tiles.length <= 20, String(tiles.length));
  assert.ok(tiles.every((t) => t.z === 10 && t.y >= 0 && t.y < 1024));
  const c = geo.project({ lat: 40.4168, lng: -3.7038 }, 10);
  assert.ok(tiles.some((t) => t.x === Math.floor(c.x / 256) && t.y === Math.floor(c.y / 256)), 'incluye la tesela del centro');
  // Ampliando (zoom 10,5 con teselas de z=10) hacen falta menos teselas que a 1:1.
  assert.ok(geo.visibleTiles({ lat: 40, lng: -3 }, 11, 10, 800, 600).length < tiles.length + 1);
  // Polo: nunca salen índices fuera del mundo en vertical.
  assert.ok(geo.visibleTiles({ lat: 85, lng: 0 }, 3, 3, 1200, 900).every((t) => t.y >= 0 && t.y < 8));
});

test('fitBounds frames the points inside the window', () => {
  const points = [{ lat: 36, lng: -9 }, { lat: 43.8, lng: 3.3 }];
  const b = geo.boundsOf(points);
  assert.deepEqual(b, { south: 36, west: -9, north: 43.8, east: 3.3 });
  const { center, zoom } = geo.fitBounds(b, 800, 600, 32);
  for (const p of points) {
    const c = geo.project(center, zoom); const q = geo.project(p, zoom);
    assert.ok(Math.abs(q.x - c.x) <= 400 - 32 + 1 && Math.abs(q.y - c.y) <= 300 - 32 + 1, 'cabe con margen');
  }
  // Un solo punto no tiene tamaño: el zoom se queda en el máximo.
  assert.equal(geo.fitBounds(geo.boundsOf([points[0]]), 800, 600).zoom, 19);
  assert.equal(geo.boundsOf([]), null);
});

test('clusterPoints groups nearby points, is pan-stable and splits when zooming in', () => {
  const points = [
    { id: 'a', lat: 40.4168, lng: -3.7038 }, { id: 'b', lat: 40.4170, lng: -3.7040 }, { id: 'c', lat: 40.4165, lng: -3.7035 },
    { id: 'd', lat: 41.3874, lng: 2.1686 },
  ];
  const far = geo.clusterPoints(points, 6, 60);
  assert.equal(far.reduce((n, c) => n + c.count, 0), 4);
  assert.ok(far.some((c) => c.count === 3), 'los tres de Madrid juntos');
  const madrid = far.find((c) => c.count === 3);
  near(madrid.lat, (40.4168 + 40.4170 + 40.4165) / 3, 1e-9);
  const close = geo.clusterPoints(points, 19, 60);
  assert.equal(close.length, 4, 'a zoom máximo cada punto va solo');
  assert.ok(close.every((c) => c.count === 1 && c.id.startsWith('p:')));
  assert.deepEqual(geo.clusterPoints([], 5), []);
});

test('distance, pathLength, formatDistance and metersPerPixel', () => {
  const madrid = { lat: 40.4168, lng: -3.7038 }; const barcelona = { lat: 41.3874, lng: 2.1686 };
  const km = geo.distance(madrid, barcelona) / 1000;
  assert.ok(km > 500 && km < 510, String(km)); // ~505 km en línea recta
  near(geo.distance(madrid, madrid), 0);
  near(geo.distance({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }), 111195, 60);
  near(geo.pathLength([madrid, barcelona, madrid]), 2 * geo.distance(madrid, barcelona), 1e-6);
  assert.equal(geo.pathLength([madrid]), 0);
  assert.equal(geo.formatDistance(850), '850 m');
  assert.match(geo.formatDistance(12400), /^12,4 km$/);
  near(geo.metersPerPixel(0, 0), 156543.03392, 1e-4);
  assert.ok(geo.metersPerPixel(60, 10) < geo.metersPerPixel(0, 10), 'los píxeles abarcan menos lejos del ecuador');
});

test('map style registry: built-ins, register, replace, unregister and validation', () => {
  const styles = require('../src/map/styles.ts');
  const ids = styles.getMapStyles().map((s) => s.id);
  for (const id of ['standard', 'light', 'dark', 'mono', 'mono-dark']) assert.ok(ids.includes(id), id);
  assert.equal(styles.getMapStyle('mono').filter.includes('grayscale'), true);
  assert.equal(styles.getMapStyle('mono-dark').tone, 'dark');
  assert.equal(styles.getMapStyle('no-existe').id, 'standard', 'cae en el estándar');
  const off = styles.registerMapStyle({ id: 'empresa', label: 'Empresa', tileUrl: 'https://t.example.com/{z}/{x}/{y}.png' });
  assert.ok(styles.getMapStyles().some((s) => s.id === 'empresa'));
  off();
  assert.ok(!styles.getMapStyles().some((s) => s.id === 'empresa'));
  styles.unregisterMapStyle('standard');
  assert.ok(styles.getMapStyles().some((s) => s.id === 'standard'), 'los incluidos no se quitan');
  assert.throws(() => styles.registerMapStyle({ id: 'malo', label: 'Malo', tileUrl: 'https://t.example.com/tile.png' }), /\{z\}/);
});

test('localGeocoder is accent-insensitive and capped; combineGeocoders survives failures', async () => {
  const { localGeocoder, combineGeocoders } = require('../src/map/geocode.ts');
  const sedes = [{ lat: 1, lng: 1, name: 'Málaga Centro' }, { lat: 2, lng: 2, name: 'Madrid' }, { lat: 3, lng: 3, name: 'Malaga Puerto' }];
  const g = localGeocoder(sedes, (s) => ({ id: s.name, label: s.name }), 2);
  const signal = new AbortController().signal;
  assert.deepEqual((await g('malaga', signal)).map((r) => r.id), ['Málaga Centro', 'Malaga Puerto']);
  assert.deepEqual(await g('   ', signal), []);
  assert.equal((await g('ma', signal)).length, 2, 'respeta el límite');
  const broken = async () => { throw new Error('caído'); };
  const all = combineGeocoders(broken, g);
  assert.equal((await all('madrid', signal)).length, 1);
});

test('pinchView: dos dedos arrastran el mapa y su separación hace zoom sin que el lugar resbale bajo ellos', () => {
  const W = 800; const H = 600;
  const view = { lat: 40.4168, lng: -3.7038, zoom: 12 };
  // El lugar bajo un punto de la pantalla, con la misma cuenta que usa el mapa.
  const under = (v, p) => { const c = geo.project(v, v.zoom); return geo.unproject({ x: c.x + p.x - W / 2, y: c.y + p.y - H / 2 }, v.zoom); };
  const same = (a, b) => { near(a.lat, b.lat, 1e-9); near(a.lng, b.lng, 1e-9); };

  // Arrastre con dos dedos a la misma distancia: el zoom no cambia y el lugar sigue al punto medio.
  const from = [{ x: 300, y: 300 }, { x: 400, y: 300 }];
  const moved = [{ x: 360, y: 250 }, { x: 460, y: 250 }];
  const panned = geo.pinchView(view, from, moved, W, H);
  near(panned.zoom, 12, 1e-12);
  same(under(panned, { x: 410, y: 250 }), under(view, { x: 350, y: 300 }));

  // Separar al doble alrededor del mismo punto medio: un nivel más y el lugar del centro de los dedos no se mueve.
  const spread = geo.pinchView(view, from, [{ x: 250, y: 300 }, { x: 450, y: 300 }], W, H);
  near(spread.zoom, 13, 1e-12);
  same(under(spread, { x: 350, y: 300 }), under(view, { x: 350, y: 300 }));

  // Las dos cosas a la vez, y con el zoom en su tope: aun así el lugar acompaña a los dedos.
  const both = geo.pinchView(view, from, [{ x: 100, y: 500 }, { x: 500, y: 500 }], W, H, 2, 13.5);
  near(both.zoom, 13.5, 1e-12);
  same(under(both, { x: 300, y: 500 }), under(view, { x: 350, y: 300 }));

  // Encadenar movimientos pequeños equivale a hacer uno grande.
  let step = view; let prev = from;
  for (let i = 1; i <= 10; i++) { const next = [{ x: 300 - 5 * i, y: 300 + 3 * i }, { x: 400 + 5 * i, y: 300 + 3 * i }]; step = geo.pinchView(step, prev, next, W, H); prev = next; }
  const once = geo.pinchView(view, from, prev, W, H);
  near(step.zoom, once.zoom, 1e-9); near(step.lat, once.lat, 1e-9); near(step.lng, once.lng, 1e-9);
});

test('map style registry: each unregister removes only its own record and a replaced built-in comes back', () => {
  const styles = require('../src/map/styles.ts');
  const original = styles.getMapStyle('standard');
  const mine = styles.registerMapStyle({ id: 'standard', label: 'Mío', tileUrl: 'https://a.example.com/{z}/{x}/{y}.png' });
  assert.equal(styles.getMapStyle('standard').label, 'Mío');
  assert.equal(styles.getMapStyles().filter((s) => s.id === 'standard').length, 1, 'one entry per id in the list');
  mine();
  assert.equal(styles.getMapStyle('standard'), original, 'the built-in is back');
  const a = styles.registerMapStyle({ id: 'empresa-pila', label: 'A', tileUrl: 'https://a.example.com/{z}/{x}/{y}.png' });
  const b = styles.registerMapStyle({ id: 'empresa-pila', label: 'B', tileUrl: 'https://b.example.com/{z}/{x}/{y}.png' });
  a();
  assert.equal(styles.getMapStyle('empresa-pila').label, 'B', 'A leaving keeps B');
  a();
  assert.equal(styles.getMapStyle('empresa-pila').label, 'B', 'calling it twice does nothing');
  b();
  assert.ok(!styles.getMapStyles().some((s) => s.id === 'empresa-pila'));
  styles.registerMapStyle({ id: 'standard', label: 'Otro', tileUrl: 'https://a.example.com/{z}/{x}/{y}.png' });
  styles.unregisterMapStyle('standard');
  assert.equal(styles.getMapStyle('standard'), original, 'unregistering by id restores the built-in');
});

test('nearView reconoce la vista propia devuelta redondeada y distingue un cambio real', () => {
  const v = { lat: 40.416812345, lng: -3.703812345, zoom: 18.7654321 };
  const rounded = { lat: +v.lat.toFixed(5), lng: +v.lng.toFixed(5), zoom: +v.zoom.toFixed(3) };
  assert.equal(geo.nearView(v, rounded), true, 'redondear a 5 decimales (y el zoom a 3) sigue siendo la misma vista');
  assert.equal(geo.nearView(v, { ...v, lng: v.lng + 0.001 }), false, 'unos metros a zoom alto ya son otra vista');
  assert.equal(geo.nearView(v, { ...v, zoom: v.zoom + 0.01 }), false);
  assert.equal(geo.nearView({ lat: 0, lng: 179.99999, zoom: 3 }, { lat: 0, lng: -179.99999, zoom: 3 }), true, 'por el camino corto del antimeridiano');
  assert.equal(geo.nearView({ lat: 0, lng: 0, zoom: 5 }, { lat: 0, lng: 0.001, zoom: 5 }, { px: 0.5 }), true);
});
