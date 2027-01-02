import { useEffect, useRef } from 'react';
import type { Candidate } from '@/domain/nafs/types';
import { useNafs } from '@/store/nafs';
import { useOrder } from '@/features/nafs/suggest';
import { useI18n } from '@/i18n';
import { VILLAGE_DISCOVERIES, type DiscoveryId } from './game/villageDistricts';

/** What each place is about, in NAFS's words. Order = nearest first along the path. */
const PLACES: readonly Candidate[] = [
  { id: 'place:pottery', topics: ['character'], format: 'world', modality: 'hands-on', difficulty: 1, prior: 0 },
  { id: 'place:fairMarket', topics: ['character'], format: 'world', modality: 'story', difficulty: 2, prior: -1 },
  { id: 'place:kindnessGarden', topics: ['character'], format: 'world', modality: 'guided', difficulty: 1, prior: -2 },
  { id: 'place:readingHouse', topics: ['history', 'terminology'], format: 'world', modality: 'visual', difficulty: 2, prior: -3 },
];

interface Props {
  discovered: readonly DiscoveryId[];
  onClose: () => void;
}

/**
 * A lightweight, accessible world journal; no new model, network or world assets.
 * It reads the village's existing discovery IDs without changing progress rules.
 */
export function VillageExplorationGuide({ discovered, onClose }: Props) {
  const { l } = useI18n();
  const closeButton = useRef<HTMLButtonElement>(null);

  const ordered = useOrder(PLACES);
  const decided = useNafs((s) => Object.keys(s.prefs.pins).length > 0);
  const rankOf = (id: DiscoveryId) => ordered.ranked.findIndex((r) => r.id === `place:${id}`);
  const places = [...VILLAGE_DISCOVERIES].sort((a, b) => rankOf(a.id) - rankOf(b.id));
  // Say that a place was chosen for someone only when it was.
  const first = decided || ordered.engine === 'learned' ? places.find((p) => !discovered.includes(p.id))?.id : undefined;

  useEffect(() => { closeButton.current?.focus({ preventScroll: true }); }, []);

  return <section
    className="play-world__guide"
    role="dialog"
    aria-modal="false"
    aria-label={l({ en: 'Village exploration guide', ar: 'دليل استكشاف القرية' })}
    onKeyDown={(event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    }}
  >
    <header className="play-world__guide-header">
      <div>
        <p className="play-world__guide-eyebrow">{l({ en: 'THE LIVING VILLAGE', ar: 'القرية الحية' })}</p>
        <h2>{l({ en: 'Places to discover', ar: 'أماكن تستحق الاكتشاف' })}</h2>
      </div>
      <button ref={closeButton} type="button" onClick={onClose}
        aria-label={l({ en: 'Close exploration guide', ar: 'إغلاق دليل الاستكشاف' })}>×</button>
    </header>
    <p className="play-world__guide-summary" role="status">
      {l({
        en: `${discovered.length} of ${VILLAGE_DISCOVERIES.length} places discovered. Follow the main stone path and look for the Discover prompt nearby.`,
        ar: `اكتشفت ${discovered.length} من ${VILLAGE_DISCOVERIES.length} أماكن. اتبع الطريق الحجري الرئيسي وابحث عن زر «اكتشف» عندما تقترب.`,
      })}
    </p>
    <ul className="play-world__guide-list">
      {places.map((point) => {
        const visited = discovered.includes(point.id);
        return <li key={point.id} data-discovered={visited}>
          <span aria-hidden="true" className="play-world__guide-status">{visited ? '✓' : '◇'}</span>
          <div>
            <strong>{l(point.title)}</strong>
            <span>{l({ en: visited ? 'Discovered' : 'Not discovered yet', ar: visited ? 'تم اكتشافه' : 'لم تكتشفه بعد' })}{point.id === first && l({ en: ' · Might suit you first', ar: ' · قد يناسبك أولًا' })}</span>
          </div>
        </li>;
      })}
    </ul>
  </section>;
}
