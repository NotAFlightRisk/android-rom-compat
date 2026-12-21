import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { stringify } from 'yaml';
import { buildChangelog, changedOn, diff, gitIn } from '../src/lib/data/changes.js';

// a scratch repo that ignores whatever git config the machine has
Object.assign(process.env, {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
});

const scratchRepo = (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'arc-changes-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = gitIn(dir);
  git('init', '-q');
  const commit = (message, files) => {
    for (const [file, data] of Object.entries(files)) {
      const path = join(dir, file);
      if (data === null) rmSync(path);
      else {
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, stringify(data));
      }
    }
    git('add', '-A');
    git('commit', '-q', '-m', message);
  };
  return { git, commit };
};

test('an update names the fields that moved, but not build dates or source links', () => {
  const before = {
    status: 'active',
    latest: { date: '2026-11-01' },
    source: 'https://example.com/a',
    features: { volte: { status: 'working' }, nfc: { status: 'working' } },
  };
  const after = {
    ...before,
    status: 'discontinued',
    latest: { date: '2026-11-20' },
    features: { ...before.features, volte: { status: 'broken' } },
  };
  assert.deepEqual(diff(before, after), {
    kind: 'updated',
    fields: ['status', 'features.volte'],
    status: 'discontinued',
  });
  assert.equal(diff(before, { ...before, latest: {}, source: 'https://example.com/b' }), undefined);
  assert.equal(diff({ a: 1, b: { x: 1, y: 2 } }, { b: { y: 2, x: 1 }, a: 1 }), undefined);
});

test('the log follows history, through the move to brand/codename ids', (t) => {
  const { git, commit } = scratchRepo(t);
  const device = { name: 'Rocket', codenames: ['rocket'] };
  const report = { features: { nfc: { status: 'working' } } };
  commit('feat: first version', {
    'data/devices/acme/rocket.yml': device,
    'data/upstream/tidyos.yml': { devices: { rocket: { status: 'active', android: 15 } } },
    'data/support/rocket/tidyos.yml': report,
  });
  commit('refactor: brand/codename ids (#2)', {
    'data/upstream/tidyos.yml': { devices: { 'acme/rocket': { status: 'active', android: 15 } } },
    'data/support/rocket/tidyos.yml': null,
    'data/support/acme/rocket/tidyos.yml': report,
  });
  const first = buildChangelog(git, { commit: '', entries: [] });
  assert.deepEqual(first.log.entries, []);

  commit('chore(data): weekly import (#3)', {
    'data/devices/acme/comet.yml': { name: 'Comet', codenames: ['comet'] },
    'data/upstream/tidyos.yml': {
      devices: {
        'acme/rocket': { status: 'discontinued', android: 15, latest: { date: '2026-11-30' } },
      },
    },
  });
  const next = buildChangelog(git, first.log);
  assert.equal(next.resumed, true);
  assert.deepEqual(
    next.log.entries.map(({ date, commit, ...entry }) => entry),
    [
      { pr: 3, type: 'device', id: 'acme/comet', name: 'Comet', kind: 'added' },
      {
        pr: 3,
        type: 'support',
        id: 'acme/rocket',
        rom: 'tidyos',
        kind: 'updated',
        fields: ['status'],
        status: 'discontinued',
      },
    ],
  );
  assert.equal(buildChangelog(git, next.log).fresh, 0);
});

test('each phone takes its newest change from the log, ignoring brand and ROM entries', () => {
  const entries = [
    { type: 'device', id: 'motorola/moto-g73-5g', date: '2026-12-14', kind: 'added' },
    { type: 'support', id: 'motorola/moto-g73-5g', rom: 'lineageos', date: '2026-12-16' },
    { type: 'support', id: 'motorola/moto-g73-5g', rom: 'grapheneos', date: '2026-12-10' },
    { type: 'brand', id: 'motorola', date: '2026-12-20' },
    { type: 'rom', id: 'lineageos', date: '2026-12-21' },
  ];
  const changed = changedOn(entries);
  assert.equal(changed.get('motorola/moto-g73-5g'), '2026-12-16');
  assert.equal(changed.has('motorola'), false);
  assert.equal(changed.has('lineageos'), false);
});
