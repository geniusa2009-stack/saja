# NAFS Engine

NAFS puts content SAJA already allows in a better order for one person. It cannot add content, unlock it, edit it or approve it.

```
choice or answer ─► store (session) ─► with consent: device + server
                         │
existing SAJA score ─► decide() ─► order, reason, confidence ─► Hub, missions, village guide, next steps
                         ▲
        the person's own decisions (always first)
```

## Parts

| Part | File | Job |
|---|---|---|
| Vocabulary | `src/domain/nafs/types.ts` | The only things NAFS can record. There is no field for worship, feelings, time spent, place or free text |
| Preferences | `preference.ts` | Bayesian linear model over 20 facets that corrects the existing score |
| Ordering | `engine.ts` | Decisions first, then dismissed or long items, then learned order |
| Knowledge | `tracing.ts` | Estimates how well each concept is known, with forgetting |
| Router | `router.ts` | Picks an engine per task; anything unknown falls back to existing rules. Only answering a knowledge question may ever use an outside AI |
| Budget | `budget.ts` | Times its own work and rests when the device is slow |
| Device store | `src/store/nafs.ts`, `src/api/nafsSync.ts` | Consent, offline use, sync |
| Server | `server/modules/nafs.ts`, migration `009_nafs.sql` | Consent and age checks, limits, retention, admin totals |

With no answers and no decisions, the order is exactly the one SAJA had before.

## Where it is used

Experience Hub, mission plans (app and server), next steps, village guide, NPC hints, mission start format, review ideas on My Journey, order of Siraj's follow-up buttons, lighter village rendering on small devices, Guardian panel (statement only), and the admin NAFS tab.

**Not personalised by NAFS:** My Day's schedule, Quran and Hadith texts, and Siraj's answers. Quran and Hadith appear only as items in the Hub's order.

## Limits on what is kept

| | Most events | Longest | Saved? |
|---|---|---|---|
| Adult | 150 | 180 days | Only after turning on "Learn from my choices" |
| Teen | 100 | 90 days | Same |
| Child | 40 | 30 days | Never. Memory of the open app only; the server refuses it |

People can see each guess with its confidence, source and expiry date, mark it wrong, pin their own choice, pause guessing, and delete one entry or all of them at `/profile/suggestions`.

The admin tab shows totals only and hides figures about fewer than five people.

## Privacy fix made along the way

Siraj's prompts used to include the person's last mission and weak topics, for children too. Those could reach an outside AI provider. Neither is sent or used any more.
