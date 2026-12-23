import { androidOf, fetchJson, fetchMetadata, mapLimit, patchOf } from '../fetch.js';
import { brandKey, brandsOf, known, rowsFor, upsertDevice } from '../store.js';
import { dateOf, namesOf, typeOfName } from './evolutionx.js';
import { androidOf as androidFrom } from './lunaris.js';
import { newestFirst } from './voltageos.js';

const OTA = 'The-Clover-Project/official_updates';
const API = `https://api.github.com/repos/${OTA}`;
const RAW = `https://raw.githubusercontent.com/${OTA}`;
const SITE = 'https://thecloverproject.com/download';
const DAY = 24 * 60 * 60 * 1000;

/** Each codename's GMS and vanilla feeds, off the newest branch that has any */
export function newestFeeds(branches, trees) {
  const feeds = new Map();
  branches.forEach((branch, i) => {
    for (const path of trees[i]) {
      const [, codename] = path.match(/^devices\/(?:(?:gms|vanilla)\/)?([^/]+)\.json$/) ?? [];
      if (!codename) continue;
      const lower = codename.toLowerCase();
      const found = feeds.get(lower) ?? { branch, paths: [] };
      if (found.branch === branch) found.paths.push(path);
      feeds.set(lower, found);
    }
  });
  return feeds;
}

/** The maker in the site's "POCO & Redmi", or whoever we list the phone under */
export function makerOf(brand = '', codename) {
  const makers = new Set(brand.split('&').map((name) => brandKey(name.trim())));
  const [maker] = makers.size === 1 && brand ? makers : brandsOf(codename);
  return maker === 'xiaomi' ? 'Xiaomi' : maker;
}

/** A row from a phone's newest build and its entry in the site's list */
export function parse(build, { codename, branch, entry }, now = Date.now()) {
  const android = androidFrom(build, branch);
  const listed = entry?.maintainer?.name ?? build.maintainer;
  const maintainer = listed === 'Unmaintained' ? undefined : listed;
  const fresh = now - build.datetime * 1000 < 180 * DAY;
  return {
    status: entry?.released && maintainer && fresh ? 'active' : 'discontinued',
    ...(android && { android }),
    ...(maintainer && { maintainer }),
    latest: { version: build.version, date: dateOf(build.datetime) },
    source: entry ? `${SITE}/${codename}` : `https://github.com/${OTA}/tree/${branch}/devices`,
    // The install steps are on the same page
    ...(entry?.released && { install: `${SITE}/${codename}` }),
  };
}

export default async function clover({ previous }) {
  const branches = newestFirst(
    (await fetchJson(`${API}/branches?per_page=100`)).map(({ name }) => name),
  );
  const trees = await Promise.all(
    branches.map(async (branch) => {
      const { tree } = await fetchJson(`${API}/git/trees/${branch}?recursive=1`);
      return tree.map(({ path }) => path);
    }),
  );
  const LIST = 'site/devices.json';
  const home = branches.find((_, i) => trees[i].includes(LIST));
  const listing = await fetchJson(`${RAW}/${home}/${LIST}`);
  const entries = new Map(listing.map((entry) => [entry.codename.toLowerCase(), entry]));

  const devices = {};
  const [failed, unplaced, unread] = [[], [], []];
  await mapLimit([...newestFeeds(branches, trees)], 4, async ([codename, { branch, paths }]) => {
    const feeds = await Promise.all(
      paths.map((path) => fetchJson(`${RAW}/${branch}/${path}`).catch(() => undefined)),
    );
    const [build] = feeds
      .map((feed) => feed?.response?.[0])
      .filter((found) => found?.datetime > 0)
      .sort((a, b) => b.datetime - a.datetime);
    if (!build) {
      failed.push(codename);
      Object.assign(devices, rowsFor(previous, codename));
      return;
    }
    const entry = entries.get(codename);
    const row = parse(build, { codename, branch, entry });
    const maker = makerOf(entry?.brand, codename);
    const model = entry?.name ?? build.devicename ?? '';
    const { name } = namesOf(model, maker ?? '');
    // Phones we don't list yet only come in with a live build, a maker and a name
    if (!(maker && known(`${brandKey(maker)}/${codename}`))) {
      if (row.status !== 'active') return;
      if (!maker || !name) return void unplaced.push(codename);
    }
    if (row.status === 'active') {
      const metadata = await fetchMetadata(build.url).catch(() => undefined);
      if (!metadata) unread.push(codename);
      const patch = patchOf(metadata) ?? build.os_patch_level;
      if (patch) row.latest.patch = patch;
      row.android = androidOf(metadata) ?? row.android;
    }
    const type = typeOfName(model);
    const key = upsertDevice(maker, {
      name: name ?? codename,
      codenames: [codename],
      ...(type && { type }),
    });
    if (key) devices[key] = row;
  });
  const notes = [
    failed.length && `couldn't read ${failed.join(', ')}`,
    unplaced.length && `no maker or name for ${unplaced.join(', ')}`,
    unread.length && `couldn't read the zip for ${unread.join(', ')}`,
  ].filter(Boolean);
  return { devices, ...(notes.length && { note: notes.join('; ') }) };
}
