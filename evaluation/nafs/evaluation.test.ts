import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EXPERIENCE_CATALOG } from '../../src/features/experience/catalog.ts';
import result from '../../src/content/nafsEvaluation.json';
import { sealOf } from './protocol.ts';
import { portableSealV1 } from './fingerprint.ts';

describe('NAFS evaluation', () => {
  it('still matches the sealed test, and reports what it did not meet', () => {
    const seal = JSON.parse(readFileSync('evaluation/nafs/seal.json', 'utf8'));
    const everywhere = JSON.parse(readFileSync('evaluation/nafs/seal.portable.json', 'utf8'));
    expect(everywhere.of).toBe(seal.sha256);
    expect(portableSealV1(EXPERIENCE_CATALOG)).toBe(everywhere.sha256);
    if (process.platform === 'darwin' && process.arch === 'arm64') expect(sealOf(EXPERIENCE_CATALOG)).toBe(seal.sha256);
    expect(result).toMatchObject({ split: 'sealed', simulated: true, seal: seal.sha256 });
    const { E1, E2, E3, E11 } = result.criteria;
    expect(result.selfLearning).toBe(E1 && E2 && E3 && E11);
    expect(result.criteria.E4).toBe(result.byKind.aligned.mean >= -0.02 && result.byKind.random.mean >= -0.02);
    expect(result.criteria.E5).toBe(result.regressions <= 0.1);
  });
});
