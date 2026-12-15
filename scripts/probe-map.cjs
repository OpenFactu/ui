/**
 * Mapa: gestos (pellizco que también arrastra, inercia que se corta), estilos (incluidos blanco y negro), buscador,
 * controles integrados y propios, medir y pantalla completa.
 *
 *   node scripts/probe-map.cjs        (con Ladle en marcha; las teselas se piden a internet, el buscador se simula)
 */
const { BASE, launch, createChecker } = require('./probe-kit.cjs');

const OUT = process.env.PROBE_OUT;

const { check, finish } = createChecker();
const story = (name) => `${BASE}/?story=${name}&mode=preview`;

(async () => {
  const browser = await launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  console.log('\nGestos e inercia');
  // Posición en pantalla (relativa al mapa) de la chincheta «Oficina central», que la vista inicial deja en el centro.
  const office = () => page.locator('button[aria-label="Oficina central"]').evaluate((el) => el.style.translate.split(' ').map(parseFloat));
  // Medidas del interior del mapa (sin el borde), que es donde se colocan las capas.
  const center = () => page.locator('.k-map').evaluate((el) => { const b = el.getBoundingClientRect(); return { x: b.left + el.clientLeft + el.clientWidth / 2, y: b.top + el.clientTop + el.clientHeight / 2, w: el.clientWidth, h: el.clientHeight }; });
  // Un lanzamiento corto hacia la izquierda: deja inercia, pero la chincheta sigue a la vista.
  const fling = async (c) => {
    await page.mouse.move(c.x + 200, c.y + 120); await page.mouse.down();
    for (let i = 1; i <= 4; i++) { await page.waitForTimeout(16); await page.mouse.move(c.x + 200 - 14 * i, c.y + 120); }
    await page.mouse.up();
  };

  await page.goto(story('mapa--basico'), { waitUntil: 'load' });
  await page.waitForTimeout(800);
  let c = await center();
  await fling(c);
  await page.waitForTimeout(60);
  await page.getByRole('button', { name: 'Madrid', exact: true }).click();
  await page.waitForTimeout(2500);
  let [ox, oy] = await office();
  check('lanzar el mapa y volar a un sitio: la inercia se corta y el vuelo llega a su destino', Math.abs(ox - c.w / 2) < 1 && Math.abs(oy - c.h / 2) < 1, `${ox.toFixed(1)},${oy.toFixed(1)} frente a ${c.w / 2},${c.h / 2}`);

  await page.goto(story('mapa--basico'), { waitUntil: 'load' });
  await page.waitForTimeout(800);
  c = await center();
  await fling(c);
  await page.waitForTimeout(60);
  // El `pointerdown` sobre «Acercar» frena la inercia. Se mide después de dos fotogramas, cuando React ya ha pintado la
  // vista frenada: medir en la misma tarea leía la chincheta un fotograma atrasada en máquinas lentas (la CI). Si la
  // inercia siguiera tras el `pointerdown`, la chincheta seguiría moviéndose y el zoom no caería donde se midió.
  const before = await page.evaluate(async () => {
    const button = document.querySelector('button[aria-label="Acercar"]');
    button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'mouse', isPrimary: true }));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const [x, y] = document.querySelector('button[aria-label="Oficina central"]').style.translate.split(' ').map(parseFloat);
    button.click();
    return [x, y];
  });
  await page.waitForTimeout(2500);
  [ox, oy] = await office();
  const expected = [c.w / 2 + (before[0] - c.w / 2) * 2, c.h / 2 + (before[1] - c.h / 2) * 2];
  check('lanzar el mapa y pulsar «Acercar»: acerca sobre donde estaba, sin seguir deslizándose', Math.abs(ox - expected[0]) < 1.5 && Math.abs(oy - expected[1]) < 1.5, `${ox.toFixed(1)},${oy.toFixed(1)} frente a ${expected.map((v) => v.toFixed(1))}`);

  // Dos dedos que se mueven juntos arrastran el mapa: lo que estaba bajo ellos sigue bajo ellos.
  await page.goto(story('mapa--basico'), { waitUntil: 'load' });
  await page.waitForTimeout(800);
  c = await center();
  const cdp = await page.context().newCDPSession(page);
  const two = (dx, dy, spread) => [{ x: c.x - spread + dx, y: c.y + 80 + dy }, { x: c.x + spread + dx, y: c.y + 80 + dy }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: two(0, 0, 60) });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: two(10 * i, -8 * i, 60) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
  [ox, oy] = await office();
  check('arrastrar con dos dedos mueve el mapa con ellos', Math.abs(ox - (c.w / 2 + 60)) < 2 && Math.abs(oy - (c.h / 2 - 48)) < 2, `${ox.toFixed(1)},${oy.toFixed(1)}`);
  // Pellizcar al doble mientras se desplazan: un nivel más y el sitio bajo el punto medio acompaña a los dedos.
  const startOffice = [ox, oy];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: two(0, 0, 50) });
  for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: two(-8 * i, 6 * i, 50 + 10 * i) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(300);
  [ox, oy] = await office();
  // El punto medio va de (cx, cy+80) a (cx-40, cy+110), y alrededor de él todo se escala ×2.
  const mid0 = [c.w / 2, c.h / 2 + 80]; const mid1 = [c.w / 2 - 40, c.h / 2 + 110];
  const want = [mid1[0] + (startOffice[0] - mid0[0]) * 2, mid1[1] + (startOffice[1] - mid0[1]) * 2];
  check('pellizcar y desplazar a la vez: el sitio no resbala bajo los dedos', Math.abs(ox - want[0]) < 2 && Math.abs(oy - want[1]) < 2, `${ox.toFixed(1)},${oy.toFixed(1)} frente a ${want.map((v) => v.toFixed(1))}`);
  await cdp.detach();

  // Vista controlada que la app guarda redondeada (5 decimales): es la del mapa devuelta, no una nueva; no corta nada.
  await page.goto(story('mapa--vista-controlada'), { waitUntil: 'load' });
  await page.waitForTimeout(800);
  // Una historia nueva solo aparece tras reiniciar Ladle: se avisa en vez de colgarse esperando el mapa.
  if (!(await page.locator('.k-map').count())) {
    check('la historia «Vista controlada» existe (reinicia Ladle si se acaba de añadir)', false);
  } else {
    c = await center();
    await fling(c);
    await page.waitForTimeout(80);
    const early = await office();
    await page.waitForTimeout(700);
    const late = await office();
    check('con la vista redondeada por la app, la inercia sigue', early[0] - late[0] > 20, `${early[0].toFixed(1)} → ${late[0].toFixed(1)}`);
    await page.waitForTimeout(800);
    await page.getByRole('button', { name: 'Volar a Madrid' }).click();
    await page.waitForTimeout(2500);
    [ox, oy] = await office();
    check('y el vuelo llega a su destino', Math.abs(ox - c.w / 2) < 1 && Math.abs(oy - c.h / 2) < 1, `${ox.toFixed(1)},${oy.toFixed(1)} frente a ${c.w / 2},${c.h / 2}`);
    // Una vista que la app pone de verdad (otro sitio) sí manda sobre la inercia.
    await fling(c);
    await page.waitForTimeout(60);
    await page.getByRole('button', { name: 'Centrar en Bilbao' }).click();
    await page.waitForTimeout(1500);
    const bilbao = await page.locator('button[aria-label="Bilbao"]').evaluate((el) => el.style.translate.split(' ').map(parseFloat));
    check('una vista nueva de la app corta la inercia y se queda donde la app dice', Math.abs(bilbao[0] - c.w / 2) < 1 && Math.abs(bilbao[1] - c.h / 2) < 1, `${bilbao.map((v) => v.toFixed(1))}`);
  }

  console.log('\nEstilos');
  await page.goto(story('mapa--estilos'), { waitUntil: 'load' });
  await page.waitForTimeout(3500);
  const filters = await page.locator('.k-map-tiles').evaluateAll((els) => els.map((e) => e.style.filter));
  check('seis mapas', filters.length === 6);
  check('el estándar va sin filtro; claro y oscuro llevan el suyo', !filters[0] && /saturate/.test(filters[1]) && /invert/.test(filters[2]), JSON.stringify(filters.slice(0, 3)));
  check('«mono» es gris', /grayscale/.test(filters[3]));
  check('«mono-dark» es gris e invertido', /grayscale/.test(filters[4]) && /invert/.test(filters[4]));
  const tones = await page.locator('.k-map').evaluateAll((els) => els.map((e) => e.getAttribute('data-tone')));
  check('los oscuros se marcan', tones[2] === 'dark' && tones[4] === 'dark' && tones[0] === 'light', tones.join());
  const sources = await page.locator('.k-map').evaluateAll((els) => els.map((e) => e.querySelector('.k-map-tile')?.getAttribute('src') ?? ''));
  check('todos los incluidos usan teselas sin clave (OSM)', sources.every((src) => /tile\.openstreetmap\.org/.test(src)), sources.join(' '));
  if (OUT) await page.screenshot({ path: `${OUT}/mapa-estilos.png`, fullPage: true });

  console.log('\nMapa completo');
  // Nominatim simulado: solo se llama cuando la búsqueda propia no encuentra nada.
  let remote = 0;
  await page.route('**/nominatim.openstreetmap.org/**', (route) => {
    remote += 1;
    route.fulfill({ contentType: 'application/json', body: JSON.stringify([{ place_id: 7, lat: '38.5', lon: '-0.5', display_name: 'Elche, Alicante, España', name: 'Elche', boundingbox: ['38.2', '38.3', '-0.8', '-0.6'] }]) });
  });
  await page.goto(story('mapa--completo'), { waitUntil: 'load' });
  await page.waitForTimeout(2500);
  const map = page.locator('.k-map');

  check('hay buscador, controles y botones propios', (await page.locator('.k-map-search input').count()) === 1 && (await page.locator('.k-map-controls').count()) === 6 && (await page.getByRole('button', { name: 'Ver todas las sedes' }).count()) === 1);
  check('los botones propios están en su esquina', (await page.locator('[data-map-corner="bottom-left"] .k-map-button').count()) === 1 && (await page.locator('[data-map-corner="top-left"] .k-map-button').count()) === 1);

  const search = page.locator('.k-map-search input');
  await search.fill('sevi');
  await page.waitForTimeout(700);
  const options = await page.locator('.k-map-search-results [role="option"]').allInnerTexts();
  check('busca en tus datos sin red', options.length === 1 && /Sevilla/.test(options[0]) && remote === 0, JSON.stringify(options));
  await search.press('Enter');
  await page.waitForTimeout(1800);
  check('elegir un resultado deja una chincheta con su nombre', (await page.locator('.k-map-found').count()) === 1 && /Sevilla/.test(await page.locator('.k-map-popup').first().innerText()));

  await search.fill('zzzz elche');
  await page.waitForTimeout(900);
  check('si no hay nada propio, consulta al buscador externo', remote >= 1 && /Elche/.test((await page.locator('.k-map-search-results').first().innerText())), `peticiones ${remote}`);
  await search.press('Escape');

  await page.getByRole('button', { name: 'Medir distancia' }).click();
  const box = await map.boundingBox();
  await page.mouse.click(box.x + 300, box.y + 300); await page.mouse.click(box.x + 600, box.y + 300);
  await page.waitForTimeout(200);
  const text = await page.locator('.k-map-measure').innerText();
  check('medir enseña la distancia', /\d+(,\d+)? km/.test(text), text.replace(/\s+/g, ' '));
  await page.getByRole('button', { name: 'Medir distancia' }).click();
  check('al terminar de medir se limpia', (await page.locator('.k-map-measure').count()) === 0);

  await page.getByRole('button', { name: 'Estilo del mapa' }).click();
  const items = await page.locator('.k-map-styles-menu [role="menuitemradio"]').allInnerTexts();
  check('el selector lista los estilos', items.includes('Blanco y negro') && items.includes('Negro') && items.includes('Automático'), items.join());
  await page.getByRole('menuitemradio', { name: 'Blanco y negro' }).click();
  await page.waitForTimeout(400);
  check('al elegir uno, el mapa cambia', /grayscale/.test(await page.locator('.k-map-tiles').evaluate((e) => e.style.filter)));
  if (OUT) await page.screenshot({ path: `${OUT}/mapa-completo-mono.png` });

  await page.getByRole('button', { name: 'Pantalla completa' }).click();
  await page.waitForTimeout(400);
  const full = await map.boundingBox();
  check('pantalla completa cubre la ventana', Math.round(full.width) === 1100 && Math.round(full.height) === 800, `${Math.round(full.width)}×${Math.round(full.height)}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('Escape sale de pantalla completa', (await map.getAttribute('data-fullscreen')) === null);

  await page.locator('.k-map').click({ position: { x: 700, y: 400 } });
  await page.waitForTimeout(300);
  check('un clic en el mapa llega a onMapClick (marca un punto)', (await page.getByRole('button', { name: 'Punto elegido' }).count()) === 1);

  check('sin errores de página', errors.length === 0, errors.join(' | '));
  await browser.close();
  finish();
})().catch((error) => { console.error(error); process.exit(1); });
