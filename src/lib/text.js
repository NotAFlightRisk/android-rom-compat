export const strings = (value) =>
  Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];

/** An alias with a space is another name, like "Redmi Note 9S", and the rest are model numbers */
export const isName = (alias) => /\s/.test(alias);

export const isLink = (value) => /^https?:\/\//.test(value ?? '');

export const slugify = (text) =>
  text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\+/g, ' plus ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const listOf = (items, joiner = 'or') =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} ${joiner} ${items.at(-1)}` : `${items[0]}`;

export const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;
