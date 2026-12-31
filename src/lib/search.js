import { isName } from './text.js';

/** Lower case, no accents, "+" spelt out, III as 3, split at gaps and digits: "S23+ 5G" is s 23 plus 5g */
export const wordsOf = (text) =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\+/g, ' plus ')
    .replace(/\bi{2,3}\b/g, (numeral) => numeral.length)
    .match(/[45]g(?![a-z\d])|[a-z]+|\d+/g) ?? [];

/** The words of a URL's segments after its section: "pixel%208" is pixel 8, not pixel 208 */
export const pathWords = (segments) =>
  segments
    .join(' ')
    .split(/(?:%[0-9a-f]{2}|[^a-z0-9])+/i)
    .filter(Boolean);

const compact = (text) => wordsOf(text).join('');

/** One typo apart: a letter swapped, added, dropped or two of them flipped */
export function nearly(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  const [x, y] = [a.slice(at), b.slice(at)];
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}

const phrasesOf = ({ key, name }) => [wordsOf(name), wordsOf(key)];

/** What /search.json serves: every device with the features known to work on each live ROM */
export function buildIndex({ devices, roms, brands, features }) {
  const entries = devices.map((device) => ({
    name: device.title,
    url: device.url,
    brand: device.brand.key,
    codenames: device.codenames,
    aliases: device.aliases,
    type: device.type ?? 'phone',
    hardware: device.hardware,
    released: device.released,
    unlock: device.bootloader.unlock,
    ended: device.ended,
    roms: Object.fromEntries(
      device.support
        .filter((row) => row.active)
        .map((row) => [
          row.rom.key,
          features.filter(({ key }) => row.cells[key].tone === 'working').map(({ key }) => key),
        ]),
    ),
  }));
  const countOf = (key) =>
    entries.filter((entry) => Object.values(entry.roms).some((works) => works.includes(key)))
      .length;
  return {
    roms: roms.map(({ key, name }) => ({ key, name })),
    brands: brands.map(({ key, name }) => ({ key, name })),
    features: features
      .map(({ key, name }) => ({ key, name, devices: countOf(key) }))
      .filter((feature) => feature.devices > 0),
    devices: entries,
  };
}

/** Neighbouring words run together, since people type "redmagic" and "pixelfold" */
const joinsOf = (words) =>
  words
    .slice(1)
    .map((word, i) => words[i] + word)
    .filter((join) => /^[a-z]+$/.test(join));

/** A name's last two words or more, so "s21" is a Galaxy S21 5G (Exynos) before an A21s */
const endingsOf = (name) =>
  wordsOf(name.replace(/ *\(.*\)$/, '').replace(/ [45]g$/i, ''))
    .map((_, i, words) => words.slice(i).join(''))
    .slice(0, -1);

/** What people tack onto a name that doesn't say it, like "galaxy s23 5g" */
const networkOf = (hardware = []) =>
  hardware.includes('5g') ? '5g' : hardware.includes('cellular') && '4g';

/** The index from /search.json, with each device's words and codes worked out once */
export function prepare(index) {
  const vocabulary = new Set();
  const devices = index.devices.map((device) => {
    const aliases = device.aliases ?? [];
    const otherNames = aliases.filter(isName);
    const words = wordsOf(device.name);
    const otherWords = wordsOf(otherNames.join(' '));
    const codes = [...device.codenames, ...aliases.filter((alias) => !isName(alias))].map(compact);
    for (const word of [...words, ...otherWords, ...codes]) vocabulary.add(word);
    const joins = joinsOf(words);
    const otherJoins = otherNames.flatMap((alias) => joinsOf(wordsOf(alias)));
    const network = networkOf(device.hardware);
    const brand = index.brands.find(({ key }) => key === device.brand)?.name ?? '';
    const names = [
      device.name,
      device.name.replace(brand, ''),
      ...otherNames.flatMap((alias) => [alias, `${brand} ${alias}`]),
    ];
    const wholes = names.map(compact);
    const endings = names.flatMap(endingsOf);
    return { ...device, words, otherWords, joins, otherJoins, codes, network, wholes, endings };
  });
  const withPhrases = (items) => items.map((item) => ({ ...item, phrases: phrasesOf(item) }));
  return {
    ...index,
    devices,
    roms: withPhrases(index.roms),
    features: withPhrases(index.features),
    vocabulary,
  };
}

const spliceOut = (words, phrase) => {
  const at = words.findIndex((_, i) => phrase.every((word, j) => words[i + j] === word));
  if (at < 0) return false;
  words.splice(at, phrase.length);
  return true;
};

