import {
  type ClubGameStat,
  type ClubLeaderboardEntry,
  type ClubProfilePublic,
  type CreateClubProfileRequest,
  type LoginClubProfileRequest,
  getAvatarColor,
  getAvatarIcon,
  pickRandomAvatar,
} from "@raucous/shared";
import { asc, eq, sql } from "drizzle-orm";

import type { Database } from "../db/client.js";
import { type ClubProfileRow, clubProfiles, gameResults, roomParticipants, rooms } from "../db/schema.js";
import { HttpError } from "../errors.js";
import {
  generateId,
  hashPinAsync,
  signProfileToken,
  verifyPinAsync,
  verifyProfileToken,
} from "./crypto.js";

/* -------------------------------------------------------------------------- */
/* Stored standings shape (written by roomManager on commit_result)           */
/* -------------------------------------------------------------------------- */

export interface StoredStanding {
  participantId: string;
  clubProfileId: string | null;
  nickname: string;
  rawScore: number;
  rank: number;
  sessionPointsAwarded: number;
  teamId?: string;
  teamName?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function parseStoredStandings(json: string): StoredStanding[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }

  const standings: StoredStanding[] = [];
  for (const entry of parsed) {
    if (!isRecord(entry)) continue;
    const participantId = asString(entry.participantId);
    if (!participantId) continue;
    const clubProfileId =
      typeof entry.clubProfileId === "string" && entry.clubProfileId.length > 0
        ? entry.clubProfileId
        : null;
    const standing: StoredStanding = {
      participantId,
      clubProfileId,
      nickname: asString(entry.nickname),
      rawScore: asNumber(entry.rawScore),
      rank: Math.max(1, Math.floor(asNumber(entry.rank, 1))),
      sessionPointsAwarded: asNumber(entry.sessionPointsAwarded),
    };
    if (typeof entry.teamId === "string") standing.teamId = entry.teamId;
    if (typeof entry.teamName === "string") standing.teamName = entry.teamName;
    standings.push(standing);
  }
  return standings;
}

/* -------------------------------------------------------------------------- */
/* Service                                                                    */
/* -------------------------------------------------------------------------- */

export interface ProfileStatsResult {
  profile: ClubProfilePublic;
  stats: ClubLeaderboardEntry;
  recentGames: Array<{
    id: string;
    gameId: string;
    roomName: string;
    rank: number;
    rawScore: number;
    sessionPointsAwarded: number;
    finishedAt: number;
  }>;
}

interface BreakdownAccumulator {
  gameId: string;
  gamesPlayed: number;
  wins: number;
  podiums: number;
  bestScore: number | null;
}

interface LeaderboardAccumulator {
  profile: ClubProfilePublic;
  gamesPlayed: number;
  wins: number;
  podiums: number;
  sessionCrowns: number;
  totalSessionPoints: number;
  breakdown: Map<string, BreakdownAccumulator>;
}

const RECENT_GAMES_LIMIT = 20;
const PIN_LOCKOUT_THRESHOLD = 10;
const PIN_LOCKOUT_MS = 5 * 60 * 1000;

export class ClubService {
  constructor(
    private readonly db: Database,
    private readonly secret: string,
  ) {}

  /* ------------------------------------------------------------------ */
  /* Auth & profiles                                                    */
  /* ------------------------------------------------------------------ */

  async createProfile(
    input: CreateClubProfileRequest,
  ): Promise<{ profile: ClubProfilePublic; token: string }> {
    const handle = input.handle.trim().toLowerCase();
    const existing = this.db
      .select()
      .from(clubProfiles)
      .where(eq(clubProfiles.handle, handle))
      .get();
    if (existing) {
      throw new HttpError(409, "That handle is already taken.", "HANDLE_TAKEN");
    }

    const picked = pickRandomAvatar();
    const avatarColor = input.avatarColor ?? picked.avatarColor;
    const avatarIcon = input.avatarIcon ?? picked.avatarIcon;
    const id = generateId();
    const createdAt = Date.now();
    const pinHash = await hashPinAsync(input.pin);

    try {
      this.db
        .insert(clubProfiles)
        .values({
          id,
          handle,
          displayName: input.displayName.trim(),
          avatarColor,
          avatarIcon,
          pinHash,
          createdAt,
        })
        .run();
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message.includes("UNIQUE") || message.includes("unique")) {
        throw new HttpError(409, "That handle is already taken.", "HANDLE_TAKEN");
      }
      throw err;
    }

