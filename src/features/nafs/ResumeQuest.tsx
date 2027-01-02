/** An unfinished quest, offered once and never pressed. */
import { Link } from 'react-router-dom';
import { useI18n } from '@/i18n';
import { useQuests } from '@/store/quests';
import { QUEST_BY_ID } from '@/features/quests/definitions';
import './nafs.css';

export function ResumeQuest() {
  const { l, intl } = useI18n();
  const active = useQuests((s) => Object.values(s.quests).find((q) => q.status === 'active'));
  const quest = active && QUEST_BY_ID[active.questId];
  if (!active || !quest) return null;
  const num = (n: number) => new Intl.NumberFormat(intl).format(n);
  return (
    <section className="nafs-resume" aria-labelledby="nafs-resume-title">
      <div>
        <h2 id="nafs-resume-title">{l({ ar: 'مهمة تركتها مفتوحة', en: 'A quest you left open' })}</h2>
        <p>{l(quest.title)} · {l({ ar: `وجدت ${num(active.foundClues.length)} من ${num(quest.clues.length)} علامات`, en: `${active.foundClues.length} of ${quest.clues.length} clues found` })}</p>
      </div>
      <Link to="/" className="exph-secondary">{l({ ar: 'تابعها', en: 'Continue it' })}</Link>
    </section>
  );
}
