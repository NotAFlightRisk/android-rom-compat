import { prepare, search, searchPath } from '../lib/search.js';
import { plural } from '../lib/text.js';
import { trackSearch } from './plausible.js';

const LIMIT = 8;
let pagefind, loaded;

const loadPagefind = async (url) => {
  pagefind ??= import(/* @vite-ignore */ url).then(async (module) => {
    await module.init();
    return module;
  });
  return pagefind;
};

const loadCatalogue = () => {
  loaded ??= fetch('/search.json')
    .then(async (response) => prepare(await response.json()))
    .catch((error) => {
      loaded = undefined;
      throw error;
    });
  return loaded;
};

/** The ROMs a query names, then the devices that fit it, best first like on /search/ */
function matches(catalogue, query) {
  const { named, devices: found } = search(catalogue, query);
  const nameOf = (items, key) => items.find((item) => item.key === key).name;
  const roms = named.roms.map((key) => {
    const count = catalogue.devices.filter((device) => key in device.roms).length;
    const hint = `ROM · ${plural(count, 'device')}`;
    return { url: `/roms/${key}/`, meta: { title: nameOf(catalogue.roms, key), hint } };
  });
  const devices = found.map((device) => {
    const hint = `${nameOf(catalogue.brands, device.brand)} · ${device.codenames.join(', ')}`;
    return { url: device.url, meta: { title: device.name, hint } };
  });
  return [...roms, ...devices];
}

export const resultItem = ({ url, meta }) => {
  const item = document.createElement('li');
  const link = Object.assign(document.createElement('a'), { href: url });
  const hint = Object.assign(document.createElement('small'), { textContent: meta.hint ?? '' });
  link.append(meta.title, hint);
  item.append(link);
  return item;
};

/** Pages for a URL's words, dropping any that stop a match: "pixel 99 pro" finds "pixel pro" */
export async function closestPages(url, words, limit) {
  const pagefind = await loadPagefind(url);
  const counted = await Promise.all(
    words.map(async (word) => ({ word, hits: (await pagefind.search(word)).results.length })),
  );
  // The rarer a word, the likelier it's the typo, so rare ones go first, while half are left
  const query = counted
    .filter(({ hits }) => hits)
    .sort((a, b) => b.hits - a.hits)
    .map(({ word }) => word);
  for (const enough = Math.max(1, words.length / 2); query.length >= enough; query.pop()) {
    const { results } = await pagefind.search(query.join(' '));
    if (results.length) return Promise.all(results.slice(0, limit).map((result) => result.data()));
  }
  return [];
}

/** Upgrades a plain search form into live results, and leaves it alone if search won't load */
export function enhanceSearch(form) {
  const input = form.querySelector('input');
  const panel = form.querySelector('.results');
  const status = panel.querySelector('[role="status"]');
  const list = panel.querySelector('ul');
  let latest = 0;
  const show = (open) => (panel.hidden = !open);
  const close = () => {
    latest++;
    show(false);
  };

  input.addEventListener('input', async () => {
    const query = input.value.trim();
    const run = ++latest;
    if (!query) return show(false);
    try {
      const results = matches(await loadCatalogue(), query);
      if (run !== latest) return;
      const all = { url: searchPath(query), meta: { title: `See all ${results.length}` } };
      const shown = results.length > LIMIT ? [...results.slice(0, LIMIT), all] : results;
      list.replaceChildren(...shown.map(resultItem));
      status.textContent = results.length ? `${results.length} found` : 'Nothing found';
      show(true);
      trackSearch(query, results.length > 0);
    } catch {
      close();
    }
  });

  form.addEventListener('keydown', (event) => {
    const links = [...list.querySelectorAll('a')];
    const at = links.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      close();
      input.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (panel.hidden || !links.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = at + step;
      (next < 0 ? input : links[Math.min(next, links.length - 1)]).focus();
    }
  });

  form.addEventListener('focusout', (event) => {
    if (!form.contains(event.relatedTarget)) close();
  });
}
