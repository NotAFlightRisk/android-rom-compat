import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearly, pathWords, prepare, readQuery, search, searchPath } from '../src/lib/search.js';

const device = (name, extra) => ({
  name,
  url: `/devices/acme/${name}/`,
  brand: 'google',
  codenames: [name],
  type: 'phone',
  unlock: 'yes',
  ended: false,
  roms: {},
  ...extra,
});

const catalogue = prepare({
  roms: [
    { key: 'lineageos', name: 'LineageOS' },
    { key: 'pixelos', name: 'PixelOS' },
    { key: 'grapheneos', name: 'GrapheneOS' },
  ],
  brands: [{ key: 'google', name: 'Google' }],
  features: [
    { key: 'volte', name: 'VoLTE' },
    { key: '5g', name: '5G' },
  ],
  devices: [
    device('Google Pixel 7', {
      codenames: ['panther'],
      released: 2022,
      roms: { lineageos: ['volte'], pixelos: [], grapheneos: [] },
    }),
    device('Google Pixel 7 Pro', {
      codenames: ['cheetah'],
      released: 2022,
      roms: { lineageos: [] },
    }),
    device('Google Pixel 7a', {
      codenames: ['lynx'],
      released: 2023,
      roms: { pixelos: ['volte'] },
    }),
    device('Samsung Galaxy S21', {
      codenames: ['o1s'],
      aliases: ['SM-G991B'],
      ended: true,
    }),
    device('Samsung Galaxy S20 5G', { codenames: ['x1s'], roms: { lineageos: ['volte', '5g'] } }),
    device('Samsung Galaxy A52 4G', { codenames: ['a52q'] }),
    device('Xiaomi POCO X3 Pro', { codenames: ['vayu'] }),
    device('Realme 5/5i/5s', { codenames: ['r5x'] }),
    device('Nubia Red Magic 5G', { codenames: ['nx659j'] }),
    device('Nubia Play 5G', { codenames: ['nx651j'], aliases: ['Red Magic 5G Lite'] }),
    device('OSOM OV1', { codenames: ['ov1'], roms: { lineageos: [] } }),
  ],
});

const names = (query, filters) => search(catalogue, query, filters).devices.map(({ name }) => name);

test('generated search links reuse the static search page and preserve the full query', () => {
  assert.equal(searchPath('pixel 8'), '/search/?q=pixel%208');

  const term = 'Realme 5/5i/5s + & model';
  const link = new URL(searchPath(term), 'https://example.test');
  assert.equal(link.pathname, '/search/');
  assert.deepEqual([...link.searchParams], [['q', term]]);
});

test('a URL path splits on percent escapes, so an encoded space is not a digit', () => {
  assert.deepEqual(pathWords(['google', 'pixel%208', '']), ['google', 'pixel', '8']);
});

test('the plainest name that fits comes first', () => {
  assert.deepEqual(names('pixel 7'), ['Google Pixel 7', 'Google Pixel 7a', 'Google Pixel 7 Pro']);
});

test('codenames and model numbers find their phone, however they are typed', () => {
  for (const query of ['lynx', 'pixel7a', 'Pixel 7A']) {
    assert.equal(names(query)[0], 'Google Pixel 7a');
  }
  for (const query of ['SM-G991B', 'SM-G991B/DS', 'SM-G991B/DSM', 'smg991b', 'g991b']) {
    assert.deepEqual(names(query), ['Samsung Galaxy S21']);
  }
});

test('a model number still finds its phone with the brand or name in front', () => {
  for (const query of ['samsung SM-G991B', 'galaxy s21 SM-G991B', 'samsung g991b']) {
    assert.deepEqual(names(query), ['Samsung Galaxy S21']);
  }
  assert.deepEqual(names('pixel SM-G991B'), []);
});

test('5G, a model number or the brand around a name still finds the right phone', () => {
  const phones = prepare({
    roms: [],
    brands: [
      { key: 'samsung', name: 'Samsung' },
      { key: 'xiaomi', name: 'Xiaomi' },
    ],
    features: [],
    devices: [
      device('Samsung Galaxy S III'),
      device('Samsung Galaxy A12', { codenames: ['a12'], aliases: ['SM-A125F'] }),
      device('Samsung Galaxy A18 (Exynos)', { codenames: ['a18'], aliases: ['SM-A185F'] }),
      device('Samsung Galaxy A18 (Helio)', { codenames: ['a18m'], aliases: ['SM-A185G'] }),
      device('Samsung Galaxy A26 5G (Exynos 1280)', { hardware: ['5g', 'cellular'] }),
      device('Xiaomi Poco X2', {
        brand: 'xiaomi',
        aliases: ['Redmi K30'],
        hardware: ['cellular'],
      }),
      device('Xiaomi Redmi K30 5G', { brand: 'xiaomi', hardware: ['5g', 'cellular'] }),
    ],
  });
  const found = (query) => search(phones, query).devices.map(({ name }) => name);
  assert.equal(found('galaxy a12 5g')[0], 'Samsung Galaxy A12');
  assert.equal(found('galaxy a18 5g').length, 2);
  assert.deepEqual(found('a185g'), ['Samsung Galaxy A18 (Helio)']);
  assert.deepEqual(found('Samsung Galaxy A12 SM-A125F/DS'), ['Samsung Galaxy A12']);
  assert.equal(found('xiaomi redmi k30 4g')[0], 'Xiaomi Poco X2');
  assert.deepEqual(found('galaxy s3'), ['Samsung Galaxy S III']);
  assert.deepEqual(found('galaxy s iii'), ['Samsung Galaxy S III']);
});

