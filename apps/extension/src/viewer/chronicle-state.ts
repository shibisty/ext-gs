// Хроника: несколько сейвов одной игры, из каждого — только метрики, положение и отметки (документы не хранятся).
import type { Registry, ReputationState, SavePosition } from '@gsrjs/core';

export interface ChronEntry {
  file: File;
  name: string;
  hours: number;
  level?: number;
  title: string;
  place: string;
  position?: SavePosition;
  visited: number[];
  values: Record<string, number>;
  loadOrder: string[];
  /** Выполненные задания, видимые в Pip-Boy (есть показанная цель). */
  questsDone: number[];
  reputations: ReputationState[];
}

const byGame = new Map<string, ChronEntry[]>();
export const chronicle = (game: string | null): ChronEntry[] => (game ? byGame.get(game) ?? [] : []);

/** Прочитать сейвы; файлы других игр и нечитаемые пропускаются. Возвращает число пропущенных. */
export async function loadChronicle(reg: Registry, game: string, files: readonly File[], onProgress: (done: number, total: number) => void): Promise<{ added: number; skipped: number }> {
  const g = reg.game(game)!;
  const list = files.filter((f) => g.extensions.some((e) => f.name.toLowerCase().endsWith('.' + e)));
  const out: ChronEntry[] = [];
  let skipped = files.length - list.length;
  for (let i = 0; i < list.length; i++) {
    onProgress(i, list.length);
    const f = list[i]!;
    try {
      const d = await reg.open({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }, game);
      if (!d.metrics) { skipped++; continue; }
      out.push({ file: f, name: f.name, hours: d.metrics.hours, level: d.metrics.level, title: d.title, place: d.position?.place ?? '', position: d.position, visited: d.visited ?? [], values: d.metrics.values,
        loadOrder: d.loadOrder ?? [], questsDone: (d.quests ?? []).filter((q) => q.completed && q.objectives.some((o) => o.displayed)).map((q) => q.id), reputations: d.reputations ?? [] });
    } catch { skipped++; }
    await new Promise((r) => setTimeout(r, 0));
  }
  onProgress(list.length, list.length);
  out.sort((a, b) => a.hours - b.hours);
  byGame.set(game, out);
  return { added: out.length, skipped };
}
