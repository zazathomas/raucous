import type { GameParticipant, ServerGameModule, StateViewer } from "./types";

export function defineServerGameModule<TConfig, TState, TAction, TView>(
  mod: ServerGameModule<TConfig, TState, TAction, TView>,
): ServerGameModule<TConfig, TState, TAction, TView> {
  return mod;
}

export function isModeratingGm(viewer: StateViewer): boolean {
  return viewer.kind === "participant" && viewer.isGm && viewer.gmMode === "moderating";
}

export function isAnyGm(viewer: StateViewer): boolean {
  return viewer.kind === "participant" && viewer.isGm;
}

export function isStageViewer(viewer: StateViewer): boolean {
  return viewer.kind === "stage";
}

export function isCompetingParticipant(p: Pick<GameParticipant, "isGm" | "gmMode">): boolean {
  if (!p.isGm) return true;
  return p.gmMode === "playing";
}

export function getCompetingParticipants(
  participants: readonly GameParticipant[],
): GameParticipant[] {
  return participants.filter((p) => isCompetingParticipant(p));
}

export function rankScoreEntries<T extends { id: string; score: number }>(
  entries: readonly T[],
  previousRanks?: Record<string, number>,
): Array<T & { rank: number; previousRank?: number }> {
  // Stable sort descending by score: entries with equal scores keep their input order.
  const sorted = [...entries].sort((a, b) => b.score - a.score);

  const ranked: Array<T & { rank: number; previousRank?: number }> = [];
  let previousScore: number | undefined;
  let previousRank: number | undefined;

  for (let i = 0; i < sorted.length; i += 1) {
    const entry = sorted[i];
    if (entry === undefined) continue;

    const rank = previousScore !== undefined && entry.score === previousScore ? (previousRank ?? i + 1) : i + 1;
    previousScore = entry.score;
    previousRank = rank;

    const previous = previousRanks?.[entry.id];
    ranked.push(
      previous === undefined
        ? { ...entry, rank }
        : { ...entry, rank, previousRank: previous },
    );
  }

  return ranked;
}

export function shuffleArray<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const a = result[i];
    const b = result[j];
    if (a === undefined || b === undefined) continue;
    result[i] = b;
    result[j] = a;
  }
  return result;
}
