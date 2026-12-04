import { Lightbulb, Plus, Repeat } from 'lucide-react';
import { Button, Sheet } from '@/components/ui';
import { toast } from '@/lib/feedback';
import { getDayExercises } from '@/lib/progress';
import { useData, useUpdate } from '@/lib/store';
import type { DateKey, Exercise, Workout } from '@/lib/types';
import { uid } from '@/lib/utils';
import { IDEA_GROUPS } from './ideas';
import { describeExercise, ensureLog, newExercise } from './sportUtils';

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Ajouter un exercice à ma liste : un de mes exercices, une idée sans matériel, ou une création.
 * L'exercice rejoint la séance et y reste : les jours suivants, il est toujours dans la liste.
 */
export function AddExtraSheet({
  open,
  onClose,
  today,
  workout,
  onEdit,
}: {
  open: boolean;
  onClose: () => void;
  today: DateKey;
  workout: Workout;
  /** Ouvre l'éditeur sur l'exercice créé (ref = id de la séance). */
  onEdit: (ref: string, exerciseId: string) => void;
}) {
  const data = useData();
  const update = useUpdate();

  const todayNames = new Set(getDayExercises(data.sport, today).map((e) => norm(e.name)));
  const library: Exercise[] = [];
  const seen = new Set<string>();
  // Seulement les exercices de renforcement (pas l'échauffement, la marche ou la mobilité).
  for (const w of data.sport.workouts.filter((x) => x.type === 'force' || x.type === 'perso')) {
    for (const e of w.exercises) {
      const n = norm(e.name);
      if (seen.has(n) || todayNames.has(n) || e.kind === 'interval' || e.kind === 'free') continue;
      seen.add(n);
      library.push(e);
    }
  }
  const ideaGroups = IDEA_GROUPS.map((g) => ({
    ...g,
    ideas: g.ideas.filter((e) => !todayNames.has(norm(e.name)) && !seen.has(norm(e.name))),
  })).filter((g) => g.ideas.length > 0);

  const add = (source: Exercise) => {
    update((d) => {
      const w = d.sport.workouts.find((x) => x.id === workout.id);
      w?.exercises.push({ ...source, id: uid('e'), optional: false, progressive: false });
      if (d.sport.log[today]) ensureLog(d, today); // recalcule le nombre d'exercices du jour
    });
    toast(`« ${source.name} » ajouté à ta liste : il y restera les jours suivants`, { tone: 'success' });
    onClose();
  };

  const create = () => {
    const ex = { ...newExercise(), name: 'Mon exercice', progressive: false };
    update((d) => {
      d.sport.workouts.find((x) => x.id === workout.id)?.exercises.push(ex);
      if (d.sport.log[today]) ensureLog(d, today);
    });
    onClose();
    onEdit(workout.id, ex.id);
  };

  const Row = ({ ex }: { ex: Exercise }) => (
    <button
      type="button"
      onClick={() => add(ex)}
      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-ink/[0.04]"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-tint/12 text-tint">
        <Plus className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{ex.name}</span>
        <span className="block truncate text-[13px] text-ink-3">{describeExercise(ex)}</span>
      </span>
    </button>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Ajouter un exercice à ma liste"
      subtitle="Il reste dans ta liste : demain, tu le retrouveras avec les autres."
      icon={<Plus />}
    >
      <div className="space-y-5">
        <Button variant="tint" className="w-full" onClick={create}>
          <Plus /> Créer mon exercice
        </Button>

        {library.length > 0 && (
          <div>
            <h3 className="mb-1 flex items-center gap-1.5 px-1 text-[13px] font-semibold tracking-wide text-ink-3 uppercase">
              <Repeat className="size-3.5" /> Mes exercices
            </h3>
            <div className="-mx-1">
              {library.map((ex) => (
                <Row key={`lib-${ex.id}`} ex={ex} />
              ))}
            </div>
          </div>
        )}

        {ideaGroups.map((g) => (
          <div key={g.id}>
            <h3 className="mb-1 flex items-center gap-1.5 px-1 text-[13px] font-semibold tracking-wide text-ink-3 uppercase">
              <Lightbulb className="size-3.5" /> {g.emoji} {g.title}
            </h3>
            <div className="-mx-1">
              {g.ideas.map((ex) => (
                <Row key={ex.id} ex={ex} />
              ))}
            </div>
          </div>
        ))}

        <p className="text-xs leading-relaxed text-ink-3">
          Valeurs modifiables ensuite en touchant l’exercice. Ajoute à ton rythme : mieux vaut un exercice bien fait que trois bâclés.
        </p>
      </div>
    </Sheet>
  );
}
