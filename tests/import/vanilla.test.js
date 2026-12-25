import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse as alphadroid } from '../../scripts/import/sources/alphadroid.js';
import { parse as axionos } from '../../scripts/import/sources/axionos.js';
import { parse as evolutionx } from '../../scripts/import/sources/evolutionx.js';
import { parse as infinityx } from '../../scripts/import/sources/infinityx.js';
import { parse as mistos } from '../../scripts/import/sources/mistos.js';

const sourceOf = ({ row }) => row.features?.push.source;

test('Evolution X phones on a vanilla branch miss the Google apps', () => {
  const json = { response: [{ oem: 'Xiaomi', device: 'Redmi Note 4/4X', timestamp: 1798051279 }] };
  const on = (branch) => evolutionx(json, { codename: 'mido', branch });
  assert.equal(on('bka-vanilla').row.android, 16);
  assert.match(sourceOf(on('bka-vanilla')), /bka-vanilla\/builds\/mido\.json$/);
  assert.equal(sourceOf(on('bka')), undefined);
});

test('Infinity X phones miss them until there is a gapps feed', () => {
  const build = { timestamp: 1798094358, version: '4.3' };
  const from = (...paths) =>
    infinityx({ devicemodel: 'Redmi Note 5' }, build, {
      codename: 'whyred',
      branch: '17',
      paths: new Set(paths),
    });
  assert.match(sourceOf(from('vanilla/whyred.json')), /17\/vanilla\/whyred\.json$/);
  assert.equal(sourceOf(from('vanilla/whyred.json', 'gapps/whyred.json')), undefined);
});

test('AxionOS phones miss them when the build is a vanilla one', () => {
  const entry = { codename: 'lancelot', name: 'Redmi 9', brand: 'xiaomi', maintainer_ids: [] };
  const from = (build) => axionos(entry, { build, maintainers: new Map() });
  assert.match(sourceOf(from({ vanilla: true })), /VANILLA\/lancelot\.json$/);
  assert.equal(sourceOf(from({ vanilla: false })), undefined);
});

test('Mist OS phones miss them when every feed is vanilla', () => {
  const feed = { build: { oem: 'xiaomi', timestamp: 1796054489 }, path: 'VANILLA/lavender.json' };
  const from = (vanilla) => mistos(feed, { codename: 'lavender', branch: '17', vanilla });
  assert.match(sourceOf(from(true)), /17\/VANILLA\/lavender\.json$/);
  assert.equal(sourceOf(from(false)), undefined);
});

test('AlphaDroid phones miss them when every zip is vanilla', () => {
  const zips = (...variants) => ({
    response: variants.map((variant) => ({
      filename: `AlphaDroid-16-20260910-${variant}-grus-v4.7.zip`,
      timestamp: 1788998400,
    })),
  });
  assert.match(sourceOf(alphadroid(zips('vanilla'), undefined, 'grus')), /main\/grus\.json$/);
  assert.equal(sourceOf(alphadroid(zips('vanilla', 'gapps'), undefined, 'grus')), undefined);
});
