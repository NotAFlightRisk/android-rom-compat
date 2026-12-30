import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromRules, officialBuilds } from '../../scripts/import/lineage.js';

const builds = officialBuilds([
  'codename: FP4\nversions: [18.1, 22.2, 23.0, 23.2]',
  'codename: rtwo\nvariant: 1\nversions: [21]',
  'codename: rtwo\nvariant: 2\nversions: [23.0]\nquirks: [nfc]',
  'codename: RMX3031\nversions: [22.2]\nquirks: [ims]',
  'codename: x1s\nversions: [23.2]\nquirks: [esim]',
]);

test('every variant of a codename counts, in Android versions', () => {
  assert.deepEqual(builds.get('fp4').android, [11, 15, 16, 16]);
  assert.deepEqual(builds.get('rtwo').android, [14, 16]);
});

test("LineageOS's rules cover a phone it has built on the same Android", () => {
  const features = fromRules(builds, 'FP4', 16);
  assert.deepEqual(Object.keys(features), ['fingerprint', 'nfc', 'bluetooth_audio']);
  for (const cell of Object.values(features)) {
    assert.equal(cell.status, 'working');
    assert.equal(cell.inferred, true);
  }
});

test('and say nothing about another Android, or a phone LineageOS never built', () => {
  assert.deepEqual(fromRules(builds, 'FP4', 13), {});
  assert.deepEqual(fromRules(builds, 'mimir', 14), {});
  assert.deepEqual(fromRules(builds, 'FP4', undefined), {});
});

test('NFC the wiki lists as broken stays out', () => {
  assert.deepEqual(Object.keys(fromRules(builds, 'rtwo', 16)), ['fingerprint', 'bluetooth_audio']);
});

test("calls are out where the wiki says LineageOS has no IMS, on the Android it's built for", () => {
  const { volte, vowifi } = fromRules(builds, 'rmx3031', 15);
  for (const cell of [volte, vowifi]) {
    assert.equal(cell.status, 'broken');
    assert.equal(cell.inferred, true);
    assert.equal(cell.source, 'https://wiki.lineageos.org/devices/RMX3031/');
  }
  assert.deepEqual(fromRules(builds, 'rmx3031', 16), {});
});

test("eSIM is out where the wiki says LineageOS can't add one", () => {
  const { esim, volte } = fromRules(builds, 'x1s', 16);
  assert.equal(esim.status, 'broken');
  assert.equal(esim.inferred, true);
  assert.equal(esim.source, 'https://wiki.lineageos.org/devices/x1s/');
  assert.equal(volte, undefined);
  assert.deepEqual(fromRules(builds, 'x1s', 15), {});
});
