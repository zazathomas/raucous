import type {
  ClubAuthResponse,
  ClubLeaderboardEntry,
  ClubProfilePublic,
  ContentPackFull,
  ContentPackMeta,
  CreateClubProfileRequest,
  CreatePackRequest,
  CreateRoomRequest,
  CreateRoomResponse,
  GameManifest,
  ImportPackRequest,
  JoinRoomRequest,
  JoinRoomResponse,
  LoginClubProfileRequest,
  RoomPreviewResponse,
  UpdatePackRequest,
} from "@raucous/shared";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export interface ClubProfileStatsResponse {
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

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  token?: string | null;
  query?: Record<string, string | undefined>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function buildUrl(path: string, query?: Record<string, string | undefined>): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "http://localhost";
  const params = new URLSearchParams();
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== "") {
        params.set(key, value);
      }
    }
  }
  const qs = params.toString();
  return origin + path + (qs ? "?" + qs : "");
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, token, query } = options;
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = "Bearer " + token;
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    const message =
      error instanceof Error && error.message ? error.message : "Could not reach the game server.";
    throw new ApiError(message, 0, "NETWORK_ERROR");
  }

  let payload: unknown = null;
  const text = await response.text();
  if (text.length > 0) {
    try {
      payload = JSON.parse(text) as unknown;
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const record = isRecord(payload) ? payload : null;
    const message =
      (record && typeof record.error === "string" && record.error) ||
      (record && typeof record.message === "string" && record.message) ||
      "Request failed with status " + response.status + ".";
    const code =
      (record && typeof record.code === "string" && record.code) ||
      (response.status === 404 ? "NOT_FOUND" : "ERROR");
    throw new ApiError(message, response.status, code);
  }

  return payload as T;
}

/* -------------------------------------------------------------------------- */
/* Games                                                                      */
/* -------------------------------------------------------------------------- */

export async function fetchGames(): Promise<GameManifest[]> {
  const data = await request<{ games?: GameManifest[] }>("/api/games");
  const games = isRecord(data) ? data.games : undefined;
  return Array.isArray(games) ? games : [];
}

/* -------------------------------------------------------------------------- */
/* Rooms                                                                      */
/* -------------------------------------------------------------------------- */

export async function createRoom(req: CreateRoomRequest): Promise<CreateRoomResponse> {
  return request<CreateRoomResponse>("/api/rooms", { method: "POST", body: req });
}

export async function fetchRoomPreview(code: string): Promise<RoomPreviewResponse> {
  return request<RoomPreviewResponse>("/api/rooms/" + encodeURIComponent(code));
}

export async function joinRoom(code: string, req: JoinRoomRequest): Promise<JoinRoomResponse> {
  return request<JoinRoomResponse>("/api/rooms/" + encodeURIComponent(code) + "/join", {
    method: "POST",
    body: req,
  });
}

/* -------------------------------------------------------------------------- */
/* Content packs                                                              */
/* -------------------------------------------------------------------------- */

export async function fetchPacks(gameId?: string): Promise<ContentPackMeta[]> {
  const data = await request<{ packs?: ContentPackMeta[] }>("/api/packs", {
    query: { gameId },
  });
  const packs = isRecord(data) ? data.packs : undefined;
  return Array.isArray(packs) ? packs : [];
}

export async function fetchPack(id: string): Promise<ContentPackFull> {
  return request<ContentPackFull>("/api/packs/" + encodeURIComponent(id));
}

export async function createPack(req: CreatePackRequest): Promise<ContentPackFull> {
  return request<ContentPackFull>("/api/packs", { method: "POST", body: req });
}

export async function updatePack(
  id: string,
  req: UpdatePackRequest,
  token?: string | null,
): Promise<ContentPackFull> {
  return request<ContentPackFull>("/api/packs/" + encodeURIComponent(id), {
    method: "PUT",
    body: req,
    token,
  });
}

export async function deletePack(id: string, token?: string | null): Promise<void> {
  await request<{ ok?: boolean }>("/api/packs/" + encodeURIComponent(id), {
    method: "DELETE",
    token,
  });
}

export async function importPack(req: ImportPackRequest): Promise<ContentPackFull> {
  return request<ContentPackFull>("/api/packs/import", { method: "POST", body: req });
}

/* -------------------------------------------------------------------------- */
/* Club profiles & leaderboard                                                */
/* -------------------------------------------------------------------------- */

export async function createClubProfile(
  req: CreateClubProfileRequest,
): Promise<ClubAuthResponse> {
  return request<ClubAuthResponse>("/api/club/profiles", { method: "POST", body: req });
}

export async function loginClubProfile(req: LoginClubProfileRequest): Promise<ClubAuthResponse> {
  return request<ClubAuthResponse>("/api/club/login", { method: "POST", body: req });
}

export async function fetchClubMe(token: string): Promise<ClubProfilePublic | null> {
  if (!token) return null;
  const data = await request<{ profile?: ClubProfilePublic | null }>("/api/club/me", { token });
  const profile = isRecord(data) ? data.profile : null;
  return profile ?? null;
}

export async function fetchClubLeaderboard(): Promise<ClubLeaderboardEntry[]> {
  const data = await request<{ leaderboard?: ClubLeaderboardEntry[] }>("/api/club/leaderboard");
  const leaderboard = isRecord(data) ? data.leaderboard : undefined;
  return Array.isArray(leaderboard) ? leaderboard : [];
}

export async function fetchClubProfileStats(id: string): Promise<ClubProfileStatsResponse> {
  return request<ClubProfileStatsResponse>(
    "/api/club/profiles/" + encodeURIComponent(id) + "/stats",
  );
}

/* -------------------------------------------------------------------------- */
/* Big Screen TV pairing                                                      */
/* -------------------------------------------------------------------------- */

export interface TvPairStatusResponse {
  ok: boolean;
  tvCode: string;
  connected: boolean;
}

export interface TvPairRoomResponse {
  ok: boolean;
  tvCode: string;
  roomCode: string;
  roomName: string;
}

export async function fetchTvStatus(tvCode: string): Promise<TvPairStatusResponse> {
  return request<TvPairStatusResponse>("/api/tv/" + encodeURIComponent(tvCode));
}

export async function pairTvWithRoom(
  tvCode: string,
  roomCode: string,
): Promise<TvPairRoomResponse> {
  return request<TvPairRoomResponse>(
    "/api/tv/" + encodeURIComponent(tvCode) + "/pair",
    {
      method: "POST",
      body: { roomCode },
    },
  );
}
