/** Keeps the suggestion history in step with the server, when the person lets it be remembered. */
import { api } from './client';
import { isOnline, useConnection } from '@/store/connection';
import { useProfile } from '@/store/profile';
import { remembers, useNafs } from '@/store/nafs';
import type { NafsEvent, NafsPrefs } from '@/domain/nafs/types';

const ready = () => isOnline() && !!useConnection.getState().me && useProfile.getState().profile?.ageBand !== 'child';
let running: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Sends what is waiting, then takes the server's list. Failures wait for the next time; nothing is lost. */
export function syncNafs(): Promise<void> {
  running ??= run().catch(() => undefined).finally(() => { running = null; });
  return running;
}
async function run() {
  if (!ready()) return;
  await push();
  const r = await api.get<{ on: boolean; prefs: NafsPrefs | null; events: NafsEvent[] }>('/nafs');
  useNafs.getState().adopt(r.on ? r.events : null, r.prefs);
}
async function push() {
  const s = useNafs.getState();
  if (s.prefsUnsent) {
    const sent = s.prefs;
    await api.put('/nafs/prefs', sent);
    if (useNafs.getState().prefs === sent) useNafs.setState({ prefsUnsent: false });
  }
  if (!remembers()) return;
  for (const id of s.removed) {
    await api.del(`/nafs/events/${id}`);
    useNafs.setState({ removed: useNafs.getState().removed.filter((x) => x !== id) });
  }
  for (;;) {
    const now = useNafs.getState();
    const batch = now.events.filter((e) => now.unsent.includes(e.id)).slice(0, 50);
    if (!batch.length) break;
    await api.post('/nafs/events', { events: batch });
    const sent = new Set(batch.map((e) => e.id));
    useNafs.setState({ unsent: useNafs.getState().unsent.filter((id) => !sent.has(id)) });
  }
}

/** Waits for a quiet moment, so several answers make one request. No timer runs when nothing changed. */
export function watchNafs() {
  return useNafs.subscribe((s) => {
    if (!(s.unsent.length || s.removed.length || s.prefsUnsent) || !ready()) return;
    clearTimeout(timer);
    timer = setTimeout(() => { if (!running) running = push().catch(() => undefined).finally(() => { running = null; }); }, 1500);
  });
}
