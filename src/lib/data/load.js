import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { parse } from 'yaml';

const yamlFiles = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true })
        .filter((file) => /\.ya?ml$/.test(file))
        .map((file) => join(dir, file))
        .sort()
    : [];

const segments = (root, file) =>
  relative(root, file)
    .replace(/\.yml$/, '')
    .split(sep);

let cached;
export const getData = () => (cached ??= loadData());

/** Reads every data file, keeping YAML that won't parse as an error rather than a crash */
export function loadData(root = 'data') {
  const files = yamlFiles(root);
  // Anything else under data/ is read by nobody, so it would pass validation and never show up
  const isDatasetFile = (file) => {
    const [first, ...rest] = relative(root, file).split(sep);
    return rest.length
      ? ['roms', 'devices', 'upstream', 'support'].includes(first)
      : ['brands.yml', 'features.yml'].includes(first);
  };
  const errors = files.flatMap((file) => {
    if (file.endsWith('.yaml'))
      return [{ file, path: '', message: 'data files must end in .yml; rename this file' }];
    return isDatasetFile(file)
      ? []
      : [{ file, path: '', message: "isn't part of the dataset, so nothing reads it" }];
  });
  const read = (file) => {
    try {
      const value = parse(readFileSync(file, 'utf8'));
      JSON.stringify(value);
      return value;
    } catch (error) {
      const detail = error.message.split('\n')[0].replace(/:$/, '');
      const reasons = {
        ENOENT: 'is missing',
        TypeError: 'has an anchor that points back at itself',
      };
      const reason = reasons[error.code ?? error.name] ?? `won't parse: ${detail}`;
      errors.push({ file, path: '', message: `this file ${reason}` });
    }
  };
  const records = (dir, toKeys) =>
    files
      .filter((file) => file.startsWith(join(root, dir) + sep) && file.endsWith('.yml'))
      .map((file) => ({ file, ...toKeys(segments(join(root, dir), file)), data: read(file) }))
      .filter((record) => record.data !== undefined);

  return {
    root,
    brands: { file: join(root, 'brands.yml'), data: read(join(root, 'brands.yml')) ?? [] },
    features: { file: join(root, 'features.yml'), data: read(join(root, 'features.yml')) ?? [] },
    roms: records('roms', ([key, ...rest]) => ({ key, misplaced: rest.length > 0 })),
    devices: records('devices', ([brand, key, ...rest]) => ({
      brand,
      key,
      id: `${brand}/${key}`,
      misplaced: !key || rest.length > 0,
    })),
    upstream: records('upstream', ([name, ...rest]) => ({
      name,
      misplaced: rest.length > 0,
    })),
    support: records('support', ([brand, codename, rom, ...rest]) => ({
      device: `${brand}/${codename}`,
      codename,
      rom,
      misplaced: !rom || rest.length > 0,
    })),
    errors,
  };
}
