import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { account, createTestServer, grantRole, traveller, type Client } from './harness.ts';
import { runRetention } from '../modules/lifecycle.ts';
import { LIMITS } from '../../src/domain/nafs/types.ts';

let t: Awaited<ReturnType<typeof createTestServer>>;
beforeAll(async () => { t = await createTestServer(); });
afterAll(() => t.close());

const DAY = 86_400_000;
let n = 0;
const ev = (o: Record<string, unknown> = {}) => ({ id: `ev${(1000 + n++).toString(36)}`, kind: 'more', item: 'mission:m-honest-scale', code: 'character|mission|hands-on|2', z: 0.5, at: Date.now() - 1000, ...o });
const MEMORY = { style: true, topics: true, schedule: false, conversations: false, suggestions: true };
const consent = (c: Client) => c.put('/profile/memory', MEMORY);
const id = async (c: Client) => (await c.get('/auth/me')).data.user.id as string;
const count = async (userId: string) => Number((await t.services.db.query<{ n: number }>('select count(*)::int as n from nafs_events where user_id = $1', [userId]))[0].n);

describe('NAFS consent', () => {
  it('is off until someone turns it on, and refuses to store before that', async () => {
    const c = await traveller(t.client());
    expect((await c.get('/nafs')).data).toMatchObject({ on: false, events: [], prefs: null });
    expect((await c.post('/nafs/events', { events: [ev()] })).status).toBe(403);
    expect((await consent(c)).data.settings.suggestions).toBe(true);
    expect((await c.post('/nafs/events', { events: [ev()] })).status).toBe(201);
    expect((await c.get('/nafs')).data.events).toHaveLength(1);
  });
  it('deletes everything when it is turned off, and on request', async () => {
    const c = await traveller(t.client());
    const me = await id(c);
    await consent(c);
    await c.post('/nafs/events', { events: [ev(), ev({ item: 'hub-quran', code: 'quran|study||2' })] });
    expect(await count(me)).toBe(2);
    await c.del('/profile/memory/suggestions');
    expect(await count(me)).toBe(0);
    await c.post('/nafs/events', { events: [ev()] });
    await c.put('/profile/memory', { ...MEMORY, suggestions: false });
    expect(await count(me)).toBe(0);
  });
  it('leaves the setting alone for an older app that does not know it', async () => {
    const c = await traveller(t.client());
    await consent(c);
    const { suggestions: _s, ...old } = MEMORY;
    expect((await c.put('/profile/memory', old)).data.settings.suggestions).toBe(true);
  });
});

describe('NAFS and children', () => {
  it('stores nothing about a child, whatever the device sends', async () => {
    const c = await traveller(t.client(), 'child');
    const me = await id(c);
    expect((await consent(c)).status).toBe(403);
    await t.services.db.query('insert into memory_preferences (user_id, suggestions) values ($1, true) on conflict (user_id) do update set suggestions = true', [me]);
    expect((await c.post('/nafs/events', { events: [ev()] })).status).toBe(403);
    expect((await c.put('/nafs/prefs', { pins: {}, minutes: 5, density: 'calm', paused: false })).status).toBe(403);
    expect((await c.get('/nafs')).data).toMatchObject({ on: false, events: [], prefs: null });
    expect(await count(me)).toBe(0);
  });
  it('removes the history of an account that becomes a child account', async () => {
    const c = await traveller(t.client());
    const me = await id(c);
    await consent(c);
    await c.post('/nafs/events', { events: [ev()] });
    await t.services.db.query("update age_status set approved_band = 'child' where user_id = $1", [me]);
    expect((await c.get('/nafs')).data.events).toEqual([]);
    await runRetention(t.services);
    expect(await count(me)).toBe(0);
  });
});

