import { withoutBrand } from './store.js';

/** Splits "Redmi Note 12 5G/Poco X5 5G" into a name and aliases, minus bare suffixes like "8T" */
export function namesOf(model, brand) {
  const [name, ...aliases] = model
    .split(/\s*(?:[/,]|&+)\s*(?![^(]*\))/)
    .map((part) => withoutBrand(part, brand))
    .filter(Boolean);
  return { name, aliases: aliases.filter((alias) => /^[a-z][^/]*\d[^/]*$/i.test(alias)) };
}

export const typeOfName = (name) => (/\b(pad|tab|tablet)\b/i.test(name) ? 'tablet' : undefined);

const makers = { pixel: 'Google', redmi: 'Xiaomi', poco: 'Xiaomi', mi: 'Xiaomi' };

/** The maker a model name opens with, since "Pixel 9" and "Redmi Note 8" leave it out */
export const vendorOf = (model) => {
  const [first] = model.trim().split(/\s+/);
  return makers[first.toLowerCase()] ?? first;
};
