import { isoDate } from '../../src/lib/dates.js';

const DAY = 24 * 60 * 60 * 1000;

/** Built in the last 180 days, since most ROMs never say when they've dropped a phone */
export const isFresh = (seconds, now) => now - seconds * 1000 < 180 * DAY;

export const dateOf = (seconds) => isoDate(seconds * 1000);

export const withPatch = (row, patch) =>
  patch ? { ...row, latest: { ...row.latest, patch } } : row;

/** Of two builds that turn out to be one phone, the live one, or else the newer */
export function freshest(a, b) {
  if (!a) return b;
  const live = (row) => row.status === 'active';
  if (live(a) !== live(b)) return live(a) ? a : b;
  return b.latest.date > a.latest.date ? b : a;
}

/** Branches are Android versions, newest first, with 16.2, 15-qpr2 and 12l above their own */
export const newestFirst = (branches) =>
  branches
    .filter((branch) => /^\d/.test(branch))
    .toSorted((a, b) => b.localeCompare(a, 'en', { numeric: true }));

/** Android from the feed's SDK level, else the branch it sits on */
export const androidOfBuild = (build, branch) => {
  const sdk = Number(build.os_sdk_level);
  return sdk >= 34 ? sdk - 20 : parseInt(branch) || undefined;
};
