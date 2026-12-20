import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { join } from 'node:path';

export const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

const token = process.env.GITHUB_TOKEN;
const githubHosts = ['https://api.github.com/', 'https://raw.githubusercontent.com/'];
const BACKOFF = 500;
const MAX_WAIT = 60_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const unzip = { gzip: gunzipSync, br: brotliDecompressSync };

/** A plain https GET that follows redirects, for web.archive.org */
function archiveGet(url, headers, signal, hops = 5) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { headers, signal }, (res) => {
        const { statusCode: status, headers: got } = res;
        if (status >= 300 && status < 400 && got.location && hops > 0) {
          res.resume();
          resolve(archiveGet(new URL(got.location, url).href, headers, signal, hops - 1));
          return;
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('error', reject);
        res.on('end', () => {
          const raw = Buffer.concat(chunks);
          const body = unzip[got['content-encoding']]?.(raw) ?? raw;
          const headers = { 'retry-after': got['retry-after'] ?? '' };
          resolve(new Response(body, { status, headers }));
        });
      })
      .on('error', reject);
  });
}

async function request(url, { headers = {}, body, signal, tries = 5 } = {}) {
  const sent = { 'user-agent': 'android-rom-compat importer', ...headers };
  if (token && githubHosts.some((host) => url.startsWith(host)))
    sent.authorization = `Bearer ${token}`;
  const again = async (wait) => {
    await sleep(wait);
    return request(url, { headers, body, signal, tries: tries - 1 });
  };

  let response;
  try {
    response = url.startsWith('https://web.archive.org/')
      ? await archiveGet(url, sent, signal)
      : await fetch(url, { headers: sent, signal, ...(body && { method: 'POST', body }) });
  } catch (error) {
    if (tries <= 1) throw error;
    return again(BACKOFF);
  }
  if (tries > 1) {
    const wait = (Number(response.headers.get('retry-after')) || 10) * 1000;
    if (response.status === 429 && wait <= MAX_WAIT) return again(wait);
    if (response.status >= 500) return again(BACKOFF);
  }
  if (!response.ok) {
    throw Object.assign(new Error(`${response.status} from ${url}`), { status: response.status });
  }
  return response;
}

export const fetchText = async (url, options) => (await request(url, options)).text();

export const fetchJson = async (url, options) => JSON.parse(await fetchText(url, options));

/** The first few bytes of a file, hanging up early on servers that ignore the range */
export async function fetchHead(url, bytes, options = {}) {
  const headers = { ...options.headers, range: `bytes=0-${bytes - 1}` };
  const response = await request(url, { ...options, headers });
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    chunks.push(chunk);
    size += chunk.length;
    if (size >= bytes) break;
  }
  return Buffer.concat(chunks).subarray(0, bytes).toString('latin1');
}

/** Build zips open with a metadata file, which names the build's fingerprint and patch level */
export async function fetchMetadata(zip) {
  const head = await fetchHead(zip, 4096, { signal: AbortSignal.timeout(30_000) });
  return Object.fromEntries(
    Array.from(head.matchAll(/^([\w-]+)=(.*)$/gm), ([, key, value]) => [key, value]),
  );
}

export const patchOf = (metadata) =>
  metadata?.['post-security-patch-level']?.match(/^\d{4}-\d\d-\d\d$/)?.[0];

/** Android version from a build's SDK level, as in post-sdk-level=37 */
export const androidOf = (metadata) => {
  const sdk = Number(metadata?.['post-sdk-level']);
  return sdk >= 33 ? sdk - 20 : undefined;
};

export const fetchPatchLevel = async (zip) => patchOf(await fetchMetadata(zip));

/** Runs an async function over items, a few at a time, so nobody's server gets hammered */
export async function mapLimit(items, limit, run) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await run(items[i], i).catch((error) => {
        next = items.length;
        throw error;
      });
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return results;
}

let scratch;

/** Sparse, blobless clone of just the paths we read, since the wikis are mostly images */
export function clone(repo, paths) {
  if (!scratch) {
    scratch = mkdtempSync(join(tmpdir(), 'rom-import-'));
    process.once('exit', () => rmSync(scratch, { recursive: true, force: true }));
  }
  const dir = mkdtempSync(join(scratch, 'repo-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
  git('clone', '--depth', '1', '--filter=blob:none', '--sparse', repo, '.');
  git('sparse-checkout', 'set', ...paths);
  return dir;
}
