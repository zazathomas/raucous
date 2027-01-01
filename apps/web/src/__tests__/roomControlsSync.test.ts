import { describe, expect, it } from "vitest";

import { advanceRoomControlsSync } from "../lib/roomControlsSync";
import type { RoomControlsSyncCursor } from "../lib/roomControlsSync";

describe("Room Controls sync cursor (WEB-P3-03)", () => {
  it("syncs only when the controls open or the participant id changes", () => {
    let prev: RoomControlsSyncCursor = { wasOpen: false, selfId: "p1" };

    const echoed = advanceRoomControlsSync(prev, true, "p1");
    expect(echoed.shouldSync).toBe(true);
    prev = echoed.cursor;

    // Server field echoes while already open must not clobber drafts.
    const sameSession = advanceRoomControlsSync(prev, true, "p1");
    expect(sameSession.shouldSync).toBe(false);
    prev = sameSession.cursor;

    // A different seat id re-seeds the drafts.
    const switchedSeat = advanceRoomControlsSync(prev, true, "p2");
    expect(switchedSeat.shouldSync).toBe(true);
    prev = switchedSeat.cursor;

    // Closing never syncs; reopening does.
    const closed = advanceRoomControlsSync(prev, false, "p2");
    expect(closed.shouldSync).toBe(false);
    prev = closed.cursor;
    expect(advanceRoomControlsSync(prev, true, "p2").shouldSync).toBe(true);
  });

  it("syncs when the participant id arrives after the controls opened", () => {
    const openedWithoutSeat = advanceRoomControlsSync(
      { wasOpen: false, selfId: null },
      true,
      null,
    );
    expect(openedWithoutSeat.shouldSync).toBe(true);
    const seatArrives = advanceRoomControlsSync(openedWithoutSeat.cursor, true, "p1");
    expect(seatArrives.shouldSync).toBe(true);
  });
});