test('a ROM or feature in the query keeps only the phones where it fits', () => {
  assert.deepEqual(names('pixel lineage'), ['Google Pixel 7', 'Google Pixel 7 Pro']);
  assert.deepEqual(names('pixel volte'), ['Google Pixel 7', 'Google Pixel 7a']);
  assert.deepEqual(names('pixel 7 lineageos volte'), ['Google Pixel 7']);
  assert.deepEqual(names('', { works: 'volte', rom: 'pixelos' }), ['Google Pixel 7a']);
});

test('a word from a phone name stays a word, even when a ROM or feature starts with it', () => {
  assert.deepEqual(names('galaxy s20 5g'), ['Samsung Galaxy S20 5G']);
  assert.deepEqual(readQuery('pixe', catalogue).roms, []);
  assert.deepEqual(
    readQuery('lineage', catalogue).roms.map(({ key }) => key),
    ['lineageos'],
  );
});

test('a ROM typed as two words, like "lineage os", is still that ROM', () => {
  assert.deepEqual(names('lineage os'), names('lineageos'));
  assert.deepEqual(names('lineage os pixel 7'), ['Google Pixel 7', 'Google Pixel 7 Pro']);
  assert.deepEqual(names('graphene os'), ['Google Pixel 7']);
});

test('two words of a name run together still find the phone, its own name first', () => {
  assert.deepEqual(names('redmagic 5g'), ['Nubia Red Magic 5G', 'Nubia Play 5G']);
  assert.deepEqual(names('galaxys 21'), ['Samsung Galaxy S21']);
  assert.deepEqual(names('galaxy 205'), []);
});

test('a feature typed on its own is the feature, even if a phone is named after it', () => {
  assert.deepEqual(names('5g'), ['Samsung Galaxy S20 5G']);
  assert.deepEqual(search(catalogue, '5g').named.features, ['5g']);
});

test('a ROM or feature that is still being typed leaves the results be', () => {
  assert.deepEqual(names('pixel 7 l'), names('pixel 7'));
  assert.deepEqual(names('pixel 5'), []);
});

test('two ROMs and a feature need it working on both', () => {
  assert.deepEqual(names('lineage pixelos'), ['Google Pixel 7']);
  assert.deepEqual(names('lineage pixelos volte'), []);
});

test('one typo still finds the phone', () => {
  assert.ok(nearly('pixle', 'pixel'));
  assert.ok(!nearly('pixel', 'pixies'));
  assert.deepEqual(names('pxiel 7a'), ['Google Pixel 7a']);
});

test('ended support sinks below the rest, or goes when asked', () => {
  assert.deepEqual(names('galaxy'), [
    'Samsung Galaxy S20 5G',
    'Samsung Galaxy A52 4G',
    'Samsung Galaxy S21',
  ]);
  assert.deepEqual(names('galaxy', { active: true }), ['Samsung Galaxy S20 5G']);
  assert.deepEqual(names('pixel 7 pro', { active: true }), ['Google Pixel 7 Pro']);
  assert.deepEqual(names('google', { active: true }).length, 3);
});

test('words wrapped round a phone drop out when nothing fits with them in', () => {
  assert.deepEqual(names('pixel 7 rom'), names('pixel 7'));
  assert.deepEqual(names('roms for pixel 7'), names('pixel 7'));
  assert.deepEqual(names('pixel 7 on lineageos'), names('pixel 7 lineageos'));
  assert.deepEqual(names('does pixel 7 support grapheneos'), ['Google Pixel 7']);
  assert.deepEqual(names('rom lineageos'), names('lineageos'));
  assert.deepEqual(names('does it support'), []);
  for (const query of ['custom rom for realme 5s', 'i need a software for realme 5s']) {
    assert.deepEqual(names(query), ['Realme 5/5i/5s']);
  }
});

test('the, work and 5G wrapped round a phone drop out too', () => {
  assert.deepEqual(names('roms for the pixel 7'), names('pixel 7'));
  assert.deepEqual(names('does the pixel 7 support grapheneos'), ['Google Pixel 7']);
  assert.deepEqual(names('what roms work on pixel 7'), names('pixel 7'));
  assert.deepEqual(names('Samsung Galaxy S21 5G'), ['Samsung Galaxy S21']);
  assert.deepEqual(names('Model number: SM-G991B'), ['Samsung Galaxy S21']);
});

