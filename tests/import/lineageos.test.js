import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { latestBuild, parseWiki, withBuild, withFiveG } from '../../scripts/import/sources/lineageos.js';

const dir = 'tests/fixtures/feeds/lineageos-wiki';
const entries = parseWiki(readdirSync(dir).map((file) => readFileSync(`${dir}/${file}`, 'utf8')));
const entry = (codename) => entries.find((item) => item.device.codenames[0] === codename);

test('migrated files are dropped and variants fold into one codename', () => {
  assert.equal(entry('flo'), undefined);
  const lmi = entry('lmi');
  assert.equal(lmi.device.name, 'POCO F2 Pro');
  assert.deepEqual(lmi.device.aliases, [
    'Redmi K30 Pro',
    'Redmi K30 Pro Zoom Edition',
    'M2004J11G',
    'M2001J11C',
    'M2001J11C',
    'M2001J11E',
  ]);
  assert.equal(lmi.row.install, 'https://wiki.lineageos.org/devices/lmi/install/variant1/');
});

test('hardware counts every variant, not just the first', () => {
  assert.deepEqual(entry('r8q').device.hardware, ['5g', 'cellular', 'fingerprint', 'nfc']);
});

test('variants with different chips list them all', () => {
  assert.equal(
    entry('fogos').device.soc,
    'Qualcomm SM6375 Snapdragon 695 / Qualcomm SM6375-AC Snapdragon 6s Gen 3',
  );
  assert.equal(entry('r8q').device.soc, 'Qualcomm SM8250 Snapdragon 865');
});

test('an active device gets android, firmware, relock and the upstream codename spelling', () => {
  const { vendor, device, row } = entry('fp4');
  assert.equal(vendor, 'Fairphone');
  assert.deepEqual(device.hardware, ['5g', 'cellular', 'esim', 'fingerprint', 'nfc']);
  assert.deepEqual(row, {
    status: 'active',
    android: 16,
    maintainer: 'mikeioannina',
    relock: 'no',
    firmware: '13/15',
    source: 'https://wiki.lineageos.org/devices/FP4/',
    install: 'https://wiki.lineageos.org/devices/FP4/install/',
  });
});

test('not unlockable is a no, bar Samsung, whose brand policy answers', () => {
  const { bootloader } = entry('drg').device;
  assert.equal(bootloader.unlock, 'no');
  assert.equal(bootloader.source, 'https://wiki.lineageos.org/devices/DRG/');
  assert.deepEqual(entry('dm1q').device.bootloader, {});
});

test('ims and esim quirks become features with a note', () => {
  const { row } = entry('dm1q');
  const statuses = Object.entries(row.features).map(([key, cell]) => [key, cell.status]);
  assert.deepEqual(statuses, [
    ['esim', 'broken'],
    ['volte', 'broken'],
    ['vowifi', 'broken'],
  ]);
  for (const cell of Object.values(row.features)) {
    assert.ok(cell.note);
    assert.equal(cell.source, 'https://wiki.lineageos.org/devices/dm1q/');
  }
});

test('camera quirks make the camera partial', () => {
  for (const codename of ['addison', 'beckham']) {
    const { camera } = entry(codename).row.features;
    assert.equal(camera.status, 'partial');
    assert.ok(camera.note);
    assert.equal(camera.source, `https://wiki.lineageos.org/devices/${codename}/`);
  }
});

test('no maintainers means discontinued, and no network means no cellular', () => {
  const { device, row } = entry('castor_windy');
  assert.equal(row.status, 'discontinued');
  assert.equal(row.maintainer, undefined);
  assert.equal(row.firmware, undefined);
  assert.equal(device.type, 'tablet');
  assert.deepEqual(device.hardware, ['nfc']);
});

test('set top boxes are marked to skip', () => {
  assert.equal(entry('beast').device.type, 'skip');
});

test('latest build comes from the newest build and its first file', () => {
  const builds = JSON.parse(readFileSync('tests/fixtures/feeds/lineageos-builds.json', 'utf8'));
  const expected = { version: '23.2', date: '2026-09-15', patch: '2026-09-01' };
  assert.deepEqual(latestBuild(builds), expected);
  assert.deepEqual(latestBuild(builds.toReversed()), expected);
  assert.equal(latestBuild([]), undefined);
});

test("a build's own Android beats the branch the wiki has moved to", () => {
  const row = { status: 'active', android: 17, relock: 'no', source: 'wiki', install: 'guide' };
  const latest = { version: '23.2', date: '2026-12-06' };
  assert.deepEqual(withBuild(row, latest), { ...row, android: 16, latest });
  assert.deepEqual(withBuild(row), row);
});

test("5G comes from iodéOS's table, but only on the same Android and only when it works", () => {
  const row = { status: 'active', android: 17, features: { esim: 'working' } };
  const iode = { status: 'active', android: 17, source: 'https://iode', features: { '5g': 'working' } };
  const { features } = withFiveG(row, iode);
  assert.equal(features.esim, 'working');
  assert.equal(features['5g'].status, 'working');
  assert.equal(features['5g'].inferred, true);
  assert.equal(features['5g'].source, 'https://iode');
  assert.equal(withFiveG(row, { ...iode, android: 16 }), row);
  assert.equal(withFiveG(row, { ...iode, status: 'discontinued' }), row);
  assert.equal(withFiveG(row, { ...iode, features: { '5g': { status: 'broken' } } }), row);
  assert.equal(withFiveG(row, undefined), row);
});
