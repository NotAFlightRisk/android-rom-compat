import { androidOf, fetchJson, fetchMetadata, mapLimit, patchOf } from '../fetch.js';
import { brandKey, brandsOf, known, rowsFor, upsertDevice } from '../store.js';
import { withoutGoogle } from '../vanilla.js';
import { freshest } from './crdroid.js';
import { dateOf, namesOf, typeOfName } from './evolutionx.js';
import { newestFirst } from './voltageos.js';

const OTA = 'MistOS-Devices/official_devices';
const API = `https://api.github.com/repos/${OTA}`;
const RAW = `https://raw.githubusercontent.com/${OTA}`;
const SITE = 'https://projectmistos.in/devices';
const DAY = 24 * 60 * 60 * 1000;

/** Each codename's feeds, one per build type folder */
export function feedsOf(paths) {
  const feeds = new Map();
  for (const path of paths) {
    const [, codename] = path.match(/^(?:GAPPS|MINI|PICO|VANILLA)\/([^/]+)\.json$/) ?? [];
    const lower = codename?.toLowerCase();
    if (lower) feeds.set(lower, [...(feeds.get(lower) ?? []), path]);
  }
  return feeds;
}

/** The newest build across a phone's feeds, with the path it came from */
export const newestOf = (feeds) =>
  feeds
    .filter(({ build }) => build?.timestamp > 0)
    .sort((a, b) => b.build.timestamp - a.build.timestamp)[0];

/** Device, row and maker from a phone's newest build and its buildDevices.json entry */
export function parse({ build, path }, { codename, branch, entry, vanilla }, now = Date.now()) {
  const feed = `https://github.com/${OTA}/blob/${branch}/${path}`;
  const maker = entry?.OEM || build.oem || undefined;
  const brand = maker && brandKey(maker) === 'xiaomi' ? 'Xiaomi' : maker;
  const model = build.device || entry?.deviceName || '';
  const { name } = namesOf(model, brand ?? '');
  const maintainer = entry?.maintainer || build.maintainer;
  const fresh = now - build.timestamp * 1000 < 180 * DAY;
  const [, android] = build.filename?.match(/-(\d+)\.\d+-(?:GAPPS|MINI|PICO|VANILLA)-/) ?? [];
  const row = {
    status: entry?.enabled && maintainer && fresh ? 'active' : 'discontinued',
    ...(android && { android: Number(android) }),
    ...(maintainer && { maintainer }),
    latest: {
      ...(build.version && { version: String(build.version).split('-')[0] }),
      date: dateOf(build.timestamp),
    },
    source: entry?.enabled ? `${SITE}/${entry.codename}` : feed,
    ...(vanilla && withoutGoogle(feed)),
  };
  const device = {
    name: name && name.toLowerCase() !== codename ? name : undefined,
    codenames: [codename],
    ...(typeOfName(model) && { type: typeOfName(model) }),
  };
  return { brand, device, row, download: build.download };
}

export default async function mistos({ previous }) {
  const [branch] = newestFirst(
    (await fetchJson(`${API}/branches?per_page=100`)).map(({ name }) => name),
  );
  const { tree } = await fetchJson(`${API}/git/trees/${branch}?recursive=1`);
  // The list the site's devices page reads, where enabled means it's on the site
  const { devices: listing } = await fetchJson(`${RAW}/${branch}/buildDevices.json`);
  const entries = new Map(listing.map((entry) => [entry.codename.toLowerCase(), entry]));

  const devices = {};
  const [failed, unplaced, unread] = [[], [], []];
  // SourceForge throttles parallel reads, so only a couple at once
  await mapLimit([...feedsOf(tree.map(({ path }) => path))], 2, async ([codename, paths]) => {
    const feeds = await Promise.all(
      paths.map(async (path) => ({
        path,
        build: (await fetchJson(`${RAW}/${branch}/${path}`).catch(() => undefined))?.response?.[0],
      })),
    );
    const newest = newestOf(feeds);
    if (!newest) {
      failed.push(codename);
      Object.assign(devices, rowsFor(previous, codename));
      return;
    }
    const vanilla = paths.every((path) => path.startsWith('VANILLA/'));
    const parsed = parse(newest, { codename, branch, entry: entries.get(codename), vanilla });
    const owners = brandsOf(codename);
    const brand = parsed.brand ?? (owners.length === 1 ? owners[0] : undefined);
    const { status, android: named, ...rest } = parsed.row;
    // Phones we don't list yet only come in with a live build, a maker and a name
    if (!(brand && known(`${brandKey(brand)}/${codename}`))) {
      if (status !== 'active') return;
      if (!brand || !parsed.device.name) return void unplaced.push(codename);
    }
    const metadata = await fetchMetadata(parsed.download).catch(() => undefined);
    if (status === 'active' && !metadata) unread.push(codename);
    const android = androidOf(metadata) ?? named;
    const patch = patchOf(metadata);
    if (patch) rest.latest.patch = patch;
    const row = { status, ...(android && { android }), ...rest };
    const key = upsertDevice(brand, { ...parsed.device, name: parsed.device.name ?? codename });
    if (key) devices[key] = freshest(devices[key], row);
  });
  const notes = [
    failed.length && `couldn't read ${failed.join(', ')}`,
    unplaced.length && `no maker or name for ${unplaced.join(', ')}`,
    unread.length && `couldn't read the zip for ${unread.join(', ')}`,
  ].filter(Boolean);
  return { devices, ...(notes.length && { note: notes.join('; ') }) };
}
