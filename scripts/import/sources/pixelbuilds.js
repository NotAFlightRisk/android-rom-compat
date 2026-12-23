import { parse as parseYaml } from 'yaml';
import { androidOf, fetchJson, fetchMetadata, fetchText, mapLimit, patchOf } from '../fetch.js';
import { brandKey, known, rowsFor, upsertDevice } from '../store.js';
import { dateOf } from './evolutionx.js';

const OTA = 'PixelBuildsROM/android_ota';
const FEEDS = `https://raw.githubusercontent.com/${OTA}/main`;
const LIST = 'https://raw.githubusercontent.com/PixelBuildsROM/pixelbuilds_devices/main';
const SITE = 'https://pixelbuilds.org';
const DAY = 24 * 60 * 60 * 1000;

/** Each codename's feeds by branch, skipping the empty ones of phones with no build yet */
export function feedsOf(tree) {
  const feeds = new Map();
  for (const { path, size } of tree) {
    const [, codename, branch] = path.match(/^([^/]+)\/([^/]+)\/ota\.json$/) ?? [];
    if (codename && size > 0)
      feeds.set(codename, [...(feeds.get(codename) ?? []), { branch, path }]);
  }
  return feeds;
}

/** The feed with the newest build in it */
export const newestOf = (feeds) =>
  feeds
    .filter(({ build }) => build?.datetime > 0)
    .sort((a, b) => b.build.datetime - a.build.datetime)[0];

/** A row from a phone's newest build, its zip's metadata and its entry in the device list */
export function parse({ build, branch, metadata }, phone, now = Date.now()) {
  const { codename, maintainer, relockable } = phone;
  const android = androidOf(metadata);
  const patch = patchOf(metadata);
  return {
    status: now - build.datetime * 1000 < 180 * DAY ? 'active' : 'discontinued',
    ...(android && { android }),
    ...(maintainer && { maintainer }),
    relock: relockable ? 'yes' : 'no',
    latest: { version: branch, date: dateOf(build.datetime), ...(patch && { patch }) },
    source: `${SITE}/download/${codename}`,
    install: `${SITE}/guide/${codename}`,
  };
}

export default async function pixelbuilds({ previous }) {
  const [{ tree }, listing] = await Promise.all([
    fetchJson(`https://api.github.com/repos/${OTA}/git/trees/main?recursive=1`),
    // The same list the site's download page is built from
    fetchJson(`${LIST}/devices.json`),
  ]);
  const feeds = feedsOf(tree);
  const devices = {};
  const [failed, unread] = [[], []];
  await mapLimit(listing, 4, async ({ codename, manufacturer, name, maintainer }) => {
    const builds = (feeds.get(codename) ?? []).map(async ({ branch, path }) => ({
      branch,
      build: (await fetchJson(`${FEEDS}/${path}`)).response?.[0],
    }));
    const read = Promise.all([
      Promise.all(builds),
      fetchText(`${LIST}/${codename}.yml`).then(parseYaml),
    ]);
    const [found, details] = await read.catch(() => []);
    if (!found) {
      failed.push(codename);
      Object.assign(devices, rowsFor(previous, codename));
      return;
    }
    const newest = newestOf(found);
    if (!newest) return;
    const metadata = await fetchMetadata(newest.build.url).catch(() => undefined);
    if (!metadata) unread.push(codename);
    const relockable = details.bootloader_relockable;
    const row = parse({ ...newest, metadata }, { codename, maintainer, relockable });
    // A phone we don't list only comes in with a live build
    if (row.status !== 'active' && !known(`${brandKey(manufacturer)}/${codename}`)) return;
    const key = upsertDevice(manufacturer, { name, codenames: [codename] });
    if (key) devices[key] = row;
  });
  const notes = [
    failed.length && `couldn't read ${failed.join(', ')}`,
    unread.length && `couldn't read the zip for ${unread.join(', ')}`,
  ].filter(Boolean);
  return { devices, ...(notes.length && { note: notes.join('; ') }) };
}
