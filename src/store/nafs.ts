/**
 * What this person taught their suggestions, and what they decided themself.
 *
 *  - Choices (opening, finishing) count only when "learn from my choices" is on.
 *  - Buttons pressed on purpose always work, but are written down only when it is on.
 *  - For a child nothing is ever written down: it lasts until the app is closed.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AgeBand } from '@/domain/types';
import { DEFAULT_PREFS, EXPLICIT, type Facet, type NafsEvent, type NafsPrefs, type Pin } from '@/domain/nafs/types';
import { tidy } from '@/domain/nafs/engine';
import { KEY, storage } from './storage';
import { useProfile } from './profile';

interface NafsState {
  events: NafsEvent[];
  prefs: NafsPrefs;
  /** Not yet on the server. */
  unsent: string[];
  /** Deleted here, not yet on the server. */
  removed: string[];
  prefsUnsent: boolean;
  record: (e: NafsEvent) => void;
  forgetEvent: (id: string) => void;
  forgetAll: () => void;
  setPref: (p: Partial<NafsPrefs>) => void;
  /** undefined = let the engine decide again. */
  pin: (f: Facet, p: Pin | undefined) => void;
  /** The server's answer replaces everything except what it has not seen yet. */
  adopt: (events: NafsEvent[] | null, prefs: NafsPrefs | null) => void;
  reset: () => void;
}

const band = (): AgeBand => useProfile.getState().profile?.ageBand ?? 'adult';
/** May the history be written down? */
export const remembers = () => band() !== 'child' && useProfile.getState().memory.suggestions === true;
const EMPTY = { events: [] as NafsEvent[], prefs: DEFAULT_PREFS, unsent: [] as string[], removed: [] as string[], prefsUnsent: false };

export const useNafs = create<NafsState>()(
  persist(
    (set, get) => ({
      ...EMPTY,
      record: (e) => {
        if (get().prefs.paused && !EXPLICIT.has(e.kind)) return;
        if (!EXPLICIT.has(e.kind) && !remembers()) return;
        const events = tidy([...get().events, e], band(), e.at);
        const ids = new Set(events.map((x) => x.id));
        set({ events, unsent: remembers() ? [...get().unsent, e.id].filter((id) => ids.has(id)) : [] });
      },
      forgetEvent: (id) => {
        const sent = !get().unsent.includes(id);
        set({ events: get().events.filter((e) => e.id !== id), unsent: get().unsent.filter((x) => x !== id), removed: sent && remembers() ? [...get().removed, id].slice(-200) : get().removed });
      },
      forgetAll: () => set({ events: [], unsent: [], removed: [] }),
      setPref: (p) => set({ prefs: { ...get().prefs, ...p }, prefsUnsent: true }),
      pin: (f, p) => {
        const { [f]: _old, ...pins } = get().prefs.pins;
        set({ prefs: { ...get().prefs, pins: p === undefined ? pins : { ...pins, [f]: p } }, prefsUnsent: true });
      },
      adopt: (events, prefs) => {
        const s = get();
        const waiting = new Set(s.unsent);
        const gone = new Set(s.removed);
        set({
          ...(events ? { events: tidy([...events.filter((e) => !gone.has(e.id)), ...s.events.filter((e) => waiting.has(e.id))], band(), Date.now()) } : {}),
          ...(prefs && !s.prefsUnsent ? { prefs: { ...DEFAULT_PREFS, ...prefs } } : {}),
        });
      },
      reset: () => set(EMPTY),
    }),
    {
      name: KEY('nafs'),
      storage,
      partialize: (s) => {
        const keep = remembers();
        const child = band() === 'child';
        return { prefs: child ? DEFAULT_PREFS : s.prefs, prefsUnsent: !child && s.prefsUnsent, events: keep ? s.events : [], unsent: keep ? s.unsent : [], removed: keep ? s.removed : [] } as unknown as NafsState;
      },
      merge: (saved, now) => {
        const s = { ...now, ...(saved as Partial<NafsState>) };
        // Expired events go as soon as the app opens, not only when a new one arrives.
        return { ...s, prefs: { ...DEFAULT_PREFS, ...s.prefs }, events: remembers() ? tidy(s.events ?? [], band(), Date.now()) : [] };
      },
    },
  ),
);

// Switching memory off, or becoming a child's account, clears the history at once.
// Switching it on keeps what the person already said in this session.
useProfile.subscribe((s, prev) => {
  const was = prev.profile?.ageBand !== 'child' && prev.memory.suggestions === true;
  const child = s.profile?.ageBand === 'child';
  const is = !child && s.memory.suggestions === true;
  if ((was && !is) || (child && prev.profile?.ageBand !== 'child')) useNafs.getState().forgetAll();
  else if (!was && is) useNafs.setState({ unsent: useNafs.getState().events.map((e) => e.id) });
});
