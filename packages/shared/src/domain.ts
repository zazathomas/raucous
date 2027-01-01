import { z } from "zod";

import { AvatarColorSchema, AvatarIconSchema } from "./presets.js";

/* -------------------------------------------------------------------------- */
/* Room & gameplay enums                                                      */
/* -------------------------------------------------------------------------- */

/** How a GM behaves: playing as a regular participant, or only moderating. */
export const GmModeSchema = z.enum(["playing", "moderating"]);
export type GmMode = z.infer<typeof GmModeSchema>;

/** How session points are derived from a game's leaderboard. */
export const SessionScoringModeSchema = z.enum(["placement", "raw"]);
export type SessionScoringMode = z.infer<typeof SessionScoringModeSchema>;

export const RoomStatusSchema = z.enum(["lobby", "in_game", "closed"]);
export type RoomStatus = z.infer<typeof RoomStatusSchema>;

/** Short sound cues the server can ask any connected client to play. */
export const SoundCueSchema = z.enum([
  "tick",
  "countdown_urgent",
  "correct",
  "wrong",
  "buzz",
  "fanfare",
  "turn_start",
  "skip",
  "react_pop",
  "wheel_tick",
  "shutter_reveal",
  "player_join",
]);
export type SoundCue = z.infer<typeof SoundCueSchema>;

/** Live ephemeral crowd reactions sent from phones to the room & TV stage. */
export const ReactionKindSchema = z.enum([
  "fire",
  "laugh",
  "cap",
  "clap",
  "shock",
  "crown",
  "boom",
  "ehee",
  "quiet",
  "haveit",
  "win",
  "problems",
]);
export type ReactionKind = z.infer<typeof ReactionKindSchema>;

/* -------------------------------------------------------------------------- */
/* Club profiles & leaderboards                                               */
/* -------------------------------------------------------------------------- */

export const ClubProfilePublicSchema = z.object({
  id: z.string(),
  handle: z.string(),
  displayName: z.string(),
  avatarColor: AvatarColorSchema,
  avatarIcon: AvatarIconSchema,
  createdAt: z.number(),
});
export type ClubProfilePublic = z.infer<typeof ClubProfilePublicSchema>;

export const ClubGameStatSchema = z.object({
  gameId: z.string(),
  gamesPlayed: z.number(),
  wins: z.number(),
  podiums: z.number(),
  bestScore: z.number(),
});
export type ClubGameStat = z.infer<typeof ClubGameStatSchema>;

export const ClubLeaderboardEntrySchema = z.object({
  profileId: z.string(),
  handle: z.string(),
  displayName: z.string(),
  avatarColor: AvatarColorSchema,
  avatarIcon: AvatarIconSchema,
  gamesPlayed: z.number(),
  wins: z.number(),
  podiums: z.number(),
  sessionCrowns: z.number(),
  totalSessionPoints: z.number(),
  winRate: z.number(),
  gameBreakdown: z.array(ClubGameStatSchema),
});
export type ClubLeaderboardEntry = z.infer<typeof ClubLeaderboardEntrySchema>;

/* -------------------------------------------------------------------------- */
/* Room participants                                                          */
/* -------------------------------------------------------------------------- */

export const ParticipantPublicSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  avatarColor: AvatarColorSchema,
  avatarIcon: AvatarIconSchema,
  isGm: z.boolean(),
  isHost: z.boolean().optional(),
  gmMode: GmModeSchema,
  connected: z.boolean(),
  sessionPoints: z.number(),
  clubProfileId: z.string().nullable(),
  clubHandle: z.string().nullable(),
  joinedAt: z.number(),
});
export type ParticipantPublic = z.infer<typeof ParticipantPublicSchema>;

/* -------------------------------------------------------------------------- */
/* Game manifests                                                             */
/* -------------------------------------------------------------------------- */

export const GameManifestSchema = z.object({
  id: z.string(),
  name: z.string(),
  tagline: z.string(),
  description: z.string(),
  icon: z.string(),
  accentColor: z.string(),
  minPlayers: z.number().int().min(1),
  maxPlayers: z.number().int().min(1),
  supportsLeaderboard: z.boolean(),
  supportsTeams: z.boolean(),
  supportsBigScreen: z.boolean(),
  supportsPlayingGm: z.boolean(),
  rules: z.array(z.string()).optional(),
});
export type GameManifest = z.infer<typeof GameManifestSchema>;

/* -------------------------------------------------------------------------- */
/* Leaderboards                                                               */
/* -------------------------------------------------------------------------- */

const LeaderboardMetaValueSchema = z.union([z.string(), z.number(), z.boolean()]);

