import { readdirSync, writeFileSync } from 'node:fs';
import { discardFiles, holdFiles, readUpstream, stats, writeUpstream } from './store.js';

const first = ['lineageos', 'eos'];
const sources = readdirSync(new URL('./sources/', import.meta.url))
  .map((file) => file.replace(/\.js$/, ''))
  .sort();
const available = [...first, ...sources.filter((name) => !first.includes(name))];
const force = process.argv.includes('--force');
const picked = process.argv.slice(2).filter((arg) => arg !== '--force');
const names = picked.length ? available.filter((name) => picked.includes(name)) : available;

const upstream = {};
const lines = [];
for (const name of names) {
  try {
    const { default: run } = await import(`./sources/${name}.js`);
    const rowsOf = (source) => upstream[source] ?? readUpstream(source).devices ?? {};
    const ctx = { previous: rowsOf(name), rowsOf };
    holdFiles();
    const { devices, note } = await run(ctx);
    const { rows, added, ended, skipped, accepted } = writeUpstream(name, devices, {
      schema: name === 'stock' ? 'stock' : 'upstream',
      force,
    });
    upstream[name] = accepted;
    const notes = [note, skipped.length && `skipped ${skipped.join(', ')}`].filter(Boolean);
    lines.push(
      `${name}: ok, ${rows} rows (${added} new, ${ended} ended)${notes.length ? `, ${notes.join('; ')}` : ''}`,
    );
  } catch (error) {
    discardFiles();
    lines.push(`${name}: FAILED, ${error.message}`);
  }
  console.log(lines.at(-1));
}

writeFileSync(
  'import-summary.md',
  `### Category
Import (weekly)

### Overview
Refreshes each ROM's device list and fills gaps in the device files. ${stats.devices} new devices this week.

### Issue Number
None

### Additional Info
${lines.join('\n')}
`,
);
if (names.length && lines.filter((line) => line.includes(': FAILED,')).length === names.length) {
  process.exitCode = 1;
}
