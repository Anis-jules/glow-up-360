import { ArrowRight, Target } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, ProgressBar } from '@/components/ui';
import { TaskRow, TaskSheet } from '@/features/plan/parts';
import { useToday } from '@/lib/dates';
import { horizonProgress, isPlanEmpty, PLAN_COLOR, sortTasks, taskStatus } from '@/lib/plan';
import { useData } from '@/lib/store';
import type { ID } from '@/lib/types';
import { DashCard } from './DashCard';

/** Accueil : avancement du court terme et les 3 prochaines tâches du plan, à cocher. */
export function PlanCard({ delay }: { delay: number }) {
  const data = useData();
  const today = useToday();
  const navigate = useNavigate();
  const [openId, setOpenId] = useState<ID | null>(null);
  const plan = data.plan;

  if (isPlanEmpty(plan)) {
    return (
      <DashCard color={PLAN_COLOR} title="Plan" icon={<Target />} to="/plan" meta="Objectifs et rétro-planning" delay={delay}>
        <p className="text-sm text-ink-2">Importe le fichier de ton plan pour suivre tes objectifs et cocher tes tâches ici.</p>
        <Button size="sm" variant="tint" className="mt-3" onClick={() => navigate('/plan')}>
          Importer mon plan
        </Button>
      </DashCard>
    );
  }

  const court = horizonProgress(plan, 'court');
  const open = sortTasks(plan, plan.tasks.filter((t) => !t.done));
  const late = open.filter((t) => taskStatus(t, today) === 'late').length;
  const next = open.slice(0, 3);

  return (
    <DashCard
      color={PLAN_COLOR}
      title="Plan"
      icon={<Target />}
      to="/plan"
      meta={`Court terme : ${Math.round(court.ratio * 100)} %${late ? ` · ${late} en retard` : ''}`}
      delay={delay}
    >
      <ProgressBar value={court.ratio} height={8} className="mb-3" />
      {next.length ? (
        <ul className="-mx-2">
          {next.map((t) => (
            <TaskRow key={t.id} task={t} onOpen={setOpenId} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-2">Toutes les tâches sont cochées.</p>
      )}
      <Button size="sm" variant="ghost" className="mt-1 text-tint hover:text-tint" onClick={() => navigate('/plan')}>
        Tout le plan <ArrowRight />
      </Button>
      <TaskSheet taskId={openId} onClose={() => setOpenId(null)} />
    </DashCard>
  );
}