/** Words typed with gaps that run together to the target, like "lineage os" to lineageos */
const spliceJoined = (words, target) => {
  for (let from = 0; from < words.length; from++) {
    let run = '';
    for (let to = from; to < words.length; to++) {
      run += words[to];
      if (run === target && to > from) {
        words.splice(from, to - from + 1);
        return true;
      }
      if (!target.startsWith(run)) break;
    }
  }
  return false;
};

/** "pixel 7 lineage volte" to name words, ROMs and features, but "Galaxy S20 5G" is a phone */
export function readQuery(query, { roms, features, vocabulary }) {
  const words = wordsOf(query);
  const whole = words.join(' ');
  const known = [...vocabulary];
  const halfTyped = (word) => known.some((own) => own.startsWith(word));
  const picks = (items) =>
    items.filter(
      ({ phrases, name }) =>
        phrases.some(
          (phrase) =>
            (phrase.join(' ') === whole || phrase.some((word) => !vocabulary.has(word))) &&
            (spliceOut(words, phrase) || spliceJoined(words, phrase.join(''))),
        ) ||
        words.some(
          (word, i) =>
            word.length > 3 &&
            compact(name).startsWith(word) &&
            !halfTyped(word) &&
            words.splice(i, 1),
        ),
    );
  return { words, roms: picks(roms), features: picks(features) };
}

/** How well one query word fits a device, or 0 if it doesn't */
function fit(word, { words, otherWords, joins, otherJoins, codes, network }, isLast) {
  if (codes.includes(word)) return 6;
  if (words.includes(word) || joins.includes(word) || word === network) return 4;
  if (word === 'lte' && (network === '4g' || words.includes('4g'))) return 3;
  if (otherWords.includes(word) || otherJoins.includes(word)) return 3;
  // Only the last number can be half typed, or "a12 5g" is an Exynos 1280
  if (!isLast && /^\d+$/.test(word)) return 0;
  if (words.some((own) => own.startsWith(word))) return 2;
  if (otherWords.some((own) => own.startsWith(word))) return 1;
  if (word.length > 2 && codes.some((code) => code.startsWith(word))) return 1;
  return word.length > 3 && words.some((own) => nearly(word, own)) ? 1 : 0;
}

const total = (fits) => fits.reduce((sum, points) => sum + points, 0);

const fitsOf = (words, device) => words.map((word, i) => fit(word, device, i === words.length - 1));

/** An "a18 5g" is a phone, where an "a185g" is a model number */
const endsInNetwork = (words) => /^[45]g$/.test(words.at(-1));

/** What's left around each code in the words, as "Galaxy SM-G991B" splits into galaxy sm g 991 b */
function* aroundCodes(words, codes) {
  for (let from = 0; from < words.length; from++) {
    for (let to = words.length; to > from + 1; to--) {
      const part = words.slice(from, to);
      const run = part.join('');
      const tail = /^[a-z]/.test(run) && run.length > 3 && !endsInNetwork(part);
      if (/\d/.test(run) && codes.some((code) => code === run || (tail && code.endsWith(run)))) {
        yield [...words.slice(0, from), ...words.slice(to)];
      }
    }
  }
}

/** Every word has to fit, unless the whole query is one of the device's names or codes run together */
function score(words, device) {
  const whole = words.join('');
  const { wholes, endings, codes, network } = device;
  if (wholes[0] === whole) return 101;
  if ([...wholes, ...codes].includes(whole)) return 100;
  if (wholes.some((name) => name + network === whole || name === whole + network)) return 99;
  const fits = fitsOf(words, device);
  const with4g = whole.replace(/lte$/, '4g');
  const ending =
    wholes.includes(with4g + network) ||
    endings.some((name) => name === whole || name + network === with4g);
  const called = wholes.some((name) => name + network === with4g);
  if (fits.every(Boolean)) return total(fits) + (ending ? 50 : 0) + (called ? 0.5 : 0);
  if (network === '5g' && endings.includes(whole.replace(/(4g|lte)$/, ''))) return 40;
  for (const rest of aroundCodes(words, codes)) {
    const restFits = fitsOf(rest, device);
    if (restFits.every(Boolean)) return 50 + total(restFits);
  }
  const partOfCode = whole.length > 3 && !endsInNetwork(words);
  return partOfCode && codes.some((code) => code.includes(whole)) ? 5 : 0;
}

