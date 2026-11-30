import { writeFileSync } from 'node:fs';
import {
  buildChangelog,
  changelogFile,
  gitIn,
  readChangelog,
  stringify,
} from '../src/lib/data/changes.js';

const { log, fresh, resumed } = buildChangelog(gitIn('.'), readChangelog());
if (fresh || !resumed) writeFileSync(changelogFile, stringify(log));
console.log(`${fresh} new changes, ${log.entries.length} in ${changelogFile}`);
