/** Prints the fingerprint of the sealed test. `--write` stores it once; it refuses to replace an existing seal. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { EXPERIENCE_CATALOG } from '../../src/features/experience/catalog.ts';
import { isHeldOut, makePerson, PROTOCOL, sealOf } from './protocol.ts';

const file = new URL('./seal.json', import.meta.url);
const seal = sealOf(EXPERIENCE_CATALOG);
if (process.argv.includes('--write')) {
  if (existsSync(file)) throw new Error('Already sealed. A changed protocol needs a new version, not a new seal.');
  writeFileSync(file, `${JSON.stringify({ version: PROTOCOL.version, sha256: seal }, null, 2)}\n`);
}
const kinds: Record<string, number> = {};
for (let i = 0; i < PROTOCOL.usersSealed; i++) kinds[makePerson('sealed', i).kind] = (kinds[makePerson('sealed', i).kind] ?? 0) + 1;
console.log({ seal, stored: existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).sha256 === seal : 'none', items: EXPERIENCE_CATALOG.length, unseen: EXPERIENCE_CATALOG.filter(isHeldOut).length, kinds });
