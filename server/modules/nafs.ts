/**
 * NAFS on the server: keeps what consenting people taught their suggestions so it follows them
 * between devices, and shows admins totals that cannot be traced to anyone.
 *
 * Not in here on purpose: no endpoint returns another person's history (not to guardians, not
 * to admins), children's suggestions are never stored, and nothing is sent to an AI provider.
 */
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../context.ts';
import type { Queryable } from '../db/index.ts';
import { one } from '../db/index.ts';
import { AppError } from '../lib/errors.ts';
import { body } from '../lib/http.ts';
import { requireAccess, requireRole } from '../auth/middleware.ts';
import type { Access } from '../auth/access.ts';
import type { AgeBand, Level } from '../../src/domain/types.ts';
import type { Recommendation } from '../../src/domain/adaptive.ts';
import { orderMissions } from '../../src/domain/nafs/missions.ts';
import { decode, decodeOver, DEFAULT_PREFS, EVENT_KINDS, FACETS, LIMITS, type NafsEvent, type NafsPrefs } from '../../src/domain/nafs/types.ts';

const EventId = z.string().regex(/^[a-z0-9]{4,40}$/);
const EventInput = z.strictObject({
  id: EventId,
  kind: z.enum(EVENT_KINDS),
  item: z.string().regex(/^[a-z][\w.:-]{2,90}$/i),
  code: z.string().max(160).refine((c) => decode(c) !== null, 'Unknown content code.'),
  z: z.number().min(-10).max(10),
  at: z.number().int().positive(),
  over: z.array(z.string().max(180).refine((c) => decodeOver(c) !== null, 'Unknown content code.')).max(5).optional(),
  p: z.number().min(0).max(1).optional(),
  learned: z.boolean().optional(),
});
const PrefsInput = z.strictObject({
  pins: z.partialRecord(z.enum(FACETS as unknown as [string, ...string[]]), z.union([z.literal(-1), z.literal(0), z.literal(1)])),
  minutes: z.number().int().min(5).max(240).nullable(),
  density: z.enum(['auto', 'calm', 'full']),
  paused: z.boolean(),
});

const DAY = 86_400_000;
interface Row { id: string; kind: NafsEvent['kind']; item: string; code: string; z: number; beside: string[]; predicted: number | null; learned: boolean | null; at: string }

async function eventsOf(q: Queryable, userId: string, band: AgeBand): Promise<NafsEvent[]> {
  const rows = await q.query<Row>(`select id, kind, item, code, z, beside, predicted, learned, at from nafs_events where user_id = $1 and at > now() - ($2 || ' days')::interval order by at desc limit $3`, [userId, String(LIMITS[band].days), LIMITS[band].events]);
  return rows.reverse().map((r) => ({
    id: r.id, kind: r.kind, item: r.item, code: r.code, z: Number(r.z), at: new Date(r.at).getTime(),
    ...(r.beside.length ? { over: r.beside } : {}), ...(r.predicted !== null ? { p: Number(r.predicted) } : {}), ...(r.learned !== null ? { learned: r.learned } : {}),
  }));
}

/** Children's suggestions live on their device for the session only. */
function notForChildren(a: Access) {
  if (a.ageBand === 'child') throw new AppError('forbidden', 'Suggestions are never stored for children.', { reason: 'child' });
}

/** The same order the app shows, for plans the server makes. Without consent only what the person set themself counts. */
export async function orderForPerson(q: Queryable, a: Access, level: Level, recs: Recommendation[]) {
  if (a.ageBand === 'child') return recs;
  const prefs = (await one<{ prefs: NafsPrefs }>(q, 'select prefs from nafs_preferences where user_id = $1', [a.userId]))?.prefs ?? DEFAULT_PREFS;
  return orderMissions(recs, a.memory.suggestions ? await eventsOf(q, a.userId, a.ageBand) : [], prefs, level, Date.now());
}

export const nafsRoutes = new Hono<AppEnv>();

nafsRoutes.get('/', async (c) => {
  const a = requireAccess(c);
  const db = c.get('services').db;
  const stored = a.ageBand !== 'child';
  const prefs = stored ? await one<{ prefs: NafsPrefs }>(db, 'select prefs from nafs_preferences where user_id = $1', [a.userId]) : null;
  return c.json({ on: a.memory.suggestions, prefs: prefs?.prefs ?? null, events: a.memory.suggestions ? await eventsOf(db, a.userId, a.ageBand) : [], limits: LIMITS[a.ageBand] });
});

nafsRoutes.put('/prefs', async (c) => {
  const s = c.get('services');
  const a = requireAccess(c);
  notForChildren(a);
  const prefs = await body(c, PrefsInput);
  await s.limiter.take('write', a.userId);
  await s.db.query('insert into nafs_preferences (user_id, prefs) values ($1, $2) on conflict (user_id) do update set prefs = $2, updated_at = now()', [a.userId, JSON.stringify(prefs)]);
  return c.json({ prefs });
});

nafsRoutes.post('/events', async (c) => {
  const s = c.get('services');
  const a = requireAccess(c);
  notForChildren(a);
  if (!a.memory.suggestions) throw new AppError('forbidden', 'Learning from suggestions is switched off.', { reason: 'consent' });
  const { events } = await body(c, z.strictObject({ events: z.array(EventInput).min(1).max(50) }));
  await s.limiter.take('write', a.userId);
  const limit = LIMITS[a.ageBand];
  const now = Date.now();
  await s.db.tx(async (q) => {
    for (const e of events) {
      if (e.at < now - limit.days * DAY || e.at > now + DAY) continue;
      await q.query(
        `insert into nafs_events (user_id, id, kind, item, code, z, beside, predicted, learned, at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict do nothing`,
        [a.userId, e.id, e.kind, e.item, e.code, e.z, e.over ?? [], e.p ?? null, e.learned ?? null, new Date(Math.min(e.at, now)).toISOString()],
      );
    }
    await q.query('delete from nafs_events where user_id = $1 and id in (select id from nafs_events where user_id = $1 order by at desc offset $2)', [a.userId, limit.events]);
  });
  return c.json({ events: await eventsOf(s.db, a.userId, a.ageBand) }, 201);
});

