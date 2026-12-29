import {
  AvatarColorSchema,
  AvatarIconSchema,
  ClubProfilePublicSchema,
  isValidRoomCode,
  normalizeRoomCode,
} from "@raucous/shared";
import type { AvatarColorId, AvatarIconId, ClubProfilePublic } from "@raucous/shared";

export interface StoredRoomSession {
  roomCode: string;
  roomId: string;
  participantId: string;
  deviceToken: string;
  savedAt: number;
  roomName?: string;
  isGm?: boolean;
}

export interface StoredIdentity {
  nickname: string;
  avatarColor: AvatarColorId;
  avatarIcon: AvatarIconId;
}

export interface StoredClubAuth {
  profile: ClubProfilePublic;
  token: string;
}

export type RaucousThemeId = "clubhouse" | "riso";

const PREFIX = "raucous:v1:";
const LEGACY_PREFIX = "gaggle:v1:";
const ROOM_PREFIX = PREFIX + "room:";
const IDENTITY_KEY = PREFIX + "identity";
const CLUB_AUTH_KEY = PREFIX + "club-auth";
const SOUND_MUTED_KEY = PREFIX + "sound-muted";
export const THEME_STORAGE_KEY = PREFIX + "theme";
const LAST_TV_ROOM_KEY = PREFIX + "last-tv-room";

let cachedStorage: Storage | null | undefined;

function getStorage(): Storage | null {
  if (cachedStorage !== undefined) {
    return cachedStorage;
  }
  try {
    if (typeof window === "undefined") {
      cachedStorage = null;
      return null;
    }
    const storage = window.localStorage;
    const probe = PREFIX + "probe";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    migrateLegacyKeys(storage);
    cachedStorage = storage;
    return storage;
  } catch {
    cachedStorage = null;
    return null;
  }
}

/**
 * One-way migration from the legacy `gaggle:v1:*` keys to `raucous:v1:*` so
 * existing players keep their theme, saved seats, and Club Profile login.
 */
function migrateLegacyKeys(storage: Storage): void {
  try {
    const legacyKeys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith(LEGACY_PREFIX)) legacyKeys.push(key);
    }
    for (const legacyKey of legacyKeys) {
      const nextKey = PREFIX + legacyKey.slice(LEGACY_PREFIX.length);
      const legacyValue = storage.getItem(legacyKey);
      if (legacyValue !== null && storage.getItem(nextKey) === null) {
        storage.setItem(nextKey, legacyValue);
      }
      storage.removeItem(legacyKey);
    }
  } catch {
    /* Migration is best-effort; never block storage access. */
  }
}

function readJson(key: string): unknown {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    /* Storage full or unavailable — ignore. */
  }
}

function removeKey(key: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

/* -------------------------------------------------------------------------- */
/* Room sessions                                                              */
/* -------------------------------------------------------------------------- */

export function getRoomSession(code: string): StoredRoomSession | null {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  const raw = readJson(ROOM_PREFIX + normalized);
  if (!isRecord(raw)) return null;
  const { roomCode, roomId, participantId, deviceToken, savedAt, roomName, isGm } = raw;
  if (
    typeof roomCode !== "string" ||
    typeof roomId !== "string" ||
    typeof participantId !== "string" ||
    typeof deviceToken !== "string" ||
    typeof savedAt !== "number"
  ) {
    return null;
  }
  return {
    roomCode,
    roomId,
    participantId,
    deviceToken,
    savedAt,
    ...(typeof roomName === "string" && roomName.length > 0 ? { roomName } : {}),
    ...(typeof isGm === "boolean" ? { isGm } : {}),
  };
}

export function saveRoomSession(code: string, session: StoredRoomSession): void {
  const normalized = normalizeCode(code || session.roomCode);
  if (!normalized) return;
  const payload: StoredRoomSession = {
    roomCode: normalizeCode(session.roomCode || normalized),
    roomId: session.roomId,
    participantId: session.participantId,
    deviceToken: session.deviceToken,
    savedAt: session.savedAt,
    ...(typeof session.roomName === "string" && session.roomName.length > 0
      ? { roomName: session.roomName }
      : {}),
    ...(typeof session.isGm === "boolean" ? { isGm: session.isGm } : {}),
  };
  writeJson(ROOM_PREFIX + normalized, payload);
}

export function clearRoomSession(code: string): void {
  const normalized = normalizeCode(code);
  if (!normalized) return;
  removeKey(ROOM_PREFIX + normalized);
}

export function listRecentRoomSessions(): StoredRoomSession[] {
  const storage = getStorage();
  if (!storage) return [];
  const sessions: StoredRoomSession[] = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (!key || !key.startsWith(ROOM_PREFIX)) continue;
      const code = key.slice(ROOM_PREFIX.length);
      const session = getRoomSession(code);
      if (session) sessions.push(session);
    }
  } catch {
    return [];
  }
  return sessions.sort((a, b) => b.savedAt - a.savedAt);
}

