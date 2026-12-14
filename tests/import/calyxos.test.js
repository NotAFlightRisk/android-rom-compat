import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse, supportEnds } from '../../scripts/import/sources/calyxos.js';

const fixture = (name) =>
  readFileSync(new URL(`../fixtures/feeds/${name}`, import.meta.url), 'utf8');
const devicesYml = fixture('calyxos-devices.yml');
const entries = parse(devicesYml, fixture('calyxos-downloads.yml'));
const byCodename = Object.fromEntries(
  entries.map((entry) => [entry.device.codenames[0], entry]),
);

test('a Pixel with a stable build gets latest, install and a plain relock', () => {
  const { tegu } = byCodename;
  assert.equal(tegu.brand, 'Google');
  assert.deepEqual(tegu.device, { name: 'Pixel 9a', codenames: ['tegu'], aliases: [] });
  assert.deepEqual(tegu.row, {
    status: 'active',
    channel: 'stable',
    android: 16,
    relock: 'yes',
    latest: { version: '7.2.5.20', date: '2026-09-09' },
    source: 'https://calyxos.org/docs/guide/device-support/',
    install: 'https://calyxos.org/install/devices/tegu/',
    features: {
      esim: { status: 'working', source: 'https://calyxos.org/features/list/#sim-support' },
    },
  });
});

test('eSIM works where CalyxOS says yes or dual, and stays unknown otherwise', () => {
  assert.equal(byCodename.fp4.row.features.esim.status, 'working');
  assert.equal(byCodename.lemonadep.row.features, undefined);
});

test('non-Pixels relock with a note, and keep upstream case in the install link', () => {
  const { fp4 } = byCodename;
  assert.equal(fp4.brand, 'Fairphone');
  assert.deepEqual(fp4.row.relock, {
    status: 'yes',
    note: "Check CalyxOS's device page before relocking",
  });
  assert.equal(fp4.row.install, 'https://calyxos.org/install/devices/FP4/');
});

test('model names lose "The" and "(beta)", and "and" splits off aliases', () => {
  assert.equal(byCodename.fp6.device.name, 'Fairphone (Gen. 6)');
  assert.equal(byCodename.fp6.row.channel, 'beta');
  assert.deepEqual(byCodename.fogos.device, {
    name: 'moto g34 5G',
    codenames: ['fogos'],
    aliases: ['g45 5G'],
  });
  assert.equal(byCodename.lemonadep.device.name, '9 Pro');
  assert.equal(byCodename.jasmine_sprout.device.name, 'Mi A2');
});

test('an "and" inside brackets stays part of the name', () => {
  const devices = `
modern_codenames: [FP6, bramble]
FP6:
  brand: fairphone
  model: The Fairphone (Gen. 6 and Gen. 6+)
bramble:
  brand: pixel
  model: Pixel 4a (5G) and Pixel 5
`;
  const [fp6, bramble] = parse(devices, 'stable: []').map(({ device }) => device);
  assert.equal(fp6.name, 'Fairphone (Gen. 6 and Gen. 6+)');
  assert.deepEqual(fp6.aliases, []);
  assert.deepEqual([bramble.name, bramble.aliases], ['Pixel 4a (5G)', ['Pixel 5']]);
});

test('upcoming and previous devices have no build, so no latest or install', () => {
  const { status, channel, latest } = byCodename.stallion.row;
  assert.deepEqual([status, channel, latest], ['active', 'beta', undefined]);
  assert.equal(byCodename.sunfish.row.status, 'discontinued');
  assert.equal(byCodename.sunfish.row.install, undefined);
});

test('an empty list, like upcoming between launches, is skipped', () => {
  const quiet = devicesYml.replace('upcoming_codenames:\n  - stallion\n', 'upcoming_codenames:\n');
  const codenames = parse(quiet, fixture('calyxos-downloads.yml')).map(
    (entry) => entry.device.codenames[0],
  );
  assert.deepEqual(codenames, Object.keys(byCodename).filter((name) => name !== 'stallion'));
});

test('only current Pixels hand over a zip to read the patch level from', () => {
  const zip = 'https://release.calyxos.org/ota/tegu/16/tegu-ota_update-260720520.zip';
  assert.equal(byCodename.tegu.zip, zip);
  for (const codename of ['fp6', 'fogos', 'otter', 'fp4', 'barbet', 'stallion']) {
    assert.equal(byCodename[codename].zip, undefined, codename);
  }
});

test('supportEnds keeps real months only', () => {
  const ends = supportEnds(devicesYml);
  assert.equal(ends.tegu, '2032-04-01');
  assert.equal(ends.fp4, '2026-12-01');
  assert.equal(ends.otter, undefined);
  assert.equal(ends.lemonadep, undefined);
});
