// Magasin unique de l'application.
// - Une seule action générique `update(fn)` : on modifie un brouillon (immer), tout est sauvegardé automatiquement.
// - Persistance dans le localStorage du navigateur (clé « glowup360 »).
// - Après chaque modification, la journée en cours est photographiée dans l'historique.

import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { createDefaultData, DATA_VERSION, defaultHabits, upperBodyExercises } from './defaults';
import { todayKey } from './dates';
import { computeDaySummary } from './progress';
import type { AppData } from './types';

export const STORAGE_KEY = 'glowup360';

interface AppStore {
  data: AppData;
  /** Horodatage de la dernière sauvegarde (affiché dans l'interface). */
  savedAt: number;
  /** Modifie les données. La fonction reçoit un brouillon qu'on peut muter librement. */
  update: (fn: (d: AppData) => void) => void;
  /** Remplace toutes les données (import, restauration). */
  replaceAll: (d: AppData) => void;
}

/**
 * Complète des données potentiellement anciennes ou partielles avec les valeurs par défaut,
 * sans jamais écraser ce qui existe. Sert au chargement et à l'import d'une sauvegarde.
 */
export function normalizeData(input: unknown): AppData {
  const base = createDefaultData();
  if (!input || typeof input !== 'object') return base;
  const raw = input as Partial<AppData>;
  const out: AppData = {
    ...base,
    ...raw,
    version: DATA_VERSION,
    settings: { ...base.settings, ...(raw.settings ?? {}) },
    sport: { ...base.sport, ...(raw.sport ?? {}) },
    nutrition: { ...base.nutrition, ...(raw.nutrition ?? {}) },
    face: { ...base.face, ...(raw.face ?? {}) },
    mind: { ...base.mind, ...(raw.mind ?? {}) },
    habits: { ...base.habits, ...(raw.habits ?? {}) },
    reminders: { ...base.reminders, ...(raw.reminders ?? {}) },
    plan: { ...base.plan, ...(raw.plan ?? {}) },
    history: { ...(raw.history ?? {}) },
  };
  out.plan.horizons = { ...base.plan.horizons, ...(raw.plan?.horizons ?? {}) };
  if (!Array.isArray(out.plan.objectives)) out.plan.objectives = [];
  if (!Array.isArray(out.plan.tasks)) out.plan.tasks = [];
  if (!Array.isArray(out.plan.links)) out.plan.links = [];
  out.settings.moduleColors = { ...base.settings.moduleColors, ...(raw.settings?.moduleColors ?? {}) };
  out.settings.modulesInProgress = { ...base.settings.modulesInProgress, ...(raw.settings?.modulesInProgress ?? {}) };
  // Cartes du tableau de bord : garder l'ordre de l'utilisateur, ajouter les nouvelles.
  const cards = Array.isArray(raw.settings?.dashboardCards) ? raw.settings!.dashboardCards : base.settings.dashboardCards;
  const known = new Set(cards.map((c) => c.id));
  out.settings.dashboardCards = [...cards, ...base.settings.dashboardCards.filter((c) => !known.has(c.id))];
  out.sport.progression = { ...base.sport.progression, ...(raw.sport?.progression ?? {}) };
  out.nutrition.water = { ...base.nutrition.water, ...(raw.nutrition?.water ?? {}) };
  if (!Array.isArray(out.sport.week) || out.sport.week.length !== 7) out.sport.week = base.sport.week;
  if (!Array.isArray(out.nutrition.plan) || out.nutrition.plan.length !== 7) out.nutrition.plan = base.nutrition.plan;
  if (!Array.isArray(out.checklist)) out.checklist = base.checklist;
  if ((raw.version ?? 1) < 2) migrateToV2(out);
  if ((raw.version ?? 1) < 3) migrateToV3(out);
  if ((raw.version ?? 1) < 4) migrateToV4(out);
  if ((raw.version ?? 1) < 5) migrateToV5(out, base);
  if ((raw.version ?? 1) < 6) migrateToV6(out);
  if ((raw.version ?? 1) < 7) migrateToV7(out);
  if (!Array.isArray(out.english?.words)) out.english = base.english;
  out.sport.growth = { ...base.sport.growth, ...(out.sport.growth ?? {}) };
  if (!Array.isArray(out.sport.growth.queue)) out.sport.growth.queue = base.sport.growth.queue;
  if (!Array.isArray(out.sport.growth.added)) out.sport.growth.added = [];
  out.english = {
    ...base.english,
    ...out.english,
    verbs: Array.isArray(out.english.verbs) ? out.english.verbs : [],
    tenses: Array.isArray(out.english.tenses) ? out.english.tenses : [],
    quizzes: out.english.quizzes && typeof out.english.quizzes === 'object' ? out.english.quizzes : {},
  };
  if ((raw.version ?? 1) < 8) migrateToV8(out);
  if ((raw.version ?? 1) < 9) migrateToV9(out);
  return out;
}

