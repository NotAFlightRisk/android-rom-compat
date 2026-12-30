import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../src/lib/data/load.js';
import { buildModel } from '../src/lib/data/model.js';
import {
  buildFact,
  channelText,
  customKeyFact,
  deviceAnswer,
  deviceType,
  everywhereCells,
  firmwareNeed,
  knownFeatures,
  maintainerOf,
  needsOf,
  relockFact,
  romLatest,
  romRelock,
  romSecurity,
  statusText,
  stockFact,
  uncheckedText,
  unlockFact,
} from '../src/lib/facts.js';

const model = (now) => buildModel(loadData('tests/fixtures/good'), new Date(now));
const tidyRow = (now) =>
  model(now).support.find((row) => row.device.key === 'rocket' && row.rom.key === 'tidyos');
const wording = (list) => list.map(({ name, text, note, stale }) => [name, text, note, stale]);

test('statuses read as words, and inferred ones as likely', () => {
  assert.equal(statusText({ value: 'working' }), 'Works');
  assert.equal(statusText({ value: 'broken', inferred: true }), "Likely doesn't work");
  assert.equal(statusText({ value: 'basic', inferred: true }), 'Likely basic');
  assert.equal(statusText({ value: 'L3', inferred: true }), 'Likely L3');
});

test('cards list only the features with an answer, and say when a report was made', () => {
  const { features } = model('2026-02-01');
  assert.deepEqual(wording(knownFeatures(features, tidyRow('2026-02-01').cells)), [
    ['NFC', 'Partly works', "Payments don't work", undefined],
    ['Notifications', 'Works', 'Reported 10 Jan 2026 on Android 15, Plus build', undefined],
    ['Widevine', 'L3', undefined, undefined],
  ]);
});

test('cards name what nobody has checked, and only the first two once the list runs long', () => {
  const features = ['VoLTE', 'VoWiFi', '5G', 'NFC'].map((name) => ({ key: name, name }));
  const cells = (values) =>
    Object.fromEntries(features.map(({ key }, i) => [key, { value: values[i] ?? 'unknown' }]));
  assert.equal(uncheckedText(features, cells([])), 'VoLTE, VoWiFi and 2 more');
  assert.equal(uncheckedText(features, cells(['working', 'n/a'])), '5G and NFC');
  assert.equal(uncheckedText(features, cells(['working', 'n/a', 'broken', 'partial'])), undefined);
});

test('an old report says when it was last checked instead of being called stale', () => {
  const { features } = model('2027-02-01');
  const push = knownFeatures(features, tidyRow('2027-02-01').cells).find(
    (feature) => feature.key === 'push',
  );
  assert.equal(push.stale, 'Last checked Jan 2026 on Android 15');
});

test('what a ROM says holds everywhere reads the same way', () => {
  const { features, roms } = model('2026-02-01');
  const tidy = roms.find((rom) => rom.key === 'tidyos');
  assert.deepEqual(wording(knownFeatures(features, everywhereCells(features, tidy))), [
    ['Notifications', 'Partly works', 'Bring your own', undefined],
    ['Widevine', 'Likely unsupported', undefined, undefined],
  ]);
});

test("the bootloader keeps the device's own note, or borrows the brand policy it follows", () => {
  const [device] = model('2026-02-01').devices;
  assert.deepEqual(unlockFact(device), {
    tone: 'partial',
    text: 'Unlocks, with conditions',
    note: 'Carrier models are locked.',
    source: undefined,
  });
  const brand = { bootloader: { unlock: 'yes', notes: 'All unlock.', source: 'https://a.test' } };
  assert.deepEqual(unlockFact({ bootloader: { unlock: 'yes', origin: 'brand' }, brand }), {
    tone: 'working',
    text: 'Unlocks',
    note: 'All unlock.',
    source: 'https://a.test',
  });
  assert.equal(unlockFact({ bootloader: { unlock: 'no' }, brand }).note, undefined);
  const split = { bootloader: { notes: 'Only some unlock.', source: 'https://b.test' } };
  assert.deepEqual(unlockFact({ bootloader: { unlock: 'unknown' }, brand: split }), {
    tone: 'unknown',
    text: 'Unknown',
    note: 'Only some unlock.',
    source: 'https://b.test',
  });
});

test('a device page answers in one sentence, and never says more than the data', () => {
  const [device] = model('2026-02-01').devices;
  assert.equal(
    deviceAnswer(device),
    '2 ROMs officially support the Acme Rocket 2, up to Android 15, and its bootloader unlocks, with conditions.',
  );
  const phone = (unlock, support = [], latestBuild) => ({
    title: 'Acme Rocket',
    bootloader: { unlock },
    support,
    latestBuild,
  });
  const ended = (date) => ({ active: false, latest: date && { date } });
  assert.equal(
    deviceAnswer(phone('no', [{ active: true, android: 16 }, { active: true }])),
    "2 ROMs officially support the Acme Rocket, up to Android 16, but its bootloader doesn't unlock.",
  );
  assert.equal(
    deviceAnswer(phone('yes', [ended('2024-05-02'), ended('2023-01-01')], '2024-05-02')),
    'No ROM we track has released a build for the Acme Rocket since May 2024, and its bootloader unlocks.',
  );
  assert.equal(
    deviceAnswer(phone('yes', [ended('2024-05-02'), ended()], '2024-05-02')),
    'No ROM we track supports the Acme Rocket any more, and its bootloader unlocks.',
  );
  assert.equal(
    deviceAnswer(phone('unknown')),
    "No ROM we track officially supports the Acme Rocket yet, and we don't know if its bootloader unlocks.",
  );
});

