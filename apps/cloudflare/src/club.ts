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

import {
  generateId,
  hashPinAsync,
  signProfileToken,
  verifyPinAsync,
  verifyProfileToken,
} from "./crypto";
import { HttpError } from "./errors";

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

interface ClubProfileDbRow {
  id: string;
  handle: string;
  display_name: string;
  avatar_color: string;
  avatar_icon: string;
  pin_hash: string;
  failed_login_attempts?: number | null;
  locked_until?: number | null;
  created_at: number;
}

interface GameResultDbRow {
  id: string;
  room_id: string;
  game_id: string;
  standings_json: string;
  finished_at: number;
  room_name?: string;
}

interface ParticipantPointsRow {
  room_id: string;
  club_profile_id: string | null;
  session_points: number;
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
  if (!Array.isArray(parsed)) return [];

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

function toPublicProfile(row: ClubProfileDbRow): ClubProfilePublic {
  return {
    id: row.id,
    handle: row.handle,
    displayName: row.display_name,
    avatarColor: getAvatarColor(row.avatar_color).id,
    avatarIcon: getAvatarIcon(row.avatar_icon).id,
    createdAt: row.created_at,
  };
}

export class D1ClubService {
  constructor(
    private readonly db: D1Database,
    private readonly secret: string,
  ) {}

