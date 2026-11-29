import { fetchJson, fetchMetadata, fetchText, mapLimit, patchOf } from '../fetch.js';
import { brandKey, brandsOf, known, rowsFor, upsertDevice } from '../store.js';
import { freshest } from './crdroid.js';
import { dateOf, namesOf, typeOfName } from './evolutionx.js';
import { androidOf } from './risingos.js';

const OTA = 'VoltageOS/android_vendor_voltageota';
const API = `https://api.github.com/repos/${OTA}`;
const RAW = `https://raw.githubusercontent.com/${OTA}`;
// The list the site's devices page reads, one codename:signing-key per line
const OFFICIAL = 'https://raw.githubusercontent.com/VoltageOS/vendor_voltage';
const SITE = 'https://www.voltageos.com/devices/download';
const DAY = 24 * 60 * 60 * 1000;

/** Branches are Android versions, newest first, with 16.2, 15-qpr2 and 12l above their own */
export const newestFirst = (branches) =>
  branches
    .filter((branch) => /^\d/.test(branch))
    .toSorted((a, b) => b.localeCompare(a, 'en', { numeric: true }));

/** Codenames in a voltage.devices file, skipping blanks and comments like the site does */
export const officialOf = (text) =>
  new Set(
    text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => line.split(':')[0].toLowerCase()),
  );

/** Each codename's feed on the newest branch that has one, since older branches keep theirs */
export function newestFeeds(branches, trees) {
  const newest = new Map();
  branches.forEach((branch, i) => {
    for (const path of trees[i]) {
      const [, codename] = path.match(/^([^/]+)\.json$/) ?? [];
      const lower = codename?.toLowerCase();
      if (lower && !newest.has(lower)) newest.set(lower, { codename, branch });
    }
  });
  return [...newest.values()];
}

/** Device, row and any maker the feed names, from one <codename>.json, or none with no build */
export function parse(json, { codename, branch, listed }, now = Date.now()) {
  const build = json.response?.[0];
  if (!(build?.timestamp > 0)) return;
  const maker = build.oem || undefined;
  const brand = maker && brandKey(maker) === 'xiaomi' ? 'Xiaomi' : maker;
  const { name } = namesOf(build.device ?? '', brand ?? '');
  const type = typeOfName(build.device ?? '');
  const fresh = now - build.timestamp * 1000 < 180 * DAY;
  const ended = /-EOL-/i.test(build.filename ?? '');
  const row = {
    status: listed && build.maintainer && fresh && !ended ? 'active' : 'discontinued',
    ...(build.maintainer && { maintainer: build.maintainer }),
    latest: {
      ...(build.version && { version: String(build.version).split('-')[0] }),
      date: dateOf(build.timestamp),
    },
    source: listed
      ? `${SITE}/${codename}`
      : `https://github.com/${OTA}/blob/${branch}/${codename}.json`,
  };
  const lower = codename.toLowerCase();
  const device = {
    // Feeds like apollo's just say "apollo"
    name: name && name.toLowerCase() !== lower ? name : undefined,
    codenames: [lower],
    ...(type && { type }),
  };
  return { brand, device, row, download: build.download };
}

export default async function voltageos({ previous }) {
  const branches = newestFirst(
    (await fetchJson(`${API}/branches?per_page=100`)).map(({ name }) => name),
  );
  const trees = await Promise.all(
    branches.map(async (branch) => {
      const { tree } = await fetchJson(`${API}/git/trees/${branch}`);
      return tree.map(({ path }) => path);
    }),
  );
  const official = officialOf(await fetchText(`${OFFICIAL}/${branches[0]}/voltage.devices`));

  const devices = {};
  const [failed, unbuilt, unplaced, unread] = [[], [], [], []];
  // SourceForge throttles parallel reads, so only a couple at once
  await mapLimit(newestFeeds(branches, trees), 2, async (entry) => {
    const { codename, branch } = entry;
    const lower = codename.toLowerCase();
    const listed = branch === branches[0] && official.has(lower);
    const json = await fetchJson(`${RAW}/${branch}/${codename}.json`).catch(() => undefined);
    const parsed = json && parse(json, { ...entry, listed });
    if (!parsed) {
      (json ? unbuilt : failed).push(codename);
      Object.assign(devices, rowsFor(previous, lower));
      return;
    }
    const { device, download } = parsed;
    const owners = brandsOf(lower);
    const brand = parsed.brand ?? (owners.length === 1 ? owners[0] : undefined);
    const { status, ...rest } = parsed.row;
    // Phones we don't list yet only come in with a live build, a maker and a name
    if (!(brand && known(`${brandKey(brand)}/${lower}`))) {
      if (status !== 'active') return;
      if (!brand || !device.name) return void unplaced.push(codename);
    }
    const metadata = download && (await fetchMetadata(download).catch(() => undefined));
    if (status === 'active' && !metadata) unread.push(codename);
    const android = androidOf(metadata);
    const patch = patchOf(metadata);
    if (patch) rest.latest.patch = patch;
    const row = { status, ...(android && { android }), ...rest };
    const key = upsertDevice(brand, { ...device, name: device.name ?? lower });
    if (key) devices[key] = freshest(devices[key], row);
  });
  const notes = [
    failed.length && `couldn't read ${failed.join(', ')}`,
    unbuilt.length && `no build in ${unbuilt.join(', ')}`,
    unplaced.length && `no maker or name for ${unplaced.join(', ')}`,
    unread.length && `couldn't read the zip for ${unread.join(', ')}`,
  ].filter(Boolean);
  return { devices, ...(notes.length && { note: notes.join('; ') }) };
}