/** Version 9 : la carte « Plan » de l'accueil se place juste après « À faire aujourd'hui ». */
function migrateToV9(d: AppData) {
  const cards = d.settings.dashboardCards.filter((c) => c.id !== 'plan');
  const at = cards.findIndex((c) => c.id === 'checklist');
  cards.splice(at >= 0 ? at + 1 : 0, 0, { id: 'plan', visible: true });
  d.settings.dashboardCards = cards;
}

/**
 * Version 8 : un exercice ajouté reste dans la liste. Les exercices ajoutés « pour aujourd'hui seulement »
 * les jours précédents sont versés dans leur séance (sans doublon : un même exercice ajouté plusieurs jours
 * n'apparaît qu'une fois). L'ajout automatique une semaine sur deux est arrêté ; ce qu'il a déjà ajouté reste.
 */
function migrateToV8(d: AppData) {
  d.sport.growth.enabled = false;
  const norm = (s: string) => s.trim().toLowerCase();
  for (const date of Object.keys(d.sport.log).sort()) {
    const entry = d.sport.log[date];
    if (!entry?.extras?.length) continue;
    const workout = d.sport.workouts.find((w) => w.id === entry.workoutId);
    if (!workout) continue;
    for (const ex of entry.extras) {
      const existing = workout.exercises.find((e) => norm(e.name) === norm(ex.name));
      if (existing) entry.done = [...new Set(entry.done.map((id) => (id === ex.id ? existing.id : id)))];
      else workout.exercises.push({ ...ex, optional: false, progressive: false });
    }
    delete entry.extras;
  }
}

/** Version 7 : sur l'accueil, le shot gingembre-citron (case à cocher) remplace la carte « Routine visage ». */
function migrateToV7(d: AppData) {
  const cards = d.settings.dashboardCards.filter((c) => c.id !== 'ginger');
  const at = cards.findIndex((c) => c.id === 'face');
  cards.splice(at >= 0 ? at : cards.length, 0, { id: 'ginger', visible: true });
  for (const c of cards) if (c.id === 'face') c.visible = false;
  d.settings.dashboardCards = [...cards.filter((c) => c.visible), ...cards.filter((c) => !c.visible)];
}

/**
 * Version 6 : sur l'accueil, la carte « Mots en anglais » prend la place des habitudes ; les cartes
 * « Objectifs nutritionnels » et « Objectifs intellectuels » sont masquées (réactivables dans Personnaliser).
 */
