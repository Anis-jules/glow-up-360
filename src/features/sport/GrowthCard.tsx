import { CalendarPlus, Layers } from 'lucide-react';
import { Card, Chip, Field, SectionHeader, Select, Toggle } from '@/components/ui';
import { formatLong, formatShort, startOfWeek } from '@/lib/dates';
import { useData, useUpdate } from '@/lib/store';
import type { DateKey } from '@/lib/types';
import { availableIdeas, chooseNext, isAddWeek, nextAddDate, nextIdea, setGrowthEnabled } from './growth';
import { describeExercise } from './sportUtils';

/** Suivi de l'exercice ajouté une semaine sur deux. */
export function GrowthCard({ today }: { today: DateKey }) {
  const data = useData();
  const update = useUpdate();
  const g = data.sport.growth;
  const workout = data.sport.workouts.find((w) => w.id === g.workoutId);
  const next = nextIdea(data);
  const options = availableIdeas(data);
  const addWeek = isAddWeek(g, today);
  const thisWeek = g.added.filter((a) => startOfWeek(a.date) === startOfWeek(today)).slice(-1)[0];
  const nextDate = nextAddDate(g, today);

  return (
    <Card padding="md" className="animate-rise" style={{ animationDelay: '80ms' }}>
      <SectionHeader
        title="Un exercice de plus"
        subtitle={`Une semaine sur deux · ${g.added.length} ajouté${g.added.length > 1 ? 's' : ''} à « ${workout?.title ?? 'ta séance'} »`}
        icon={<Layers />}
      />
      <div className="rounded-2xl border border-line px-4">
        <Toggle
          className="py-3"
          label="Ajout automatique"
          description="Un nouvel exercice rejoint ta séance un lundi sur deux, et il y reste."
          checked={g.enabled}
          onChange={(v) => update((d) => setGrowthEnabled(d, v, today))}
        />
      </div>

      {g.enabled && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <Chip tone={addWeek ? 'tint' : 'neutral'}>{addWeek ? 'Semaine d’ajout' : 'Semaine sans ajout'}</Chip>
            {addWeek && thisWeek && <span className="text-ink-2">Nouveau cette semaine : {thisWeek.name}</span>}
          </div>
          {next ? (
            <div className="rounded-2xl bg-surface-2 p-3.5">
              <div className="flex items-center gap-2 text-[13px] text-ink-2">
                <CalendarPlus className="size-4 text-tint" /> Prochain ajout le {formatLong(nextDate)}
              </div>
              <div className="mt-1 font-semibold">{next.name}</div>
              <div className="text-[13px] text-ink-3">{describeExercise(next)}</div>
              <Field label="Changer le prochain exercice" className="mt-3">
                <Select value={next.name} onChange={(e) => update((d) => chooseNext(d, e.target.value))}>
                  {options.map((o) => (
                    <option key={o.name} value={o.name}>
                      {o.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : (
            <p className="text-sm text-ink-2">Tous les exercices de la banque d’idées sont déjà dans ta séance.</p>
          )}
        </div>
      )}

      {g.added.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-xs font-semibold tracking-wide text-ink-3 uppercase">Déjà ajoutés</div>
          <div className="flex flex-wrap gap-1.5">
            {g.added.map((a) => (
              <Chip key={a.exerciseId}>
                {a.name} · {formatShort(a.date)}
              </Chip>
            ))}
          </div>
        </div>
      )}
      <p className="mt-3 text-xs text-ink-3">Les exercices ajoutés se modifient ou se retirent dans l’onglet Séances.</p>
    </Card>
  );
}
