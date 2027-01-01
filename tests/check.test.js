import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadData } from '../src/lib/data/load.js';
import { check } from '../src/lib/data/check.js';

const problemsIn = (fixture) =>
  check(loadData(`tests/fixtures/${fixture}`)).map(
    ({ file, path, message }) =>
      `${file.split(`/${fixture}/`)[1]} ${path ? `${path}: ` : ''}${message}`,
  );

const bad = problemsIn('bad');
const expectProblem = (pattern) =>
  assert.ok(
    bad.some((line) => pattern.test(line)),
    `nothing matched ${pattern}\n${bad.join('\n')}`,
  );

test('clean data has no problems', () => {
  assert.deepEqual(problemsIn('good'), []);
});

test('broken YAML is reported instead of crashing', () => {
  expectProblem(/^roms\/broken\.yml this file won't parse/);
  expectProblem(/^devices\/acme\/loop\.yml this file has an anchor that points back at itself/);
});

test('schema errors read like English', () => {
  expectProblem(
    /rocket\.yml bootloader\.unlock: "maybe" isn't allowed\. Use yes, no, conditional or unknown/,
  );
  expectProblem(/comet\.yml bootloader\.notes: is missing/);
  expectProblem(/imported: "2026-02-30" isn't a real date/);
});

test('a brand policy has to say where it came from, and link somewhere real', () => {
  expectProblem(/^brands\.yml \[0\]\.bootloader\.source: is missing/);
  expectProblem(/^brands\.yml \[1\]\.bootloader\.source: .* isn't a full link/);
  expectProblem(/^brands\.yml \[0\]\.unlock_costs\.source: is missing/);
  expectProblem(/comet\.yml unlock_costs\.source: is missing/);
  expectProblem(/comet\.yml relock\.notes: is missing/);
});

test('codenames, aliases and web addresses must be unique', () => {
  expectProblem(/rocket\.yml codenames\[0\]: "rocket_eea" should match the file name/);
  expectProblem(/rocket\.yml aliases\[0\]: "rk-2" is already used/);
  expectProblem(/rocket\.yml name: same web address/);
});

test('codenames and aliases only have to be unique within a brand', () => {
  const data = loadData('tests/fixtures/good');
  const [rocket] = data.devices;
  data.brands.data.push({ key: 'zeta', name: 'Zeta' });
  data.devices.push({
    ...rocket,
    brand: 'zeta',
    id: 'zeta/rocket',
    file: 'devices/zeta/rocket.yml',
  });
  assert.deepEqual(check(data), []);
});

test('files must point at a real brand, device and ROM', () => {
  expectProblem(/nope\/acme\.yml brand folder "nope" isn't in/);
  expectProblem(/ghost\/tidyos\.yml there's no device with the codename "ghost"/);
  expectProblem(/rocket\/missingos\.yml there's no ROM called "missingos"/);
  expectProblem(/^roms\/nested\/deep\.yml ROMs live at data\/roms/);
  expectProblem(/^upstream\/tidyos\.yml devices\.acme\/nobody: there's no data\/devices/);
});

test('feature values are checked against features.yml', () => {
  expectProblem(/features\.nfc: "partial" needs a note/);
  expectProblem(/features\.widevine: "L2" isn't allowed/);
  expectProblem(/features\.jetpack: "jetpack" isn't a feature/);
  expectProblem(/hardware\[1\]: "lasers" isn't used by any feature/);
});

test('support files only hold features when an importer covers the device', () => {
  expectProblem(/^support\/acme\/comet\/tidyos\.yml status: comes from data\/upstream/);
  expectProblem(/^support\/acme\/rocket\/tidyos\.yml status: is missing/);
});

test('ROM features need a source, and variants must exist', () => {
  expectProblem(/^roms\/tidyos\.yml features\.push\.source: is missing/);
  expectProblem(/^upstream\/tidyos-nope\.yml tidyos has no "nope" build/);
  expectProblem(/features\.volte\.variant: there's no "turbo" build/);
});

test('ROM and variant keys stay hyphen-free, so imports split on the right one', () => {
  expectProblem(/^roms\/proton-aosp\.yml "proton-aosp" can only use lowercase letters/);
  expectProblem(/^roms\/tidyos\.yml variants\[0\]\.key: "turbo-x" can only use lowercase letters/);
});

test('a codename can never be a brand name, wherever it is in the list', () => {
  expectProblem(/rocket\.yml codenames\[2\]: "tidy" is a brand name/);
});

test('builds from the future are caught', () => {
  expectProblem(/devices\.acme\/comet\.latest\.date: can't be in the future/);
});

test('hand-written build and checked dates from the future are caught', () => {
  const data = loadData('tests/fixtures/good');
  const support = data.support.find((entry) => entry.file.endsWith('/handmadeos.yml'));
  support.data.latest = { version: '9.9', date: '2999-01-01', patch: '2999-02-01' };
  support.data.features = {
    volte: { status: 'working', checked: '2999-03-01', source: 'tested' },
  };
  assert.deepEqual(
    check(data).map(({ path, message }) => `${path}: ${message}`),
    [
      "latest.date: can't be in the future",
      "latest.patch: can't be in the future",
      "features.volte.checked: can't be in the future",
    ],
  );
});

test('reports dataset files with the wrong YAML extension', () => {
  expectProblem(/devices\/acme\/ignored\.yaml data files must end in \.yml/);
});

test('reports a dataset file sitting outside the folders anything reads', () => {
  expectProblem(/^stray\.yml isn't part of the dataset, so nothing reads it$/);
});

test('a feature answer with a mistake in it names the mistake', () => {
  const data = loadData('tests/fixtures/good');
  const support = data.support.find((entry) => entry.file.endsWith('/handmadeos.yml'));
  support.data.features = {
    volte: { status: 'working', notes: 'Needs carrier config' },
    nfc: { status: 'working', checked: '2026-13-01' },
    push: { status: 'working', source: 'tested myself' },
    widevine: 5,
  };
  support.data.relock = { status: 'yes' };
  assert.deepEqual(
    check(data).map(({ path, message }) => `${path}: ${message}`),
    [
      'relock.note: is missing',
      `features.volte: "notes" isn't a field we know, check the spelling`,
      `features.nfc.checked: "2026-13-01" isn't a real date. Use YYYY-MM-DD, like 2026-08-01`,
      `features.push.source: "tested myself" isn't a full link, like https://example.com`,
      `features.push.source: "tested myself" should be "tested"`,
      'features.widevine: should be a status, or { status, note }',
    ],
  );
});

test('a source that is not a link says so', () => {
  expectProblem(/rocket\/tidyos\.yml source: "example\.com" isn't a full link/);
  assert.ok(
    !bad.some((line) => line.includes('undefined')),
    bad.filter((line) => line.includes('undefined')).join('\n'),
  );
});
