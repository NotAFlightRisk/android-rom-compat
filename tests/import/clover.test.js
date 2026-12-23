import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makerOf, newestFeeds, parse } from '../../scripts/import/sources/clover.js';

const build = { datetime: 1797955456, version: '4.3', os_sdk_level: 37 };
const entry = { codename: 'rodin', maintainer: { name: 'RAM-UNLOK' }, released: true };
const live = { codename: 'rodin', branch: '17', entry };
const now = Date.parse('2026-12-23');

test('each phone keeps the feeds of the newest branch that has it', () => {
  const trees = [
    ['devices/gms/PL2.json', 'devices/vanilla/PL2.json', 'site/devices/pl2.json'],
    ['devices/gms/PL2.json', 'devices/gms/spartan.json'],
    ['devices/Pong.json', 'devices/spartan.json'],
  ];
  assert.deepEqual(
    newestFeeds(['17', '16', '15'], trees),
    new Map([
      ['pl2', { branch: '17', paths: ['devices/gms/PL2.json', 'devices/vanilla/PL2.json'] }],
      ['spartan', { branch: '16', paths: ['devices/gms/spartan.json'] }],
      ['pong', { branch: '15', paths: ['devices/Pong.json'] }],
    ]),
  );
});

test('two names for one maker are still one maker', () => {
  assert.equal(makerOf('POCO & Redmi', 'nosuchphone'), 'Xiaomi');
  assert.equal(makerOf('Nokia', 'nosuchphone'), 'nokia');
  assert.equal(makerOf(undefined, 'alioth'), 'Xiaomi');
  assert.equal(makerOf(undefined, 'nosuchphone'), undefined);
});

test('a fresh build on the site makes an active row, with its install steps', () => {
  assert.deepEqual(parse(build, live, now), {
    status: 'active',
    android: 17,
    maintainer: 'RAM-UNLOK',
    latest: { version: '4.3', date: '2026-12-22' },
    source: 'https://thecloverproject.com/download/rodin',
    install: 'https://thecloverproject.com/download/rodin',
  });
});

test('a phone the site has pulled, or nobody looks after, is discontinued', () => {
  const status = (changes) =>
    parse(build, { ...live, entry: { ...entry, ...changes } }, now).status;
  assert.equal(status({ released: false }), 'discontinued');
  assert.equal(status({ maintainer: { name: 'Unmaintained' } }), 'discontinued');
  assert.equal(parse(build, live, now + 200 * 864e5).status, 'discontinued');
});

test("a feed with no SDK level takes its branch's Android", () => {
  const { os_sdk_level, ...bare } = build;
  assert.equal(parse(bare, { ...live, branch: '16' }, now).android, 16);
});
