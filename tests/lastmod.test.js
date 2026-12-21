import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedOn } from '../src/lib/data/changes.js';
import { lastChangedPages } from '../src/lib/lastmod.js';

// two ROMs and a brand of ten phones, linked the way buildModel() links them,
// so a compare page exists
const world = () => {
  const roms = ['alpha', 'beta'].map((key) => ({
    key,
    name: key,
    url: `/roms/${key}/`,
    status: 'active',
    support: [],
  }));
  const brand = { url: '/devices/acme/', devices: [] };
  const devices = Array.from({ length: 10 }, (_, i) => {
    const device = { id: `acme/p${i}`, url: `/devices/acme/p${i}/`, support: [] };
    for (const rom of roms) {
      const row = { device, rom, active: true };
      device.support.push(row);
      rom.support.push(row);
    }
    brand.devices.push(device);
    return device;
  });
  return { model: { devices, roms, brands: [brand] }, devices, roms, brand };
};

const rowOf = (device, rom) => device.support.find((row) => row.rom.key === rom);
const lastmods = (model, changes = [], imported = new Map()) =>
  lastChangedPages(model, changedOn(changes), imported);

test('a phone whose changelog entry is newer than its build takes the changelog date', () => {
  const { model, devices } = world();
  rowOf(devices[0], 'alpha').latest = { date: '2026-12-01' };
  const pages = lastmods(model, [
    { type: 'device', id: 'acme/p0', date: '2026-12-14' },
    { type: 'support', id: 'acme/p0', rom: 'alpha', date: '2026-12-16' },
  ]);
  assert.equal(pages.get('/devices/acme/p0/'), '2026-12-16');
});

test('a phone with no build still gets a lastmod from its changelog entries', () => {
  const { model } = world();
  const pages = lastmods(model, [
    { type: 'support', id: 'acme/p1', rom: 'beta', date: '2026-12-16' },
  ]);
  assert.equal(pages.get('/devices/acme/p1/'), '2026-12-16');
});

test('a newer build still beats an older logged change', () => {
  const { model, devices } = world();
  rowOf(devices[2], 'beta').latest = { date: '2026-12-20' };
  const pages = lastmods(model, [{ type: 'device', id: 'acme/p2', date: '2026-12-14' }]);
  assert.equal(pages.get('/devices/acme/p2/'), '2026-12-20');
});

test('brand, ROM and compare pages take the newest change across their phones', () => {
  const { model } = world();
  // one phone changed on alpha; every phone here is on both ROMs, so beta and the pair see it too
  const pages = lastmods(model, [
    { type: 'support', id: 'acme/p7', rom: 'alpha', date: '2026-12-18' },
    { type: 'device', id: 'acme/p8', date: '2026-12-09' },
  ]);
  assert.equal(pages.get('/roms/alpha/'), '2026-12-18');
  assert.equal(pages.get('/roms/beta/'), '2026-12-18');
  assert.equal(pages.get('/compare/alpha-vs-beta/'), '2026-12-18');
  assert.equal(pages.get('/devices/acme/'), '2026-12-18');
});

test('a ROM takes only the changes to phones it runs on', () => {
  const { model, roms } = world();
  // alpha drops p9, so the change to p9 no longer reaches alpha's page
  roms[0].support = roms[0].support.filter((row) => row.device.id !== 'acme/p9');
  const pages = lastmods(model, [{ type: 'device', id: 'acme/p9', date: '2026-12-19' }]);
  assert.equal(pages.get('/roms/alpha/'), undefined);
  assert.equal(pages.get('/roms/beta/'), '2026-12-19');
});

test('brand and ROM entries in the log do not move phone pages', () => {
  const { model } = world();
  const pages = lastmods(model, [
    { type: 'brand', id: 'acme', date: '2026-12-20' },
    { type: 'rom', id: 'alpha', date: '2026-12-21' },
  ]);
  assert.equal(pages.get('/devices/acme/p0/'), undefined);
  assert.equal(pages.get('/roms/alpha/'), undefined);
});

test('with no build and no change, a page falls back to its ROM import date', () => {
  const { model } = world();
  const pages = lastmods(model, [], new Map([['alpha', '2026-01-10'], ['beta', '2026-01-12']]));
  assert.equal(pages.get('/devices/acme/p3/'), '2026-01-12');
  assert.equal(pages.get('/roms/alpha/'), '2026-01-10');
});
