import { romPairs } from './compare.js';

const newest = (dates) => dates.filter(Boolean).sort().at(-1);

/**
 * The sitemap's lastmod for each page that has one, keyed by URL. A page's lastmod is the newer
 * of its newest build and its phones' newest logged change (`changed`, from changedOn()), and
 * falls back to the newest import date of its ROMs when neither is known.
 */
export function lastChangedPages({ devices, roms, brands }, changed, imported) {
  // the newer of a page's newest build and its phones' newest logged change
  const lastmodOf = (rows, ids = rows.map((row) => row.device.id)) =>
    newest([...rows.map((row) => row.latest?.date), ...ids.map((id) => changed.get(id))]) ??
    newest(rows.map((row) => imported.get(row.rom.key)));

  return new Map([
    ...devices.map((device) => [device.url, lastmodOf(device.support, [device.id])]),
    ...roms.map((rom) => [rom.url, lastmodOf(rom.support)]),
    ...romPairs(roms).map((pair) => [pair.url, lastmodOf(pair.roms.flatMap((rom) => rom.support))]),
    ...brands.map((brand) => [
      brand.url,
      lastmodOf(
        brand.devices.flatMap((device) => device.support),
        brand.devices.map((device) => device.id),
      ),
    ]),
  ]);
}
