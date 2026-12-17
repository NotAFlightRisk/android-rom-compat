import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../src/lib/data/load.js';
import { buildModel } from '../src/lib/data/model.js';
import { resolveCell } from '../src/lib/data/status.js';

const model = (now) => buildModel(loadData('tests/fixtures/good'), new Date(now));
const rowOf = (now, rom) =>
  model(now).support.find((row) => row.device.key === 'rocket' && row.rom.key === rom);
const unlockOf = (deviceUnlock, brandUnlock) => {
  const data = loadData('tests/fixtures/good');
  data.devices[0].data.bootloader = { unlock: deviceUnlock };
  data.brands.data[0].bootloader.unlock = brandUnlock;
  return buildModel(data).devices[0].bootloader;
};
const relockOf = (relockable) => {
  const data = loadData('tests/fixtures/good');
  data.roms.find(({ key }) => key === 'handmadeos').data.security.relockable_bootloader = relockable;
  return buildModel(data).support.find((row) => row.rom.key === 'handmadeos').relock;
};
const cellsOf = (row) =>
  Object.fromEntries(
    Object.entries(row.cells).map(([key, cell]) => [key, [cell.value, cell.origin]]),
  );

test('cells resolve report, then docs, then hardware, then ROM-wide', () => {
  assert.deepEqual(cellsOf(rowOf('2026-02-01', 'tidyos')), {
    nfc: ['partial', 'upstream'],
    volte: ['n/a', 'hardware'],
    push: ['working', 'report'],
    widevine: ['L3', 'report'],
  });
});

test("a device's own unlock beats the brand policy", () => {
  const [device] = model('2026-02-01').devices;
  assert.equal(device.brand.bootloader.source, 'https://acme.test/unlock');
  assert.deepEqual(device.bootloader, {
    unlock: 'conditional',
    notes: 'Carrier models are locked.',
  });
});

test('an unknown unlock takes the brand policy, marked as such', () => {
  assert.deepEqual(unlockOf('unknown', 'yes'), { unlock: 'yes', origin: 'brand' });
});

test('a brand without an unlock leaves the device unknown', () => {
  assert.deepEqual(unlockOf('unknown', undefined), { unlock: 'unknown' });
});

test("a device takes the brand's unlock costs, marked as such, unless it has its own", () => {
  const data = loadData('tests/fixtures/good');
  const [brandWide] = buildModel(data).devices;
  assert.deepEqual(brandWide.unlock_costs, {
    notes: 'Unlocking wipes the keys for good.',
    source: 'https://acme.test/costs',
    origin: 'brand',
  });
  const own = { notes: 'Only the camera.', source: 'https://acme.test/rocket' };
  data.devices[0].data.unlock_costs = own;
  assert.deepEqual(buildModel(data).devices[0].unlock_costs, own);
});

test('a phone takes a custom key when a ROM still relocks it, unless its own file says', () => {
  const data = loadData('tests/fixtures/good');
  assert.deepEqual(buildModel(data).devices[0].relock, {
    custom_key: 'yes',
    origin: 'rom',
    roms: ['tidyos'],
  });
  const own = { custom_key: 'unknown', notes: 'Ships with TidyOS.', source: 'https://acme.test' };
  data.devices[0].data.relock = own;
  assert.deepEqual(buildModel(data).devices[0].relock, own);
});

test("a ROM that's stopped building for a phone says nothing about its key", () => {
  const data = loadData('tests/fixtures/good');
  Object.assign(data.support.find(({ rom }) => rom === 'handmadeos').data, {
    status: 'discontinued',
    relock: 'yes',
  });
  assert.deepEqual(buildModel(data).devices[0].relock.roms, ['tidyos']);
  assert.equal(model('2027-03-01').devices[0].relock, undefined);
});

test("a card's own relock beats the ROM's", () => {
  assert.deepEqual(rowOf('2026-02-01', 'tidyos').relock, { status: 'yes', note: 'Check first' });
});

test("a card without a relock takes the ROM's no, marked as such", () => {
  assert.deepEqual(relockOf(false), { status: 'no', origin: 'rom' });
});

test('a relockable ROM leaves a card without a relock blank', () => {
  assert.equal(relockOf(true), undefined);
});

