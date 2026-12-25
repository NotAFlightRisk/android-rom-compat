import { writeFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { sentryVitePlugin } from '@sentry/vite-plugin';
import { getModel } from './src/lib/data/model.js';
import { getData } from './src/lib/data/load.js';
import { changedOn, readChangelog } from './src/lib/data/changes.js';
import { lastChangedPages } from './src/lib/lastmod.js';
import { site } from './src/lib/site.js';

const uploadMaps = Boolean(process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_URL);
const data = getData();
const model = getModel();
const { devices } = model;
const imported = new Map(data.upstream.map((file) => [file.name, file.data.imported]));
const changed = changedOn(readChangelog().entries);
const lastChanged = lastChangedPages(model, changed, imported);

const codenameRedirects = Object.fromEntries(
  devices.flatMap((device) =>
    device.codenames.map((codename) => [`/devices/${codename}/`, device.url]),
  ),
);

const redirectsFile = {
  name: 'codename-redirects-file',
  hooks: {
    'astro:build:done': ({ dir }) =>
      writeFile(
        new URL('_redirects', dir),
        Object.entries(codenameRedirects)
          .map(([from, to]) => `${from} ${to} 301\n`)
          .concat('/search/:term /search/ 200\n/search/:term/ /search/ 200\n')
          .concat('/api /about/#api 301\n/api/ /about/#api 301\n')
          .join(''),
      ),
  },
};

export default defineConfig({
  site: site.url,
  trailingSlash: 'always',
  redirects: codenameRedirects,
  vite: {
    build: { assetsInlineLimit: 0, sourcemap: uploadMaps && 'hidden' },
    plugins: [
      uploadMaps &&
        sentryVitePlugin({
          telemetry: false,
          release: { create: false, finalize: false, setCommits: false, deploy: false },
          bundleSizeOptimizations: { excludeDebugStatements: true, excludeTracing: true },
          sourcemaps: { assets: './dist/**', filesToDeleteAfterUpload: './dist/**/*.map' },
        }),
    ],
  },
  integrations: [
    sitemap({
      serialize: (item) => {
        const lastmod = lastChanged.get(new URL(item.url).pathname);
        return lastmod ? { ...item, lastmod } : item;
      },
    }),
    redirectsFile,
  ],
});
