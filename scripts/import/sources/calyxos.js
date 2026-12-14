import { parse as parseYaml } from 'yaml';
import { fetchPatchLevel, fetchText, mapLimit } from '../fetch.js';
import { upsertDevice, withoutBrand } from '../store.js';
import { withPatch } from './pixelos.js';

export const DATA = 'https://raw.githubusercontent.com/CalyxOS/calyxos.org/main/pages/_data';
const SIM_SUPPORT = 'https://calyxos.org/features/list/#sim-support';

const lists = {
  upcoming: 'active',
  modern: 'active',
  extended: 'active',
  previous: 'discontinued',
};
const brands = { pixel: 'Google', oneplus: 'OnePlus' };
const brandName = (brand) => brands[brand] ?? brand[0].toUpperCase() + brand.slice(1);

const offPixel = { status: 'yes', note: "Check CalyxOS's device page before relocking" };
const esimWorks = ['yes', 'dual'];

/** Current Pixels report CalyxOS's own patch level, everything else reports its vendor's */
const reportsOwnPatch = (list, brand) => list === 'modern' && brand === 'pixel';

/** Lowercase codename -> the month the manufacturer stops updating it, as YYYY-MM-01 */
export function supportEnds(devicesYml) {
  const ends = {};
  for (const [codename, device] of Object.entries(parseYaml(devicesYml))) {
    const month = String(device?.manufacturer_support_ends).match(/^\d{4}-\d{2}$/)?.[0];
    if (month) ends[codename.toLowerCase()] = `${month}-01`;
  }
  return ends;
}

/** Brand, device and row for every codename in the device lists */
export function parse(devicesYml, downloadsYml) {
  const devices = parseYaml(devicesYml);
  const builds = new Map(parseYaml(downloadsYml).stable.map((build) => [build.codename, build]));

  return Object.entries(lists).flatMap(([list, status]) =>
    (devices[`${list}_codenames`] ?? []).map((codename) => {
      const { brand, model, android, esim } = devices[codename];
      const build = builds.get(codename);
      const [name, ...aliases] = model
        .replace(/^The\s+|\s+\(beta\)$/gi, '')
        .split(/\s+and\s+(?![^(]*\))/)
        .map((part) => withoutBrand(part, brandName(brand)));
      const row = {
        status,
        channel: list === 'upcoming' || /\(beta\)$/i.test(model) ? 'beta' : 'stable',
        android,
        relock: brand === 'pixel' ? 'yes' : { ...offPixel },
        ...(build && { latest: { version: String(build.version), date: String(build.date) } }),
        source: 'https://calyxos.org/docs/guide/device-support/',
        ...(build && { install: `https://calyxos.org/install/devices/${codename}/` }),
        ...(esimWorks.includes(esim) && {
          features: { esim: { status: 'working', source: SIM_SUPPORT } },
        }),
      };
      const device = { name, codenames: [codename.toLowerCase()], aliases };
      const zip = reportsOwnPatch(list, brand) ? build?.ota_link : undefined;
      return { brand: brandName(brand), device, row, ...(zip && { zip }) };
    }),
  );
}

export default async function calyxos() {
  const [devicesYml, downloadsYml] = await Promise.all([
    fetchText(`${DATA}/devices.yml`),
    fetchText(`${DATA}/downloads.yml`),
  ]);

  const entries = parse(devicesYml, downloadsYml);
  const patches = await mapLimit(entries, 5, async ({ zip }) =>
    zip ? fetchPatchLevel(zip).catch(() => null) : undefined,
  );
  const failed = entries.filter((_, i) => patches[i] === null).map((e) => e.device.codenames[0]);

  const devices = {};
  entries.forEach(({ brand, device, row }, i) => {
    const key = upsertDevice(brand, device);
    if (key) devices[key] = withPatch(row, patches[i]);
  });
  return { devices, ...(failed.length && { note: `couldn't read ${failed.join(', ')}` }) };
}
