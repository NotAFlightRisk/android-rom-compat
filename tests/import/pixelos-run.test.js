import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'pixelos-run-test-'));
after(() => rmSync(process.env.DATA_DIR, { recursive: true }));
const { default: run } = await import('../../scripts/import/sources/pixelos.js');

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/feeds/${name}`, import.meta.url), 'utf8'));

test('a download link without its build time keeps last import’s row', async () => {
  const files = fixture('pixelos-devices.json');
  const target = files.find((file) => file.active && file.download_link);
  const broken = { ...target, download_link: target.download_link.replace(/-\d{4}\.zip$/, '.zip') };
  const feeds = { ...Object.fromEntries(files.map((file) => [file.codename, file])) };
  feeds[target.codename] = broken;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const json = (value) => new Response(JSON.stringify(value));
    if (url.endsWith('/API/devices'))
      return json(Object.keys(feeds).map((c) => ({ name: `${c}.json` })));
    if (url.endsWith('team.json')) return json(fixture('pixelos-team.json'));
    return json(feeds[url.split('/').pop().replace('.json', '')]);
  };
  const last = { status: 'active', source: 'https://example.com' };
  const key = `${target.vendor.toLowerCase()}/${target.codename.toLowerCase()}`;
  try {
    const { devices, note } = await run({ previous: { [key]: last } });
    assert.deepEqual(devices[key], last);
    assert.match(note, new RegExp(`no build date in the link for ${target.codename}`));
  } finally {
    globalThis.fetch = realFetch;
  }
});