/** A search link that works even when the host serves only the static files */
export const searchPath = (query) => `/search/?q=${encodeURIComponent(query)}`;

/** The ROMs a device runs that fit what a search names, e.g. the ones where VoLTE works */
export const fittingRoms = (device, roms, features) =>
  Object.keys(device.roms).filter(
    (rom) =>
      (!roms.length || roms.includes(rom)) &&
      features.every((feature) => device.roms[rom].includes(feature)),
  );

const supports = (device, roms, features) =>
  roms.every((rom) => rom in device.roms) &&
  (!features.length || fittingRoms(device, roms, features).length >= Math.max(roms.length, 1));

const matchesFilters = (device, filters) =>
  (!filters.brand || device.brand === filters.brand) &&
  (!filters.unlock || device.unlock === filters.unlock) &&
  (!filters.type || device.type === filters.type) &&
  (!filters.hardware || (device.hardware ?? []).includes(filters.hardware)) &&
  (!filters.active || Object.keys(device.roms).length > 0);

/** The best first: closest name, then still supported, then plainest name, most ROMs and newest */
const ranking = (a, b) =>
  b.score - a.score ||
  a.device.ended - b.device.ended ||
  a.size - b.size ||
  Object.keys(b.device.roms).length - Object.keys(a.device.roms).length ||
  (b.device.released ?? 0) - (a.device.released ?? 0);

const filler = new Set(
  wordsOf(`4g 5g a an any best can custom do does for get i install is it lte model my name need number of on rom
    roms run runs software support supports that the there to what which will with work works`),
);

/** The query without the words people wrap a phone in, like "roms for the" or "does it support" */
const withoutFiller = (query) =>
  query
    .split(/\s+/)
    .filter((typed) => !wordsOf(typed).every((word) => filler.has(word)))
    .join(' ');

const startsAny = (words, name) => {
  const own = compact(name);
  return words.some((word) => own === word || (word.length > 2 && own.startsWith(word)));
};

/** One go at a query: the ROMs and features it names, and the devices that fit, best first */
function reading(catalogue, query, filters) {
  const { words, roms, features } = readQuery(query, catalogue);
  const romKeys = [...new Set([...roms.map(({ key }) => key), filters.rom].filter(Boolean))];
  const featureKeys = [
    ...new Set([...features.map(({ key }) => key), filters.works].filter(Boolean)),
  ];
  const asked = wordsOf(query).length > 0 || Object.values(filters).some(Boolean);
  const candidates = catalogue.devices.filter(
    (device) => matchesFilters(device, filters) && supports(device, romKeys, featureKeys),
  );
  const fitting = (text) =>
    candidates
      .map((device) =>
        text.length
          ? { device, score: score(text, device), size: device.words.length }
          : { device, score: 0, size: 0 },
      )
      .filter((hit) => hit.score > 0 || !text.length)
      .sort(ranking)
      .map(({ device }) => device);
  // Halfway through typing a ROM or feature, like "pixel 7 li", the rest still shows
  const last = words.at(-1);
  const typing =
    words.length > 1 &&
    /^[a-z]/.test(last) &&
    [...catalogue.roms, ...catalogue.features].some(({ name }) => compact(name).startsWith(last));
  const full = fitting(words);
  const devices = full.length || !typing ? full : fitting(words.slice(0, -1));
  return {
    words,
    roms,
    features,
    named: { roms: romKeys, features: featureKeys },
    devices: asked ? devices : [],
  };
}

/** Everything fitting the query and dropdowns, best first, and a picked ROM counts as typed */
export function search(catalogue, typed, filters = {}) {
  // Dual-SIM Galaxies show their model as "SM-A515F/DS", and shops say "4G LTE"
  const query = typed.replace(/[/ -]ds[nm]?\b/gi, '').replace(/\b4g\W*lte\b/gi, 'lte');
  const strict = reading(catalogue, query, filters);
  // Filler only goes when nothing fits with it in, since "a" and "i" turn up in phone names too
  const { words, roms, features, named, devices } = strict.devices.length
    ? strict
    : reading(catalogue, withoutFiller(query), filters);
  const pickedOr = (picked, items) => [
    ...new Set([...picked, ...items.filter((item) => startsAny(words, item.name))]),
  ];
  return {
    words,
    roms: pickedOr(roms, catalogue.roms).map(({ key }) => key),
    features: pickedOr(features, catalogue.features).map(({ key }) => key),
    brands: catalogue.brands.filter((brand) => startsAny(words, brand.name)).map(({ key }) => key),
    named,
    devices,
  };
}
