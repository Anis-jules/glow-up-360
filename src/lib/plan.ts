// Rubrique Plan : objectifs (court, moyen, long terme) et rétro-planning à cocher.
// Le contenu du plan est privé : il n'est jamais dans le code et arrive par un fichier .json importé.

import { addDays, daysBetween, fromKey } from './dates';
import type { AppData, DateKey, ID, PlanHorizon, PlanObjective, PlanState, PlanTask } from './types';

/** Couleur de la rubrique Plan. */
export const PLAN_COLOR = '#14b8a6';

export const HORIZONS: PlanHorizon[] = ['court', 'moyen', 'long'];

/** Nombre de jours (aujourd'hui compris) considérés comme « bientôt ». */
export const SOON_DAYS = 7;

export function isPlanEmpty(plan: PlanState): boolean {
  return plan.tasks.length === 0 && plan.objectives.length === 0;
}

export interface Progress {
  done: number;
  total: number;
  /** 0 à 1. */
  ratio: number;
}

function progressOf(tasks: PlanTask[]): Progress {
  const total = tasks.length;
  const done = tasks.filter((t) => t.done).length;
  return { done, total, ratio: total ? done / total : 0 };
}

export function objectiveProgress(plan: PlanState, objectiveId: ID): Progress {
  return progressOf(plan.tasks.filter((t) => t.objectiveId === objectiveId));
}

export function horizonProgress(plan: PlanState, horizon: PlanHorizon): Progress {
  const ids = new Set(plan.objectives.filter((o) => o.horizon === horizon).map((o) => o.id));
  return progressOf(plan.tasks.filter((t) => ids.has(t.objectiveId)));
}

export function planProgress(plan: PlanState): Progress {
  return progressOf(plan.tasks);
}

export function objectiveById(plan: PlanState, id: ID): PlanObjective | undefined {
  return plan.objectives.find((o) => o.id === id);
}

/** Tâches triées par échéance, puis dans l'ordre des objectifs. */
export function sortTasks(plan: PlanState, tasks: PlanTask[] = plan.tasks): PlanTask[] {
  const rank = new Map(plan.objectives.map((o, i) => [o.id, i]));
  return [...tasks].sort(
    (a, b) => a.date.localeCompare(b.date) || (rank.get(a.objectiveId) ?? 99) - (rank.get(b.objectiveId) ?? 99),
  );
}

export type TaskStatus = 'done' | 'late' | 'soon' | 'later';

export function taskStatus(task: PlanTask, today: DateKey): TaskStatus {
  if (task.done) return 'done';
  if (task.date < today) return 'late';
  if (task.date <= addDays(today, SOON_DAYS)) return 'soon';
  return 'later';
}

/** Prochaine tâche à faire d'un objectif (la plus ancienne non cochée). */
export function nextTaskOf(plan: PlanState, objectiveId: ID): PlanTask | undefined {
  return sortTasks(plan, plan.tasks.filter((t) => t.objectiveId === objectiveId && !t.done))[0];
}

/** Coche ou décoche une tâche (à utiliser dans un update). */
export function setTaskDone(d: AppData, id: ID, done: boolean, today: DateKey): void {
  const t = d.plan.tasks.find((x) => x.id === id);
  if (!t) return;
  t.done = done;
  if (done) t.doneAt = today;
  else delete t.doneAt;
}

const dayFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
const dayYearFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

/** « lun. 4 janv. », avec l'année quand elle n'est pas celle d'aujourd'hui. */
export function formatTaskDate(key: DateKey, today: DateKey): string {
  return (key.slice(0, 4) === today.slice(0, 4) ? dayFmt : dayYearFmt).format(fromKey(key));
}

/** « en retard de 3 j », « aujourd'hui », « demain », « dans 5 j » (vide au-delà d'un mois). */
export function relativeLabel(key: DateKey, today: DateKey): string {
  const diff = daysBetween(today, key);
  if (diff < 0) return `en retard de ${-diff} j`;
  if (diff === 0) return 'aujourd’hui';
  if (diff === 1) return 'demain';
  if (diff <= 31) return `dans ${diff} j`;
  return '';
}

/** Découpe un texte en morceaux et liens [texte](https://…). Seuls les liens http(s) sont reconnus. */
export function splitLinks(text: string): ({ text: string } | { label: string; url: string })[] {
  const out: ({ text: string } | { label: string; url: string })[] = [];
  const re = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) out.push({ text: text.slice(last, at) });
    out.push({ label: m[1], url: m[2] });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

// ───────────────────────── Import du fichier du plan

/** Format du fichier .json du plan. */
export interface PlanFile {
  format: 'glowup-plan';
  version: number;
  title: string;
  horizons: Record<PlanHorizon, string>;
  objectives: PlanObjective[];
  tasks: { id: ID; date: DateKey; title: string; objective: ID; how?: string }[];
  links: { label: string; url: string }[];
}

