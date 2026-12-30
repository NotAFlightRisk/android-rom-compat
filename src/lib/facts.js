import { labelOf, yesNo } from './labels.js';
import { formatDate, formatMonth, today } from './dates.js';
import { isLink, listOf, plural } from './text.js';
import { resolveCell } from './data/status.js';

/** Builds read as fresh under two months old, ageing up to six, and old after that */
export const ageTone = (date, now = Date.now()) => {
  const days = (now - Date.parse(date)) / 864e5;
  if (days < 60) return 'working';
  return days < 180 ? 'partial' : 'broken';
};

export const lockTone = {
  yes: 'working',
  conditional: 'partial',
  no: 'broken',
  unknown: 'unknown',
};

export const unlockWords = {
  yes: 'Unlocks',
  conditional: 'Unlocks, with conditions',
  no: "Doesn't unlock",
  unknown: 'Unknown',
};

/** The bootloader answer, with the device's own note, or the brand policy it shares */
export function unlockFact({ bootloader, brand }) {
  const own = bootloader.notes || bootloader.source ? bootloader : undefined;
  const { unlock = 'unknown' } = brand.bootloader ?? {};
  const policy = unlock === bootloader.unlock ? brand.bootloader : undefined;
  const { notes, source } = own ?? policy ?? {};
  return {
    tone: lockTone[bootloader.unlock],
    text: unlockWords[bootloader.unlock],
    note: notes,
    source,
  };
}

/** What unlocking costs you for good, to sit beside the bootloader answer */
export const costsFact = (costs) =>
  costs && { label: 'Before you unlock', note: costs.notes, source: costs.source };

const keyWords = { yes: 'Takes a custom key', no: "Doesn't take a custom key" };

/** Whether the phone relocks on software the maker didn't sign, naming the ROMs that show it */
export function customKeyFact({ relock, support }) {
  if (!keyWords[relock?.custom_key]) return undefined;
  const names = support
    .filter((row) => row.active && relock.roms?.includes(row.rom.key))
    .map((row) => row.rom.name);
  return {
    label: 'Relocking',
    tone: lockTone[relock.custom_key],
    text: keyWords[relock.custom_key],
    note: names.length > 0 ? `Official ${listOf(names, 'and')} builds relock it.` : relock.notes,
    source: relock.source,
  };
}

/** "9 ROMs officially support the Pixel 7" */
export const supportedBy = (count, title) =>
  `${plural(count, 'ROM')} officially support${count === 1 ? 's' : ''} the ${title}`;

const unsupported = ({ title, support, latestBuild }) => {
  if (support.length === 0) return `No ROM we track officially supports the ${title} yet`;
  return support.every((row) => row.latest?.date)
    ? `No ROM we track has released a build for the ${title} since ${formatMonth(latestBuild)}`
    : `No ROM we track supports the ${title} any more`;
};

/** The device page in one sentence, saying no more than the data does */
export function deviceAnswer(device) {
  const { title, support, bootloader } = device;
  const { unlock } = bootloader;
  const lock =
    unlock === 'unknown'
      ? "we don't know if its bootloader unlocks"
      : `its bootloader ${midSentence(unlockWords[unlock])}`;
  const current = support.filter((row) => row.active);
  if (current.length === 0) return `${unsupported(device)}, and ${lock}.`;
  const newest = Math.max(...current.map((row) => row.android ?? 0));
  const upTo = newest > 0 ? `, up to Android ${newest}` : '';
  return `${supportedBy(current.length, title)}${upTo}, ${unlock === 'no' ? 'but' : 'and'} ${lock}.`;
}

/** "Tablet" or "Handheld", since a phone goes without saying */
export const deviceType = ({ type }) => (type && type !== 'phone' ? labelOf(type) : undefined);

/** Official updates from the manufacturer, e.g. "Security updates until Apr 2032" */
export function stockFact(stock, now = today) {
  if (!stock) return undefined;
  const { android, security_until, updates_until, source } = stock;
  const until = security_until ?? updates_until;
  const note = android && `Android ${android.replace(' - ', ' to ')}`;
  if (!until) return note && { text: note, source };
  if (until === 'ended' || until < now) {
    return { tone: 'ended', text: 'Updates have ended', note, source };
  }
  const kind = security_until ? 'Security updates' : 'Updates';
  return { tone: 'working', text: `${kind} until ${formatMonth(until)}`, note, source };
}

/** The newest build, worded so its age reads without the colour */
export function buildFact(latest, now) {
  if (!latest) return undefined;
  const { date, version, patch } = latest;
  const tone = ageTone(date, now);
  return {
    date,
    tone,
    text: formatDate(date),
    old: tone === 'broken' ? 'Over 6 months old' : undefined,
    version,
    patch: patch && formatMonth(patch),
  };
}

export const relockOf = ({ relock }) =>
  typeof relock === 'string' ? { status: relock } : (relock ?? { status: 'unknown' });

/** Yes or no, for something a ROM is better off having */
const answer = (yes) => ({ tone: yes ? 'working' : 'broken', text: yesNo(yes) });

/** Whether a ROM relocks the bootloader, allowing for devices whose own page says otherwise */
export const romRelock = (rom) => {
  const relockable = rom.security.relockable_bootloader;
  const differs = rom.support.some(
    (row) => row.active && relockOf(row).status === (relockable ? 'no' : 'yes'),
  );
  return differs ? { tone: 'partial', text: 'On some devices' } : answer(relockable);
};