export const LeaderboardEntrySchema = z.object({
  id: z.string(),
  label: z.string(),
  avatarColor: AvatarColorSchema.optional(),
  avatarIcon: AvatarIconSchema.optional(),
  teamId: z.string().optional(),
  teamName: z.string().optional(),
  teamColor: z.string().optional(),
  score: z.number(),
  delta: z.number(),
  rank: z.number(),
  previousRank: z.number().optional(),
  streak: z.number().optional(),
  badge: z.string().optional(),
  memberIds: z.array(z.string()).optional(),
  meta: z.record(LeaderboardMetaValueSchema).optional(),
});
export type LeaderboardEntry = z.infer<typeof LeaderboardEntrySchema>;

export const LeaderboardSnapshotSchema = z.object({
  title: z.string(),
  subtitle: z.string().optional(),
  unit: z.string(),
  mode: z.enum(["individual", "team"]),
  entries: z.array(LeaderboardEntrySchema),
  secondaryTitle: z.string().optional(),
  secondaryEntries: z.array(LeaderboardEntrySchema).optional(),
});
export type LeaderboardSnapshot = z.infer<typeof LeaderboardSnapshotSchema>;

export const SessionLeaderboardEntrySchema = z.object({
  participantId: z.string(),
  nickname: z.string(),
  avatarColor: AvatarColorSchema,
  avatarIcon: AvatarIconSchema,
  clubProfileId: z.string().nullable(),
  sessionPoints: z.number(),
  gamesPlayed: z.number(),
  wins: z.number(),
  lastGameDelta: z.number(),
  rank: z.number(),
  winStreak: z.number().int().min(0).optional(),
  previousRank: z.number().int().min(1).optional(),
});
export type SessionLeaderboardEntry = z.infer<typeof SessionLeaderboardEntrySchema>;

export const SessionTeamLeaderboardEntrySchema = z.object({
  teamId: z.string(),
  teamName: z.string(),
  color: AvatarColorSchema,
  memberIds: z.array(z.string()),
  sessionPoints: z.number(),
  gamesPlayed: z.number(),
  wins: z.number(),
  lastGameDelta: z.number(),
  rank: z.number(),
});
export type SessionTeamLeaderboardEntry = z.infer<typeof SessionTeamLeaderboardEntrySchema>;

/* -------------------------------------------------------------------------- */
/* Room-wide persistent teams                                                 */
/* -------------------------------------------------------------------------- */

export const RoomTeamSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(28),
  color: AvatarColorSchema,
  memberIds: z.array(z.string()),
});
export type RoomTeam = z.infer<typeof RoomTeamSchema>;

export const RoomTeamsStateSchema = z.object({
  enabled: z.boolean().default(false),
  teamCount: z.number().int().min(2).max(4).default(2),
  teams: z.array(RoomTeamSchema).default([]),
});
export type RoomTeamsState = z.infer<typeof RoomTeamsStateSchema>;

/* -------------------------------------------------------------------------- */
/* Timers                                                                     */
/* -------------------------------------------------------------------------- */

export const ActiveTimerPublicSchema = z.object({
  timerId: z.string(),
  label: z.string().optional(),
  startedAt: z.number(),
  endsAt: z.number(),
  durationMs: z.number(),
  paused: z.boolean(),
  remainingMs: z.number(),
});
export type ActiveTimerPublic = z.infer<typeof ActiveTimerPublicSchema>;

/* -------------------------------------------------------------------------- */
/* Room state                                                                 */
/* -------------------------------------------------------------------------- */

export const ReactionAudioModeSchema = z.enum(["tv_only", "all_devices"]);
export type ReactionAudioMode = z.infer<typeof ReactionAudioModeSchema>;

export const ReactionAudioTargetSchema = z.enum(["stage", "all"]);
export type ReactionAudioTarget = z.infer<typeof ReactionAudioTargetSchema>;

export const RoomStatePublicSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  status: RoomStatusSchema,
  sessionScoringMode: SessionScoringModeSchema,
  participants: z.array(ParticipantPublicSchema),
  activeGameId: z.string().nullable(),
  selectedGameId: z.string().nullable(),
  selectedGameConfig: z.unknown(),
  gameHistoryCount: z.number(),
  createdAt: z.number(),
  hostParticipantId: z.string().nullable().optional(),
  roomTeams: RoomTeamsStateSchema.default({ enabled: false, teamCount: 2, teams: [] }),
  allGmsDisconnectedSince: z.number().nullable().optional(),
  /** True while at least one Big Screen TV Stage socket is connected to this room. */
  stageConnected: z.boolean().default(false),
  /** Per-room GM preference: when a TV is connected, play hype sounds on TV only or TV + all phones. */
  reactionAudioMode: ReactionAudioModeSchema.default("tv_only"),
  /** Grace window (ms) players must wait before claiming GM after every GM disconnects. */
  gmClaimGraceMs: z.number().optional(),
  /** Server clock at the moment this state was built, so clients can align countdowns. */
  serverNow: z.number().optional(),
});
export type RoomStatePublic = z.infer<typeof RoomStatePublicSchema>;
