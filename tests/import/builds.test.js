import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  androidOfBuild,
  freshest,
  isFresh,
  newestFirst,
  withPatch,
} from '../../scripts/import/builds.js';

test('a build stays fresh for 180 days', () => {
  const now = Date.parse('2026-12-27');
  assert.equal(isFresh(Date.parse('2026-07-01') / 1000, now), true);
  assert.equal(isFresh(Date.parse('2026-06-30') / 1000, now), false);
});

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

test('two codenames for one phone keep the live build, or else the newer one', () => {
  const build = (status, date) => ({ status, latest: { date } });
  const live = build('active', '2026-10-06');
  const old = build('discontinued', '2025-10-10');
  assert.equal(freshest(undefined, old), old);
  assert.equal(freshest(old, live), live);
  assert.equal(freshest(live, old), live);
  assert.equal(freshest(old, build('discontinued', '2024-01-01')), old);
});

test('a patch level goes in with the version, and a missing one changes nothing', () => {
  const row = { status: 'active', latest: { version: '16.2', date: '2026-06-18' } };
  assert.deepEqual(withPatch(row, '2026-06-01').latest, {
    version: '16.2',
    date: '2026-06-18',
    patch: '2026-06-01',
  });
  assert.equal(withPatch(row, undefined), row);
});

test("Android comes from the SDK level, else the branch's number", () => {
  assert.equal(androidOfBuild({ os_sdk_level: 36 }, '16.2'), 16);
  assert.equal(androidOfBuild({ os_sdk_level: 37 }, '16.2'), 17);
  assert.equal(androidOfBuild({}, '16.2'), 16);
});
