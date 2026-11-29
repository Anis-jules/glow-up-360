// Un nouvel exercice une semaine sur deux, qui reste dans la séance : les exercices s'accumulent.
// Semaine 0 (lundi = startDate) : ajout ; semaine 1 : rien ; semaine 2 : ajout ; etc.

import { addDays, daysBetween, startOfWeek } from '@/lib/dates';
import type { AppData, DateKey, Exercise, SportGrowth } from '@/lib/types';
import { uid } from '@/lib/utils';
import { ALL_IDEAS } from './ideas';
import { ensureLog } from './sportUtils';

const norm = (s: string) => s.trim().toLowerCase();

/** Semaines écoulées depuis le lundi de départ (négatif avant le départ). */
export function weeksSince(g: SportGrowth, today: DateKey): number {
  return Math.floor(daysBetween(g.startDate, startOfWeek(today)) / 7);
}

/** Nombre total d'exercices qui doivent avoir été ajoutés à cette date. */
export function expectedAdded(g: SportGrowth, today: DateKey): number {
  const w = weeksSince(g, today);
  if (!g.enabled || w < 0) return g.added.length;
  return g.baseCount + Math.floor(w / 2) + 1;
}

export function isAddWeek(g: SportGrowth, today: DateKey): boolean {
  const w = weeksSince(g, today);
  return g.enabled && w >= 0 && w % 2 === 0;
}

/** Lundi du prochain ajout (après celui de la semaine en cours s'il est déjà fait). */
export function nextAddDate(g: SportGrowth, today: DateKey): DateKey {
  const w = weeksSince(g, today);
  if (w < 0) return g.startDate;
  if (w % 2 === 0 && g.added.length < expectedAdded(g, today)) return startOfWeek(today);
  return addDays(g.startDate, (w % 2 === 0 ? w + 2 : w + 1) * 7);
}

/** Exercices de la banque d'idées pas encore dans la séance. */
export function availableIdeas(d: AppData): Exercise[] {
  const workout = d.sport.workouts.find((w) => w.id === d.sport.growth.workoutId);
  const inWorkout = new Set((workout?.exercises ?? []).map((e) => norm(e.name)));
  return ALL_IDEAS.filter((i) => !inWorkout.has(norm(i.name)));
}

/** Prochain exercice prévu : le premier de la file encore absent de la séance. */
export function nextIdea(d: AppData): Exercise | null {
  const available = availableIdeas(d);
  for (const name of d.sport.growth.queue) {
    const idea = available.find((i) => norm(i.name) === norm(name));
    if (idea) return idea;
  }
  return available[0] ?? null;
}

/** Ajoute les exercices dus (à appeler dans un update). Renvoie les noms ajoutés. */
export function applyGrowth(d: AppData, today: DateKey): string[] {
  const g = d.sport.growth;
  const workout = d.sport.workouts.find((w) => w.id === g.workoutId);
  if (!workout) return [];
  const names: string[] = [];
  const target = expectedAdded(g, today);
  while (g.added.length < target) {
    const idea = nextIdea(d);
    if (!idea) break;
    const ex: Exercise = { ...idea, id: uid('e'), optional: false, progressive: false };
    workout.exercises.push(ex);
    g.added.push({ exerciseId: ex.id, name: idea.name, date: today });
    g.queue = g.queue.filter((n) => norm(n) !== norm(idea.name));
    names.push(idea.name);
  }
  // La séance du jour compte désormais un exercice de plus.
  if (names.length && d.sport.log[today]) ensureLog(d, today);
  return names;
}

/** Met un exercice en tête de file (il sera le prochain ajouté). */
export function chooseNext(d: AppData, name: string) {
  const g = d.sport.growth;
  g.queue = [name, ...g.queue.filter((n) => norm(n) !== norm(name))];
}

/** Active ou met en pause ; à la reprise, le rythme repart du lundi suivant sans rattrapage. */
export function setGrowthEnabled(d: AppData, on: boolean, today: DateKey) {
  const g = d.sport.growth;
  if (on && !g.enabled) {
    const monday = startOfWeek(today);
    g.startDate = monday === today ? today : addDays(monday, 7);
    g.baseCount = g.added.length;
  }
  g.enabled = on;
}
