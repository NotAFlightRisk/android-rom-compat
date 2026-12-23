import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feedsOf, newestOf, parse } from '../../scripts/import/sources/pixelbuilds.js';

const feed = {
  branch: 'infinity-oss',
  build: { datetime: 1797791762 },
  metadata: { 'post-sdk-level': '34', 'post-security-patch-level': '2026-12-01' },
};
const phone = { codename: 'sunfish', maintainer: 'PixelBoot', relockable: true };
const now = Date.parse('2026-12-23');

test('feeds group by codename, and empty files are left out', () => {
  const tree = [
    { path: 'sunfish/infinity-oss/ota.json', size: 419 },
    { path: 'sunfish/unity/ota.json', size: 411 },
    { path: 'sunfish/unity' },
    { path: 'sailfish/infinity-oss/ota.json', size: 0 },
    { path: 'devices.json', size: 1200 },
  ];
  assert.deepEqual(
    feedsOf(tree),
    new Map([
      [
        'sunfish',
        [
          { branch: 'infinity-oss', path: 'sunfish/infinity-oss/ota.json' },
          { branch: 'unity', path: 'sunfish/unity/ota.json' },
        ],
      ],
    ]),
  );
});

test('the newest build wins, whichever branch it is on', () => {
  const older = { branch: 'unity', build: { datetime: 1741351366 } };
  assert.equal(newestOf([older, feed, { branch: 'infinity' }]), feed);
  assert.equal(newestOf([{ branch: 'infinity' }]), undefined);
});

test('a fresh build makes an active row, read off the zip', () => {
  assert.deepEqual(parse(feed, phone, now), {
    status: 'active',
    android: 14,
    maintainer: 'PixelBoot',
    relock: 'yes',
    latest: { version: 'infinity-oss', date: '2026-12-20', patch: '2026-12-01' },
    source: 'https://pixelbuilds.org/download/sunfish',
    install: 'https://pixelbuilds.org/guide/sunfish',
  });
});

test('phones with no relock steps say no, and old builds are discontinued', () => {
  const row = parse(feed, { ...phone, relockable: undefined }, now + 200 * 864e5);
  assert.equal(row.relock, 'no');
  assert.equal(row.status, 'discontinued');
});
