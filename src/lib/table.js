import { labelOf } from './labels.js';
import { issueUrl, site } from './site.js';
import { isLink } from './text.js';
import { formatMonth } from './dates.js';
import { filterData } from './filters.js';
import {
  ageTone,
  buildFact,
  channelText,
  lockTone,
  maintainerOf,
  needsOf,
  relockOf,
  reportContext,
  romSecurity,
  staleText,
  statusText,
} from './facts.js';

const text = (value) => ({ text: value });

export const featureColumns = (features) =>
  features.map(({ key, group, name, description }) => ({ key, group, label: name, description }));

export const romColumns = [
  { key: 'base', label: 'Based on' },
  { key: 'google', label: 'Google apps' },
  { key: 'app_store', label: 'App store' },
  { key: 'focus', label: 'Focus' },
  { key: 'org', label: 'Run by' },
  { key: 'relockable', label: 'Relockable bootloader' },
  { key: 'verified_boot', label: 'Verified boot' },
  { key: 'patches', label: 'Patches' },
  { key: 'install', label: 'Install with' },
  { key: 'root', label: 'Built-in root' },
];

export const romCells = (rom) => ({
  base: text(labelOf(rom.base)),
  google: text(labelOf(rom.google)),
  app_store: text(labelOf(rom.app_store)),
  focus: text(rom.focus.map(labelOf).join(', ')),
  org: text(labelOf(rom.org)),
  ...romSecurity(rom),
  install: text(rom.install.map(labelOf).join(', ')),
});

export const latestCell = ({ latest }, detailed = false) => {
  const build = buildFact(latest);
  if (!build) return {};
  const note = [build.version && `Version ${build.version}`, build.patch && `${build.patch} patch`]
    .filter(Boolean)
    .join(', ');
  return {
    date: build.date,
    text: build.text,
    tone: build.tone,
    note: (detailed && note) || undefined,
  };
};

export const relockCell = (row) => {
  if (!row.relock) return {};
  const { status, note } = relockOf(row);
  return { tone: lockTone[status], text: labelOf(status), note };
};

export const needsCell = (row) => {
  const chips = needsOf(row);
  return chips.length ? { chips } : {};
};

const maintainerCell = (row) => {
  const { name, link } = maintainerOf(row) ?? {};
  return { text: name, href: link };
};

const featureCell = (cell, detailed) => ({
  tone: cell.tone,
  text: statusText(cell),
  stale: staleText(cell),
  note: [reportContext(cell), cell.note].filter(Boolean).join(': ') || undefined,
  source: detailed && isLink(cell.source) ? cell.source : undefined,
});

/** Build facts and one status cell per feature, for a device and ROM pair */
export const supportCells = (row, features, detailed = false) => ({
  android: { text: row.android ?? '?', code: true },
  latest: latestCell(row, detailed),
  version: text(row.latest?.version),
  patch: row.latest?.patch ? { date: row.latest.patch, text: formatMonth(row.latest.patch) } : {},
  relock: relockCell(row),
  needs: needsCell(row),
  maintainer: maintainerCell(row),
  ...Object.fromEntries(features.map(({ key }) => [key, featureCell(row.cells[key], detailed)])),
});

const buildColumn = (key, label, hidden = false) => ({ key, label, group: 'build', hidden });

/** Device pages keep version and patch in the date's popover, ROM pages get columns instead */
export const supportColumns = (features, detailed = false) => [
  buildColumn('android', 'Android'),
  buildColumn('latest', 'Latest build'),
  ...(detailed
    ? []
    : [buildColumn('version', 'Version', true), buildColumn('patch', 'Patch', true)]),
  buildColumn('relock', 'Relock'),
  buildColumn('needs', 'Needs'),
  buildColumn('maintainer', 'Maintainer', true),
  ...featureColumns(features),
];

const filled = (cell) => Boolean(cell.text || cell.date || cell.chips || cell.tone);

/** Drops columns that would be blank on every row */
export const usedColumns = (columns, rows) =>
  columns.filter(({ key }) => rows.some((row) => filled(row.cells[key])));

export const sameOnEveryRow = (rows, key) =>
  new Set(rows.map((row) => JSON.stringify(row.cells[key]))).size === 1;

/** Features somebody has actually written down for these rows, rather than a column of guesses */
export const reportedFeatures = (features, rows) =>
  features.filter(({ key }) =>
    rows.some((row) => ['report', 'upstream'].includes(row.cells[key].origin)),
  );

export const featuresFrom = (features, rows, origin) =>
  features.filter(({ key }) => rows.every((row) => row.cells[key].origin === origin));

/** The report form, with the device, and the ROM and its Android version when there is one */
export const reportUrl = (device, row) => {
  const rom = row?.rom;
  const fields = new URLSearchParams({
    title: `[Report]: ${device.title} (${device.key})${rom ? ` on ${rom.name}` : ''}`,
    device: device.id,
    ...(rom && { rom: rom.name }),
    ...(row?.android && { android: row.android }),
  });
  return `${issueUrl('report-feature')}&${fields}`;
};

/** The fix a mistake form, for a ROM that supports the device but isn't listed */
export const missingRomUrl = (device) => {
  const fields = new URLSearchParams({
    title: `[Correction]: Missing ROM for the ${device.title} (${device.key})`,
    page: site.url + device.url,
  });
  return `${issueUrl('correction')}&${fields}`;
};

export const splitByActive = (rows) => [
  rows.filter((row) => row.active),
  rows.filter((row) => !row.active),
];

/** A ROM that has never supported any of these devices starts with its column hidden */
export const deviceColumns = (roms, devices) => [
  { key: 'brand', label: 'Brand' },
  { key: 'released', label: 'Released' },
  { key: 'unlock', label: 'Bootloader unlock' },
  ...roms.map((rom) => ({
    key: rom.key,
    label: rom.name,
    hidden: !devices.some((device) => device.support.some((row) => row.rom === rom)),
  })),
];

/** Whether a ROM supports a device, for its column on device lists and its chip on cards */
export const romStatus = (device, rom) => {
  const row = device.support.find((entry) => entry.rom === rom);
  if (!row) return { tone: 'n/a', text: 'No' };
  if (!row.active) return { tone: 'ended', text: row.stalled ? 'Stalled' : 'Ended' };
  if (row.latest && ageTone(row.latest.date) === 'broken') {
    return { tone: 'partial', text: 'Old build' };
  }
  return row.channel === 'beta'
    ? { tone: 'partial', text: channelText(row) }
    : { tone: 'working', text: 'Active' };
};

export const deviceRows = (devices, roms) =>
  devices.map((device) => ({
    key: device.id,
    data: filterData(device),
    head: { label: device.title, href: device.url, code: device.codenames.join(', ') },
    cells: {
      brand: text(device.brand.name),
      released: { text: device.released ?? '?' },
      unlock: { tone: lockTone[device.bootloader.unlock], text: labelOf(device.bootloader.unlock) },
      ...Object.fromEntries(roms.map((rom) => [rom.key, romStatus(device, rom)])),
    },
  }));