export function getLastTvRoomCode(): string | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(LAST_TV_ROOM_KEY);
    if (!raw) return null;
    const normalized = normalizeRoomCode(raw);
    return isValidRoomCode(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

export function saveLastTvRoomCode(code: string): void {
  const normalized = normalizeRoomCode(code);
  if (!isValidRoomCode(normalized)) return;
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(LAST_TV_ROOM_KEY, normalized);
  } catch {
    /* ignore */
  }
}

/* -------------------------------------------------------------------------- */
/* Player identity                                                            */
/* -------------------------------------------------------------------------- */

export function getSavedIdentity(): StoredIdentity | null {
  const raw = readJson(IDENTITY_KEY);
  if (!isRecord(raw)) return null;
  const { nickname, avatarColor, avatarIcon } = raw;
  if (typeof nickname !== "string" || nickname.trim().length === 0) return null;
  const color = AvatarColorSchema.safeParse(avatarColor);
  const icon = AvatarIconSchema.safeParse(avatarIcon);
  if (!color.success || !icon.success) return null;
  return { nickname, avatarColor: color.data, avatarIcon: icon.data };
}

export function saveIdentity(identity: StoredIdentity): void {
  writeJson(IDENTITY_KEY, {
    nickname: identity.nickname,
    avatarColor: identity.avatarColor,
    avatarIcon: identity.avatarIcon,
  });
}

/* -------------------------------------------------------------------------- */
/* Club profile auth                                                          */
/* -------------------------------------------------------------------------- */

export function getSavedClubAuth(): StoredClubAuth | null {
  const raw = readJson(CLUB_AUTH_KEY);
  if (!isRecord(raw)) return null;
  const { profile, token } = raw;
  if (typeof token !== "string" || token.length === 0) return null;
  const parsed = ClubProfilePublicSchema.safeParse(profile);
  if (!parsed.success) return null;
  return { profile: parsed.data, token };
}

export function saveClubAuth(auth: StoredClubAuth): void {
  writeJson(CLUB_AUTH_KEY, { profile: auth.profile, token: auth.token });
}

export function clearClubAuth(): void {
  removeKey(CLUB_AUTH_KEY);
}

/* -------------------------------------------------------------------------- */
/* Sound preference                                                           */
/* -------------------------------------------------------------------------- */

export function getSoundMuted(): boolean {
  const storage = getStorage();
  if (!storage) return false;
  try {
    return storage.getItem(SOUND_MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSoundMuted(muted: boolean): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    if (muted) storage.setItem(SOUND_MUTED_KEY, "1");
    else storage.removeItem(SOUND_MUTED_KEY);
  } catch {
    /* ignore */
  }
}

/* -------------------------------------------------------------------------- */
/* Visual theme preference                                                    */
/* -------------------------------------------------------------------------- */

export function parseRaucousTheme(raw: string | null | undefined): RaucousThemeId {
  return raw === "clubhouse" ? "clubhouse" : "riso";
}

export function getSavedTheme(): RaucousThemeId {
  const storage = getStorage();
  if (!storage) return "riso";
  try {
    return parseRaucousTheme(storage.getItem(THEME_STORAGE_KEY));
  } catch {
    return "riso";
  }
}

export function saveTheme(theme: RaucousThemeId): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* ignore */
  }
}
