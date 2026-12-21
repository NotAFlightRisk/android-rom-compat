import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';

export const changelogFile = '.github/changelog.json';

// build dates move every week, and a moved source link isn't news
const noise = new Set(['latest', 'source']);

export const gitIn =
  (cwd) =>
  (...args) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1e9, stdio: 'pipe' }).trim();

export function readChangelog(file = changelogFile) {
  const text = existsSync(file) ? readFileSync(file, 'utf8').trim() : '';
  return text ? JSON.parse(text) : { commit: '', entries: [] };
}

/** The newest date each phone (brand/codename id) changed on, from the log's device and support entries */
export function changedOn(entries) {
  const newest = new Map();
  for (const { type, id, date } of entries) {
    if (type !== 'device' && type !== 'support') continue;
    if (date > (newest.get(id) ?? '')) newest.set(id, date);
  }
  return newest;
}

/** One entry a line, so each new change is a one-line diff */
export function stringify({ commit, entries }) {
  const lines = entries.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n');
  return `{\n  "commit": "${commit}",\n  "entries": [${lines && `\n${lines}\n  `}]\n}\n`;
}

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

// keys in order, so shuffling fields round a file isn't a change
const stable = (value) =>
  JSON.stringify(value ?? null, (_, inner) =>
    isObject(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => a.localeCompare(b)))
      : inner,
  );

const changedKeys = (before = {}, after = {}) =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
    (key) => stable(before[key]) !== stable(after[key]),
  );

/** What happened to one thing between two versions of it, if anything worth saying did */
export function diff(before, after) {
  if (!before) return after && { kind: 'added' };
  if (!after) return { kind: 'removed' };
  const fields = changedKeys(before, after)
    .filter((key) => !noise.has(key))
    .flatMap((key) =>
      key === 'features'
        ? changedKeys(before.features, after.features).map((feature) => `features.${feature}`)
        : [key],
    );
  if (!fields.length) return;
  return { kind: 'updated', fields, ...(fields.includes('status') && { status: after.status }) };
}

/** The brands, ROMs, devices and device-ROM pairs one data file has something to say about */
export function subjectsIn(file, { read, idOf }) {
  const [folder, ...rest] = file.replace(/^data\/|\.yml$/g, '').split('/');
  const pair = (id, rom) => ({ type: 'support', id: idOf(id), rom });
  if (file === 'data/brands.yml') {
    return (read(file) ?? []).map(({ key }) => ({ type: 'brand', id: key }));
  }
  if (folder === 'roms' && rest.length === 1) return [{ type: 'rom', id: rest[0] }];
  if (folder === 'devices' && rest.length === 2) return [{ type: 'device', id: rest.join('/') }];
  if (folder === 'upstream' && rest.length === 1) {
    return Object.keys(read(file)?.devices ?? {}).map((id) => pair(id, rest[0]));
  }
  // before brands could share a codename, a pair's file sat under the codename alone
  if (folder === 'support' && [2, 3].includes(rest.length)) {
    return [pair(rest.slice(0, -1).join('/'), rest.at(-1))];
  }
  return [];
}

/** One thing as it stood, with a pair's listing and report joined the way the site joins them */
export function recordOf({ type, id, rom }, { read }) {
  if (type === 'brand') return read('data/brands.yml')?.find((brand) => brand.key === id);
  if (type !== 'support') return read(`data/${type}s/${id}.yml`);
  const [, codename] = id.split('/');
  const listed = read(`data/upstream/${rom}.yml`)?.devices;
  const docs = listed?.[id] ?? listed?.[codename];
  const report =
    read(`data/support/${id}/${rom}.yml`) ?? read(`data/support/${codename}/${rom}.yml`);
  if (!docs && !report) return;
  const { features: reported = {}, ...facts } = report ?? {};
  const { features: documented = {}, ...row } = docs ?? facts;
  // both answers, since which one shows depends on more than this file
  const keys = new Set([...Object.keys(documented), ...Object.keys(reported)]);
  const features = [...keys].map((key) => [key, [documented[key], reported[key]]]);
  return { ...row, features: Object.fromEntries(features) };
}

/** The saved log plus everything since its pointer, or rebuilt in full if it's lost its place */
export function buildChangelog(git, saved) {
  // a shallow clone would rebuild from one commit and wipe the rest
  if (git('rev-parse', '--is-shallow-repository') === 'true')
    throw new Error('The changelog is built from git history, so fetch all of it first');

  const succeeds = (...args) => {
    try {
      git(...args);
      return true;
    } catch {
      return false;
    }
  };
  const resumed =
    Boolean(saved.commit) && succeeds('merge-base', '--is-ancestor', saved.commit, 'HEAD');
  const head = git('rev-parse', 'HEAD');

  const parsed = new Map();
  // history can't be mended, so a file that was once broken gets read as best it can
  const snapshot = (rev) => {
    const format = '--format=%(path)%x09%(objectname)';
    const rows = git('ls-tree', '-r', format, rev, '--', 'data');
    const blobs = new Map(rows.split('\n').map((row) => row.split('\t')));
    const devices = new Map(
      [...blobs.keys()]
        .map((file) => file.match(/^data\/devices\/([^/]+)\/([^/]+)\.yml$/))
        .filter(Boolean)
        .map(([, brand, key]) => [key, `${brand}/${key}`]),
    );
    const read = (file) => {
      const blob = blobs.get(file);
      if (!blob) return;
      if (!parsed.has(blob)) {
        parsed.set(blob, parse(git('cat-file', 'blob', blob), { logLevel: 'silent' }) ?? undefined);
      }
      return parsed.get(blob);
    };
    return { read, idOf: (id) => (id.includes('/') ? id : (devices.get(id) ?? id)) };
  };

  const commits = git(
    'log',
    '--first-parent',
    '--format=%H%x09%P%x09%cs%x09%s',
    resumed ? `${saved.commit}..HEAD` : 'HEAD',
    '--',
    'data',
  );

  const fresh = commits
    .split('\n')
    .filter(Boolean)
    .flatMap((line) => {
      const [sha, parents, date, subject] = line.split('\t');
      const [parent] = parents.split(' ');
      // the first commit is where the data starts, not a change to it
      if (!parent) return [];
      const pr = subject.match(/\(#(\d+)\)$/)?.[1];
      const link = { commit: sha.slice(0, 7), ...(pr && { pr: Number(pr) }) };
      const before = snapshot(parent);
      const after = snapshot(sha);
      const files = git('diff-tree', '-r', '--no-renames', '--name-only', parent, sha, '--', 'data')
        .split('\n')
        .filter((file) => file.endsWith('.yml'));

      const subjects = new Map();
      for (const file of files) {
        for (const side of [before, after]) {
          for (const subject of subjectsIn(file, side)) {
            subjects.set(Object.values(subject).join(' '), subject);
          }
        }
      }

      return [...subjects]
        .sort(([a], [b]) => a.localeCompare(b))
        .flatMap(([, subject]) => {
          const old = recordOf(subject, before);
          const now = recordOf(subject, after);
          const change = diff(old, now);
          if (!change) return [];
          const named = subject.type !== 'support' && { name: (now ?? old).name };
          return [{ date, ...link, ...subject, ...named, ...change }];
        });
    });

  return {
    log: { commit: head, entries: [...fresh, ...(resumed ? saved.entries : [])] },
    fresh: fresh.length,
    resumed,
  };
}
