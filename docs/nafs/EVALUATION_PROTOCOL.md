# NAFS evaluation protocol, version 1

Written and committed **before** the engine. The criteria are in [`protocol.ts`](../../evaluation/nafs/protocol.ts) and its
fingerprint is in [`seal.json`](../../evaluation/nafs/seal.json). A failed criterion is reported as failed; the criteria do not change afterwards.

**Everyone here is simulated.** A pass shows that the mechanism learns when there is something to learn. It is not evidence about real learners.

## What is compared

| Arm | What it is |
|---|---|
| A static | A fixed order of the catalogue, the same for everyone |
| B existing | SAJA's current `recommendationScore` from the declared profile |
| C NAFS, no feedback | The new engine with an empty history |
| D NAFS, feedback | The same engine after consented feedback from its own suggestions |

## The loop (arm D)

30 rounds a person. Each round the engine shows 6 items from the **learnable** part of the catalogue (the age filter applies, finished items are left out).
The person compares the six with "none of these" (value: the average of the learnable items), each plus Gumbel noise of scale 0.5, and with probability `slips` picks at random instead.

- Picked: an `accepted` event with the other five as alternatives. With probability 0.7 they finish it (`completed`).
- With probability `talks` after opening: `more` if they value it above their own average, else `less`. 10% of these are the wrong button.
- With probability `talks` after finishing: `too-hard` if the item is more than 0.7 above their skill, `too-easy` if more than 0.7 below, else `just-right`.
- With probability `talks`/2 they press `less` on the item they value least among the six.

## Measures

- **Relevance (main):** on items **never shown while learning**, the mean percentile of the person's true value over the engine's top 6. 0.5 is chance.
- **Calibration:** the engine's probability that an unseen item suits the person, against whether its true value is above their average. Ten equal bins.
- **Corrections:** after round 30 the person says "less of this topic" for the topic most frequent in their next six.
- **Next-step prediction:** log loss on every practice step after the first practice of a concept. Both the existing mastery score and NAFS get the same two-number rescaling, fitted on development learners only.
- **Review choice:** at day 60, does the method name the practised concept with the lowest true recall?
- Bounds resample whole people.

## Rules

1. Settings are chosen on `dev` people and learners only.
2. The sealed set is run with settings already committed. If it is ever run again after a change, the report says so and why.
3. Held-out items, sealed people and true values are never visible to the engine.
4. "Self-learning" is used only if E1, E2, E3 and E11 all pass.
