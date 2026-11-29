import { useEffect } from 'react';
import { useToday } from '@/lib/dates';
import { toast } from '@/lib/feedback';
import { useApp } from '@/lib/store';
import { applyGrowth, expectedAdded } from './growth';

/** Ajoute à la séance l'exercice de la semaine quand il est dû (au lancement et à chaque nouveau jour). */
export function GrowthEngine() {
  const today = useToday();
  useEffect(() => {
    const { data, update } = useApp.getState();
    const g = data.sport.growth;
    if (!g || g.added.length >= expectedAdded(g, today)) return;
    let names: string[] = [];
    update((d) => {
      names = applyGrowth(d, today);
    });
    if (names.length) {
      toast(`Nouvel exercice dans ta séance : ${names.join(', ')}`, { tone: 'success', duration: 7000 });
    }
  }, [today]);
  return null;
}
