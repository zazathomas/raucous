import { z } from "zod";

import {
  ActiveTimerPublicSchema,
  ClubProfilePublicSchema,
  GameManifestSchema,
  GmModeSchema,
  LeaderboardSnapshotSchema,
  ReactionAudioModeSchema,
  ReactionAudioTargetSchema,
  ReactionKindSchema,
  RoomStatePublicSchema,
  RoomStatusSchema,
  SessionLeaderboardEntrySchema,
  SessionScoringModeSchema,
  SessionTeamLeaderboardEntrySchema,
  SoundCueSchema,
} from "./domain.js";
import { isValidRoomCode, normalizeRoomCode } from "./helpers.js";
import { AvatarColorSchema, AvatarIconSchema } from "./presets.js";

/* -------------------------------------------------------------------------- */
/* Viewer identity & active game                                              */
/* -------------------------------------------------------------------------- */

/**
 * Who is looking at a room. A participant sits at the table (and may hold the
 * GM role); a stage is the shared big screen, which never acts on its own.
 */
export const ViewerSelfSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("participant"),
    participantId: z.string(),
    isGm: z.boolean(),
    gmMode: GmModeSchema,
  }),
  z.object({
    kind: z.literal("stage"),
  }),
]);
export type ViewerSelf = z.infer<typeof ViewerSelfSchema>;

export const ActiveGamePublicSchema = z.object({
  gameId: z.string(),
  manifest: GameManifestSchema,
  view: z.unknown(),
  leaderboard: LeaderboardSnapshotSchema.nullable(),
  isFinished: z.boolean(),
  timers: z.array(ActiveTimerPublicSchema),
});
export type ActiveGamePublic = z.infer<typeof ActiveGamePublicSchema>;

/* -------------------------------------------------------------------------- */
/* Client -> server messages                                                  */
/* -------------------------------------------------------------------------- */

export const ClientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ping") }),
  z.object({
    type: z.literal("room:update_settings"),
    name: z.string().min(1).max(60).optional(),
    sessionScoringMode: SessionScoringModeSchema.optional(),
  }),
  z.object({
    type: z.literal("room:update_teams"),
    enabled: z.boolean().optional(),
    teamCount: z.number().int().min(2).max(4).optional(),
    teamNames: z.array(z.string().min(1).max(28)).optional(),
    assignments: z.record(z.string(), z.string()).optional(),
    shuffle: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("room:set_gm"),
    targetParticipantId: z.string(),
    isGm: z.boolean(),
  }),
  z.object({
    type: z.literal("room:set_gm_mode"),
    gmMode: GmModeSchema,
  }),
  z.object({
    type: z.literal("room:claim_gm"),
  }),
  z.object({
    type: z.literal("room:kick_participant"),
    targetParticipantId: z.string(),
  }),
  z.object({
    type: z.literal("room:select_game"),
    gameId: z.string(),
    config: z.unknown().optional(),
  }),
  z.object({
    type: z.literal("room:update_game_config"),
    config: z.unknown(),
  }),
  z.object({
    type: z.literal("room:start_game"),
    gameId: z.string().optional(),
    config: z.unknown().optional(),
  }),
  z.object({
    type: z.literal("room:end_game"),
    returnToLobby: z.boolean().optional(),
    commitScores: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("room:close_room"),
  }),
  z.object({
    type: z.literal("room:update_profile"),
    nickname: z.string().min(1).max(24).optional(),
    avatarColor: AvatarColorSchema.optional(),
    avatarIcon: AvatarIconSchema.optional(),
    clubProfileToken: z.string().nullable().optional(),
  }),
  z.object({
    type: z.literal("room:react"),
    reaction: ReactionKindSchema,
  }),
  z.object({
    type: z.literal("room:set_reaction_audio_mode"),
    mode: ReactionAudioModeSchema,
  }),
  z.object({
    type: z.literal("room:spin_wheel"),
    gameIds: z.array(z.string().min(1)).min(2).max(16).optional(),
  }),
  z.object({
    type: z.literal("game:action"),
    action: z.unknown(),
  }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

/* -------------------------------------------------------------------------- */
/* Server -> client messages                                                  */
/* -------------------------------------------------------------------------- */

export const ServerMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("pong"),
    /** Optional so edge auto-pong frames (`{"type":"pong"}`) strictly conform. */
    serverNow: z.number().optional(),
  }),
  z.object({
    type: z.literal("room:snapshot"),
    room: RoomStatePublicSchema,
    self: ViewerSelfSchema,
    availableGames: z.array(GameManifestSchema),
    sessionLeaderboard: z.array(SessionLeaderboardEntrySchema),
    sessionTeamLeaderboard: z.array(SessionTeamLeaderboardEntrySchema).optional(),
    activeGame: ActiveGamePublicSchema.nullable(),
    serverNow: z.number(),
  }),
  z.object({
    type: z.literal("game:update"),
    gameId: z.string(),
    view: z.unknown(),
    leaderboard: LeaderboardSnapshotSchema.nullable(),
    isFinished: z.boolean(),
    timers: z.array(ActiveTimerPublicSchema),
    serverNow: z.number(),
  }),
  z.object({
    type: z.literal("cue:sound"),
    cue: SoundCueSchema,
  }),
  z.object({
    type: z.literal("room:toast"),
    level: z.enum(["info", "success", "warning", "error"]),
    message: z.string(),
  }),
  z.object({
    type: z.literal("room:reaction"),
    id: z.string(),
    participantId: z.string(),
    nickname: z.string(),
    avatarColor: AvatarColorSchema,
    avatarIcon: AvatarIconSchema,
    reaction: ReactionKindSchema,
    timestamp: z.number(),
    /** Authoritative audio route: "stage" = TV only (phones stay quiet); "all" = TV + all phones. */
    audioTarget: ReactionAudioTargetSchema.optional(),
  }),
  z.object({
    type: z.literal("room:wheel_spin"),
    spinId: z.string(),
    candidates: z.array(z.string()),
    winnerGameId: z.string(),
    startedAt: z.number(),
    durationMs: z.number(),
    triggeredBy: z.string(),
  }),
  z.object({
    type: z.literal("error"),
    code: z.string(),
    message: z.string(),
  }),
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;