function migrateToV6(d: AppData) {
  const cards = d.settings.dashboardCards.filter((c) => c.id !== 'english');
  const at = cards.findIndex((c) => c.id === 'habits');
  cards.splice(at >= 0 ? at : 1, 0, { id: 'english', visible: true });
  for (const c of cards) if (c.id === 'habits' || c.id === 'nutrition' || c.id === 'mind') c.visible = false;
  // Les cartes masquées passent en fin de liste.
  d.settings.dashboardCards = [...cards.filter((c) => c.visible), ...cards.filter((c) => !c.visible)];
  const h = d.habits.items.find((x) => x.id === 'h-english');
  if (h && h.note.startsWith('Tu peux les noter dans Esprit')) h.note = 'Note-les dans l’onglet Anglais : l’habitude se coche toute seule au 5e mot.';
}

/**
 * Version 5 : programme alimentaire (≈ 2 250 kcal, 170 g de protéines) avec un nouveau planning de la semaine,
 * citron-gingembre chaque matin, recettes simples ajoutées (celles de l'utilisateur sont gardées), courses complétées.
 * Liste du jour : exercices visage matin et soir, masque au riz du week-end.
 * (Les exercices du visage, le masque et le programme eux-mêmes arrivent par les valeurs par défaut.)
 */
function migrateToV5(d: AppData, base: AppData) {
  const n = d.nutrition;
  if (!n.slots.some((s) => s.id === 's-lemon')) {
    const lemon = base.nutrition.slots.find((s) => s.id === 's-lemon');
    if (lemon) n.slots.unshift(lemon);
  }
  n.plan = base.nutrition.plan;
  const have = new Set(n.recipes.map((r) => r.id));
  const ginger = n.recipes.find((r) => r.id === 'r-gingembre');
  const baseGinger = base.nutrition.recipes.find((r) => r.id === 'r-gingembre');
  if (ginger && baseGinger) ginger.notes = baseGinger.notes;
  const added = base.nutrition.recipes.filter((r) => !have.has(r.id));
  const at = n.recipes.findIndex((r) => r.id === 'r-gingembre');
  n.recipes.splice(at >= 0 ? at + 1 : 0, 0, ...added);
  const names = new Set(n.shopping.map((i) => i.name.trim().toLowerCase()));
  for (const item of base.nutrition.shopping) if (!names.has(item.name.trim().toLowerCase())) n.shopping.push(item);

  const ids = new Set(d.checklist.map((c) => c.id));
  const byId = (id: string) => base.checklist.find((c) => c.id === id);
  const insertAfter = (afterId: string, id: string) => {
    const item = byId(id);
    if (!item || ids.has(id)) return;
    const i = d.checklist.findIndex((c) => c.id === afterId);
    d.checklist.splice(i >= 0 ? i + 1 : d.checklist.length, 0, item);
  };
  insertAfter('cl-creme-matin', 'cl-visage-matin');
  insertAfter('cl-eau', 'cl-visage-soir');
  insertAfter('cl-creme-soir', 'cl-masque');
}

/**
 * Version 4 : sur l'accueil, la liste « À faire aujourd'hui » prend la place du programme du jour
 * (qui reste disponible, masqué, dans Personnaliser). Eau : objectif 3 L. Habitude minoxidil ajoutée.
 * Planning : séance « Haut du corps » du lundi au samedi, dimanche repos.
 */
function migrateToV4(d: AppData) {
  d.nutrition.water.goalMl = 3000;
  // Ma séance du lundi au samedi, dimanche repos.
  if (d.sport.workouts.some((w) => w.id === 'w-upper')) {
    d.sport.week = ['w-upper', 'w-upper', 'w-upper', 'w-upper', 'w-upper', 'w-upper', null];
  }
  if (!d.habits.items.some((h) => h.id === 'h-minoxidil')) {
    const h = defaultHabits().items.find((x) => x.id === 'h-minoxidil');
    const at = d.habits.items.findIndex((x) => x.id === 'h-water');
    if (h) d.habits.items.splice(at >= 0 ? at + 1 : 0, 0, h);
  }
  const without = d.settings.dashboardCards.filter((c) => c.id !== 'checklist');
  const at = without.findIndex((c) => c.id === 'agenda');
  const cards = without.filter((c) => c.id !== 'agenda');
  cards.splice(at >= 0 ? at : 0, 0, { id: 'checklist', visible: true });
  cards.push({ id: 'agenda', visible: false });
  d.settings.dashboardCards = cards;
}

