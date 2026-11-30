import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { getModel } from '../src/lib/data/model.js';
import { maintainerOf } from '../src/lib/facts.js';
import { site } from '../src/lib/site.js';

const out = 'dataset';
const { brands, roms, devices, support } = getModel();

const cell = (value) => {
  const text = Array.isArray(value) ? value.join(', ') : String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const csv = (name, rows) => {
  const head = Object.keys(rows[0]);
  const lines = [head, ...rows.map((row) => head.map((key) => row[key]))];
  const text = lines.map((line) => line.map(cell).join(',')).join('\n');
  writeFileSync(`${out}/${name}.csv`, `${text}\n`);
};

const page = (url) => new URL(url, site.url).href;
const ids = ({ device, rom }) => ({ brand: device.brand.key, device: device.key, rom: rom.key });

mkdirSync(out, { recursive: true });

csv(
  'brands',
  brands.map(({ key, name, bootloader, url }) => ({
    brand: key,
    name,
    bootloader_unlock: bootloader?.unlock,
    bootloader_notes: bootloader?.notes,
    bootloader_source: bootloader?.source,
    url: page(url),
  })),
);

csv(
  'devices',
  devices.map(
    ({ brand, key, title, codenames, aliases, released, soc, type, bootloader, url }) => ({
      brand: brand.key,
      device: key,
      name: title,
      codenames,
      models: aliases,
      released,
      soc,
      type,
      bootloader_unlock: bootloader.unlock,
      bootloader_notes: bootloader.notes,
      url: page(url),
    }),
  ),
);

csv(
  'roms',
  roms.map(({ key, name, description, status, base, focus, google, security, links, url }) => ({
    rom: key,
    name,
    description,
    status,
    base,
    focus,
    google,
    relockable_bootloader: security.relockable_bootloader,
    verified_boot: security.verified_boot,
    security_patches: security.patches,
    website: links.website,
    url: page(url),
  })),
);

csv(
  'support',
  support.map((row) => ({
    ...ids(row),
    status: row.active ? 'active' : row.stalled ? 'stalled' : 'ended',
    android: row.android,
    latest_version: row.latest?.version,
    latest_date: row.latest?.date,
    security_patch: row.latest?.patch,
    maintainer: maintainerOf(row)?.name,
    source: row.source,
  })),
);

csv(
  'features',
  support.flatMap((row) =>
    Object.entries(row.cells)
      .filter(([, { origin }]) => origin !== 'none')
      .map(([feature, { value, inferred, checked, note, source }]) => ({
        ...ids(row),
        feature,
        status: value,
        inferred,
        checked,
        note,
        source,
      })),
  ),
);

copyFileSync('scripts/dataset.md', `${out}/README.md`);
console.log(`✓ ${support.length} support rows written to ${out}/`);
