# NAFS: what already existed, and what was reused

Checked by reading the code and running tests on **clones**. The original projects were not changed, and no data was copied from them. NAFS reuses ideas, rewritten in TypeScript inside SAJA; it adds no dependency.

| Engine | What it has | Evidence checked | Used in NAFS |
|---|---|---|---|
| Calm AI | Small preference learner, memory and statistics (TypeScript) | 55 tests passed on a clone. Its results are simulated only. Its own audit found a larger neural model no better than a simple one (p = 0.105) | "Not now" teaches nothing; caution when unsure; statistics stay simple |
| APEX One | Learning from choices between options; a sealed test protocol (Python) | 26 design-learning tests passed on a clone | Learning from "chosen over what stood beside it"; the sealed protocol |
| ChessMaster | Spaced review and skill estimates (TypeScript) | Tests exist; **not run** | Review gaps that grow after a successful recall |
| Personal AI Oracle | Memory with certainty and source (Python) | 10 tests passed on a clone | Every guess shows its confidence, source and expiry |
| Background Intelligence | Pauses work when the machine is busy (Python) | On a clone with a stand-in home folder, 4 of 5 tests in `tests.test_innovate` **failed**; that setup may be the cause | Only the idea of pausing under load (`budget.ts`) |
| APEX OMEGA / APEX-Intelligence | Capability registry (Python) | Tests **not run**. Its "semantic" memory is word hashing, by its own docs | Only the rule that an unknown task is refused (`router.ts`) |
| APEX AI Discovery | Ranks opportunities | Read only | Nothing |
| SAJA | Rule-based ranking, learner model, consent, Siraj, review system | SAJA's own tests | Kept. NAFS corrects the existing ranking and never replaces the rules |

## Not found

No code was found under the names **APEX Brain** or **Zero-Cost Compute Fabric**, locally or in the GitHub repositories this account can reach. APEX NEXUS's own notes say the "APEX Free Compute Fabric" is not integrated there. Nothing in NAFS depends on either.
