require('./test-support.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolveTheme, themeToCssVars, themeToAttrs, isGlassTheme } = require('../src/theme/tokens.ts');
const { THEME_PRESETS } = require('../src/theme/presets.ts');
const { validateTheme } = require('../src/theme/registry.ts');

test('factory themes keep the new axes neutral: no glass, density 1, motion 1', () => {
  for (const preset of THEME_PRESETS.filter(item => !item.id.includes('glass') && !item.id.startsWith('keirost-mono'))) {
    const theme = resolveTheme(preset.theme);
    assert.equal(isGlassTheme(theme), false, preset.id);
    assert.deepEqual(themeToAttrs(theme), {}, preset.id);
    assert.equal(theme.density, 1); assert.equal(theme.motion.speed, 1); assert.equal(theme.typography.scale, 1); assert.equal(theme.backdrop, 'none');
  }
});
test('glass presets switch on the material and backdrop attributes', () => {
  const glass = THEME_PRESETS.filter(item => item.id.includes('glass'));
  assert.ok(glass.length >= 2);
  for (const preset of glass) {
    const theme = resolveTheme(preset.theme);
    const attrs = themeToAttrs(theme); assert.equal(attrs['data-k-material'], 'glass', preset.id); assert.equal(attrs['data-k-backdrop'], '', preset.id);
    const vars = themeToCssVars(theme);
    assert.match(vars['--k-surface-blur'], /^\d+px$/); assert.ok(Number(vars['--k-surface-alpha']) < 1); assert.notEqual(vars['--k-app-backdrop'], 'none');
  }
});
test('density, motion and text scale accept names or numbers and stay inside safe bounds', () => {
  assert.equal(resolveTheme({ density: 'compact' }).density, 0.88);
  assert.equal(resolveTheme({ density: 'comfortable' }).density, 1.12);
  assert.equal(resolveTheme({ density: 9 }).density, 1.6);
  assert.equal(resolveTheme({ motion: { speed: 'none' } }).motion.speed, 0);
  assert.equal(resolveTheme({ motion: { speed: 'slow' } }).motion.speed, 1.6);
  assert.equal(resolveTheme({ typography: { scale: 5 } }).typography.scale, 1.4);
  assert.equal(resolveTheme({ material: { blur: 500, alpha: 0 } }).material.blur, 80);
  assert.equal(resolveTheme({ material: { alpha: 0 } }).material.alpha, 0.05);
  const vars = themeToCssVars(resolveTheme({ density: 'compact', motion: { speed: 0, easing: 'linear' }, typography: { scale: 1.1 } }));
  assert.equal(vars['--k-density'], '0.88'); assert.equal(vars['--k-motion'], '0'); assert.equal(vars['--k-ease'], 'linear'); assert.equal(vars['--k-text-scale'], '1.1');
});
test('a patch over a glass theme keeps its material unless overridden', () => {
  const base = resolveTheme({ material: { blur: 20, alpha: 0.5 }, backdrop: 'linear-gradient(#111, #333)' });
  const patched = resolveTheme({ material: { blur: 8 } }, base);
  assert.equal(patched.material.blur, 8); assert.equal(patched.material.alpha, 0.5); assert.equal(patched.backdrop, 'linear-gradient(#111, #333)');
});
test('validation warns about glass without a backdrop and about unreadable translucent text', () => {
  const flat = validateTheme({ mode: 'light', colors: { primary: '#10223f', accent: '#2f6fed' }, material: { blur: 20, alpha: 0.6 } });
  assert.ok(flat.issues.some(issue => issue.field === 'backdrop'));
  const bad = validateTheme({ mode: 'light', colors: { primary: '#10223f', accent: '#2f6fed', bgCard: '#ffffff', fgDefault: '#d0d0d0' }, material: { blur: 20, alpha: 0.4 }, backdrop: 'linear-gradient(#ff00aa, #00ffee)' });
  assert.ok(bad.issues.some(issue => issue.field === 'material.alpha' || issue.field === 'colors.fgDefault'));
  assert.ok(validateTheme({ colors: { primary: '#10223f', accent: '#2f6fed' }, density: 3 }).issues.some(issue => issue.field === 'density'));
  for (const preset of THEME_PRESETS.filter(item => item.id.includes('glass'))) {
    const result = validateTheme(preset.theme);
    assert.ok(result.ok, preset.id); assert.deepEqual(result.issues.filter(issue => issue.field === 'material.alpha' || issue.field === 'backdrop'), [], preset.id);
  }
});
test('the Tailwind preset scales spacing, durations and text with theme variables', () => {
  const { theme } = require('../tailwind/preset.cjs');
  assert.equal(theme.extend.spacing[4], 'calc(1rem * var(--k-density, 1))');
  assert.equal(theme.extend.spacing.px, '1px');
  assert.equal(theme.extend.transitionDuration[200], 'calc(200ms * var(--k-motion, 1))');
  assert.match(theme.extend.fontSize.sm[0], /var\(--k-text-scale, 1\)/);
});
test('border, focus and selection stay inert unless the theme defines them', () => {
  const plain = resolveTheme({});
  assert.equal(plain.border.width, 1); assert.equal(plain.focus.enabled, false); assert.equal(plain.selection.enabled, false);
  assert.deepEqual(themeToAttrs(plain), {});
  const themed = resolveTheme({ border: { width: 9 }, focus: { width: 3, color: '#ff0066' }, selection: { background: '#ffee00' } });
  assert.equal(themed.border.width, 4); assert.equal(themed.focus.width, 3); assert.equal(themed.focus.offset, 2);
  assert.deepEqual(themeToAttrs(themed), { 'data-k-focus': '', 'data-k-selection': '' });
  const vars = themeToCssVars(themed);
  assert.equal(vars['--k-border-width'], '4px'); assert.equal(vars['--k-focus-color'], '#ff0066'); assert.equal(vars['--k-selection-bg'], '#ffee00');
});
test('the animated backdrop needs a backdrop, the drift option and non-zero motion', () => {
  const drift = { backdrop: 'linear-gradient(#111, #333)', backdropMotion: 'drift' };
  assert.equal(themeToAttrs(resolveTheme(drift))['data-k-backdrop-motion'], 'drift');
  assert.equal(themeToAttrs(resolveTheme({ ...drift, motion: { speed: 'none' } }))['data-k-backdrop-motion'], undefined);
  assert.equal(themeToAttrs(resolveTheme({ backdropMotion: 'drift' }))['data-k-backdrop-motion'], undefined);
  assert.equal(themeToCssVars(resolveTheme({ ...drift, motion: { speed: 2 } }))['--k-backdrop-duration'], '30s');
});
test('themes export to JSON and presets source, and import back without executing anything', () => {
  const { themeToJson, themeFromJson, themeToPresetSource } = require('../src/theme/export.ts');
  const glass = THEME_PRESETS.find(item => item.id === 'keirost-glass-aurora').theme;
  const json = themeToJson({ ...glass, material: { ...glass.material }, border: {}, selection: undefined });
  assert.ok(!json.includes('"border": {') && !json.includes('"selection"') && !json.includes('undefined'));
  const back = themeFromJson(json);
  assert.deepEqual(back.theme.colors, glass.colors); assert.equal(back.theme.material.blur, glass.material.blur);
  assert.match(themeToPresetSource({ id: 'x', label: 'X' }, glass), /registerThemePreset\(\{\n  id: "x"[\s\S]*theme: \{\n    "mode": "dark"/);
  assert.equal(themeFromJson('{ nope').theme, undefined);
  assert.equal(themeFromJson('[1]').theme, undefined);
  assert.equal(themeFromJson('{"colors":{"primary":"red","accent":"#fff"}}').theme, undefined);
});
test('the black and white presets are valid, square and keep AA contrast', () => {
  const { contrastRatio, hexToRgb } = require('../src/theme/derive.ts');
  for (const [id, mode, accentFg] of [['keirost-mono', 'light', '#ffffff'], ['keirost-mono-dark', 'dark', '#000000']]) {
    const preset = THEME_PRESETS.find(item => item.id === id);
    const result = validateTheme(preset.theme);
    assert.ok(result.ok, id); assert.deepEqual(result.issues, [], id);
    const theme = resolveTheme(preset.theme);
    assert.equal(theme.mode, mode); assert.equal(theme.radius.md, '0px'); assert.equal(theme.colors.accentFg, accentFg, id);
    for (const bg of [theme.colors.bgApp, theme.colors.bgCard, theme.colors.bgMuted]) assert.ok(contrastRatio(hexToRgb(theme.colors.fgSubtle), hexToRgb(bg)) >= 4.5, `${id} ${bg}`);
    assert.deepEqual(Object.keys(themeToAttrs(theme)).sort(), ['data-k-focus', 'data-k-selection', 'data-k-stagger'], id);
  }
});
test('color aliases travel with the theme so a themed subtree never inherits the root accent text', () => {
  const vars = themeToCssVars(resolveTheme({ colors: { primary: '#000000', accent: '#ffffff', accentFg: '#000000' } }));
  assert.equal(vars['--color-accent'], '#ffffff'); assert.equal(vars['--color-accent-fg'], '#000000'); assert.equal(vars['--color-primary-fg'], '#ffffff');
});
test('in dark presets the accent tints 50 and 100 stay light, because components use them as text', () => {
  const { contrastRatio, hexToRgb } = require('../src/theme/derive.ts');
  for (const preset of THEME_PRESETS.filter(item => resolveTheme(item.theme).mode === 'dark')) {
    const theme = resolveTheme(preset.theme);
    assert.ok(contrastRatio(hexToRgb(theme.colors.accentScale[100]), hexToRgb(theme.colors.bgCard)) >= 3, preset.id);
  }
});
test('Tailwind shadow utilities follow the theme tokens, and monochrome presets define every step', () => {
  const { theme } = require('../tailwind/preset.cjs');
  for (const [key, token] of [['sm', '--k-shadow-sm'], ['md', '--k-shadow-md'], ['lg', '--k-shadow-lg'], ['xl', '--k-shadow-xl'], ['2xl', '--k-shadow-overlay']]) assert.ok(theme.extend.boxShadow[key].startsWith(`var(${token},`), key);
  const vars = themeToCssVars(resolveTheme({}));
  assert.equal(vars['--k-shadow-xl'], '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)');
  for (const id of ['keirost-mono', 'keirost-mono-dark']) {
    const shadows = THEME_PRESETS.find(item => item.id === id).theme.shadows;
    assert.deepEqual(Object.keys(shadows).sort(), ['lg', 'md', 'overlay', 'sm', 'xl'], id);
  }
});

test('monochrome themes have softened shadows and a restrained keyboard focus', () => {
  for (const id of ['keirost-mono', 'keirost-mono-dark']) {
    const theme = resolveTheme(THEME_PRESETS.find(item => item.id === id).theme);
    assert.equal(theme.focus.width, 2, id);
    assert.equal(theme.focus.offset, 0, id);
    for (const [step, shadow] of Object.entries(theme.shadows)) {
      const values = /^(0|[\d.]+px)\s+([\d.]+px)\s+([\d.]+px)/.exec(shadow);
      assert.ok(values && parseFloat(values[3]) > 0, `${id} ${step}: shadow needs blur`);
      assert.equal(parseFloat(values[1]), 0, `${id} ${step}: avoid a hard sideways offset`);
    }
  }
});
test('every bordered box in the library follows the radius token (KpiCard included)', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const source = fs.readFileSync(path.join(__dirname, '../src/components/KpiCard.tsx'), 'utf8');
  assert.ok(/rounded-\[var\(--k-radius-sm/.test(source), 'the shared surface uses the radius token');
  assert.ok(!/<div[^>]*aria-busy[^>]*className=\{cn\('p-7/.test(source), 'no hard-coded padding box left outside `surface`');
});
test('adapters translate size and stroke to each library convention', () => {
  const React = require('react'); const { renderToStaticMarkup } = require('react-dom/server');
  const { adaptIcon, iconFromPaths, iconFromSprite } = require('../src/icons/adapt.tsx');
  const Probe = props => React.createElement('svg', { 'data-props': JSON.stringify(props) });
  const read = markup => JSON.parse(/data-props="([^"]*)"/.exec(markup)[1].replace(/&quot;/g, '"'));
  const render = (Component, props) => read(renderToStaticMarkup(React.createElement(Component, props)));
  assert.equal(render(adaptIcon(Probe), { size: 14, className: 'a' }).size, 14);
  assert.deepEqual(render(adaptIcon(Probe, { size: 'style', stroke: false }), { size: 14, strokeWidth: 3 }).style, { width: 14, height: 14 });
  assert.equal(render(adaptIcon(Probe, { size: 'style', stroke: false }), { size: 14, strokeWidth: 3 }).strokeWidth, undefined);
  const both = render(adaptIcon(Probe, { size: ['width', 'height'] }), { size: 20 }); assert.equal(both.width, 20); assert.equal(both.height, 20);
  assert.equal(render(adaptIcon(Probe, { stroke: 'stroke' }), { strokeWidth: 1.5 }).stroke, 1.5);
  assert.equal(render(adaptIcon(Probe, { props: { weight: 'bold' } }), {}).weight, 'bold');
  assert.equal(render(adaptIcon(Probe, { props: { icon: 'mdi:home' }, size: ['width', 'height'] }), { size: 16 }).icon, 'mdi:home');
  const svg = renderToStaticMarkup(React.createElement(iconFromPaths(['M5 12h14', 'M12 5v14']), { size: 16, className: 'k' }));
  assert.match(svg, /<svg[^>]*width="16"[^>]*class="k"[\s\S]*<path d="M5 12h14"><\/path><path d="M12 5v14"><\/path>/);
  assert.match(renderToStaticMarkup(React.createElement(iconFromSprite('/i.svg#x'), { size: 12 })), /<use href="\/i\.svg#x"><\/use>/);
});

const iconLibs = () => ({ registry: require('../src/icons/registry.tsx'), adapt: require('../src/icons/adapt.tsx'), lucide: require('../src/icons/lucide.ts'), slots: require('../src/icons/slots.ts'), aliases: require('../src/icons/aliases.ts') });
test('names are the active library vocabulary; interface slots fall back library by library to Lucide', () => {
  const { registry, lucide } = iconLibs();
  const A = () => null; const B = () => null; const C = () => null;
  assert.equal(registry.resolveIcon('Home'), undefined, 'unknown names resolve to nothing');
  assert.equal(registry.resolveIcon('ChevronDown'), lucide.LUCIDE_COMPONENTS.ChevronDown, 'Lucide answers by its own names');
  assert.equal(registry.resolveIcon('chevron-down'), lucide.LUCIDE_COMPONENTS.ChevronDown, 'and tolerates kebab-case');
  const off = registry.registerIconLibrary({ id: 'fi', resolve: name => name === 'FiHome' ? A : name === 'FiX' ? B : undefined, slots: { x: 'FiX' } }, { source: 'fi' });
  assert.equal(registry.resolveIcon('FiHome'), A); assert.equal(registry.resolveSlot('x'), B);
  assert.equal(registry.resolveSlot('search'), lucide.LUCIDE_COMPONENTS.Search, 'a slot the library does not fill falls to Lucide');
  assert.equal(registry.resolveSlot('x', [{ resolve: () => undefined, slots: { x: C } }]), C, 'the provider beats the registry; components are valid slot values');
  assert.equal(registry.resolveIcon('Search', [{ resolve: () => undefined }]), lucide.LUCIDE_COMPONENTS.Search, 'names fall through too');
  off(); assert.equal(registry.resolveIcon('FiHome'), undefined); assert.equal(registry.resolveSlot('x'), lucide.LUCIDE_COMPONENTS.X); assert.deepEqual(registry.getRegisteredIconSources(), []);
  const offSource = registry.registerIconLibrary({ resolve: () => A }, { source: 'plugin' }); assert.deepEqual(registry.getRegisteredIconSources(), ['plugin']); registry.unregisterIconSource('plugin'); offSource();
});
test('every interface slot has a Lucide filler and aliases for other libraries', () => {
  const { slots, lucide, aliases } = iconLibs();
  for (const slot of slots.ICON_SLOTS) { assert.ok(lucide.lucideLibrary.resolve(lucide.LUCIDE_SLOTS[slot]), slot); assert.ok(aliases.ICON_ALIASES[slot]?.length >= 2, slot); }
  assert.equal(Object.keys(lucide.LUCIDE_SLOTS).length, slots.ICON_SLOTS.length);
});
test('the naming style of an imported module is detected, and its slots fill themselves', () => {
  const { adapt } = iconLibs(); const component = () => null;
  const feather = { FiHome: component, FiChevronDown: component, FiX: component, FiSearch: component, FiLoader: component, FiTrash2: component, notAnIcon: 'texto' };
  assert.deepEqual(adapt.detectNaming(feather), { prefix: 'Fi', suffix: '' });
  const hero = { HomeIcon: component, ChevronDownIcon: component, XMarkIcon: component, MagnifyingGlassIcon: component, TrashIcon: component };
  assert.deepEqual(adapt.detectNaming(hero), { prefix: '', suffix: 'Icon' });
  const tabler = { IconHome: component, IconChevronDown: component, IconX: component, IconSearch: component };
  assert.deepEqual(adapt.detectNaming(tabler), { prefix: 'Icon', suffix: '' });
  const library = adapt.iconLibraryFromModule(feather, { quiet: true });
  assert.ok(library.resolve('FiHome'), 'user-facing names are the module exports, untouched');
  assert.equal(library.resolve('Home'), undefined);
  assert.equal(library.slots['chevron-down'], 'FiChevronDown'); assert.equal(library.slots.x, 'FiX'); assert.equal(library.slots.search, 'FiSearch'); assert.equal(library.slots['trash-2'], 'FiTrash2');
  const { filled, missing } = adapt.describeIconLibrary(library);
  assert.ok(filled.includes('x') && missing.includes('copy'));
  assert.equal(adapt.iconLibraryFromModule({ Custom: component }, { quiet: true, slots: { plus: 'Custom' } }).slots.plus, 'Custom', 'explicit slots win');
  assert.deepEqual(adapt.iconLibraryFromModule(feather, { quiet: true, autoSlots: false }).slots, {}, 'autoSlots can be switched off');
  const forwardRef = { $$typeof: Symbol.for('react.forward_ref'), render: () => null };
  assert.ok(adapt.iconLibraryFromModule({ PhX: forwardRef }, { quiet: true }).resolve('PhX'), 'forwardRef components count');
});
test('libraries can also come from single icons or from a name-to-element resolver', () => {
  const { adapt } = iconLibs(); const React = require('react'); const { renderToStaticMarkup } = require('react-dom/server');
  const Casa = () => React.createElement('i', { className: 'casa' });
  const single = adapt.iconLibraryFromIcons({ Casa }, { quiet: true, autoSlots: false, slots: { plus: 'Casa' } });
  assert.equal(renderToStaticMarkup(React.createElement(single.resolve('Casa'))), '<i class="casa"></i>'); assert.equal(single.slots.plus, 'Casa');
  const remote = adapt.iconLibraryFromResolver((name, props) => React.createElement('span', { 'data-icon': name, className: props.className }), { quiet: true, slots: { x: 'mdi:close' } });
  assert.equal(renderToStaticMarkup(React.createElement(remote.resolve('mdi:home'), { className: 'k' })), '<span data-icon="mdi:home" class="k"></span>');
  assert.equal(remote.resolve('mdi:home'), remote.resolve('mdi:home'), 'resolved components are cached');
});
test('Icon and UiIcon render through the provider, the registry and Lucide', () => {
  const React = require('react'); const { renderToStaticMarkup } = require('react-dom/server');
  const { Icon, UiIcon } = require('../src/icons/Icon.tsx'); const { IconProvider, registerIconLibrary } = iconLibs().registry ? { ...iconLibs().registry } : {};
  const Mine = props => React.createElement('i', { className: 'mine ' + (props.className ?? '') });
  const library = { resolve: name => name === 'Casa' ? Mine : undefined, slots: { x: Mine } };
  assert.match(renderToStaticMarkup(React.createElement(UiIcon, { slot: 'x', size: 10 })), /<svg/, 'Lucide by default');
  assert.equal(renderToStaticMarkup(React.createElement(Icon, { name: 'Casa' })), '', 'unknown names render nothing');
  assert.match(renderToStaticMarkup(React.createElement(IconProvider, { library }, React.createElement(Icon, { name: 'Casa', className: 'c' }))), /<i class="mine c"/);
  assert.match(renderToStaticMarkup(React.createElement(IconProvider, { library }, React.createElement(UiIcon, { slot: 'x' }))), /<i class="mine/);
  const off = registerIconLibrary(library, { source: 't' });
  assert.match(renderToStaticMarkup(React.createElement(UiIcon, { slot: 'x' })), /<i class="mine/); off();
  assert.match(renderToStaticMarkup(React.createElement(UiIcon, { slot: 'x' })), /<svg/);
});

// ── Seguridad de los temas importados (0.7.2) ─────────────────────────────
const { themeToCssText } = require('../src/theme/tokens.ts');
const { unsafeCssValue, checkThemeShape } = require('../src/theme/safety.ts');
const quiet = fn => { const warn = console.warn; console.warn = () => {}; try { return fn(); } finally { console.warn = warn; } };
const BASE_COLORS = { primary: '#10223f', accent: '#2f6fed' };

test('dangerous or mistyped theme values are errors, never CSS', () => {
  const payloads = [
    ['typography.sans', { typography: { sans: 'x}</style><script>alert(1)</script>' } }],
    ['backdrop', { backdrop: 'url(https://evil.example/x.png)' }],
    ['backdrop', { backdrop: 'image-set("https://evil.example/x.png" 1x)' }],
    ['vars.--logo', { vars: { '--logo': 'url(//evil.example/x.png)' } }],
    ['vars.x;}body{', { vars: { 'x;}body{': 'red' } }],
    ['radius.md', { radius: { md: '4px; background: red' } }],
    ['shadows.sm', { shadows: { sm: '0 0 0 red /* ' } }],
    ['material.border', { material: { border: 'expression(alert(1))' } }],
    ['focus.color', { focus: { color: 'red\\3b' } }],
    ['motion.easing', { motion: { easing: '@import "x"' } }],
    ['colors.ink.900', { colors: { ...BASE_COLORS, ink: { 900: 'red}' } } }],
    ['colors.accentScale.500', { colors: { ...BASE_COLORS, accentScale: { 500: 'url(x)' } } }],
    ['zIndex.modal', { zIndex: { modal: '1; color: red' } }],
    ['density', { density: Number.NaN }],
    ['material.blur', { material: { blur: Infinity } }],
    ['mode', { mode: 'dark; color: red' }],
    ['backdropMotion', { backdropMotion: 'spin' }],
    ['focus.style', { focus: { style: 'wavy' } }],
    ['typography.scale', { typography: { scale: '1.2' } }],
  ];
  const { themeFromJson } = require('../src/theme/export.ts');
  for (const [field, patch] of payloads) {
    const theme = { colors: BASE_COLORS, ...patch };
    const result = validateTheme(theme);
    assert.equal(result.ok, false, field);
    assert.ok(result.issues.some(issue => issue.level === 'error' && issue.field === field), `${field}: ${JSON.stringify(result.issues)}`);
    if (Number.isFinite(patch.density ?? 0) && Number.isFinite(patch.material?.blur ?? 0)) {
      const imported = themeFromJson(JSON.stringify(theme));
      assert.equal(imported.theme, undefined, `import ${field}`);
      assert.ok(imported.issues.some(issue => issue.level === 'error'), `import ${field}`);
    }
  }
  // Lo de siempre sigue valiendo: degradados, var(), fuentes con comillas, sombras con coma.
  for (const preset of THEME_PRESETS) assert.deepEqual(validateTheme(preset.theme).issues.filter(issue => issue.level === 'error'), [], preset.id);
  assert.equal(unsafeCssValue("'DM Sans', system-ui, sans-serif"), null);
  assert.equal(unsafeCssValue('rgb(0 0 0 / 0.1)'), null);
  assert.match(unsafeCssValue('calc(1px'), /paréntesis/);
  assert.match(unsafeCssValue("'abc"), /comillas/);
});

test('url() in backdrop and vars only with allowUrls, which an import never gets', () => {
  const theme = { colors: BASE_COLORS, backdrop: 'url(/fondo.jpg) center / cover', vars: { '--marca-logo': 'url(/logo.svg)' } };
  assert.equal(validateTheme(theme).ok, false);
  assert.equal(validateTheme(theme, { allowUrls: true }).ok, true);
  assert.equal(validateTheme({ colors: BASE_COLORS, shadows: { sm: 'url(x)' } }, { allowUrls: true }).ok, false, 'only backdrop and vars');
  const { themeFromJson } = require('../src/theme/export.ts');
  assert.equal(themeFromJson(JSON.stringify(theme)).theme, undefined);
});

test('themeToCssVars and themeToCssText drop unsafe values even when the theme skipped validation', () => {
  const evil = quiet(() => resolveTheme({ typography: { sans: 'x}</style><script>alert(1)</script>' }, shadows: { sm: 'url(https://evil.example/x)' }, zIndex: { modal: '1;}' }, vars: { 'a;}': 'red', '--ok': 'blue', '--bad': 'x</style>' } }));
  const vars = quiet(() => themeToCssVars(evil));
  assert.equal(vars['--font-sans'], undefined); assert.equal(vars['--k-shadow-sm'], undefined); assert.equal(vars['--k-z-modal'], undefined);
  assert.equal(vars['--bad'], undefined); assert.equal(vars['--ok'], 'blue');
  assert.ok(!Object.keys(vars).some(key => key.includes(';')));
  const text = quiet(() => themeToCssText(evil));
  assert.ok(!text.includes('<') && !text.includes('</style'), text.slice(0, 200));
  assert.equal((text.match(/[{}]/g) ?? []).length, 2, 'a single rule');
  assert.throws(() => themeToCssText(resolveTheme({}), ':root}</style><script>'), /Selector/);
  assert.match(themeToCssText(resolveTheme({}), '.app > [data-theme="x"]'), /^\.app > \[data-theme="x"\] \{/);
  // url() de código en backdrop y vars sí llega (está documentado).
  const coded = themeToCssVars(resolveTheme({ backdrop: 'url(/fondo.jpg)', vars: { logo: 'url(/logo.svg)' } }));
  assert.equal(coded['--k-app-backdrop'], 'url(/fondo.jpg)'); assert.equal(coded['--logo'], 'url(/logo.svg)');
});

test('checkThemeShape (stored themes) rejects payloads without requiring primary and accent', () => {
  assert.deepEqual(checkThemeShape({ mode: 'dark' }).filter(issue => issue.level === 'error'), []);
  assert.ok(checkThemeShape({ backdrop: 'url(https://evil.example/x)' }).some(issue => issue.level === 'error'));
  assert.ok(checkThemeShape([1]).some(issue => issue.level === 'error'));
  assert.ok(checkThemeShape({ nope: 1 }).some(issue => issue.level === 'warning' && issue.field === 'nope'));
});

test('a resolved theme fed back as input resolves to itself (controlled ThemeProvider round trip)', () => {
  for (const preset of THEME_PRESETS) {
    const once = resolveTheme(preset.theme);
    assert.deepEqual(resolveTheme(once), once, preset.id);
  }
  const plain = resolveTheme({});
  assert.equal(resolveTheme(plain).focus.enabled, false, 'a resolved focus keeps enabled: false');
});

// ── Registro: cada baja quita solo lo suyo ─────────────────────────────────
test('theme presets: unregistering a replaced preset keeps the replacement, and the original comes back', () => {
  const reg = require('../src/theme/registry.ts');
  const a = { id: 'test-pila', label: 'A', theme: { colors: BASE_COLORS } };
  const b = { id: 'test-pila', label: 'B', theme: { colors: BASE_COLORS } };
  const offA = reg.registerThemePreset(a, { source: 'plugin-a' });
  const offB = reg.registerThemePreset(b, { source: 'plugin-b', replace: true });
  assert.equal(reg.getThemePreset('test-pila').label, 'B');
  assert.equal(reg.getThemePresets().filter(p => p.id === 'test-pila').length, 1, 'one entry per id');
  offA();
  assert.equal(reg.getThemePreset('test-pila').label, 'B', 'A leaving does not take B');
  offA();
  assert.equal(reg.getThemePreset('test-pila').label, 'B', 'a second call does nothing');
  offB();
  assert.equal(reg.getThemePreset('test-pila'), undefined);
  // Al revés: quitar el de arriba devuelve el de abajo; y por fuente, igual.
  reg.registerThemePreset(a, { source: 'plugin-a' });
  const offB2 = reg.registerThemePreset(b, { source: 'plugin-b', replace: true });
  offB2();
  assert.equal(reg.getThemePreset('test-pila').label, 'A');
  reg.registerThemePreset(b, { source: 'plugin-b', replace: true });
  reg.unregisterThemeSource('plugin-b');
  assert.equal(reg.getThemePreset('test-pila').label, 'A');
  reg.unregisterThemePreset('test-pila');
  assert.equal(reg.getThemePreset('test-pila'), undefined);
  // url() en un preset: solo con allowUrls.
  const withUrl = { id: 'test-url', label: 'U', theme: { colors: BASE_COLORS, backdrop: 'url(/x.jpg)' } };
  const errors = console.error; console.error = () => {};
  try { reg.registerThemePreset(withUrl); } finally { console.error = errors; }
  assert.equal(reg.getThemePreset('test-url'), undefined);
  const offUrl = reg.registerThemePreset(withUrl, { allowUrls: true });
  assert.equal(reg.getThemePreset('test-url').theme.backdrop, 'url(/x.jpg)'); offUrl();
});

test('tokens: same namespace stacks, each unregister removes only its own record, bad names are skipped', () => {
  const reg = require('../src/theme/registry.ts');
  let calls = 0; const unsubscribe = reg.subscribeThemePresets(() => { calls += 1; });
  const before = reg.getRegisteredTokens();
  const off1 = reg.registerTokens('test-ns', { '--t-a': '1px' });
  const off2 = reg.registerTokens('test-ns', { 't-a': '2px', 't-b': 3 });
  assert.notEqual(reg.getRegisteredTokens(), before, 'a new snapshot when tokens change');
  assert.equal(reg.getRegisteredTokens()['--t-a'], '2px'); assert.equal(reg.getRegisteredTokens()['--t-b'], '3');
  off1();
  assert.equal(reg.getRegisteredTokens()['--t-a'], '2px', 'the older record leaving keeps the newer');
  off2();
  assert.equal(reg.getRegisteredTokens()['--t-a'], undefined);
  const off3 = quiet(() => reg.registerTokens('test-ns', { 'x;}': 'red', '--t-c': 'x</style>', '--t-d': 'url(/ok.png)' }));
  assert.deepEqual(Object.keys(reg.getRegisteredTokens()).filter(key => key.startsWith('--t-') || key.includes(';')), ['--t-d']);
  off3(); unsubscribe();
  assert.ok(calls >= 4);
  const tokens = reg.getRegisteredTokens(); reg.registerThemePreset({ id: 'test-snap', label: 'S', theme: { colors: BASE_COLORS } })();
  assert.equal(reg.getRegisteredTokens(), tokens, 'registering a preset keeps the tokens snapshot');
});

test('applyTheme removes the variables it wrote before and no longer applies (unregistered tokens, dropped vars)', () => {
  const { applyTheme, clearTheme } = require('../src/theme/applyTheme.ts');
  const reg = require('../src/theme/registry.ts');
  const props = new Map();
  const el = {
    style: { setProperty: (k, v) => props.set(k, v), removeProperty: k => props.delete(k), colorScheme: '' },
    classList: { toggle() {}, add() {}, remove() {} },
    removeAttribute() {}, setAttribute() {},
  };
  const saved = global.document;
  global.document = { documentElement: {}, head: { querySelector: () => null } };
  try {
    const off = reg.registerTokens('test-apply', { '--t-plugin': '1px' });
    applyTheme({ vars: { '--t-own': 'red' } }, el, { injectFontLink: false });
    assert.equal(props.get('--t-plugin'), '1px'); assert.equal(props.get('--t-own'), 'red');
    off();
    applyTheme({}, el, { injectFontLink: false });
    assert.equal(props.has('--t-plugin'), false, 'unregistered token is gone');
    assert.equal(props.has('--t-own'), false, 'dropped var is gone');
    assert.equal(props.get('--bg-card'), '#ffffff');
    reg.registerTokens('test-apply', { '--t-late': '2px' });
    applyTheme({}, el, { injectFontLink: false });
    clearTheme(el);
    assert.equal(props.size, 0, 'clearTheme removes everything applyTheme wrote, plugin tokens included');
    reg.unregisterTokens('test-apply');
  } finally {
    global.document = saved;
  }
});

test('themeToPresetSource adds allowUrls only when the theme needs it, so pasted code registers', () => {
  const { themeToPresetSource } = require('../src/theme/export.ts');
  const withUrl = { colors: BASE_COLORS, backdrop: 'url(/fondo.jpg)' };
  assert.match(themeToPresetSource({ id: 'x', label: 'X', source: 'app' }, withUrl), /\}, \{ source: "app", allowUrls: true \}\);/);
  assert.match(themeToPresetSource({ id: 'x', label: 'X' }, withUrl), /\}, \{ allowUrls: true \}\);/);
  assert.doesNotMatch(themeToPresetSource({ id: 'x', label: 'X' }, { colors: BASE_COLORS }), /allowUrls/);
  assert.doesNotMatch(themeToPresetSource({ id: 'x', label: 'X' }, { colors: BASE_COLORS, backdrop: 'x}' }), /allowUrls/, 'dangerous values are not waved through');
});

test('a theme stored by the provider keeps its url() backdrop, but a dangerous stored value is still rejected', () => {
  assert.deepEqual(checkThemeShape({ backdrop: 'url(/fondo.jpg)' }, { allowUrls: true }).filter(i => i.level === 'error'), []);
  assert.ok(checkThemeShape({ backdrop: 'url(/x)}</style>' }, { allowUrls: true }).some(i => i.level === 'error'));
  assert.ok(checkThemeShape({ shadows: { sm: 'url(/x)' } }, { allowUrls: true }).some(i => i.level === 'error'), 'only backdrop and vars');
});

test('the spring helpers are public from the main entry', () => {
  const motion = require('../src/motion/index.ts');
  assert.equal(motion.MAX_SETTLE, 10); assert.equal(typeof motion.minDamping, 'function'); assert.equal(typeof motion.settleableSpring, 'function');
});
