import { parse } from 'yaml';
import { fetchJson, mapLimit } from '../fetch.js';
import { hardwareOf, typeOf } from '../hardware.js';
import { androidOf, wikiTexts } from '../lineage.js';
import { upsertDevice } from '../store.js';

const WIKI = 'https://wiki.lineageos.org/devices';
const BUILDS = 'https://download.lineageos.org/api/v2/devices';

const quirks = {
  ims: {
    volte: {
      status: 'broken',
      note: 'No IMS on LineageOS here, so no 4G calls, and whether you can call at all depends on your carrier',
    },
    vowifi: { status: 'broken', note: 'No IMS on LineageOS here, so no Wi-Fi calling' },
  },
  esim: { esim: { status: 'broken', note: "LineageOS can't add or switch eSIMs on this device" } },
  nfc: { nfc: { status: 'broken', note: "LineageOS doesn't support NFC on this device" } },
  aux_cameras: {
    camera: {
      status: 'partial',
      note: 'LineageOS only runs the main front and rear cameras here, not the extra ones',
    },
  },
  external_cameras: {
    camera: {
      status: 'partial',
      note: "Add-on cameras, like Moto Mods, don't work on LineageOS here",
    },
  },
};
const locked =
  'No official way to unlock it, so installing a ROM means an unofficial method, at your own risk.';

/** On Samsung the flag means One UI 8, which its brand policy covers */
const notUnlockable = (file) => file.is_unlockable === false && file.vendor !== 'Samsung';

/** One entry per codename from the wiki's device files, variants folded into the first */
export function parseWiki(texts) {
  const files = texts
    .map((text) => parse(text))
    .filter((file) => !file.migrated_to)
    .sort((a, b) => (a.variant ?? 0) - (b.variant ?? 0));
  const groups = Map.groupBy(files, (file) => file.codename);
  const codenames = new Set([...groups.keys()].map((codename) => codename.toLowerCase()));
  return [...groups].map(([codename, group]) => parseDevice(codename, group, codenames));
}

function parseDevice(codename, [first, ...variants], codenames) {
  const names = [...new Set([first, ...variants].map((file) => file.name))];
  const models = [first, ...variants].flatMap((file) => file.models ?? []).map(String);
  const socs = new Set([first, ...variants].flatMap((file) => file.soc ?? []));
  const aliases = [...names.slice(1), ...models].filter(
    (alias) => !codenames.has(alias.toLowerCase()),
  );
  const source = `${WIKI}/${codename}/`;
  const maintainers = first.maintainers ?? [];
  const android = androidOf(first.current_branch);
  const firmware = first.before_install?.version;
  const features = Object.fromEntries(
    (first.quirks ?? []).flatMap((quirk) =>
      Object.entries(quirks[quirk] ?? {}).map(([key, cell]) => [key, { ...cell, source }]),
    ),
  );

  return {
    vendor: first.vendor,
    device: {
      name: names[0],
      codenames: [codename.toLowerCase()],
      aliases,
      released: Number(String(first.release).slice(0, 4)) || undefined,
      soc: [...socs].join(' / ') || undefined,
      type: typeOf(first.type),
      hardware: [...new Set([first, ...variants].flatMap(hardwareOf))].sort(),
      bootloader: notUnlockable(first) ? { unlock: 'no', notes: locked, source } : {},
    },
    row: {
      status: maintainers.length ? 'active' : 'discontinued',
      ...(android && { android }),
      ...(maintainers.length && { maintainer: maintainers.join(', ') }),
      relock: 'no',
      ...(firmware && { firmware: String(firmware) }),
      source,
      install: `${source}install/${first.variant ? `variant${first.variant}/` : ''}`,
      ...(Object.keys(features).length && { features }),
    },
  };
}

/** The codename as the wiki spells it, which is what the download servers want */
export const wikiCodename = (row) => row.source.split('/').at(-2);

/** The newest build from a builds response, or undefined when there isn't one */
export function latestBuild(builds) {
  const [build] = builds.toSorted((a, b) => b.datetime - a.datetime);
  if (!build) return undefined;
  const patch = build.files?.[0]?.os_patch_level;
  return { version: build.version, date: build.date, ...(patch && { patch }) };
}

/** A wiki row with its newest build, whose Android wins as the wiki can be a version ahead */
export const withBuild = ({ source, install, features, ...head }, latest) => ({
  ...head,
  ...(latest && { android: androidOf(latest.version), latest }),
  source,
  install,
  ...(features && { features }),
});

/** 5G where iodéOS, which builds LineageOS's code, lists it as working on the same Android */
export function withFiveG(row, iode) {
  const works = iode?.status === 'active' && iode.features?.['5g'] === 'working';
  if (!works || iode.android !== row.android) return row;
  const fiveG = {
    status: 'working',
    inferred: true,
    note: 'iodéOS is built from the same code, and lists it as working',
    source: iode.source,
  };
  return { ...row, features: { '5g': fiveG, ...row.features } };
}

export default async function lineageos({ previous, rowsOf }) {
  const found = parseWiki(wikiTexts()).flatMap(({ vendor, device, row }) => {
    const key = upsertDevice(vendor, device);
    return key ? [{ key, row }] : [];
  });

  const iode = rowsOf('iodeos');
  const failures = [];
  const devices = {};
  await mapLimit(found, 6, async ({ key, row }) => {
    let latest = previous[key]?.latest;
    if (row.status === 'active') {
      try {
        latest = latestBuild(await fetchJson(`${BUILDS}/${wikiCodename(row)}/builds`));
      } catch (error) {
        failures.push(error.message);
      }
    }
    devices[key] = withFiveG(withBuild(row, latest), iode[key]);
  });

  const note = failures.length && `builds feed failed ${failures.length} times (${failures[0]})`;
  return { devices, ...(note && { note }) };
}
