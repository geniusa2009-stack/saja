/**
 * Which engine answers which question. Fail-closed: a route is used only when everything it
 * needs is known to be true; an unknown task or a missing fact means the plain rules.
 * (The idea of a registry that refuses what it does not know is from APEX OMEGA
 * `capability_registry.py`.)
 *
 * Personalisation never needs an external service. Only Siraj's knowledge answers may use one,
 * on the server, behind the existing consent, budget, evidence and review rules, and this
 * router cannot widen those: it has no route from a personal history to an external model.
 */
export type Task = 'order-content' | 'choose-review' | 'set-difficulty' | 'find-content' | 'answer-knowledge';
export type Engine = 'learned' | 'existing-rules' | 'tracing' | 'search' | 'curated' | 'approved-ai';

export interface Situation {
  /** The person has not paused personalisation. */
  active?: boolean;
  /** There is at least one event to learn from. */
  history?: boolean;
  /** "Topics I find tricky" may be remembered, and something was practised. */
  practice?: boolean;
  /** The device has room for optional work. */
  budget?: boolean;
  online?: boolean;
  /** The server says an approved provider is configured and inside its free limits. */
  approvedAi?: boolean;
}

interface Route { engine: Engine; needs: (keyof Situation)[]; external: boolean }
const ROUTES: Record<Task, readonly Route[]> = {
  'order-content': [
    { engine: 'learned', needs: ['active', 'history', 'budget'], external: false },
    { engine: 'existing-rules', needs: [], external: false },
  ],
  'choose-review': [
    { engine: 'tracing', needs: ['active', 'practice'], external: false },
    { engine: 'existing-rules', needs: [], external: false },
  ],
  'set-difficulty': [
    { engine: 'learned', needs: ['active', 'history'], external: false },
    { engine: 'existing-rules', needs: [], external: false },
  ],
  'find-content': [{ engine: 'search', needs: [], external: false }],
  'answer-knowledge': [
    { engine: 'approved-ai', needs: ['online', 'approvedAi'], external: true },
    { engine: 'curated', needs: [], external: false },
  ],
};

export function route(task: Task, now: Situation): { engine: Engine; external: boolean } {
  const options = (ROUTES as Record<string, readonly Route[] | undefined>)[task] ?? [];
  const hit = options.find((r) => r.needs.every((n) => now[n] === true));
  return hit ? { engine: hit.engine, external: hit.external } : { engine: 'existing-rules', external: false };
}
export const TASKS = Object.keys(ROUTES) as Task[];
/** Tasks that could ever reach an external service. Checked by a test. */
export const EXTERNAL_TASKS = TASKS.filter((t) => ROUTES[t].some((r) => r.external));