describe('NAFS input', () => {
  it('accepts only the closed vocabulary', async () => {
    const c = await traveller(t.client());
    await consent(c);
    for (const bad of [
      { kind: 'prayed' }, { kind: 'dwell' }, { code: 'devotion|study||1' }, { code: 'prayer|diary||1' }, { item: 'I feel sad today' }, { note: 'free text' }, { minutes: 40 }, { over: ['mood|study||1@0'] }, { p: 2 }, { id: "x'; drop table users" },
    ]) expect((await c.post('/nafs/events', { events: [ev(bad)] })).status, JSON.stringify(bad)).toBe(400);
    for (const bad of [{ pins: { 'belief:weak': -1 } }, { pins: { 'topic:prayer': 5 } }, { minutes: 1 }, { extra: true }]) expect((await c.put('/nafs/prefs', { pins: {}, minutes: null, density: 'auto', paused: false, ...bad })).status, JSON.stringify(bad)).toBe(400);
  });
  it('keeps to its limits, ignores repeats and drops what is too old', async () => {
    const c = await traveller(t.client());
    const me = await id(c);
    await consent(c);
    const old = ev({ at: Date.now() - (LIMITS.adult.days + 2) * DAY });
    const e = ev();
    await c.post('/nafs/events', { events: [old, e, e] });
    expect(await count(me)).toBe(1);
    for (let k = 0; k < 4; k++) expect((await c.post('/nafs/events', { events: Array.from({ length: 50 }, () => ev()) })).status).toBe(201);
    expect(await count(me)).toBe(LIMITS.adult.events);
  });
  it('expires old history on the daily run', async () => {
    const c = await traveller(t.client());
    const me = await id(c);
    await consent(c);
    await c.post('/nafs/events', { events: [ev(), ev()] });
    await t.services.db.query("update nafs_events set at = now() - interval '181 days' where user_id = $1 and id = (select min(id) from nafs_events where user_id = $1)", [me]);
    await runRetention(t.services);
    expect(await count(me)).toBe(1);
  });
});

describe('NAFS privacy', () => {
  it('shows and deletes only your own history', async () => {
    const [a, b] = [await traveller(t.client()), await traveller(t.client())];
    await consent(a); await consent(b);
    const e = ev();
    await a.post('/nafs/events', { events: [e] });
    expect((await b.get('/nafs')).data.events).toEqual([]);
    await b.del(`/nafs/events/${e.id}`);
    expect(await count(await id(a))).toBe(1);
    await a.del(`/nafs/events/${e.id}`);
    expect(await count(await id(a))).toBe(0);
    expect((await t.client().get('/nafs')).status).toBe(401);
  });
  it('is removed with the account', async () => {
    const c = await traveller(t.client());
    const me = await id(c);
    await consent(c);
    await c.post('/nafs/events', { events: [ev()] });
    await t.services.db.query('delete from users where id = $1', [me]);
    expect(await count(me)).toBe(0);
  });
});

describe('NAFS in plans the server makes', () => {
  it('follows what the person decided, without unlocking anything', async () => {
    const c = await traveller(t.client());
    const before = (await c.get('/progress')).data;
    const topic = 'terminology';
    await c.put('/nafs/prefs', { pins: { [`topic:${topic}`]: -1 }, minutes: null, density: 'auto', paused: false });
    const after = (await c.get('/progress')).data;
    expect(after.unlocked).toEqual(before.unlocked);
    expect(after.next.length).toBe(before.next.length);
  });
});

describe('NAFS admin totals', () => {
  it('is for admins only', async () => {
    const c = await account(t.client(), 'adult', 'nafs-mod@example.test');
    expect((await c.get('/admin/nafs')).status).toBe(403);
    await grantRole(t.services, await id(c), 'moderator');
    expect((await c.get('/admin/nafs')).status).toBe(403);
  });
  it('hides small groups and never names anyone', async () => {
    const fresh = await createTestServer();
    try {
      const admin = await account(fresh.client(), 'adult', 'nafs-admin@example.test');
      await grantRole(fresh.services, (await admin.get('/auth/me')).data.user.id, 'admin');
      const people: Client[] = [];
      const add = async () => { const c = await traveller(fresh.client()); await consent(c); await c.post('/nafs/events', { events: [ev({ p: 0.7, learned: true }), ev({ kind: 'less', item: 'hub-day', p: 0.3, learned: true })] }); people.push(c); };
      for (let k = 0; k < 4; k++) await add();
      let r = (await admin.get('/admin/nafs')).data;
      expect(r).toMatchObject({ quality: { learned: null, existing: null }, weeks: [], confidence: [], consent: null, memory: { events: null, busiest: null } });
      await add();
      r = (await admin.get('/admin/nafs')).data;
      expect(r.quality.learned).toMatchObject({ people: 5, opinions: 10, liked: 5 });
      expect(r.safety).toEqual({ childRecords: 0, withoutConsent: 0 });
      expect(r.externalAi.personalisation).toBe(0);
      const text = JSON.stringify(r);
      for (const c of people) expect(text).not.toContain((await c.get('/auth/me')).data.user.id);
      expect(text).not.toMatch(/Yusuf|mission:|hub-/);
    } finally { await fresh.close(); }
  });
});
