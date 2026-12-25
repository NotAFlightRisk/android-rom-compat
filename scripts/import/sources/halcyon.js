import { fetchJson, fetchText, mapLimit } from '../fetch.js';
import { brandKey, known, rowsFor, upsertDevice } from '../store.js';
import { dateOf, namesOf, typeOfName } from './evolutionx.js';
import { newestFirst } from './voltageos.js';

const GITHUB = 'https://api.github.com/repos/halcyonproject';
const WIKI = 'halcyonproject/wiki';
const PAGES = /^docs\/official_devices\/(?!deprecated\/)([^/]+)\/([^/]+)\.md$/;
const SITE = 'https://wiki.hlcyn.org/devices';
// The same feed the phone's own updater reads, which only covers 16.2 and up
const OTA = 'https://canna.hlcyn.org/api/v2/ota/release';
const DAY = 24 * 60 * 60 * 1000;

/** Release branches the update feed covers, newest first */
export const versionsOf = (branches) =>
  newestFirst(branches).filter((branch) => /^\d+\.\d+$/.test(branch) && Number(branch) >= 16.2);

/** Name and maintainer from a phone's wiki page */
export function parsePage(text) {
  const [, name] = text.match(/^title: "(.+) \([^()]+\)\*?"$/m) ?? [];
  const [, by = ''] = text.match(/^- \*\*Maintainer:\*\* *(.+?) *$/m) ?? [];
  const [, linked, link] = by.match(/^\[(.+)\]\((.+)\)$/) ?? [];
  return { name, maintainer: linked ? { name: linked, link } : by || undefined };
}

/** A row from a phone's newest build and its wiki page */
export function parse(build, { codename, path, maintainer }, now = Date.now()) {
  return {
    status: now - build.datetime * 1000 < 180 * DAY ? 'active' : 'discontinued',
    ...(build.type === 'Beta' && { channel: 'beta' }),
    android: Math.floor(Number(build.version)),
    ...(maintainer && { maintainer }),
    latest: { version: build.version, date: dateOf(build.datetime) },
    source: `https://github.com/${WIKI}/blob/main/${path}`,
    install: `${SITE}/${codename}`,
  };
}

/** The newest of a phone's Google apps and vanilla builds on the newest version it has */
async function newestBuild(codename, versions) {
  for (const version of versions) {
    const builds = await Promise.all(
      ['gms', 'vanilla'].map((variant) =>
        fetchJson(`${OTA}/${codename}?version=${version}&variant=${variant}`).catch((error) => {
          if (error.status !== 404) throw error;
        }),
      ),
    );
    const [newest] = builds.filter(Boolean).sort((a, b) => b.datetime - a.datetime);
    if (newest) return newest;
  }
}

export default async function halcyon({ previous }) {
  const [branches, { tree }] = await Promise.all([
    fetchJson(`${GITHUB}/vendor_halcyon/branches?per_page=100`),
    fetchJson(`${GITHUB}/wiki/git/trees/main?recursive=1`),
  ]);
  const versions = versionsOf(branches.map(({ name }) => name));
  const pages = tree.map(({ path }) => path.match(PAGES)).filter(Boolean);

  const devices = {};
  const failed = [];
  await mapLimit(pages, 3, async ([path, vendor, codename]) => {
    const lower = codename.toLowerCase();
    const [text, build] = await Promise.all([
      fetchText(`https://raw.githubusercontent.com/${WIKI}/main/${path}`),
      newestBuild(codename, versions),
    ]).catch(() => []);
    if (!text) {
      failed.push(codename);
      Object.assign(devices, rowsFor(previous, lower));
      return;
    }
    if (!build) return;
    const page = parsePage(text);
    const row = parse(build, { codename, path, ...page });
    // A phone we don't list only comes in with a live build and a name
    const listed = known(`${brandKey(vendor)}/${lower}`);
    if (!listed && (row.status !== 'active' || !page.name)) return;
    const { name } = namesOf(page.name ?? codename, vendor);
    const type = typeOfName(name);
    const key = upsertDevice(vendor, { name, codenames: [lower], ...(type && { type }) });
    if (key) devices[key] = row;
  });
  return { devices, ...(failed.length && { note: `couldn't read ${failed.join(', ')}` }) };
}