  async createProfile(
    input: CreateClubProfileRequest,
  ): Promise<{ profile: ClubProfilePublic; token: string }> {
    const handle = input.handle.trim().toLowerCase();
    const existing = await this.db
      .prepare("SELECT id FROM club_profiles WHERE handle = ?")
      .bind(handle)
      .first<{ id: string }>();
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
      await this.db
        .prepare(
          `INSERT INTO club_profiles (id, handle, display_name, avatar_color, avatar_icon, pin_hash, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(id, handle, input.displayName.trim(), avatarColor, avatarIcon, pinHash, createdAt)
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
    const token = await signProfileToken(id, this.secret);
    return { profile, token };
  }

  async loginProfile(
    input: LoginClubProfileRequest,
  ): Promise<{ profile: ClubProfilePublic; token: string }> {
    const handle = input.handle.trim().toLowerCase();
    const row = await this.db
      .prepare(
        "SELECT id, handle, display_name, avatar_color, avatar_icon, pin_hash, failed_login_attempts, locked_until, created_at FROM club_profiles WHERE handle = ?",
      )
      .bind(handle)
      .first<ClubProfileDbRow>();

    if (!row) {
      throw new HttpError(401, "Invalid handle or PIN.", "INVALID_CREDENTIALS");
    }

    const now = Date.now();
    const lockedUntil = row.locked_until ?? null;
    if (lockedUntil !== null && lockedUntil > now) {
      const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntil - now) / 1000));
      throw new HttpError(
        429,
        `Too many failed PIN attempts. Try again in ${retryAfterSeconds}s.`,
        "RATE_LIMITED",
      );
    }

    const pinValid = await verifyPinAsync(input.pin, row.pin_hash);
    if (!pinValid) {
      // Globally authoritative D1 lockout counter shared across all edge isolates.
      await this.db
        .prepare(
          `UPDATE club_profiles
           SET failed_login_attempts = CASE
                 WHEN locked_until IS NOT NULL AND locked_until <= ? THEN 1
                 ELSE failed_login_attempts + 1
               END,
               locked_until = CASE
                 WHEN (CASE
                         WHEN locked_until IS NOT NULL AND locked_until <= ? THEN 1
                         ELSE failed_login_attempts + 1
                       END) >= ?
                 THEN ?
                 ELSE NULL
               END
           WHERE id = ?`,
        )
        .bind(now, now, PIN_LOCKOUT_THRESHOLD, now + PIN_LOCKOUT_MS, row.id)
        .run();
      throw new HttpError(401, "Invalid handle or PIN.", "INVALID_CREDENTIALS");
    }

    if ((row.failed_login_attempts ?? 0) !== 0 || lockedUntil !== null) {
      await this.db
        .prepare(
          "UPDATE club_profiles SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?",
        )
        .bind(row.id)
        .run();
    }
    const token = await signProfileToken(row.id, this.secret);
    return { profile: toPublicProfile(row), token };
  }

  async getProfileByToken(token: string | null | undefined): Promise<ClubProfilePublic | null> {
    if (!token) return null;
    const profileId = await verifyProfileToken(token, this.secret);
    if (!profileId) return null;
    return this.getProfileById(profileId);
  }

  async getProfileById(id: string): Promise<ClubProfilePublic | null> {
    const row = await this.db
      .prepare(
        "SELECT id, handle, display_name, avatar_color, avatar_icon, pin_hash, created_at FROM club_profiles WHERE id = ?",
      )
      .bind(id)
      .first<ClubProfileDbRow>();
    return row ? toPublicProfile(row) : null;
  }

  async getClubLeaderboard(): Promise<ClubLeaderboardEntry[]> {
    const [profilesRes, resultsRes, participantsRes] = await Promise.all([
      this.db
        .prepare(
          "SELECT id, handle, display_name, avatar_color, avatar_icon, pin_hash, created_at FROM club_profiles ORDER BY handle ASC",
        )
        .all<ClubProfileDbRow>(),
      this.db
        .prepare("SELECT id, room_id, game_id, standings_json, finished_at FROM game_results")
        .all<GameResultDbRow>(),
      this.db
        .prepare("SELECT room_id, club_profile_id, session_points FROM room_participants")
        .all<ParticipantPointsRow>(),
    ]);

    const accumulators = new Map<string, LeaderboardAccumulator>();
    for (const row of profilesRes.results ?? []) {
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

    for (const result of resultsRes.results ?? []) {
      const standings = parseStoredStandings(result.standings_json);
      for (const standing of standings) {
        if (!standing.clubProfileId) continue;
        const acc = accumulators.get(standing.clubProfileId);
        if (!acc) continue;

        acc.gamesPlayed += 1;
        // A 0-point "podium" is just everyone tied at the bottom: only award
        // wins/podiums when the standing actually scored something.
        if (standing.rawScore > 0 && standing.rank === 1) acc.wins += 1;
        if (standing.rawScore > 0 && standing.rank >= 1 && standing.rank <= 3) acc.podiums += 1;

        let breakdown = acc.breakdown.get(result.game_id);
        if (!breakdown) {
          breakdown = {
            gameId: result.game_id,
            gamesPlayed: 0,
            wins: 0,
            podiums: 0,
            bestScore: null,
          };
          acc.breakdown.set(result.game_id, breakdown);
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

    const participantRows = participantsRes.results ?? [];
    const roomMaxPoints = new Map<string, number>();
    for (const row of participantRows) {
      const current = roomMaxPoints.get(row.room_id);
      if (current === undefined || row.session_points > current) {
        roomMaxPoints.set(row.room_id, row.session_points);
      }
      if (row.club_profile_id) {
        const acc = accumulators.get(row.club_profile_id);
        if (acc) {
          acc.totalSessionPoints += row.session_points;
        }
      }
    }

    const crownedProfilesByRoom = new Map<string, Set<string>>();
    for (const row of participantRows) {
      if (!row.club_profile_id || !accumulators.has(row.club_profile_id)) continue;
      const maxPoints = roomMaxPoints.get(row.room_id) ?? 0;
      if (maxPoints <= 0 || row.session_points !== maxPoints) continue;
      let crowned = crownedProfilesByRoom.get(row.room_id);
      if (!crowned) {
        crowned = new Set<string>();
        crownedProfilesByRoom.set(row.room_id, crowned);
      }
      crowned.add(row.club_profile_id);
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

  async getProfileStats(profileId: string): Promise<ProfileStatsResult | null> {
    const profile = await this.getProfileById(profileId);
    if (!profile) return null;

    const leaderboard = await this.getClubLeaderboard();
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

    const { results } = await this.db
      .prepare(
        `SELECT gr.id, gr.room_id, gr.game_id, gr.standings_json, gr.finished_at, r.name AS room_name
         FROM game_results gr
         INNER JOIN rooms r ON gr.room_id = r.id
         ORDER BY gr.finished_at DESC`,
      )
      .all<GameResultDbRow>();

    const recentGames: ProfileStatsResult["recentGames"] = [];
    for (const row of results ?? []) {
      const standings = parseStoredStandings(row.standings_json);
      for (const standing of standings) {
        if (standing.clubProfileId !== profileId) continue;
        recentGames.push({
          id: row.id,
          gameId: row.game_id,
          roomName: row.room_name ?? "",
          rank: standing.rank,
          rawScore: standing.rawScore,
          sessionPointsAwarded: standing.sessionPointsAwarded,
          finishedAt: row.finished_at,
        });
      }
    }

    return { profile, stats, recentGames: recentGames.slice(0, RECENT_GAMES_LIMIT) };
  }
}
