import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse, parsePage, versionsOf } from '../../scripts/import/sources/halcyon.js';

const page = (title, maintainer) => `---
slug: /devices/rodin
title: "${title}"
---
- **Halcyon Version:** Bloom, Calla
- **Maintainer:** ${maintainer}
:::`;
const build = { datetime: 1797426417, version: '17.0', type: 'Beta' };
const phone = {
  codename: 'rodin',
  path: 'docs/official_devices/xiaomi/rodin.md',
  maintainer: 'Ido',
};
const now = Date.parse('2026-12-23');

test('only release branches with an update feed count, newest first', () => {
  const branches = ['16.0', '16.2', '17.0', '17.0-pif', '18.0', '17.1', 'ursinia'];
  assert.deepEqual(versionsOf(branches), ['18.0', '17.1', '17.0', '16.2']);
});

test('a page gives the name without its codename, and who maintains it', () => {
  assert.deepEqual(parsePage(page('Phone (2a) Plus (PacmanPro)', 'fukiame  ')), {
    name: 'Phone (2a) Plus',
    maintainer: 'fukiame',
  });
  assert.deepEqual(parsePage(page('Edge 40 (lyriq)*', '[Rex](https://github.com/rexix01)')), {
    name: 'Edge 40',
    maintainer: { name: 'Rex', link: 'https://github.com/rexix01' },
  });
  assert.deepEqual(parsePage('# Nothing here'), { name: undefined, maintainer: undefined });
});

test('a fresh beta makes an active row, marked as a beta', () => {
  assert.deepEqual(parse(build, phone, now), {
    status: 'active',
    channel: 'beta',
    android: 17,
    maintainer: 'Ido',
    latest: { version: '17.0', date: '2026-12-16' },
    source:
      'https://github.com/halcyonproject/wiki/blob/main/docs/official_devices/xiaomi/rodin.md',
    install: 'https://wiki.hlcyn.org/devices/rodin',
  });
});

test('stable builds have no channel, and old ones are discontinued', () => {
  const row = parse({ ...build, type: 'Release' }, phone, now + 200 * 864e5);
  assert.equal(row.channel, undefined);
  assert.equal(row.status, 'discontinued');
});