    const profile: ClubProfilePublic = {
      id,
      handle,
      displayName: input.displayName.trim(),
      avatarColor,
      avatarIcon,
      createdAt,
    };
    return { profile, token: signProfileToken(id, this.secret) };
  }

  async loginProfile(
    input: LoginClubProfileRequest,
  ): Promise<{ profile: ClubProfilePublic; token: string }> {
    const handle = input.handle.trim().toLowerCase();
    const row = this.db
      .select()
      .from(clubProfiles)
      .where(eq(clubProfiles.handle, handle))
      .get();
    if (!row) {
      throw new HttpError(401, "Invalid handle or PIN.", "INVALID_CREDENTIALS");
    }

    const now = Date.now();
    if (row.lockedUntil != null && row.lockedUntil > now) {
      const retryAfterSeconds = Math.max(1, Math.ceil((row.lockedUntil - now) / 1000));
      throw new HttpError(
        429,
        `Too many failed PIN attempts. Try again in ${retryAfterSeconds}s.`,
        "RATE_LIMITED",
      );
    }

    const pinValid = await verifyPinAsync(input.pin, row.pinHash);
    if (!pinValid) {
      // Atomically increment the failure counter (resetting an expired lockout to 1)
      // and arm a 5-minute lockout once the threshold is reached.
      this.db
        .update(clubProfiles)
        .set({
          failedLoginAttempts: sql`CASE WHEN locked_until IS NOT NULL AND locked_until <= ${now} THEN 1 ELSE failed_login_attempts + 1 END`,
          lockedUntil: sql`CASE WHEN (CASE WHEN locked_until IS NOT NULL AND locked_until <= ${now} THEN 1 ELSE failed_login_attempts + 1 END) >= ${PIN_LOCKOUT_THRESHOLD} THEN ${now + PIN_LOCKOUT_MS} ELSE NULL END`,
        })
        .where(eq(clubProfiles.id, row.id))
        .run();
      throw new HttpError(401, "Invalid handle or PIN.", "INVALID_CREDENTIALS");
    }

    if ((row.failedLoginAttempts ?? 0) !== 0 || row.lockedUntil != null) {
      this.db
        .update(clubProfiles)
        .set({ failedLoginAttempts: 0, lockedUntil: null })
        .where(eq(clubProfiles.id, row.id))
        .run();
    }
    return {
      profile: toPublicProfile(row),
      token: signProfileToken(row.id, this.secret),
    };
  }

  getProfileByToken(token: string | null | undefined): ClubProfilePublic | null {
    if (!token) return null;
    const profileId = verifyProfileToken(token, this.secret);
    if (!profileId) return null;
    return this.getProfileById(profileId);
  }

  getProfileById(id: string): ClubProfilePublic | null {
    const row = this.db.select().from(clubProfiles).where(eq(clubProfiles.id, id)).get();
    return row ? toPublicProfile(row) : null;
  }

  /* ------------------------------------------------------------------ */
  /* Leaderboard & stats                                                */
  /* ------------------------------------------------------------------ */

  getClubLeaderboard(): ClubLeaderboardEntry[] {
    const profileRows = this.db
      .select()
      .from(clubProfiles)
      .orderBy(asc(clubProfiles.handle))
      .all();
    const resultRows = this.db.select().from(gameResults).all();
    const participantRows = this.db.select().from(roomParticipants).all();

    const accumulators = new Map<string, LeaderboardAccumulator>();
    for (const row of profileRows) {
      const profile = toPublicProfile(row);
      accumulators.set(profile.id, {
        profile,
        gamesPlayed: 0,
        wins: 0,
        podiums: 0,
        sessionCrowns: 0,
        totalSessionPoints: 0,
        breakdown: new Map(),
      });
    }

    // Completed game results -> gamesPlayed, wins, podiums, per-game breakdown.
    for (const result of resultRows) {
      const standings = parseStoredStandings(result.standingsJson);
      for (const standing of standings) {
        if (!standing.clubProfileId) continue;
        const acc = accumulators.get(standing.clubProfileId);
        if (!acc) continue;

        acc.gamesPlayed += 1;
        // A 0-point "podium" is just everyone tied at the bottom: only award
        // wins/podiums when the standing actually scored something.
        if (standing.rawScore > 0 && standing.rank === 1) acc.wins += 1;
        if (standing.rawScore > 0 && standing.rank >= 1 && standing.rank <= 3) acc.podiums += 1;

        let breakdown = acc.breakdown.get(result.gameId);
        if (!breakdown) {
          breakdown = {
            gameId: result.gameId,
            gamesPlayed: 0,
            wins: 0,
            podiums: 0,
            bestScore: null,
          };
          acc.breakdown.set(result.gameId, breakdown);
        }
        breakdown.gamesPlayed += 1;
        if (standing.rawScore > 0 && standing.rank === 1) breakdown.wins += 1;
        if (standing.rawScore > 0 && standing.rank >= 1 && standing.rank <= 3) breakdown.podiums += 1;
        breakdown.bestScore =
          breakdown.bestScore === null
            ? standing.rawScore
            : Math.max(breakdown.bestScore, standing.rawScore);
      }
    }

    // Room participants -> total session points and per-room session crowns.
    const roomMaxPoints = new Map<string, number>();
    for (const row of participantRows) {
      const current = roomMaxPoints.get(row.roomId);
      if (current === undefined || row.sessionPoints > current) {
        roomMaxPoints.set(row.roomId, row.sessionPoints);
      }
      if (row.clubProfileId) {
        const acc = accumulators.get(row.clubProfileId);
        if (acc) {
          acc.totalSessionPoints += row.sessionPoints;
        }
      }
    }

    const crownedProfilesByRoom = new Map<string, Set<string>>();
    for (const row of participantRows) {
      if (!row.clubProfileId) continue;
      if (!accumulators.has(row.clubProfileId)) continue;
      const maxPoints = roomMaxPoints.get(row.roomId) ?? 0;
      if (maxPoints <= 0 || row.sessionPoints !== maxPoints) continue;
      let crowned = crownedProfilesByRoom.get(row.roomId);
      if (!crowned) {
        crowned = new Set<string>();
        crownedProfilesByRoom.set(row.roomId, crowned);
      }
      crowned.add(row.clubProfileId);
    }
    for (const crowned of crownedProfilesByRoom.values()) {
      for (const profileId of crowned) {
        const acc = accumulators.get(profileId);
        if (acc) acc.sessionCrowns += 1;
      }
    }

    const entries: ClubLeaderboardEntry[] = [];
    for (const acc of accumulators.values()) {
      const gameBreakdown: ClubGameStat[] = [...acc.breakdown.values()]
        .map((b) => ({
          gameId: b.gameId,
          gamesPlayed: b.gamesPlayed,
          wins: b.wins,
          podiums: b.podiums,
          bestScore: b.bestScore ?? 0,
        }))
        .sort((a, b) => b.gamesPlayed - a.gamesPlayed || a.gameId.localeCompare(b.gameId));

      entries.push({
        profileId: acc.profile.id,
        handle: acc.profile.handle,
        displayName: acc.profile.displayName,
        avatarColor: acc.profile.avatarColor,
        avatarIcon: acc.profile.avatarIcon,
        gamesPlayed: acc.gamesPlayed,
        wins: acc.wins,
        podiums: acc.podiums,
        sessionCrowns: acc.sessionCrowns,
        totalSessionPoints: acc.totalSessionPoints,
        winRate: acc.gamesPlayed > 0 ? acc.wins / acc.gamesPlayed : 0,
        gameBreakdown,
      });
    }

    entries.sort(
      (a, b) =>
        b.wins - a.wins ||
        b.totalSessionPoints - a.totalSessionPoints ||
        b.gamesPlayed - a.gamesPlayed ||
        a.handle.localeCompare(b.handle),
    );
    return entries;
  }

  getProfileStats(profileId: string): ProfileStatsResult | null {
    const profile = this.getProfileById(profileId);
    if (!profile) return null;

    const leaderboard = this.getClubLeaderboard();
    const stats: ClubLeaderboardEntry = leaderboard.find((e) => e.profileId === profileId) ?? {
      profileId: profile.id,
      handle: profile.handle,
      displayName: profile.displayName,
      avatarColor: profile.avatarColor,
      avatarIcon: profile.avatarIcon,
      gamesPlayed: 0,
      wins: 0,
      podiums: 0,
      sessionCrowns: 0,
      totalSessionPoints: 0,
      winRate: 0,
      gameBreakdown: [],
    };

    const resultRows = this.db
      .select({
        id: gameResults.id,
        gameId: gameResults.gameId,
        standingsJson: gameResults.standingsJson,
        finishedAt: gameResults.finishedAt,
        roomName: rooms.name,
      })
      .from(gameResults)
      .innerJoin(rooms, eq(gameResults.roomId, rooms.id))
      .orderBy(asc(gameResults.finishedAt))
      .all();

    const recentGames: ProfileStatsResult["recentGames"] = [];
    for (const row of resultRows) {
      const standings = parseStoredStandings(row.standingsJson);
      for (const standing of standings) {
        if (standing.clubProfileId !== profileId) continue;
        recentGames.push({
          id: row.id,
          gameId: row.gameId,
          roomName: row.roomName,
          rank: standing.rank,
          rawScore: standing.rawScore,
          sessionPointsAwarded: standing.sessionPointsAwarded,
          finishedAt: row.finishedAt,
        });
      }
    }
    recentGames.sort((a, b) => b.finishedAt - a.finishedAt);

    return { profile, stats, recentGames: recentGames.slice(0, RECENT_GAMES_LIMIT) };
  }
}

function toPublicProfile(row: ClubProfileRow): ClubProfilePublic {
  return {
    id: row.id,
    handle: row.handle,
    displayName: row.displayName,
    avatarColor: getAvatarColor(row.avatarColor).id,
    avatarIcon: getAvatarIcon(row.avatarIcon).id,
    createdAt: row.createdAt,
  };
}
