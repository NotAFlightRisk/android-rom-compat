import { getModel } from '../lib/data/model.js';
import { endpoints, huggingFace, site } from '../lib/site.js';
import { plural } from '../lib/text.js';

const url = (path) => site.url + path;
const link = (title, href, note) => `- [${title}](${href}): ${note}`;

/** A plain summary for AI assistants, following https://llmstxt.org */
export function GET() {
  const { devices, roms, brands } = getModel();
  const live = roms.filter((rom) => rom.status === 'active');
  const lines = [
    `# ${site.name}`,
    '',
    `> Official custom ROM support for ${devices.length} Android phones and tablets: which ROMs run on each, what works, and whether the bootloader unlocks.`,
    '',
    "Official builds only, refreshed every week from each ROM's own device list. Anything marked unknown hasn't been checked, which doesn't mean it's broken.",
    '',
    '## Pages',
    '',
    link('Devices', url('/devices/'), 'every phone and tablet, at /devices/<brand>/<name>/ or /devices/<codename>/'),
    link('ROMs', url('/roms/'), 'the ROMs side by side, each at /roms/<rom>/'),
    link('Sitemap', url('/sitemap/'), 'every page, including two ROMs compared at /compare/<rom>-vs-<rom>/'),
    link('Search', url('/search/'), 'by name, model number, codename, ROM or feature, as /search/?q='),
    '',
    '## ROMs',
    '',
    ...live.map((rom) =>
      link(rom.name, url(rom.url), `${rom.description} ${plural(rom.activeCount, 'device')}.`),
    ),
    '',
    '## Brands',
    '',
    ...brands.map((brand) =>
      link(brand.name, url(brand.url), plural(brand.devices.length, 'device')),
    ),
    '',
    '## Data',
    '',
    ...endpoints.map(({ name, hint }) => link(`${name}.json`, url(`/api/${name}.json`), hint)),
    link('Hugging Face', huggingFace, 'the same data as CSVs'),
    link('GitHub', site.repo, 'the source, with the data under CC BY-SA 4.0 and the code under MIT'),
    '',
  ];
  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