/**
 * Version 3 : la séance « Haut du corps » devient pompes basiques 3 × 10, gainage 2 × 1 min,
 * pompes diamant 1 × 10 et pompes épaules 1 × 10. Les notes personnelles et les exercices ajoutés
 * par l'utilisateur sont conservés ; seul le journal d'aujourd'hui est remis en cohérence.
 */
function migrateToV3(d: AppData) {
  const w = d.sport.workouts.find((x) => x.id === 'w-upper');
  if (!w) return;
  const notes = new Map(w.exercises.map((e) => [e.id, e.notes]));
  const own = w.exercises.filter((e) => !e.id.startsWith('w-upper-'));
  w.exercises = [...upperBodyExercises().map((e) => ({ ...e, notes: notes.get(e.id) ?? '' })), ...own];
  const entry = d.sport.log[todayKey()];
  if (entry?.workoutId === 'w-upper') {
    const ids = new Set([...w.exercises, ...(entry.extras ?? [])].map((e) => e.id));
    entry.done = entry.done.filter((id) => ids.has(id));
    entry.total = [...w.exercises, ...(entry.extras ?? [])].filter((e) => !e.optional).length;
  }
}

/**
 * Version 2 : retire « Au lit avant 23 h » et « Noter 3 choses positives », ajoute « Séance de sport »
 * et « Ajouter 5 mots en anglais avec traduction ». L'historique des jours passés n'est pas modifié.
 */
function migrateToV2(d: AppData) {
  d.habits.items = d.habits.items.filter((h) => h.id !== 'h-sleep' && h.id !== 'h-gratitude');
  const defaults = defaultHabits().items;
  for (const id of ['h-sport', 'h-english']) {
    if (d.habits.items.some((h) => h.id === id)) continue;
    const pos = defaults.findIndex((h) => h.id === id);
    // Placer la nouvelle habitude juste après celle qui la précède dans le programme d'origine.
    const prevId = defaults[pos - 1]?.id;
    const at = d.habits.items.findIndex((h) => h.id === prevId);
    d.habits.items.splice(at >= 0 ? at + 1 : d.habits.items.length, 0, defaults[pos]);
  }
}

/** Vérifie qu'un objet ressemble à une sauvegarde Glow Up 360°. */
export function looksLikeAppData(input: unknown): input is AppData {
  if (!input || typeof input !== 'object') return false;
  const o = input as Record<string, unknown>;
  return ['settings', 'sport', 'nutrition', 'face', 'mind', 'habits'].every((k) => typeof o[k] === 'object' && o[k] !== null);
}

export const useApp = create<AppStore>()(
  persist(
    immer((set) => ({
      data: createDefaultData(),
      savedAt: Date.now(),
      update: (fn) =>
        set((s) => {
          fn(s.data);
          const today = todayKey();
          s.data.history[today] = computeDaySummary(s.data as AppData, today);
          s.savedAt = Date.now();
        }),
      replaceAll: (d) =>
        set((s) => {
          s.data = normalizeData(d);
          s.savedAt = Date.now();
        }),
    })),
    {
      name: STORAGE_KEY,
      version: DATA_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ data: s.data, savedAt: s.savedAt }),
      merge: (persisted, current) => {
        const p = persisted as Partial<AppStore> | undefined;
        return { ...current, savedAt: p?.savedAt ?? current.savedAt, data: normalizeData(p?.data) };
      },
      migrate: (persisted) => persisted as AppStore,
    },
  ),
);

/** Raccourcis. */
export const useData = () => useApp((s) => s.data);
export const useUpdate = () => useApp((s) => s.update);
export const useSettings = () => useApp((s) => s.data.settings);