const patchTone = { monthly: 'working', 'best-effort': 'partial', none: 'broken' };

/** How well a ROM keeps a device secure, keyed like the ROMs table's columns */
export const romSecurity = (rom) => ({
  relockable: romRelock(rom),
  verified_boot: answer(rom.security.verified_boot),
  patches: { tone: patchTone[rom.security.patches], text: labelOf(rom.security.patches) },
  // Root is a trade-off rather than a flaw, so a ROM that ships it reads amber, not red
  root: { tone: rom.root ? 'partial' : 'working', text: yesNo(rom.root) },
});

const span = (low, high) => (low === high ? `${high}` : `${low} to ${high}`);

/** The Android versions, newest build and newest patch across the devices a ROM still supports */
export function romLatest(rom, now) {
  const active = rom.support.filter((row) => row.active);
  const newest = (values) => values.filter(Boolean).sort().at(-1);
  const versions = active.map((row) => Number(row.android)).filter(Boolean);
  const built = newest(active.map((row) => row.latest?.date));
  const patch = newest(active.map((row) => row.latest?.patch));
  return {
    android: versions.length > 0 ? span(Math.min(...versions), Math.max(...versions)) : undefined,
    built: built && { tone: ageTone(built, now), text: formatDate(built) },
    patch: patch && { tone: ageTone(patch, now), text: formatMonth(patch) },
  };
}

const orgWords = {
  company: 'Run by a company',
  'non-profit': 'Run by a non-profit',
  community: 'Community project',
};

export const romOrg = ({ org }) => orgWords[org];

const relockWords = { yes: 'Supported', no: 'Not supported' };

/** Relocking as a line in a card's checklist, when the ROM gives an answer */
export function relockFact(row) {
  const { status, note } = relockOf(row);
  return (
    relockWords[status] && {
      name: 'Bootloader relock',
      tone: lockTone[status],
      text: relockWords[status],
      note,
    }
  );
}

export const maintainerOf = ({ maintainer }) =>
  typeof maintainer === 'string' ? { name: maintainer } : maintainer;

/** What to put on the device before the ROM, e.g. "Install stock Android 13 or 14 first" */
export const firmwareNeed = ({ firmware }) =>
  firmware && /^\d/.test(firmware)
    ? `Install stock Android ${listOf(firmware.split('/'))} first`
    : firmware;

/** A build that isn't a stable release, e.g. "Community build" or "Beta build" */
export const channelText = ({ channel }) =>
  channel && channel !== 'stable' ? `${labelOf(channel)} build` : undefined;

/** Everything that comes with installing, for the table's Needs column */
export const needsOf = (row) => [firmwareNeed(row), channelText(row)].filter(Boolean);

const googleWords = {
  none: 'No Google apps',
  microg: 'microG instead of Google',
  sandboxed: 'Sandboxed Google Play',
  optional: 'Add Google apps yourself',
  bundled: 'Google apps built in',
};

export const googleApps = (build) => googleWords[build.google];

const statusWords = {
  working: 'Works',
  partial: 'Partly works',
  broken: "Doesn't work",
  unknown: 'Unknown',
  'n/a': 'N/A',
};

/** Lower-cases a leading capital, but leaves acronyms like L1 alone */
const midSentence = (text) =>
  /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;

/** A cell in words, e.g. "Works", "Basic" or "Likely doesn't work" */
export const statusText = ({ value, inferred }) => {
  const text = statusWords[value] ?? labelOf(value);
  return inferred ? `Likely ${midSentence(text)}` : text;
};

/** When and on what a report was made, e.g. "Reported 17 Sep 2026 on Android 16" */
export const reportContext = ({ origin, checked, android, build, variant }) => {
  if (origin !== 'report' || !(checked || android || build || variant)) return undefined;
  const when = ['Reported', checked && formatDate(checked), android && `on Android ${android}`];
  return [
    when.filter(Boolean).join(' '),
    build && `build ${build}`,
    variant && `${labelOf(variant)} build`,
  ]
    .filter(Boolean)
    .join(', ');
};

/** A report the ROM has moved on from, e.g. "Last checked Jan 2026 on Android 15" */
export const staleText = ({ stale, android, checked }) =>
  stale
    ? ['Last checked', checked && formatMonth(checked), android && `on Android ${android}`]
        .filter(Boolean)
        .join(' ')
    : undefined;

/** Features with a real answer, in features.yml order. Unknown and missing hardware are left out */
export const knownFeatures = (features, cells) =>
  features.flatMap(({ key, name }) => {
    const cell = cells[key];
    if (!cell || ['unknown', 'n/a'].includes(cell.value)) return [];
    return [
      {
        key,
        name,
        tone: cell.tone,
        text: statusText(cell),
        note: [reportContext(cell), cell.note].filter(Boolean).join(': ') || undefined,
        stale: staleText(cell),
        source: isLink(cell.source) ? cell.source : undefined,
      },
    ];
  });

/** Features nobody's answered yet, e.g. "VoLTE, VoWiFi and 9 more". Missing hardware is left out */
export const uncheckedText = (features, cells) => {
  const names = features
    .filter(({ key }) => cells[key].value === 'unknown')
    .map(({ name }) => name);
  if (names.length === 0) return undefined;
  return names.length > 3
    ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`
    : listOf(names, 'and');
};

/** What a ROM, or one of its builds, says holds on every device */
export const everywhereCells = (features, build) =>
  Object.fromEntries(
    features.map((feature) => [feature.key, resolveCell(feature, { device: {}, rom: build })]),
  );
