import { fetchJson, fetchText, mapLimit } from '../fetch.js';
import { brandKey, rowsFor, upsertDevice, withoutBrand } from '../store.js';
import { withoutGoogle } from '../vanilla.js';
import { isoDate } from '../../../src/lib/dates.js';

const API = 'https://api.github.com/repos/Evolution-X/OTA';
const OTA = 'https://raw.githubusercontent.com/Evolution-X/OTA';

/** Android codename branches, newest first, each with one for builds without Google apps after it */
const androids = { cnb: 17, bka: 16, vic: 15, udc: 14 };
export const branchesOf = Object.keys(androids).flatMap((name) => [name, `${name}-vanilla`]);
const androidOf = (branch) => androids[branch.replace('-vanilla', '')];

/** Each phone from the newest branch with a feed for it, the way the site lists its builds */
export function newestBranches(listings) {
  const newest = new Map();
  for (const branch of branchesOf) {
    for (const { name } of listings[branch] ?? []) {
      const codename = name.replace(/\.json$/, '');
      const lower = codename.toLowerCase();
      if (codename !== name && !newest.has(lower)) newest.set(lower, { codename, branch });
    }
  }
  return [...newest.values()];
}

/** Splits "Redmi Note 12 5G/Poco X5 5G" into a name and aliases, minus bare suffixes like "8T" */
export function namesOf(model, brand) {
  const [name, ...aliases] = model
    .split(/\s*(?:[/,]|&+)\s*(?![^(]*\))/)
    .map((part) => withoutBrand(part, brand))
    .filter(Boolean);
  return { name, aliases: aliases.filter((alias) => /^[a-z][^/]*\d[^/]*$/i.test(alias)) };
}

export const typeOfName = (name) => (/\b(pad|tab|tablet)\b/i.test(name) ? 'tablet' : undefined);

export const dateOf = (seconds) => isoDate(seconds * 1000);

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The patch month a maintainer's changelog names, unless it's somehow newer than the build */
export function patchOf(changelog, built) {
  const line = changelog.split('\n').find((text) => /security patch/i.test(text)) ?? '';
  const [, month = '', year] = line.match(/([a-z]+) (\d{4})/i) ?? [];
  const index = months.indexOf(month.slice(0, 3).toLowerCase());
  const patch = index >= 0 && `${year}-${String(index + 1).padStart(2, '0')}-01`;
  return patch && patch <= built ? patch : undefined;
}

const maintainerOf = ({ maintainer, github }) =>
  /^[a-z\d-]+$/i.test(github ?? '')
    ? { name: maintainer, link: `https://github.com/${github}` }
    : maintainer;

/** Brand, device and row from one builds/<codename>.json, or undefined when it has no builds */
export function parse(json, { codename, branch }) {
  const build = json.response?.[0];
  if (!build?.oem || !build.device) return;
  const brand = brandKey(build.oem) === 'xiaomi' ? 'Xiaomi' : build.oem;
  const { name, aliases } = namesOf(build.device, brand);
  const type = typeOfName(build.device);
  const row = {
    status: build.currently_maintained ? 'active' : 'discontinued',
    android: androidOf(branch),
    ...(build.maintainer && { maintainer: maintainerOf(build) }),
    ...(build.timestamp > 0 && {
      latest: {
        ...(build.version && { version: String(build.version) }),
        date: dateOf(build.timestamp),
      },
    }),
    source: `https://evolution-x.org/device/${codename}`,
    ...(build.forum?.startsWith('http') && { install: build.forum }),
    ...(branch.endsWith('-vanilla') &&
      withoutGoogle(`https://github.com/Evolution-X/OTA/blob/${branch}/builds/${codename}.json`)),
  };
  const device = { name, codenames: [codename.toLowerCase()], aliases, ...(type && { type }) };
  return { brand, device, row };
}

export default async function evolutionx({ previous }) {
  const branches = (await fetchJson(`${API}/branches?per_page=100`)).map(({ name }) => name);
  const listings = {};
  for (const branch of branchesOf.filter((name) => branches.includes(name))) {
    listings[branch] = await fetchJson(`${API}/contents/builds?ref=${branch}`).catch((error) => {
      // A vanilla branch can turn up before its first build
      if (error.status !== 404 || !branch.endsWith('-vanilla')) throw error;
    });
  }
  const entries = newestBranches(listings);

  const devices = {};
  const failed = [];
  await mapLimit(entries, 5, async (entry) => {
    const lower = entry.codename.toLowerCase();
    const url = `${OTA}/${entry.branch}/builds/${entry.codename}.json`;
    const json = await fetchJson(url).catch(() => void failed.push(entry.codename));
    const parsed = json && parse(json, entry);
    if (!parsed) {
      Object.assign(devices, rowsFor(previous, lower));
      return;
    }
    const { latest, status } = parsed.row;
    const changelog = `${OTA}/${entry.branch}/changelogs/${entry.codename}.txt`;
    const notes = latest && status === 'active' && (await fetchText(changelog).catch(() => ''));
    const patch = notes && patchOf(notes, latest.date);
    if (patch) latest.patch = patch;
    const key = upsertDevice(parsed.brand, parsed.device);
    if (key) devices[key] = parsed.row;
  });
  return { devices, ...(failed.length && { note: `couldn't read ${failed.join(', ')}` }) };
}
