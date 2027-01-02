import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { TopicId } from '@/domain/types';
import { LOCATIONS } from '@/content/world';
import { MISSIONS } from '@/content/missions';
import { learningLinks, type ResourceKind } from '@/content/learningGraph';
import type { Candidate, FormatId } from '@/domain/nafs/types';
import { tell, useOrder } from '@/features/nafs/suggest';
import { pathFor, PATHS } from '@/domain/journeyEngine';
import { unlockedLocations } from '@/domain/world';
import { useI18n } from '@/i18n';
import { useProfile } from '@/store/profile';
import { useProgress } from '@/store/progress';
import { useLearningTrail } from '@/store/learningTrail';
import './nextSteps.css';

const FORMAT: Record<ResourceKind, FormatId> = { knowledge: 'study', quran: 'study', hadith: 'hadith', story: 'story', mission: 'mission' };
const NONE: Candidate[] = [];
/** NAFS may choose among this many of the links the learning graph already put first. */
const POOL = 6;

/** Same live recommendations across the world, stories, Quran and hadith screens. */
export function NextSteps({ focus, excludeHref, compact = false }: { focus?: TopicId; excludeHref?: string; compact?: boolean }) {
  const { l } = useI18n();
  const profile = useProfile((s) => s.profile);
  const results = useProgress((s) => s.results);
  const recentTopic = useLearningTrail((s) => s.lastTopic);
  const completed = useMemo(() => Object.keys(results), [results]);
  const unlocked = useMemo(() => unlockedLocations(LOCATIONS, { completed }, MISSIONS), [completed]);
  const topic = focus ?? recentTopic ?? undefined;
  const links = useMemo(() => (profile ? learningLinks(profile, { focus: topic, completed, unlocked, excludeHref, limit: POOL }) : []), [profile, topic, completed, unlocked, excludeHref]);
  const candidates = useMemo(() => links.map((r, i): Candidate => {
    const m = MISSIONS.find((x) => x.id === r.missionId);
    return { id: m ? `mission:${m.id}` : `linked:${r.id}`, topics: r.topics, format: FORMAT[r.kind], modality: m?.modality, difficulty: m?.difficulty ?? 2, minutes: m?.minutes, prior: -i };
  }), [links]);
  const ordered = useOrder(profile ? candidates : NONE);
  if (!profile) return null;
  const track = PATHS[pathFor(profile.purpose)];
  const shown = ordered.ranked.slice(0, compact ? 2 : 3).map((rank) => { const i = candidates.findIndex((c) => c.id === rank.id); return { rank, c: candidates[i], r: links[i] }; });
  const resources = shown.map((x) => x.r);
  if (!resources.length) return null;
  return (
    <section className={`saja-nextsteps ${compact ? 'saja-nextsteps--compact' : ''}`} aria-label={l({ ar: 'اقتراحات مرتبطة برحلتك', en: 'Recommendations for your journey' })}>
      <div className="saja-nextsteps__head">
        <div>
          <span className="saja-nextsteps__eyebrow">{l(track.title)} · SAJA</span>
          <h2>{l({ ar: 'اكتشف الخطوة اللي بعدها', en: 'Keep the learning connected' })}</h2>
          <p>{l({ ar: 'اقتراحات حسب اختيارك وما تعلّمته، وليست تقييمًا لمعتقداتك.', en: 'Suggestions based on your choices and learning, not a judgment of beliefs.' })}</p>
        </div>
        <Link className="saja-nextsteps__edit" to="/profile">{l({ ar: 'غيّر رحلتك', en: 'Change your path' })}</Link>
      </div>
      <div className="saja-nextsteps__list">
        {shown.map(({ r, c, rank }) => (
          <Link key={r.id} to={r.href} className="saja-nextsteps__card" onClick={() => tell('accepted', c, rank, shown.filter((x) => x.r.id !== r.id).map((x) => ({ c: x.c, z: x.rank.z })), ordered.engine === 'learned')}>
            <small>{l({ ar: { knowledge: 'اكتشف', story: 'حكاية', mission: 'مهمة', quran: 'قرآن', hadith: 'مصادر' }[r.kind], en: { knowledge: 'Explore', story: 'Story', mission: 'Mission', quran: 'Quran', hadith: 'Sources' }[r.kind] })}</small>
            <strong>{l(r.title)}</strong>
            <span>{l(r.description)}</span>
            <span className="saja-nextsteps__go" aria-hidden="true">↗</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
