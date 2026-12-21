import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const conf = readFileSync(new URL('../docker/nginx.conf', import.meta.url), 'utf8');

test('docker nginx sends the same headers as the live site', () => {
  const cache = conf.match(/map \$uri \$cache_control \{\s*default\s+"([^"]*)";/);
  assert.equal(cache?.[1], 'public, max-age=0, must-revalidate');

  const gzip = conf.match(/gzip_types ([^;]*);/)?.[1].split(/\s+/) ?? [];
  for (const type of ['text/xml', 'application/xml', 'text/plain', 'application/manifest+json']) {
    assert.ok(gzip.includes(type), `gzip_types is missing ${type}`);
  }

  assert.match(conf, /location = \/site\.webmanifest \{\s*default_type application\/manifest\+json;\s*\}/);
  assert.match(conf, /location ~ \^\/_\(headers\|redirects\)\$ \{\s*return 404;\s*\}/);
});

test('docker nginx config has balanced braces and the new locations sit inside server', () => {
  let depth = 0;
  for (const ch of conf) {
    if (ch === '{') depth++;
    if (ch === '}') depth--;
    assert.ok(depth >= 0, 'unexpected closing brace in docker/nginx.conf');
  }
  assert.equal(depth, 0, 'unbalanced braces in docker/nginx.conf');

  const server = conf.slice(conf.indexOf('server {'), conf.lastIndexOf('}') + 1);
  assert.match(server, /location = \/site\.webmanifest \{/);
  assert.match(server, /location ~ \^\/_\(headers\|redirects\)\$ \{/);
});
