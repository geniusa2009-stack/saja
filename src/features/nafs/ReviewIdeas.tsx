/** Missions whose idea may have faded, from the person's own practice. An idea, never a debt. */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/i18n';
import { MISSIONS } from '@/content/missions';
import { toReview } from '@/domain/nafs/tracing';
import { route } from '@/domain/nafs/router';
import { useLearner } from '@/store/learner';
import { useNafs } from '@/store/nafs';
import { useProgress } from '@/store/progress';
import './nafs.css';

export function ReviewIdeas({ limit = 2 }: { limit?: number }) {
  const { l } = useI18n();
  const traces = useLearner((s) => s.model.traces);
  const results = useProgress((s) => s.results);
  const paused = useNafs((s) => s.prefs.paused);
  const ideas = useMemo(() => {
    if (!traces || route('choose-review', { active: !paused, practice: Object.keys(traces).length > 0 }).engine !== 'tracing') return [];
    return toReview(traces, Date.now()).flatMap(({ concept }) => {
      const m = MISSIONS.find((x) => x.concept === concept && results[x.id]);
      return m ? [m] : [];
    }).slice(0, limit);
  }, [traces, results, paused, limit]);
  if (!ideas.length) return null;
  return (
    <section className="nafs-resume" aria-labelledby="nafs-review-title">
      <div>
        <h2 id="nafs-review-title">{l({ ar: 'ربما تحب مراجعتها', en: 'You might like to revisit' })}</h2>
        <p>{l({ ar: 'أفكار جرّبتها وربما خفّت مع الوقت. لا شيء متأخر.', en: 'Ideas you practised that may have faded. Nothing is overdue.' })}</p>
      </div>
      <div className="nafs-note__answers">{ideas.map((m) => <Link key={m.id} to={`/mission/${m.id}`} className="exph-secondary">{l(m.title)}</Link>)}</div>
    </section>
  );
}
