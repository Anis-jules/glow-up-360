import { ExternalLink, Trash2, Upload } from 'lucide-react';
import { useRef } from 'react';
import { Button, Checkbox, Chip, Field, Select, Sheet, TextArea, TextInput, type ButtonVariant } from '@/components/ui';
import { createBackup } from '@/features/settings/backups';
import { useToday } from '@/lib/dates';
import { confirm, removeWithUndo, toast } from '@/lib/feedback';
import {
  formatTaskDate,
  isPlanEmpty,
  mergePlan,
  objectiveById,
  readPlanFile,
  relativeLabel,
  setTaskDone,
  splitLinks,
  taskStatus,
} from '@/lib/plan';
import { useApp, useData, useUpdate } from '@/lib/store';
import type { ID, PlanTask } from '@/lib/types';
import { cx, plural } from '@/lib/utils';

/** Couleur de la date selon l'urgence : rouge en retard, ambre dans les 7 jours. */
export function dateTone(status: ReturnType<typeof taskStatus>): string {
  if (status === 'late') return 'font-semibold text-danger';
  if (status === 'soon') return 'font-semibold text-[#b86e00] dark:text-[#f5b83d]';
  return 'text-ink-3';
}

/** Une tâche du rétro-planning : case à cocher, titre, échéance et objectif. */
export function TaskRow({
  task,
  onOpen,
  showObjective = true,
}: {
  task: PlanTask;
  onOpen: (id: ID) => void;
  showObjective?: boolean;
}) {
  const data = useData();
  const update = useUpdate();
  const today = useToday();
  const objective = objectiveById(data.plan, task.objectiveId);
  const status = taskStatus(task, today);
  const rel = task.done ? '' : relativeLabel(task.date, today);
  return (
    <li className="flex min-h-14 items-start gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-ink/[0.03]">
      <Checkbox
        checked={task.done}
        onChange={(v) => update((d) => setTaskDone(d, task.id, v, today))}
        label={task.title}
        className="mt-0.5"
      />
      <button type="button" onClick={() => onOpen(task.id)} className="min-w-0 flex-1 text-left">
        <span className={cx('block text-[15px] leading-snug font-medium', task.done && 'text-ink-3 line-through decoration-ink-3/50')}>
          {task.title}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className={cx('tabular', task.done ? 'text-ink-3' : dateTone(status))}>
            {formatTaskDate(task.date, today)}
            {rel && ` · ${rel}`}
          </span>
          {showObjective && objective && (
            <Chip tone="tint" className="h-5 px-2 text-[11px]">
              {objective.code}
            </Chip>
          )}
        </span>
      </button>
    </li>
  );
}

/** Texte « Comment faire », avec ses liens cliquables. */
export function HowText({ text, className }: { text: string; className?: string }) {
  if (!text.trim()) return null;
  return (
    <p className={cx('text-sm leading-relaxed whitespace-pre-line text-ink-2', className)}>
      {splitLinks(text).map((part, i) =>
        'url' in part ? (
          <a key={i} href={part.url} target="_blank" rel="noopener noreferrer" className="font-medium text-tint underline underline-offset-2">
            {part.label}
          </a>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </p>
  );
}

/** Bouton qui importe le fichier .json du plan (première fois ou mise à jour). */
export function ImportPlanButton({ variant = 'secondary', label }: { variant?: ButtonVariant; label?: string }) {
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = async (file: File) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      toast('Fichier illisible : choisis le fichier .json de ton plan.', { tone: 'error' });
      return;
    }
    const read = readPlanFile(parsed);
    if (!read.ok) {
      toast(read.error, { tone: 'error', duration: 6000 });
      return;
    }
    const current = useApp.getState().data.plan;
    const first = isPlanEmpty(current);
    if (!first) {
      const ok = await confirm({
        title: 'Mettre à jour le plan ?',
        message: 'Tes coches sont gardées, ainsi que les tâches que tu as ajoutées ou modifiées ici. Le reste suit le nouveau fichier.',
        confirmLabel: 'Mettre à jour',
      });
      if (!ok) return;
    }
    createBackup(first ? 'Avant import du plan' : 'Avant mise à jour du plan', false);
    const { plan, report } = mergePlan(current, read.file);
    useApp.getState().update((d) => {
      d.plan = plan;
    });
    toast(
      first
        ? `Plan importé : ${plural(plan.objectives.length, 'objectif', 'objectifs')}, ${plural(plan.tasks.length, 'tâche', 'tâches')}.`
        : `Plan mis à jour : ${report.added} ajoutée${report.added > 1 ? 's' : ''}, ${report.removed} retirée${report.removed > 1 ? 's' : ''}, ${report.done} coche${report.done > 1 ? 's' : ''} gardée${report.done > 1 ? 's' : ''}.`,
      { tone: 'success', duration: 6000 },
    );
  };

  return (
    <>
      <Button variant={variant} onClick={() => fileRef.current?.click()}>
        <Upload /> {label ?? 'Importer le plan'}
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onFile(f);
          e.target.value = '';
        }}
      />
    </>
  );
}

