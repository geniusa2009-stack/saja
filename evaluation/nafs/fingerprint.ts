/**
 * The same fingerprint as `sealOf`, but equal on every machine. Math.log and friends may differ in
 * the last digit between systems, and V1's seal hashes unrounded numbers, so it can only be checked
 * on the kind of machine that made it (Apple silicon). This one rounds to nine digits first.
 */
import { createHash } from 'node:crypto';
import type { ContentItem } from '../../src/features/experience/experienceModel.ts';
import { isHeldOut, makeLearner, makePerson, PROTOCOL } from './protocol.ts';

export const portable = (x: unknown) => JSON.stringify(x, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? Number(v.toPrecision(9)) : v));
export function portableSealV1(items: readonly ContentItem[]): string {
  const h = createHash('sha256');
  h.update(portable(PROTOCOL));
  for (let i = 0; i < PROTOCOL.usersSealed; i++) h.update(portable(makePerson('sealed', i)));
  for (let i = 0; i < PROTOCOL.learnersSealed; i++) h.update(portable(makeLearner('sealed', i)));
  h.update(items.map((i) => `${i.id}:${isHeldOut(i)}`).join());
  return h.digest('hex');
}
