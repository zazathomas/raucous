export interface RoomControlsSyncCursor {
  wasOpen: boolean;
  selfId: string | null;
}

/**
 * Decides whether the Room Controls drafts should re-seed from the server.
 * Inside the same open session, server field echoes must not clobber drafts.
 */
export function advanceRoomControlsSync(
  prev: RoomControlsSyncCursor,
  controlsOpen: boolean,
  selfId: string | null,
): { cursor: RoomControlsSyncCursor; shouldSync: boolean } {
  const justOpened = controlsOpen && !prev.wasOpen;
  const selfChanged = prev.selfId !== selfId;
  return {
    cursor: { wasOpen: controlsOpen, selfId },
    shouldSync: controlsOpen && (justOpened || selfChanged),
  };
}