/** Fenêtre d'une tâche : cocher, lire « Comment faire », modifier. Les changements sont enregistrés à la frappe. */
export function TaskSheet({ taskId, onClose }: { taskId: ID | null; onClose: () => void }) {
  const data = useData();
  const update = useUpdate();
  const today = useToday();
  const task = taskId ? data.plan.tasks.find((t) => t.id === taskId) : undefined;

  const edit = (fn: (t: PlanTask) => void) =>
    update((d) => {
      const t = d.plan.tasks.find((x) => x.id === taskId);
      if (!t) return;
      fn(t);
      if (!t.own) t.edited = true;
    });

  const remove = () => {
    if (!task) return;
    const id = task.id;
    onClose();
    removeWithUndo('Tâche supprimée', (d) => {
      d.plan.tasks = d.plan.tasks.filter((t) => t.id !== id);
    });
  };

  const objective = task ? objectiveById(data.plan, task.objectiveId) : undefined;

  return (
    <Sheet
      open={!!task}
      onClose={onClose}
      title={task?.title || 'Tâche'}
      subtitle={task ? `${formatTaskDate(task.date, today)}${objective ? ` · ${objective.code}` : ''}` : undefined}
      footer={
        <>
          <Button variant="danger" onClick={remove} className="mr-auto">
            <Trash2 /> Supprimer
          </Button>
          <Button variant="tint" onClick={onClose}>
            Terminé
          </Button>
        </>
      }
    >
      {task && (
        <div className="space-y-4">
          <div className={cx('flex items-center gap-3 rounded-2xl p-3 transition-colors', task.done ? 'bg-tint/10' : 'bg-surface-2')}>
            <Checkbox checked={task.done} onChange={(v) => update((d) => setTaskDone(d, task.id, v, today))} label="Tâche faite" size="lg" />
            <button
              type="button"
              onClick={() => update((d) => setTaskDone(d, task.id, !task.done, today))}
              className="min-w-0 flex-1 text-left text-[15px] font-semibold"
            >
              {task.done ? 'Faite' : 'À faire'}
            </button>
          </div>

          {task.how.trim() && (
            <div className="rounded-2xl border border-line p-3.5">
              <div className="mb-1 text-[13px] font-medium text-ink-3">Comment faire</div>
              <HowText text={task.how} />
            </div>
          )}

          <Field label="Tâche">
            <TextInput value={task.title} onChange={(e) => edit((t) => void (t.title = e.target.value))} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Échéance">
              <TextInput
                type="date"
                value={task.date}
                onChange={(e) => {
                  const v = e.target.value;
                  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) edit((t) => void (t.date = v));
                }}
              />
            </Field>
            <Field label="Objectif">
              <Select value={task.objectiveId} onChange={(e) => edit((t) => void (t.objectiveId = e.target.value))}>
                {data.plan.objectives.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.code}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Comment faire" hint="Un lien s’écrit [texte](https://…).">
            <TextArea value={task.how} onChange={(e) => edit((t) => void (t.how = e.target.value))} minRows={3} />
          </Field>
          {!task.own && task.edited && (
            <p className="text-xs text-ink-3">Modifiée ici : un nouvel import du plan gardera ta version.</p>
          )}
        </div>
      )}
    </Sheet>
  );
}

/** Liens du plan (document…), ouverts dans un nouvel onglet. */
export function PlanLinks({ className }: { className?: string }) {
  const { links } = useData().plan;
  if (!links.length) return null;
  return (
    <div className={cx('flex flex-wrap gap-2', className)}>
      {links.map((l) => (
        <a
          key={l.url}
          href={l.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface-2 px-3 text-[13px] font-medium text-ink hover:bg-ink/[0.07] [&_svg]:size-[1.1em]"
        >
          <ExternalLink /> {l.label}
        </a>
      ))}
    </div>
  );
}
