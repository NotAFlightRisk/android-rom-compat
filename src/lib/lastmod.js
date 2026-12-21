import { romPairs } from './compare.js';

const newest = (dates) => dates.filter(Boolean).sort().at(-1);

/** Sitemap lastmod by URL: the newest build or phone change, else the ROMs' newest import */
export function lastChangedPages({ devices, roms, brands }, changed, imported) {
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
