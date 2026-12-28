import { CalendarRange, ListTodo, Plus, Target } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button, Card, Chip, EmptyState, ModuleScope, ProgressBar, SectionHeader, Segmented, Select, Stat, Tabs } from '@/components/ui';
import { capitalize, formatLong, formatMonth, useToday } from '@/lib/dates';
import { useItemParam, useTab } from '@/lib/nav';
import {
  formatTaskDate,
  HORIZONS,
  horizonProgress,
  isPlanEmpty,
  nextTaskOf,
  objectiveProgress,
  PLAN_COLOR,
  planProgress,
  sortTasks,
  taskStatus,
} from '@/lib/plan';
import { useData, useUpdate } from '@/lib/store';
import type { ID, PlanTask } from '@/lib/types';
import { cx, plural, uid } from '@/lib/utils';
import { dateTone, ImportPlanButton, PlanLinks, TaskRow, TaskSheet } from './parts';

const TABS = ['todo', 'objectifs', 'planning'] as const;
type Tab = (typeof TABS)[number];

const pct = (ratio: number) => `${Math.round(ratio * 100)} %`;

export default function PlanPage() {
  const data = useData();
  const update = useUpdate();
  const today = useToday();
  const plan = data.plan;
  const [tab, setTab] = useTab<Tab>(TABS, 'todo');
  const [openId, setOpenId] = useState<ID | null>(null);
  const empty = isPlanEmpty(plan);
  const all = planProgress(plan);
  const urgent = plan.tasks.filter((t) => {
    const s = taskStatus(t, today);
    return s === 'late' || s === 'soon';
  }).length;

  const addTask = () => {
    const id = uid('tache');
    update((d) => {
      d.plan.tasks.push({
        id,
        date: today,
        title: 'Nouvelle tâche',
        objectiveId: d.plan.objectives[0]?.id ?? '',
        how: '',
        done: false,
        own: true,
      });
    });
    setOpenId(id);
  };

  return (
    <ModuleScope color={PLAN_COLOR}>
      <PageHeader
        icon={<Target />}
        eyebrow={capitalize(formatLong(today))}
        title={plan.title || 'Plan'}
        subtitle={empty ? 'Objectifs et rétro-planning' : `${all.done} tâche${all.done > 1 ? 's' : ''} faite${all.done > 1 ? 's' : ''} sur ${all.total}`}
        actions={
          !empty && (
            <>
              <ImportPlanButton label="Mettre à jour" />
              <Button variant="tint" onClick={addTask}>
                <Plus /> Tâche
              </Button>
            </>
          )
        }
      />

      {empty ? (
        <EmptyState
          icon={<Target />}
          title="Importe ton plan"
          action={<ImportPlanButton variant="tint" label="Choisir le fichier du plan" />}
        >
          Tes objectifs et ton rétro-planning arrivent par un fichier .json. Ils restent sur cet appareil, comme le reste de tes données :
          rien n’est envoyé nulle part.
        </EmptyState>
      ) : (
        <>
          <Tabs
            tabs={[
              { id: 'todo', label: 'À faire', icon: <ListTodo />, count: urgent },
              { id: 'objectifs', label: 'Objectifs', icon: <Target /> },
              { id: 'planning', label: 'Rétro-planning', icon: <CalendarRange /> },
            ]}
            value={tab}
            onChange={setTab}
            className="mb-5"
          />
          {tab === 'todo' && <TodoTab onOpen={setOpenId} />}
          {tab === 'objectifs' && <ObjectivesTab />}
          {tab === 'planning' && <PlanningTab onOpen={setOpenId} />}
          <PlanLinks className="mt-6" />
        </>
      )}
      <TaskSheet taskId={openId} onClose={() => setOpenId(null)} />
    </ModuleScope>
  );
}

// ───────────────────────── À faire