test('explicit values beat inferred ones, whatever layer they sit in', () => {
  const feature = { key: 'wallet' };
  const cell = resolveCell(feature, {
    report: { wallet: { status: 'working', inferred: true } },
    device: {},
    rom: { features: { wallet: { status: 'broken', note: 'Nope', source: 'https://x.test' } } },
  });
  assert.equal(cell.value, 'broken');
  assert.equal(cell.origin, 'rom');
  const onlyInferred = resolveCell(feature, {
    report: { wallet: { status: 'working', inferred: true } },
    device: {},
    rom: {},
  });
  assert.deepEqual([onlyInferred.value, onlyInferred.inferred], ['working', true]);
});

test('reports go stale after a year or a newer Android', () => {
  assert.equal(rowOf('2026-02-01', 'tidyos').cells.push.stale, false);
  assert.equal(rowOf('2027-02-01', 'tidyos').cells.push.stale, true);
  const cell = resolveCell(
    { key: 'nfc' },
    { report: { nfc: { status: 'working', android: 14 } }, device: {}, rom: {}, android: 15 },
  );
  assert.equal(cell.stale, true);
});

test('rows join docs, hand-written rows, variants and stock support', () => {
  const tidy = rowOf('2026-02-01', 'tidyos');
  assert.deepEqual(
    tidy.variants.map(({ key, latest }) => [key, latest.date]),
    [['plus', '2026-01-08']],
  );
  assert.equal(tidy.generated, true);
  const handmade = rowOf('2026-02-01', 'handmadeos');
  assert.deepEqual([handmade.generated, handmade.status, handmade.android], [false, 'active', 14]);
  assert.equal(tidy.device.stock.security_until, '2027-01-01');
});

test('a listed row with no build in a year is stalled, not active', () => {
  const statusOf = (now) => {
    const { active, stalled } = rowOf(now, 'tidyos');
    return { active, stalled };
  };
  assert.deepEqual(statusOf('2026-12-01'), { active: true, stalled: false });
  assert.deepEqual(statusOf('2027-02-01'), { active: false, stalled: true });
  assert.equal(rowOf('2027-02-01', 'handmadeos').stalled, false);
});

test("two brands' devices can share a codename and keep their own ROMs", () => {
  const data = loadData('tests/fixtures/good');
  const [rocket] = data.devices;
  data.brands.data.push({ key: 'zeta', name: 'Zeta' });
  data.devices.push({ ...rocket, brand: 'zeta', id: 'zeta/rocket' });
  const romsOf = (device) => device.support.map((row) => row.rom.key).sort();
  assert.deepEqual(
    buildModel(data).devices.map((device) => [device.id, romsOf(device)]),
    [
      ['acme/rocket', ['handmadeos', 'tidyos']],
      ['zeta/rocket', []],
    ],
  );
});

test('a device has ended once its ROMs stop, but not before any start', () => {
  const data = loadData('tests/fixtures/good');
  const [rocket] = data.devices;
  data.devices.push({
    ...rocket,
    key: 'comet',
    id: 'acme/comet',
    data: { ...rocket.data, codenames: ['comet'] },
  });
  const endedOf = () =>
    Object.fromEntries(buildModel(data).devices.map((device) => [device.key, device.ended]));
  assert.deepEqual(endedOf(), { rocket: false, comet: false });
  for (const rom of data.roms) rom.data.status = 'discontinued';
  assert.deepEqual(endedOf(), { rocket: true, comet: false });
});

test('device lists sort model numbers naturally across brands and ROM support', () => {
  const data = loadData('tests/fixtures/good');
  const [rocket] = data.devices;
  const [report] = data.support;
  const id = 'acme/rocket10';
  data.devices.unshift({ ...rocket, id, key: 'rocket10', data: { ...rocket.data, name: 'Rocket 10' } });
  data.support.unshift({ ...report, device: id, codename: 'rocket10' });

  const { devices, brands, roms } = buildModel(data);
  const expected = ['Rocket 2', 'Rocket 10'];
  assert.deepEqual(devices.map((device) => device.name), expected);
  assert.deepEqual(brands[0].devices.map((device) => device.name), expected);
  const rom = roms.find(({ key }) => key === report.rom);
  assert.deepEqual(rom.support.map(({ device }) => device.name), expected);
});
