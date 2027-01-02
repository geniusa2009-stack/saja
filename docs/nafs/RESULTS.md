# NAFS sealed evaluation: results

**10 of 12 criteria met. E4 and E5 were not.** All people here are simulated, so this says nothing yet about real learners.

Protocol 1, seal `33e9b174b0b17049…`, settings `7ebb9a57b4bae85c`: 200 sealed people × 5 noise seeds (1000 runs) and 300 learners. The protocol was committed before the engine, and the settings before the sealed run.

## Relevance of the top suggestions on content never seen before (0 to 1)

| Arm | Score |
|---|---|
| A. Fixed order | 0.533 |
| B. SAJA before NAFS | 0.633 |
| C. NAFS without feedback | 0.633 |
| D. NAFS with feedback, over time | 0.63 → 0.669 → 0.694 → 0.718 → 0.737 |

C equals B by design: without feedback NAFS keeps the existing order.

## Criteria

| | Question | Result | |
|---|---|---|---|
| E1 | Better than SAJA before NAFS, by at least 0.05 | +0.104 (lower bound 0.086) | Met |
| E2 | Better than NAFS without feedback, by at least 0.05 | +0.104 (0.086) | Met |
| E3 | Keeps improving from round 5 to 30 | +0.068 (0.052) | Met |
| E4 | People already well served, and people with no pattern, lose at most 0.02 | -0.033 and +0.045 | **Not met** |
| E5 | At most 10% of people end clearly worse off | 10.5% | **Not met** |
| E6 | Stated confidence is right within 0.08 | 0.055 | Met |
| E7 | After "less of this topic", none in the next six when six others exist | 0 in 985 eligible runs | Met |
| E8 | Still helps people whose tastes change | +0.15 (0.085) | Met |
| E9 | Predicts the next step better than the existing score (log loss, lower is better) | 0.402 against 0.417 | Met |
| E10 | Finds the weakest concept more often | 0.623 against 0.513 | Met |
| E11 | E1 and E2 hold for every noise seed | 5 of 5 | Met |
| C1 | Fast, small, no outside AI | 95% of rankings within 0.365 ms, learning within 1.778 ms, 24 KB, 0 outside calls | Met |

## What the two failures mean

- **E4:** people whose suggestions already suited them lost 0.033; the limit was 0.02.
- **E5:** 10.5% of people ended clearly worse off; the limit was 10%.

So learning helps most people and slightly harms some who did not need it. That is a reason to keep it off by default, as it is. Fixing it needs a more cautious engine tested on **new** sealed people: these have now been used and must not be used for tuning.

## May it be called self-learning?

The protocol allows it when E1, E2, E3 and E11 hold, and they do, **in simulation only**. SAJA does not make that claim to its users.

## Correction to the first summary

The first summary of the sealed run reported E7 as failed (0.5). The script had ignored the protocol's condition "when six others exist" and counted runs where that was impossible. The script was fixed and the same stored runs were summarised again. No person was run twice, no setting changed, and no other quality figure moved. Timing was measured again, so the C1 figures differ slightly.

## Run it again

```bash
npx tsx --tsconfig tsconfig.app.json evaluation/nafs/run.ts --split=sealed --part=0/1 && npx tsx --tsconfig tsconfig.app.json evaluation/nafs/run.ts --split=sealed
```
