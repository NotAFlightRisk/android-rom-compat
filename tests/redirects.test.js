import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codenameRedirects } from '../src/lib/redirects.js';

test('a codename only one device has redirects to it', () => {
  const devices = [{ url: '/devices/acme/rocket/', codenames: ['rocket'] }];
  assert.deepEqual(codenameRedirects(devices), { '/devices/rocket/': '/devices/acme/rocket/' });
});

test('a codename two devices share gets no redirect, whichever sorts last', () => {
  const devices = [
    { url: '/devices/acme/flame/', codenames: ['flame', 'solo'] },
    { url: '/devices/zeta/flame/', codenames: ['flame'] },
  ];
  assert.deepEqual(codenameRedirects(devices), { '/devices/solo/': '/devices/acme/flame/' });
});