const isText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const isDateKey = (v: unknown): v is DateKey => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Vérifie le fichier ; renvoie le plan lu ou la première erreur trouvée, en français. */
export function readPlanFile(input: unknown): { ok: true; file: PlanFile } | { ok: false; error: string } {
  if (!input || typeof input !== 'object') return { ok: false, error: 'Ce fichier ne contient pas de plan.' };
  const o = input as Record<string, unknown>;
  if (o.format !== 'glowup-plan') return { ok: false, error: 'Ce fichier n’est pas un plan Glow Up (format inconnu).' };
  if (!Array.isArray(o.objectives) || !Array.isArray(o.tasks)) return { ok: false, error: 'Le plan doit contenir des objectifs et des tâches.' };

  const objectives: PlanObjective[] = [];
  for (const [i, raw] of (o.objectives as unknown[]).entries()) {
    const x = (raw ?? {}) as Record<string, unknown>;
    if (!isText(x.id) || !isText(x.code) || !isText(x.title) || !HORIZONS.includes(x.horizon as PlanHorizon)) {
      return { ok: false, error: `Objectif n° ${i + 1} incomplet.` };
    }
    objectives.push({ id: x.id, code: x.code, title: x.title, horizon: x.horizon as PlanHorizon });
  }
  const objectiveIds = new Set(objectives.map((x) => x.id));
  if (objectiveIds.size !== objectives.length) return { ok: false, error: 'Deux objectifs ont le même identifiant.' };

  const tasks: PlanFile['tasks'] = [];
  const taskIds = new Set<string>();
  for (const [i, raw] of (o.tasks as unknown[]).entries()) {
    const x = (raw ?? {}) as Record<string, unknown>;
    if (!isText(x.id) || !isDateKey(x.date) || !isText(x.title) || !isText(x.objective)) {
      return { ok: false, error: `Tâche n° ${i + 1} incomplète.` };
    }
    if (!objectiveIds.has(x.objective)) return { ok: false, error: `Tâche n° ${i + 1} : objectif « ${x.objective} » inconnu.` };
    if (taskIds.has(x.id)) return { ok: false, error: `Deux tâches ont l’identifiant « ${x.id} ».` };
    taskIds.add(x.id);
    tasks.push({ id: x.id, date: x.date, title: x.title, objective: x.objective, how: typeof x.how === 'string' ? x.how : '' });
  }

  const h = (o.horizons ?? {}) as Record<string, unknown>;
  const horizons = {
    court: isText(h.court) ? h.court : 'Court terme',
    moyen: isText(h.moyen) ? h.moyen : 'Moyen terme',
    long: isText(h.long) ? h.long : 'Long terme',
  };
  const links = Array.isArray(o.links)
    ? (o.links as unknown[])
        .map((l) => (l ?? {}) as Record<string, unknown>)
        .filter((l) => isText(l.label) && typeof l.url === 'string' && /^https:\/\//.test(l.url))
        .map((l) => ({ label: l.label as string, url: l.url as string }))
    : [];

  return {
    ok: true,
    file: {
      format: 'glowup-plan',
      version: typeof o.version === 'number' ? o.version : 1,
      title: isText(o.title) ? o.title : 'Plan',
      horizons,
      objectives,
      tasks,
      links,
    },
  };
}

export interface ImportReport {
  added: number;
  updated: number;
  removed: number;
  /** Tâches ajoutées dans l'application, gardées. */
  ownKept: number;
  /** Tâches modifiées dans l'application, dont la version de l'application est gardée. */
  editedKept: number;
  /** Tâches cochées après l'import. */
  done: number;
}

/**
 * Fusionne le fichier avec le plan déjà présent : les coches sont gardées (même identifiant),
 * ainsi que les tâches ajoutées ou modifiées dans l'application. Les autres tâches suivent le fichier.
 */
export function mergePlan(current: PlanState, file: PlanFile): { plan: PlanState; report: ImportReport } {
  const previous = new Map(current.tasks.map((t) => [t.id, t]));
  const fileIds = new Set(file.tasks.map((t) => t.id));
  let added = 0;
  let updated = 0;
  let editedKept = 0;

  const fromFile: PlanTask[] = file.tasks.map((f) => {
    const old = previous.get(f.id);
    if (!old) {
      added += 1;
      return { id: f.id, date: f.date, title: f.title, objectiveId: f.objective, how: f.how ?? '', done: false };
    }
    if (old.edited) {
      editedKept += 1;
      return { ...old };
    }
    updated += 1;
    const t: PlanTask = { id: f.id, date: f.date, title: f.title, objectiveId: f.objective, how: f.how ?? '', done: old.done };
    if (old.doneAt) t.doneAt = old.doneAt;
    return t;
  });
  const own = current.tasks.filter((t) => t.own && !fileIds.has(t.id)).map((t) => ({ ...t }));
  const removed = current.tasks.filter((t) => !t.own && !fileIds.has(t.id)).length;
  const tasks = [...fromFile, ...own];

  return {
    plan: {
      title: file.title,
      horizons: file.horizons,
      objectives: file.objectives,
      tasks,
      links: file.links,
      importedAt: new Date().toISOString(),
    },
    report: { added, updated, removed, ownKept: own.length, editedKept, done: tasks.filter((t) => t.done).length },
  };
}
