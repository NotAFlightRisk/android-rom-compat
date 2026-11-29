import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  newestFeeds,
  newestFirst,
  officialOf,
  parse,
} from '../../scripts/import/sources/voltageos.js';

const build = {
  maintainer: 'GuidixX',
  oem: 'Xiaomi',
  device: 'POCO F6 / Redmi Turbo 3',
  filename: 'voltage-6.3-peridot-20261114-1907-OFFICIAL.zip',
  download: 'https://sourceforge.net/projects/voltage-os/files/peridot/build.zip/download',
  timestamp: 1794683174,
  version: '6.3',
};
const json = { response: [build] };
const now = Date.parse('2026-11-29');
const live = { codename: 'peridot', branch: '17', listed: true };

test('branches sort newest first, with point releases above their own Android', () => {
  const branches = ['12', '12l', '13', '15', '15-qpr1', '15-qpr2', '16', '16.2', '17', 'main'];
  assert.deepEqual(newestFirst(branches), [
    '17',
    '16.2',
    '16',
    '15-qpr2',
    '15-qpr1',
    '15',
    '13',
    '12l',
    '12',
  ]);
});

test('the official list keeps each codename, minus blanks and comments', () => {
  const text = 'Tetris:187F57A9\n# raphael:1A9A912C\n\nsweet:0B14389A\n';
  assert.deepEqual(officialOf(text), new Set(['tetris', 'sweet']));
});

test('each codename comes from the newest branch that has its feed', () => {
  const trees = [
    ['peridot.json', 'changelog_peridot.txt'],
    ['peridot.json', 'daisy.json'],
  ];
  assert.deepEqual(newestFeeds(['17', '16.2'], trees), [
    { codename: 'peridot', branch: '17' },
    { codename: 'daisy', branch: '16.2' },
  ]);
});

test('a fresh build on the site makes an active row, linking its download page', () => {
  const { brand, device, row, download } = parse(json, live, now);
  assert.equal(brand, 'Xiaomi');
  assert.equal(download, build.download);
  assert.deepEqual(device, { name: 'POCO F6', codenames: ['peridot'] });
  assert.deepEqual(row, {
    status: 'active',
    maintainer: 'GuidixX',
    latest: { version: '6.3', date: '2026-11-14' },
    source: 'https://www.voltageos.com/devices/download/peridot',
  });
});

test('old, end-of-life and unlisted builds read as discontinued', () => {
  const eol = { ...build, filename: 'voltage-5.11-EOL-z2_plus-20260709-1023-OFFICIAL.zip' };
  assert.equal(parse(json, live, now + 200 * 864e5).row.status, 'discontinued');
  assert.equal(parse({ response: [eol] }, live, now).row.status, 'discontinued');
  const old = parse(json, { codename: 'peridot', branch: '16.2', listed: false }, now).row;
  assert.equal(old.status, 'discontinued');
  assert.equal(
    old.source,
    'https://github.com/VoltageOS/android_vendor_voltageota/blob/16.2/peridot.json',
  );
});

test('an EOL tag comes off the version', () => {
  const eol = { ...build, version: '5.11-EOL' };
  assert.equal(parse({ response: [eol] }, live, now).row.latest.version, '5.11');
});

test('a feed that names the phone by its codename gives no name', () => {
  const bare = { ...build, oem: 'Xiaomi', device: 'apollo' };
  const { device } = parse({ response: [bare] }, { ...live, codename: 'apollo' }, now);
  assert.equal(device.name, undefined);
});

test('a feed with a blank maker still gives a row, leaving the brand to our own files', () => {
  const blank = { ...build, maintainer: '', oem: '', device: '' };
  const { brand, device, row } = parse({ response: [blank] }, live, now);
  assert.equal(brand, undefined);
  assert.equal(device.name, undefined);
  assert.equal(row.status, 'discontinued');
});

test('feeds with no build date are skipped', () => {
  assert.equal(parse({ response: [{ ...build, timestamp: 0 }] }, live, now), undefined);
  assert.equal(parse({}, live, now), undefined);
});
