import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feedsOf, newestOf, parse } from '../../scripts/import/sources/mistos.js';

const build = {
  maintainer: 'Y4shXD',
  oem: 'Xiaomi',
  device: 'REDMI 13C 5G / POCO M6 5G',
  filename: 'MistOS-5.2-Stable-17.0-MINI-20261205-1649-air-OFFICIAL.zip',
  download:
    'https://sourceforge.net/projects/project-mistos/files/Android17/air/build.zip/download',
  timestamp: 1796489245,
  version: '5.2-Stable',
};
const entry = {
  OEM: 'Xiaomi',
  deviceName: 'REDMI 13C 5G / POCO M6 5G',
  codename: 'air',
  maintainer: 'Y4shXD',
  enabled: true,
};
const feed = { build, path: 'MINI/air.json' };
const live = { codename: 'air', branch: '17', entry };
const now = Date.parse('2026-12-14');

test('feeds group by codename across the build type folders', () => {
  const paths = [
    'GAPPS/RMX2061.json',
    'VANILLA/RMX2061.json',
    'MINI/air.json',
    'changelogs/air.txt',
    'README.md',
  ];
  assert.deepEqual(
    feedsOf(paths),
    new Map([
      ['rmx2061', ['GAPPS/RMX2061.json', 'VANILLA/RMX2061.json']],
      ['air', ['MINI/air.json']],
    ]),
  );
});

test('the newest build wins, and feeds without one are skipped', () => {
  const older = { build: { ...build, timestamp: 1790000000 }, path: 'GAPPS/air.json' };
  assert.equal(newestOf([older, feed, { path: 'PICO/air.json' }]), feed);
  assert.equal(newestOf([{ path: 'PICO/air.json', build: { timestamp: 0 } }]), undefined);
});

test('a fresh build on the site makes an active row, linking its page', () => {
  const { brand, device, row, download } = parse(feed, live, now);
  assert.equal(brand, 'Xiaomi');
  assert.equal(download, build.download);
  assert.deepEqual(device, { name: 'REDMI 13C 5G', codenames: ['air'] });
  assert.deepEqual(row, {
    status: 'active',
    android: 17,
    maintainer: 'Y4shXD',
    latest: { version: '5.2', date: '2026-12-05' },
    source: 'https://projectmistos.in/devices/air',
  });
});

test('old builds and phones off the site read as discontinued, linking the feed', () => {
  assert.equal(parse(feed, live, now + 200 * 864e5).row.status, 'discontinued');
  const hidden = parse(feed, { ...live, entry: { ...entry, enabled: false } }, now).row;
  assert.equal(hidden.status, 'discontinued');
  assert.equal(
    hidden.source,
    'https://github.com/MistOS-Devices/official_devices/blob/17/MINI/air.json',
  );
  assert.equal(parse(feed, { ...live, entry: undefined }, now).row.status, 'discontinued');
});

test('a feed with blanks falls back to the site list for maker, name and maintainer', () => {
  const blank = { ...build, maintainer: '', oem: '', device: '' };
  const { brand, device, row } = parse({ ...feed, build: blank }, live, now);
  assert.equal(brand, 'Xiaomi');
  assert.equal(device.name, 'REDMI 13C 5G');
  assert.equal(row.maintainer, 'Y4shXD');
});

test('a phone named by its codename gives no name', () => {
  const bare = { ...build, device: 'air' };
  const { device } = parse({ ...feed, build: bare }, { ...live, entry: undefined }, now);
  assert.equal(device.name, undefined);
});