function TodoTab({ onOpen }: { onOpen: (id: ID) => void }) {
  const data = useData();
  const today = useToday();
  const plan = data.plan;
  const open = sortTasks(plan, plan.tasks.filter((t) => !t.done));
  const late = open.filter((t) => taskStatus(t, today) === 'late');
  const soon = open.filter((t) => taskStatus(t, today) === 'soon');
  const later = open.filter((t) => taskStatus(t, today) === 'later').slice(0, 8);
  const court = horizonProgress(plan, 'court');

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Court terme" value={pct(court.ratio)} sub={`${court.done} sur ${court.total}`} />
        <Stat label="En retard" value={late.length} sub={late.length ? 'à rattraper' : 'rien en retard'} />
        <Stat label="À venir" value={soon.length} sub="sous 7 jours" />
      </div>

      {late.length > 0 && (
        <Card>
          <SectionHeader title="En retard" subtitle={plural(late.length, 'tâche', 'tâches')} />
          <ul className="-mx-2">
            {late.map((t) => (
              <TaskRow key={t.id} task={t} onOpen={onOpen} />
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <SectionHeader title="Aujourd’hui et les 7 prochains jours" subtitle={soon.length ? plural(soon.length, 'tâche', 'tâches') : undefined} />
        {soon.length ? (
          <ul className="-mx-2">
            {soon.map((t) => (
              <TaskRow key={t.id} task={t} onOpen={onOpen} />
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-surface-2 p-4 text-sm text-ink-2">Rien à rendre dans les 7 prochains jours.</p>
        )}
      </Card>

      {later.length > 0 && (
        <Card>
          <SectionHeader title="Ensuite" subtitle="Les prochaines tâches" />
          <ul className="-mx-2">
            {later.map((t) => (
              <TaskRow key={t.id} task={t} onOpen={onOpen} />
            ))}
          </ul>
        </Card>
      )}

      {open.length === 0 && (
        <EmptyState icon={<Target />} title="Tout est fait">
          Toutes les tâches du plan sont cochées.
        </EmptyState>
      )}
    </div>
  );
}

// ───────────────────────── Objectifs

function ObjectivesTab() {
  const data = useData();
  const today = useToday();
  const navigate = useNavigate();
  const plan = data.plan;

  return (
    <div className="space-y-5">
      {HORIZONS.map((h) => {
        const objectives = plan.objectives.filter((o) => o.horizon === h);
        if (!objectives.length) return null;
        const p = horizonProgress(plan, h);
        return (
          <Card key={h}>
            <SectionHeader
              title={plan.horizons[h]}
              subtitle={`${p.done} faite${p.done > 1 ? 's' : ''} sur ${p.total}`}
              extra={<span className="font-display text-lg font-semibold tabular">{pct(p.ratio)}</span>}
            />
            <ProgressBar value={p.ratio} height={10} className="mb-4" />
            <ul className="space-y-2.5">
              {objectives.map((o) => {
                const op = objectiveProgress(plan, o.id);
                const next = nextTaskOf(plan, o.id);
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/plan?tab=planning&item=${encodeURIComponent(o.id)}`)}
                      className="w-full rounded-2xl border border-line p-3.5 text-left transition-colors hover:bg-ink/[0.03]"
                    >
                      <div className="flex items-center gap-2">
                        <Chip tone="tint">{o.code}</Chip>
                        <span className="ml-auto text-sm font-semibold tabular">{pct(op.ratio)}</span>
                      </div>
                      <p className="mt-2 text-[14px] leading-snug">{o.title}</p>
                      <ProgressBar value={op.ratio} className="mt-2.5" />
                      <p className="mt-2 text-xs text-ink-3">
                        <span className="tabular">
                          {op.done} sur {op.total}
                        </span>
                        {next ? (
                          <>
                            {' · Prochaine : '}
                            <span className="text-ink-2">{next.title}</span>
                            {', '}
                            <span className={cx('tabular', dateTone(taskStatus(next, today)))}>{formatTaskDate(next.date, today)}</span>
                          </>
                        ) : (
                          op.total > 0 && ' · tout est fait'
                        )}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}

// ───────────────────────── Rétro-planning

function PlanningTab({ onOpen }: { onOpen: (id: ID) => void }) {
  const data = useData();
  const today = useToday();
  const plan = data.plan;
  const [objectiveId, setObjectiveId] = useItemParam();
  const [show, setShow] = useState<'todo' | 'all'>('all');

  const groups = useMemo(() => {
    const list = sortTasks(plan).filter((t) => (show === 'all' || !t.done) && (!objectiveId || t.objectiveId === objectiveId));
    const out: { month: string; tasks: PlanTask[] }[] = [];
    for (const t of list) {
      const month = t.date.slice(0, 7);
      const last = out[out.length - 1];
      if (last && last.month === month) last.tasks.push(t);
      else out.push({ month, tasks: [t] });
    }
    return out;
  }, [plan, show, objectiveId]);

  const count = groups.reduce((n, g) => n + g.tasks.length, 0);
  const thisMonth = today.slice(0, 7);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          options={[
            { value: 'all', label: 'Tout' },
            { value: 'todo', label: 'À faire' },
          ]}
          value={show}
          onChange={setShow}
        />
        <Select value={objectiveId ?? ''} onChange={(e) => setObjectiveId(e.target.value || null)} className="h-9 w-auto min-w-0 flex-1 sm:max-w-xs">
          <option value="">Tous les objectifs</option>
          {plan.objectives.map((o) => (
            <option key={o.id} value={o.id}>
              {o.code}
            </option>
          ))}
        </Select>
        <span className="text-[13px] text-ink-3 tabular">{plural(count, 'tâche', 'tâches')}</span>
      </div>

      {groups.length === 0 ? (
        <EmptyState icon={<CalendarRange />} title="Aucune tâche">
          Aucune tâche ne correspond à ce filtre.
        </EmptyState>
      ) : (
        groups.map((g) => {
          const done = g.tasks.filter((t) => t.done).length;
          return (
            <Card key={g.month}>
              <SectionHeader
                title={capitalize(formatMonth(`${g.month}-01`))}
                subtitle={`${done} faite${done > 1 ? 's' : ''} sur ${g.tasks.length}${g.month === thisMonth ? ' · ce mois-ci' : ''}`}
              />
              <ul className="-mx-2">
                {g.tasks.map((t) => (
                  <TaskRow key={t.id} task={t} onOpen={onOpen} showObjective={!objectiveId} />
                ))}
              </ul>
            </Card>
          );
        })
      )}
      {objectiveId && (
        <Button variant="ghost" onClick={() => setObjectiveId(null)}>
          Voir tous les objectifs
        </Button>
      )}
      <p className="text-xs text-ink-3">Échéance en rouge : en retard. En ambre : dans les 7 prochains jours.</p>
    </div>
  );
}