nafsRoutes.delete('/events/:id', async (c) => {
  const a = requireAccess(c);
  await c.get('services').db.query('delete from nafs_events where user_id = $1 and id = $2', [a.userId, EventId.parse(c.req.param('id'))]);
  return c.json({ ok: true });
});

/** Forgets everything learned. What the person set themself stays: it is a setting, not a guess. */
export const forgetSuggestions = (q: Queryable, userId: string) => q.query('delete from nafs_events where user_id = $1', [userId]);

/** Expired events, and anything a changed age group or withdrawn consent should have removed. */
export const NAFS_RETENTION_SQL = `delete from nafs_events e using users u left join age_status g on g.user_id = u.id left join memory_preferences m on m.user_id = u.id
  where e.user_id = u.id and (
    coalesce(g.approved_band, g.declared_band, 'adult') = 'child'
    or not coalesce(m.suggestions, false)
    or e.at < now() - make_interval(days => case coalesce(g.approved_band, g.declared_band, 'adult') when 'teen' then ${LIMITS.teen.days} else ${LIMITS.adult.days} end))`;

/* ── Admin totals ─────────────────────────────────────────────── */

/** A number about fewer people than this is not shown. */
export const MIN_PEOPLE = 5;
const LIKED = `kind in ('more','helpful')`;
const OPINION = `kind in ('more','helpful','less','not-helpful')`;

export async function nafsOverview(q: Queryable) {
  const shown = <T extends { people: number }>(r: T) => (r.people >= MIN_PEOPLE ? r : null);
  const quality = await q.query<{ learned: boolean; people: number; opinions: number; liked: number; accepted: number }>(
    `select coalesce(learned, false) as learned, count(distinct user_id)::int as people, count(*) filter (where ${OPINION})::int as opinions,
            count(*) filter (where ${LIKED})::int as liked, count(*) filter (where kind = 'accepted')::int as accepted
       from nafs_events where at > now() - interval '30 days' group by 1`,
  );
  const weeks = await q.query<{ week: string; people: number; opinions: number; liked: number }>(
    `select to_char(date_trunc('week', at), 'YYYY-MM-DD') as week, count(distinct user_id)::int as people, count(*)::int as opinions, count(*) filter (where ${LIKED})::int as liked
       from nafs_events where ${OPINION} and learned and at > now() - interval '12 weeks' group by 1 order by 1`,
  );
  const confidence = await q.query<{ band: number; people: number; n: number; expected: number; liked: number }>(
    `select least(4, floor(predicted * 5))::int as band, count(distinct user_id)::int as people, count(*)::int as n, avg(predicted)::float as expected, avg(case when ${LIKED} then 1.0 else 0 end)::float as liked
       from nafs_events where ${OPINION} and predicted is not null group by 1 order by 1`,
  );
  const people = await one<{ on: number; total: number }>(q, `select count(*) filter (where suggestions)::int as on, count(*)::int as total from memory_preferences`);
  const health = await one<{ events: number; people: number; busiest: number; oldest_days: number; children: number; without_consent: number }>(
    q,
    `select count(*)::int as events, count(distinct e.user_id)::int as people,
            coalesce((select max(n) from (select count(*)::int as n from nafs_events group by user_id) x), 0)::int as busiest,
            coalesce(extract(day from now() - min(e.at)), 0)::int as oldest_days,
            count(*) filter (where coalesce(g.approved_band, g.declared_band, 'adult') = 'child')::int as children,
            count(*) filter (where not coalesce(m.suggestions, false))::int as without_consent
       from nafs_events e left join age_status g on g.user_id = e.user_id left join memory_preferences m on m.user_id = e.user_id`,
  );
  const h = health!;
  return {
    minPeople: MIN_PEOPLE,
    consent: people && people.on >= MIN_PEOPLE ? people : null,
    quality: { learned: shown(quality.find((r) => r.learned) ?? { learned: true, people: 0, opinions: 0, liked: 0, accepted: 0 }), existing: shown(quality.find((r) => !r.learned) ?? { learned: false, people: 0, opinions: 0, liked: 0, accepted: 0 }) },
    weeks: weeks.map(shown).filter((w) => w !== null),
    confidence: confidence.map(shown).filter((w) => w !== null),
    memory: {
      events: h.people >= MIN_PEOPLE ? h.events : null,
      busiest: h.people >= MIN_PEOPLE ? h.busiest : null,
      oldestDays: h.people >= MIN_PEOPLE ? h.oldest_days : null,
      limits: LIMITS,
    },
    // These two must always be 0. They are counts of records, not of people, and say nothing about anyone.
    safety: { childRecords: h.children, withoutConsent: h.without_consent },
  };
}

export const nafsAdminRoutes = new Hono<AppEnv>();
nafsAdminRoutes.get('/', async (c) => {
  requireRole(c, 'admin');
  const s = c.get('services');
  return c.json({ ...(await nafsOverview(s.db)), externalAi: { personalisation: 0, siraj: { state: s.ai.state(), providers: s.ai.usage() } } });
});