test('only a device that is not a phone names its type', () => {
  assert.equal(deviceType({ type: 'handheld' }), 'Handheld');
  assert.equal(deviceType({ type: 'phone' }), undefined);
  assert.equal(deviceType({}), undefined);
});

test('stock updates read as a date, until they run out', () => {
  const { stock } = model('2026-02-01').devices[0];
  assert.deepEqual(
    [stockFact(stock, '2026-02-01').text, stockFact(stock, '2026-02-01').note],
    ['Security updates until Jan 2027', 'Android 13 to 15'],
  );
  assert.equal(stockFact(stock, '2027-02-01').text, 'Updates have ended');
  assert.deepEqual(stockFact({ android: '13 - 15', source: 'https://a.test' }), {
    text: 'Android 13 to 15',
    source: 'https://a.test',
  });
  assert.equal(stockFact(undefined), undefined);
});

test('builds carry a readable date, their patch month, and say so once they are old', () => {
  const latest = { version: '1.2', date: '2026-01-09', patch: '2026-01-01' };
  assert.deepEqual(buildFact(latest, Date.parse('2026-02-01')), {
    date: '2026-01-09',
    tone: 'working',
    text: '9 Jan 2026',
    old: undefined,
    version: '1.2',
    patch: 'Jan 2026',
  });
  assert.equal(buildFact(latest, Date.parse('2026-09-01')).old, 'Over 6 months old');
  assert.equal(buildFact(undefined), undefined);
});

test('relock and install needs only say what the ROM says', () => {
  const { name, text } = relockFact(tidyRow('2026-02-01'));
  assert.deepEqual([name, text], ['Bootloader relock', 'Supported']);
  assert.equal(relockFact({ relock: 'no' }).text, 'Not supported');
  assert.equal(relockFact({ relock: 'unknown' }), undefined);
  assert.equal(relockFact({}), undefined);
  assert.deepEqual(needsOf({ firmware: '16', channel: 'beta' }), [
    'Install stock Android 16 first',
    'Beta build',
  ]);
  assert.equal(firmwareNeed({ firmware: '14/15/16' }), 'Install stock Android 14, 15 or 16 first');
  assert.equal(channelText({ channel: 'community' }), 'Community build');
  assert.deepEqual(needsOf({ channel: 'stable' }), []);
});

test('relocking names the ROMs that show it, or keeps to what the file says', () => {
  const { label, text, note } = customKeyFact(model('2026-02-01').devices[0]);
  assert.deepEqual(
    [label, text, note],
    ['Relocking', 'Takes a custom key', 'Official TidyOS builds relock it.'],
  );
  const source = 'https://acme.test/brick';
  const relock = { custom_key: 'no', notes: 'Locking bricks it.', source };
  assert.deepEqual(customKeyFact({ relock, support: [] }), {
    label: 'Relocking',
    tone: 'broken',
    text: "Doesn't take a custom key",
    note: 'Locking bricks it.',
    source,
  });
  assert.equal(customKeyFact({ relock: { custom_key: 'unknown' }, support: [] }), undefined);
  assert.equal(customKeyFact({ support: [] }), undefined);
});

test("a ROM's relock answer gives way when its own device pages say otherwise", () => {
  const rom = { security: { relockable_bootloader: false }, support: [{ active: true }] };
  assert.deepEqual(romRelock(rom), { tone: 'broken', text: 'No' });
  rom.support.push({ active: true, relock: { status: 'yes', note: 'Check first' } });
  assert.deepEqual(romRelock(rom), { tone: 'partial', text: 'On some devices' });
  const relockable = { security: { relockable_bootloader: true }, support: [] };
  assert.deepEqual(romRelock(relockable), { tone: 'working', text: 'Yes' });
});

test("a ROM's security answers are toned, so the weak spots stand out", () => {
  const security = { relockable_bootloader: true, verified_boot: false, patches: 'best-effort' };
  assert.deepEqual(romSecurity({ security, root: true, support: [] }), {
    relockable: { tone: 'working', text: 'Yes' },
    verified_boot: { tone: 'broken', text: 'No' },
    patches: { tone: 'partial', text: 'Best effort' },
    root: { tone: 'partial', text: 'Yes' },
  });
});

test("a ROM's newest Android, build and patch come from the devices it still supports", () => {
  const row = (android, date, patch, active = true) => ({
    active,
    android,
    latest: { date, patch },
  });
  const support = [
    row(15, '2026-08-20', '2026-07-01'),
    row(16, '2026-09-30'),
    row(17, '2026-10-01', '2026-10-01', false),
  ];
  assert.deepEqual(romLatest({ support }, Date.parse('2026-10-08')), {
    android: '15 to 16',
    built: { tone: 'working', text: '30 Sep 2026' },
    patch: { tone: 'partial', text: 'Jul 2026' },
  });
  const unknown = { android: undefined, built: undefined, patch: undefined };
  assert.deepEqual(romLatest({ support: [] }), unknown);
});

test('a maintainer is a name, with a link when the ROM gives one', () => {
  assert.deepEqual(maintainerOf({ maintainer: 'Joey' }), { name: 'Joey' });
  const linked = { name: 'Joey', link: 'https://github.com/joeyhuab' };
  assert.deepEqual(maintainerOf({ maintainer: linked }), linked);
  assert.equal(maintainerOf({}), undefined);
});
