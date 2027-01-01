/**
 * Small pure helpers shared by server, web and stage clients.
 */

/* -------------------------------------------------------------------------- */
/* Room codes                                                                 */
/* -------------------------------------------------------------------------- */

/** Unambiguous uppercase letters: no I, L or O to avoid misreads. */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ";

export const ROOM_CODE_MIN_LENGTH = 4;
export const ROOM_CODE_MAX_LENGTH = 10;
export const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,10}$/;

const DEFAULT_ROOM_CODE_LENGTH = 4;

/**
 * Generate a room code. `random` is injectable so tests can pin the outcome;
 * values outside [0, 1) are clamped instead of producing holes.
 */
export function generateRoomCode(
  length: number = DEFAULT_ROOM_CODE_LENGTH,
  random: () => number = Math.random,
): string {
  const size = Math.max(1, Math.floor(length));
  let code = "";
  for (let i = 0; i < size; i++) {
    const value = random();
    const normalized = Number.isFinite(value) ? Math.min(Math.max(value, 0), 0.9999999) : 0;
    const index = Math.floor(normalized * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[index] ?? ROOM_CODE_ALPHABET[0] ?? "A";
  }
  return code;
}

/** Normalize user-typed room codes: trim, uppercase, drop non-alphanumerics. */
export function normalizeRoomCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/** True when the normalized room code is 4 to 10 letters/numbers. */
export function isValidRoomCode(input: string): boolean {
  const normalized = normalizeRoomCode(input);
  return (
    normalized.length >= ROOM_CODE_MIN_LENGTH &&
    normalized.length <= ROOM_CODE_MAX_LENGTH &&
    ROOM_CODE_PATTERN.test(normalized)
  );
}

/* -------------------------------------------------------------------------- */
/* Answer matching                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Normalize a trivia answer for comparison: trim, strip diacritics, lowercase,
 * remove punctuation and collapse runs of whitespace.
 */
export function normalizeAnswer(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Upper bound on edit-distance comparison lengths. Keeps Wagner-Fischer
 * O(n*m) work capped at 65k cells so hostile payloads cannot burn CPU.
 */
export const MAX_ANSWER_COMPARISON_LENGTH = 256;

/** Classic Wagner-Fischer edit distance (insert, delete, substitute). */
export function levenshteinDistance(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  if (a.length === 0) {
    return b.length;
  }
  if (b.length === 0) {
    return a.length;
  }
  if (a.length > MAX_ANSWER_COMPARISON_LENGTH || b.length > MAX_ANSWER_COMPARISON_LENGTH) {
    // Too long to be a fuzzy typo of a supported answer; never report <= 1.
    return MAX_ANSWER_COMPARISON_LENGTH + 1;
  }

  let previous: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  let current: number[] = new Array<number>(b.length + 1).fill(0);

  for (let i = 1; i <= a.length; i++) {
    current[0] = i;
    const aCode = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = aCode === b.charCodeAt(j - 1) ? 0 : 1;
      const deletion = (previous[j] ?? 0) + 1;
      const insertion = (current[j - 1] ?? 0) + 1;
      const substitution = (previous[j - 1] ?? 0) + cost;
      current[j] = Math.min(deletion, insertion, substitution);
    }
    const swap = previous;
    previous = current;
    current = swap;
  }

  return previous[b.length] ?? 0;
}

/** Answers shorter than this only match exactly (fuzzy matching is too risky). */
const FUZZY_MATCH_MIN_LENGTH = 5;

/**
 * True when the guess equals an accepted answer after normalization, or is a
 * one-typo edit away from one (only for answers long enough to make that safe).
 */
export function answersMatch(guess: string, acceptedAnswers: readonly string[]): boolean {
  const normalizedGuess = normalizeAnswer(guess);
  if (normalizedGuess.length === 0) {
    return false;
  }

  const guessWithinLimit = normalizedGuess.length <= MAX_ANSWER_COMPARISON_LENGTH;

  for (const accepted of acceptedAnswers) {
    const normalizedAccepted = normalizeAnswer(accepted);
    if (normalizedAccepted.length === 0) {
      continue;
    }
    if (normalizedGuess === normalizedAccepted) {
      return true;
    }
    if (
      guessWithinLimit &&
      normalizedAccepted.length >= FUZZY_MATCH_MIN_LENGTH &&
      normalizedAccepted.length <= MAX_ANSWER_COMPARISON_LENGTH &&
      normalizedGuess.length >= FUZZY_MATCH_MIN_LENGTH &&
      levenshteinDistance(normalizedGuess, normalizedAccepted) <= 1
    ) {
      return true;
    }
  }

  return false;
}

/* -------------------------------------------------------------------------- */
/* Session scoring                                                            */
/* -------------------------------------------------------------------------- */

/** Placement points for 1st, 2nd, ... place; anything lower earns 1 point. */
export const PLACEMENT_POINTS_TABLE = [10, 7, 5, 3, 2, 1] as const;

const FALLBACK_PLACEMENT_POINTS = 1;

export interface Standing {
  id: string;
  rank: number;
}

function pointsForSlot(slot: number): number {
  return PLACEMENT_POINTS_TABLE[slot] ?? FALLBACK_PLACEMENT_POINTS;
}

/**
 * Convert 1-indexed ranks into session points.
 *
 * Players tied at the same rank share the placement slots they occupy: two
 * players tied for 1st occupy slots 0 and 1, so each gets
 * Math.round((10 + 7) / 2) = 9, and the next player (rank 3) takes slot 2 = 5.
 * Ties at ranks beyond the table all get the fallback of 1 point.
 */
export function computePlacementPoints(standings: ReadonlyArray<Standing>): Record<string, number> {
  const points: Record<string, number> = {};
  const idsByRank = new Map<number, string[]>();

  for (const standing of standings) {
    const rank = Number.isFinite(standing.rank) ? Math.max(1, Math.floor(standing.rank)) : 1;
    const ids = idsByRank.get(rank);
    if (ids) {
      ids.push(standing.id);
    } else {
      idsByRank.set(rank, [standing.id]);
    }
  }

  for (const [rank, ids] of idsByRank) {
    const firstSlot = rank - 1;
    let total = 0;
    for (let slot = firstSlot; slot < firstSlot + ids.length; slot++) {
      total += pointsForSlot(slot);
    }
    const shared = Math.round(total / ids.length);
    for (const id of ids) {
      points[id] = shared;
    }
  }

  return points;
}