test("a phone's whole name or alias finds it first, with or without 4G or 5G on the end", () => {
  const hardware = ['5g', 'cellular'];
  const phones = prepare({
    roms: [],
    brands: [{ key: 'samsung', name: 'Samsung' }],
    features: [],
    devices: [
      device('Samsung Galaxy M23 5G', { hardware }),
      device('Samsung Galaxy S23', { hardware }),
      device('Google Pixel 4a 5G', { hardware }),
      device('Google Pixel 4a', { hardware: ['cellular'] }),
      device('Google Pixel 5', { hardware }),
      device('Samsung Galaxy S20 (4G/5G)', { hardware }),
      device('Samsung Galaxy S4', { brand: 'samsung', hardware: ['cellular'] }),
      device('Xiaomi Redmi 12 5G', { hardware }),
      device('Xiaomi Note 12/Poco X5', { aliases: ['Redmi Note 12'], hardware }),
      device('Samsung Galaxy S20 FE (Snapdragon)', { hardware }),
      device('Samsung Galaxy A21s', { hardware: ['cellular'] }),
      device('Samsung Galaxy S21 5G (Exynos)', { hardware }),
      device('Xiaomi Redmi 17 5G', { aliases: ['POCO M8x 5G'], hardware }),
      device('Xiaomi Redmi Note 15 5G', { aliases: ['POCO M8 5G'], hardware }),
    ],
  });
  const first = (query) => search(phones, query).devices[0].name;
  assert.equal(first('galaxy s23 5g'), 'Samsung Galaxy S23');
  assert.equal(first('pixel 5 5g'), 'Google Pixel 5');
  assert.equal(first('pixel 4a 4g'), 'Google Pixel 4a');
  assert.equal(first('pixel 4a 5g'), 'Google Pixel 4a 5G');
  assert.equal(first('galaxy s4'), 'Samsung Galaxy S4');
  assert.equal(first('redmi note 12'), 'Xiaomi Note 12/Poco X5');
  assert.equal(first('redmi note 12 5g'), 'Xiaomi Note 12/Poco X5');
  assert.equal(first('pixel 4a'), 'Google Pixel 4a');
  assert.equal(first('poco m8'), 'Xiaomi Redmi Note 15 5G');
  assert.equal(first('galaxy s20'), 'Samsung Galaxy S20 (4G/5G)');
  assert.equal(first('galaxy s21'), 'Samsung Galaxy S21 5G (Exynos)');
  assert.equal(first('s21'), 'Samsung Galaxy S21 5G (Exynos)');
});

test('LTE on the end means 4G, but a name that says LTE comes first', () => {
  const phones = prepare({
    roms: [],
    brands: [{ key: 'samsung', name: 'Samsung' }],
    features: [],
    devices: [
      device('Samsung Galaxy S9', { hardware: ['cellular'] }),
      device('Samsung Galaxy Tab S9 (LTE/5G)', { hardware: ['5g', 'cellular'] }),
      device('Samsung Galaxy S5 (International 3G)', { hardware: ['cellular'] }),
      device('Samsung Galaxy S5 LTE (G900F)', { hardware: ['cellular'] }),
      device('Samsung Galaxy A20s', { hardware: ['cellular'] }),
      device('Samsung Galaxy S20 (4G/5G)', { brand: 'samsung', hardware: ['5g', 'cellular'] }),
      device('Samsung Galaxy A23', { hardware: ['cellular'] }),
      device('Samsung Galaxy S23', { hardware: ['5g', 'cellular'] }),
      device('Motorola moto z', { hardware: ['cellular'], ended: true }),
      device('Motorola moto z2 force', { aliases: ['moto z (2018)'], hardware: ['cellular'] }),
    ],
  });
  const first = (query) => search(phones, query).devices[0]?.name;
  assert.equal(first('motorola moto z lte'), 'Motorola moto z');
  assert.equal(first('galaxy s9 lte'), 'Samsung Galaxy S9');
  assert.equal(first('galaxy s9 4g lte'), 'Samsung Galaxy S9');
  assert.equal(first('galaxy s5 lte'), 'Samsung Galaxy S5 LTE (G900F)');
  assert.equal(first('galaxy s20 lte'), 'Samsung Galaxy S20 (4G/5G)');
  assert.equal(first('galaxy s23 lte'), 'Samsung Galaxy S23');
  assert.equal(first('galaxy s23 4g'), 'Samsung Galaxy S23');
});

test('a phone name that happens to hold one of those words still counts', () => {
  assert.deepEqual(names('samsung a52'), ['Samsung Galaxy A52 4G']);
  assert.deepEqual(names('poco x3 pro'), ['Xiaomi POCO X3 Pro']);
  assert.deepEqual(names('pixel 7a lineage'), []);
});

test('nothing typed and nothing picked lists nothing', () => {
  assert.deepEqual(names(''), []);
  assert.deepEqual(names('zzzz'), []);
});