/* -------------------------------------------------------------------------- */
/* REST: rooms                                                                */
/* -------------------------------------------------------------------------- */

const NicknameSchema = z.string().trim().min(1).max(24);

const OptionalCustomRoomCodeSchema = z
  .string()
  .trim()
  .optional()
  .transform((value) => {
    if (value === undefined || value === "") return undefined;
    return normalizeRoomCode(value);
  })
  .refine(
    (value) => value === undefined || isValidRoomCode(value),
    "Room code must be 4 to 10 letters or numbers.",
  );

export const CreateRoomRequestSchema = z.object({
  roomName: z.string().trim().min(1).max(60).optional(),
  roomCode: OptionalCustomRoomCodeSchema,
  nickname: NicknameSchema,
  avatarColor: AvatarColorSchema.optional(),
  avatarIcon: AvatarIconSchema.optional(),
  clubProfileToken: z.string().optional(),
  sessionScoringMode: SessionScoringModeSchema.optional(),
});
export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;

export const CreateRoomResponseSchema = z.object({
  roomCode: z.string(),
  roomId: z.string(),
  participantId: z.string(),
  deviceToken: z.string(),
});
export type CreateRoomResponse = z.infer<typeof CreateRoomResponseSchema>;

export const JoinRoomRequestSchema = z.object({
  nickname: NicknameSchema.optional(),
  avatarColor: AvatarColorSchema.optional(),
  avatarIcon: AvatarIconSchema.optional(),
  deviceToken: z.string().optional(),
  clubProfileToken: z.string().optional(),
});
export type JoinRoomRequest = z.infer<typeof JoinRoomRequestSchema>;

export const JoinRoomResponseSchema = z.object({
  roomCode: z.string(),
  roomId: z.string(),
  participantId: z.string(),
  deviceToken: z.string(),
  reconnected: z.boolean(),
});
export type JoinRoomResponse = z.infer<typeof JoinRoomResponseSchema>;

export const RoomPreviewResponseSchema = z.object({
  code: z.string(),
  name: z.string(),
  status: RoomStatusSchema,
  participantCount: z.number(),
  activeGameName: z.string().nullable(),
});
export type RoomPreviewResponse = z.infer<typeof RoomPreviewResponseSchema>;

/* -------------------------------------------------------------------------- */
/* REST: club profiles                                                        */
/* -------------------------------------------------------------------------- */

export const CLUB_HANDLE_PATTERN = /^[a-zA-Z0-9_-]{2,20}$/;
export const CLUB_PIN_PATTERN = /^\d{4}$/;

export const CreateClubProfileRequestSchema = z.object({
  handle: z.string().regex(CLUB_HANDLE_PATTERN, "Handle must be 2-20 letters, numbers, _ or -"),
  displayName: z.string().trim().min(1).max(24),
  pin: z.string().regex(CLUB_PIN_PATTERN, "PIN must be 4 digits"),
  avatarColor: AvatarColorSchema.optional(),
  avatarIcon: AvatarIconSchema.optional(),
});
export type CreateClubProfileRequest = z.infer<typeof CreateClubProfileRequestSchema>;

export const LoginClubProfileRequestSchema = z.object({
  handle: z.string().min(2).max(20),
  pin: z.string().regex(CLUB_PIN_PATTERN, "PIN must be 4 digits"),
});
export type LoginClubProfileRequest = z.infer<typeof LoginClubProfileRequestSchema>;

export const ClubAuthResponseSchema = z.object({
  profile: ClubProfilePublicSchema,
  token: z.string(),
});
export type ClubAuthResponse = z.infer<typeof ClubAuthResponseSchema>;
