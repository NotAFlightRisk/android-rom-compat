import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { clone } from './fetch.js';

const RULES = 'https://github.com/LineageOS/charter/blob/main/device-support-requirements.md';
const WIKI = 'https://wiki.lineageos.org/devices';

let texts;

/** Every device file in LineageOS's wiki, cloned once however many sources ask */
export function wikiTexts() {
  if (!texts) {
    const wiki = clone('https://github.com/LineageOS/lineage_wiki', ['_data/devices']);
    const dir = join(wiki, '_data/devices');
    texts = readdirSync(dir)
      .filter((file) => file.endsWith('.yml'))
      .map((file) => readFileSync(join(dir, file), 'utf8'));
  }
  return texts;
}

export const androidOf = (version) => Math.floor(Number.parseFloat(version)) - 7;

/** The Android versions LineageOS has officially built for each codename, and its wiki's quirks */
export function officialBuilds(files) {
  const builds = new Map();
  for (const { codename, versions = [], quirks = [] } of files.map((text) => parse(text))) {
    const key = String(codename).toLowerCase();
    const known = builds.get(key) ?? { codename, android: [], quirks: [] };
    known.android.push(...versions.map(androidOf));
    known.quirks.push(...quirks);
    builds.set(key, known);
  }
  return builds;
}

const covered = (note, section) => ({
  status: 'working',
  inferred: true,
  note: `Comes from LineageOS, which has to support it ${note}`,
  source: `${RULES}#${section}`,
});

const withoutIms = (codename, note) => ({
  status: 'broken',
  inferred: true,
  note: `Comes from LineageOS, which has no IMS here, so no ${note}`,
  source: `${WIKI}/${codename}/`,
});

const withoutEsim = (codename) => ({
  status: 'broken',
  inferred: true,
  note: "Comes from LineageOS, which can't add or switch eSIMs on this phone",
  source: `${WIKI}/${codename}/`,
});

/** What LineageOS says about a phone, for a ROM built from its code on the same Android */
export function fromRules(builds, codename, android) {
  const build = builds.get(codename.toLowerCase());
  if (!build?.android.includes(android)) return {};
  return {
    fingerprint: covered('on phones that came with Android 6 or later', 'fingerprint-sensor'),
    ...(!build.quirks.includes('nfc') && { nfc: covered('wherever stock did', 'nfc') }),
    bluetooth_audio: covered("wherever stock did, though aptX isn't guaranteed", 'audio'),
    ...(build.quirks.includes('ims') && {
      volte: withoutIms(
        build.codename,
        '4G calls, and whether you can call at all depends on your carrier',
      ),
      vowifi: withoutIms(build.codename, 'Wi-Fi calling'),
    }),
    ...(build.quirks.includes('esim') && { esim: withoutEsim(build.codename) }),
  };
}
