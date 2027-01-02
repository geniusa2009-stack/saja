/** Under a suggestion: why it is here, and three ways to answer. Ignoring it says nothing. */
import { useId, useState } from 'react';
import { useI18n } from '@/i18n';
import { toast } from '@/design-system';
import type { Ranked } from '@/domain/nafs/engine';
import type { Candidate } from '@/domain/nafs/types';
import { facetName, sureness } from './words';
import { tell } from './suggest';
import './nafs.css';

function useReason() {
  const { l } = useI18n();
  return (r: Ranked): string => {
    const name = r.reason.facet ? l(facetName(r.reason.facet)) : '';
    switch (r.reason.kind) {
      case 'pinned': return l({ ar: `لأنك طلبت المزيد من: ${name}`, en: `You asked for more: ${name}` });
      case 'learned': return l({ ar: `اختياراتك تشير إلى: ${name}`, en: `Your choices point to: ${name}` });
      case 'level': return l({ ar: 'يناسب تقييمك لصعوبة ما جرّبته', en: 'Fits how you rated the difficulty of others' });
      case 'short': return l({ ar: 'يناسب الوقت الذي حددته', en: 'Fits the time you said you have' });
      case 'declared': return l({ ar: 'من اهتماماتك ومسارك', en: 'From your interests and chosen path' });
      default: return l({ ar: 'شيء مختلف لتجرّبه إن أحببت', en: 'Something different, if you like' });
    }
  };
}

export function SuggestionNote({ title, candidate, rank, learned }: { title: string; candidate: Candidate; rank: Ranked; learned: boolean }) {
  const { l } = useI18n();
  const reason = useReason();
  const [open, setOpen] = useState(false);
  const id = useId();
  const answer = (kind: 'more' | 'less' | 'not-now') => {
    tell(kind, candidate, rank, [], learned);
    toast(kind === 'not-now' ? l({ ar: 'تمام، لن نقترحه الآن.', en: 'Okay, not now.' }) : l({ ar: 'شكرًا، عدّلنا الاقتراحات.', en: 'Thanks, suggestions updated.' }));
  };
  return (
    <div className="nafs-note">
      <button type="button" className="nafs-note__why" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        {l({ ar: 'لماذا هذا؟', en: 'Why this?' })}
        <span className="sr-only"> {title}</span>
      </button>
      {open && (
        <div id={id} className="nafs-note__body">
          <p>{reason(rank)}{learned && <> · {l(sureness(rank.suits))}</>}</p>
          <div className="nafs-note__answers" role="group" aria-label={l({ ar: `رأيك في: ${title}`, en: `Your answer about: ${title}` })}>
            <button type="button" onClick={() => answer('more')}>{l({ ar: 'المزيد مثله', en: 'More like this' })}</button>
            <button type="button" onClick={() => answer('less')}>{l({ ar: 'أقل من هذا', en: 'Less like this' })}</button>
            <button type="button" onClick={() => answer('not-now')}>{l({ ar: 'ليس الآن', en: 'Not now' })}</button>
          </div>
        </div>
      )}
    </div>
  );
}
