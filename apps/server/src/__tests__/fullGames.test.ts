import type { BanterView } from "@raucous/game-banter/shared";
import type { CharadesView } from "@raucous/game-charades/shared";
import type { DebateView } from "@raucous/game-debate/shared";
import type { DoodleDriftView } from "@raucous/game-doodledrift/shared";
import type { DoOrDrinkView } from "@raucous/game-doordrink/shared";
import type { ImposterView } from "@raucous/game-imposter/shared";
import type { LastPeekView } from "@raucous/game-lastpeek/shared";
import type { NaWhoView } from "@raucous/game-nawho/shared";
import type { NpatView } from "@raucous/game-npat/shared";
import type {
  RiddlesPlayerView,
  RiddlesStageView,
} from "@raucous/game-riddles/shared";
import type { TabooView } from "@raucous/game-taboo/shared";
import type { TriviaView } from "@raucous/game-trivia/shared";
import type { WavelengthView } from "@raucous/game-wavelength/shared";
import {
  findWordPathOnBoard,
  type WordShakeView,
} from "@raucous/game-wordshake/shared";
import { solveWordShakeBoard } from "@raucous/game-wordshake/server";
import type {
  ClientMessage,
  ClubAuthResponse,
  ClubLeaderboardEntry,
  ContentPackFull,
  ContentPackMeta,
  CreateRoomResponse,
  GameManifest,
  JoinRoomResponse,
  ServerMessage,
} from "@raucous/shared";
import { computePlacementPoints } from "@raucous/shared";
import { afterEach, describe, expect, it } from "vitest";

import { createApp, type CreateAppResult } from "../app.js";
import { createDefaultServerRegistry, DEFAULT_BUILTIN_PACKS } from "../registry.js";

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}: ${await res.text()}`);
  }
  return (await res.json()) as T;
}

interface TestSocket {
  ws: WebSocket;
  messages: ServerMessage[];
  send: (msg: ClientMessage) => void;
  waitFor: <T extends ServerMessage>(
    predicate: (msg: ServerMessage) => msg is T,
    timeoutMs?: number,
  ) => Promise<T>;
  close: () => Promise<void>;
}

async function connectWs(url: string): Promise<TestSocket> {
  const ws = new WebSocket(url);
  const messages: ServerMessage[] = [];
  const waiters: Array<{
    predicate: (m: ServerMessage) => boolean;
    resolve: (m: ServerMessage) => void;
    reject: (e: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  ws.addEventListener("message", (event) => {
    const parsed = JSON.parse(String(event.data)) as ServerMessage;
    messages.push(parsed);
    for (let i = waiters.length - 1; i >= 0; i -= 1) {
      const w = waiters[i];
      if (w && w.predicate(parsed)) {
        clearTimeout(w.timer);
        waiters.splice(i, 1);
        w.resolve(parsed);
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    ws.addEventListener("open", () => resolve(), { once: true });
    ws.addEventListener("error", () => reject(new Error(`WS failed to open: ${url}`)), {
      once: true,
    });
  });

  return {
    ws,
    messages,
    send(msg: ClientMessage) {
      ws.send(JSON.stringify(msg));
    },
    waitFor<T extends ServerMessage>(
      predicate: (msg: ServerMessage) => msg is T,
      timeoutMs = 5000,
    ): Promise<T> {
      const existing = messages.find(predicate);
      if (existing) {
        messages.splice(messages.indexOf(existing), 1);
        return Promise.resolve(existing);
      }
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`Timed out waiting for WS message (${timeoutMs}ms)`));
        }, timeoutMs);
        waiters.push({
          predicate,
          resolve: (m) => {
            const idx = messages.indexOf(m);
            if (idx >= 0) messages.splice(idx, 1);
            resolve(m as T);
          },
          reject,
          timer,
        });
      });
    },
    async close() {
      if (ws.readyState === WebSocket.CLOSED) return;
      await new Promise<void>((resolve) => {
        ws.addEventListener("close", () => resolve(), { once: true });
        ws.close();
      });
    },
  };
}

async function waitForAllGameUpdates<TView>(
  sockets: TestSocket[],
  predicate: (view: TView) => boolean,
): Promise<Array<Extract<ServerMessage, { type: "game:update" }>>> {
  return Promise.all(
    sockets.map((sock) =>
      sock.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && predicate(m.view as TView),
      ),
    ),
  );
}

describe("Full Game Night Integration (All 14 Games + 3-Tier Leaderboards)", () => {
  let instance: CreateAppResult | null = null;
  const openSockets: TestSocket[] = [];

  afterEach(async () => {
    for (const sock of openSockets.splice(0)) {
      await sock.close();
    }
    if (instance) {
      await instance.app.close();
      instance = null;
    }
  });

  it("runs a multi-game club night (Trivia -> Charades) in one room with zero secret leaks and 3-tier leaderboards", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-full-game-night",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    // 1. Verify games & built-in packs seeded
    // (9 Trivia + 6 Charades + 4 Imposter + 4 Debate + 5 NPAT + 4 Taboo + 4 Most Likely To + 6 Banter Battle + 4 Do or Drink + 5 On The Dial + 4 Word Shake + 6 Riddle Me This + 2 Last Peek + 2 Doodle Drift = 65)
    const gamesRes = await fetchJson<{ games: GameManifest[] }>(`${address}/api/games`);
    expect(gamesRes.games.map((g) => g.id)).toEqual([
      "trivia",
      "charades",
      "imposter",
      "debate",
      "npat",
      "taboo",
      "nawho",
      "banter",
      "doordrink",
      "wavelength",
      "wordshake",
      "riddles",
      "lastpeek",
      "doodledrift",
    ]);

    const packsRes = await fetchJson<{ packs: ContentPackMeta[] }>(`${address}/api/packs`);
    expect(packsRes.packs).toHaveLength(65);
    expect(packsRes.packs.find((p) => p.id === "builtin-trivia-nigeria")?.category).toBe(
      "Nigerian Trivia",
    );
    expect(packsRes.packs.find((p) => p.id === "builtin-trivia-naira-history")?.category).toBe(
      "Nigerian Trivia",
    );
    expect(packsRes.packs.find((p) => p.id === "builtin-trivia-naira-history")?.itemCount).toBe(33);
    expect(packsRes.packs.find((p) => p.id === "builtin-trivia-naija-pop")?.category).toBe(
      "Nigerian Trivia",
    );
    expect(packsRes.packs.find((p) => p.id === "builtin-trivia-naija-pop")?.itemCount).toBe(35);
    expect(packsRes.packs.find((p) => p.id === "builtin-trivia-occupations")?.category).toBe(
      "Occupations & Careers",
    );
    expect(packsRes.packs.filter((p) => p.gameId === "trivia")).toHaveLength(9);
    expect(packsRes.packs.filter((p) => p.category === "Nigerian Trivia")).toHaveLength(3);
    expect(packsRes.packs.filter((p) => p.gameId === "charades")).toHaveLength(6);
    expect(packsRes.packs.filter((p) => p.gameId === "imposter")).toHaveLength(4);
    expect(packsRes.packs.filter((p) => p.gameId === "debate")).toHaveLength(4);
    expect(packsRes.packs.filter((p) => p.gameId === "npat")).toHaveLength(5);
    expect(packsRes.packs.filter((p) => p.gameId === "taboo")).toHaveLength(4);
    expect(packsRes.packs.filter((p) => p.gameId === "nawho")).toHaveLength(4);
    expect(packsRes.packs.filter((p) => p.gameId === "banter")).toHaveLength(6);
    expect(packsRes.packs.filter((p) => p.gameId === "doordrink")).toHaveLength(4);
    expect(
      packsRes.packs.filter((p) => p.gameId === "doordrink" && p.category === "Naija Edition"),
    ).toHaveLength(3);
    expect(
      packsRes.packs.filter((p) => p.gameId === "doordrink" && p.category === "Global Party"),
    ).toHaveLength(1);
    expect(packsRes.packs.filter((p) => p.gameId === "wavelength")).toHaveLength(5);
    expect(
      packsRes.packs.filter((p) => p.gameId === "wavelength" && p.category === "Naija Edition"),
    ).toHaveLength(2);
    expect(
      packsRes.packs.find((p) => p.id === "wavelength-naija-culture")?.itemCount,
    ).toBe(34);
    expect(packsRes.packs.filter((p) => p.gameId === "wordshake")).toHaveLength(4);
    expect(
      packsRes.packs.filter((p) => p.gameId === "wordshake" && p.category === "Naija Edition"),
    ).toHaveLength(1);
    expect(packsRes.packs.find((p) => p.id === "wordshake-naija-vibes")?.itemCount).toBe(48);
    expect(packsRes.packs.filter((p) => p.gameId === "riddles")).toHaveLength(6);
    expect(packsRes.packs.find((p) => p.id === "riddles-classic-global")?.itemCount).toBe(35);
    expect(packsRes.packs.find((p) => p.id === "riddles-naija-folktale")?.itemCount).toBe(32);
    expect(packsRes.packs.filter((p) => p.gameId === "lastpeek")).toHaveLength(2);
    expect(packsRes.packs.find((p) => p.id === "lastpeek-naija-arenas")?.itemCount).toBe(6);
    expect(packsRes.packs.find((p) => p.id === "lastpeek-global-arenas")?.itemCount).toBe(6);
    expect(packsRes.packs.filter((p) => p.gameId === "doodledrift")).toHaveLength(2);
    expect(packsRes.packs.find((p) => p.id === "doodledrift-naija-prompts")?.itemCount).toBe(30);
    expect(packsRes.packs.find((p) => p.id === "doodledrift-global-prompts")?.itemCount).toBe(30);

    // 2. Claim Club Profiles for Alice & Bob
    const aliceClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "alice_gm",
        displayName: "Alice",
        pin: "1234",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const bobClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bob_player",
        displayName: "Bob",
        pin: "5678",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    // 3. Alice hosts room; Bob (club) and Cara (guest) join; TV Stage connects
    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Friday Club",
        nickname: "Alice",
        clubProfileToken: aliceClub.token,
      }),
    });
    const code = created.roomCode;

    const bobJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nickname: "Bob",
        clubProfileToken: bobClub.token,
      }),
    });

    const caraJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cara" }),
    });

    const aliceWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const bobWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${bobJoined.deviceToken}`);
    const caraWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${caraJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(aliceWs, bobWs, caraWs, stageWs);

    // Drain initial snapshots
    await Promise.all([
      aliceWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
      bobWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
      caraWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
      stageWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
    ]);

    // 4. Promote Bob to Co-GM live; Alice stays Playing GM
    aliceWs.send({ type: "room:set_gm", targetParticipantId: bobJoined.participantId, isGm: true });
    const bobPromoted = await bobWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.self.kind === "participant" && m.self.isGm === true,
    );
    expect(bobPromoted.self.kind === "participant" && bobPromoted.self.isGm).toBe(true);

    // 5. Co-GM Bob starts a 1-question Trivia game (everyone Playing!)
    bobWs.send({
      type: "room:start_game",
      gameId: "trivia",
      config: {
        packIds: ["builtin-trivia-general"],
        questionCount: 1,
        timePerQuestionSec: 20,
        scoringMode: "flat",
        shuffleQuestions: false,
      },
    });

    await aliceWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.activeGame?.gameId === "trivia",
    );

    // Advance from intro -> question
    aliceWs.send({ type: "game:action", action: { type: "gm_next" } });

    const [aliceQ, bobQ, caraQ, stageQ] = await Promise.all([
      aliceWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as TriviaView).phase === "question",
      ),
      bobWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as TriviaView).phase === "question",
      ),
      caraWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as TriviaView).phase === "question",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as TriviaView).phase === "question",
      ),
    ]);

    // SECURITY CHECK: Playing GMs (Alice & Bob), Player (Cara), and Stage MUST NOT see correctIndex!
    for (const msg of [aliceQ, bobQ, caraQ, stageQ]) {
      const v = msg.view as TriviaView;
      expect(v.currentQuestion?.correctIndex).toBeUndefined();
      expect(v.currentQuestion?.explanation).toBeUndefined();
      expect(v.moderatorSubmissions).toBeUndefined();
    }

    // First question in builtin-trivia-general: check its known correct index via pack
    const firstPack = DEFAULT_BUILTIN_PACKS.find((p) => p.id === "builtin-trivia-general")!;
    const q0 = firstPack.items[0] as { correctIndex: number };
    const wrongIdx = (q0.correctIndex + 1) % 4;

    // Alice answers right, Bob & Cara answer wrong -> auto-advances to reveal!
    aliceWs.send({ type: "game:action", action: { type: "submit_answer", optionIndex: q0.correctIndex } });
    bobWs.send({ type: "game:action", action: { type: "submit_answer", optionIndex: wrongIdx } });
    caraWs.send({ type: "game:action", action: { type: "submit_answer", optionIndex: wrongIdx } });

    const revealMsg = await aliceWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "game:update" }> =>
        m.type === "game:update" && (m.view as TriviaView).phase === "reveal",
    );
    expect((revealMsg.view as TriviaView).myRoundResult?.isCorrect).toBe(true);

    // Advance reveal -> podium (commits Trivia result to Session & Club leaderboards!)
    aliceWs.send({ type: "game:action", action: { type: "gm_next" } });

    const postTriviaSnap = await aliceWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.room.gameHistoryCount === 1,
    );
    expect(postTriviaSnap.activeGame?.isFinished).toBe(true);
    const aliceSessionAfterTrivia = postTriviaSnap.sessionLeaderboard.find(
      (e) => e.participantId === created.participantId,
    );
    expect(aliceSessionAfterTrivia?.sessionPoints).toBe(10); // 1st place placement points!

    // 6. Return to Lobby in the SAME room & switch to Charades!
    aliceWs.send({ type: "room:end_game", returnToLobby: true });
    await aliceWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.room.status === "lobby",
    );

    bobWs.send({
      type: "room:start_game",
      gameId: "charades",
      config: {
        packIds: ["builtin-charades-movies"],
        mode: "teams",
        teamCount: 2,
        turnDurationSec: 60,
        turnsPerPlayer: 1,
        maxSkipsPerTurn: 2,
      },
    });

    const [aliceCharSnap, bobCharSnap, caraCharSnap, stageCharSnap] = await Promise.all([
      aliceWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "charades",
      ),
      bobWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "charades",
      ),
      caraWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "charades",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "charades",
      ),
    ]);

    // Ready phase: NOBODY sees activePrompt yet!
    for (const snap of [aliceCharSnap, bobCharSnap, caraCharSnap, stageCharSnap]) {
      expect((snap.activeGame?.view as CharadesView).activePrompt).toBeNull();
    }

    const currentActorId = (aliceCharSnap.activeGame?.view as CharadesView).currentActor?.id;
    expect(currentActorId).toBeTruthy();

    // Start acting turn!
    const actorWs =
      currentActorId === created.participantId
        ? aliceWs
        : currentActorId === bobJoined.participantId
          ? bobWs
          : caraWs;

    actorWs.send({ type: "game:action", action: { type: "actor_ready" } });

    const [aAct, bAct, cAct, sAct] = await Promise.all([
      aliceWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as CharadesView).phase === "acting",
      ),
      bobWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as CharadesView).phase === "acting",
      ),
      caraWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as CharadesView).phase === "acting",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as CharadesView).phase === "acting",
      ),
    ]);

    // SECURITY CHECK: ONLY the current actor receives activePrompt; non-actors (even Playing GMs!) and Stage get null!
    const pairs = [
      { id: created.participantId, view: aAct.view as CharadesView },
      { id: bobJoined.participantId, view: bAct.view as CharadesView },
      { id: caraJoined.participantId, view: cAct.view as CharadesView },
    ];
    for (const p of pairs) {
      if (p.id === currentActorId) {
        expect(p.view.activePrompt?.text.length).toBeGreaterThan(0);
      } else {
        expect(p.view.activePrompt).toBeNull();
        expect(p.view.activePromptMeta?.category).toBeTruthy();
      }
    }
    expect((sAct.view as CharadesView).activePrompt).toBeNull();
    expect((sAct.view as CharadesView).activePromptMeta?.category).toBeTruthy();

    // Actor scores 2 words, then GM ends turns through to podium
    actorWs.send({ type: "game:action", action: { type: "mark_got_it" } });
    actorWs.send({ type: "game:action", action: { type: "mark_got_it" } });
    await actorWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "game:update" }> =>
        m.type === "game:update" && (m.view as CharadesView).turnGuessedCount === 2,
    );

    // Step through remaining turns to finish Charades cleanly
    let latestCharadesView = aAct.view as CharadesView;
    const totalTurns = latestCharadesView.totalTurns;
    for (let guard = 0; guard < totalTurns * 4 + 4; guard += 1) {
      if (latestCharadesView.phase === "podium") break;
      aliceWs.send({
        type: "game:action",
        action: latestCharadesView.phase === "ready" ? { type: "actor_ready" } : { type: "gm_next" },
      });
      const nextMsg = await aliceWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" } | { type: "room:snapshot" }> =>
          m.type === "game:update" || (m.type === "room:snapshot" && m.room.gameHistoryCount === 2),
      );
      if (nextMsg.type === "room:snapshot") {
        latestCharadesView = nextMsg.activeGame?.view as CharadesView;
        if (nextMsg.room.gameHistoryCount === 2) break;
      } else {
        latestCharadesView = nextMsg.view as CharadesView;
      }
    }

    expect(latestCharadesView.phase).toBe("podium");

    // 7. Verify All-Time Club Leaderboard aggregated BOTH Trivia & Charades for Alice & Bob!
    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const aliceEntry = clubLb.leaderboard.find((e) => e.handle === "alice_gm");
    const bobEntry = clubLb.leaderboard.find((e) => e.handle === "bob_player");

    expect(aliceEntry).toBeDefined();
    expect(bobEntry).toBeDefined();
    expect(aliceEntry?.gamesPlayed).toBe(2);
    expect(bobEntry?.gamesPlayed).toBe(2);
    expect(aliceEntry?.wins).toBeGreaterThanOrEqual(1);
    expect(aliceEntry?.gameBreakdown.map((b) => b.gameId).sort()).toEqual([
      "charades",
      "trivia",
    ]);
  });

  it("runs a full secret-safe Imposter round over WebSockets", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-imposter-round",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    // 1. Club profiles for the host (Playing GM) and one club player
    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_detective",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_bluffer",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    // 2. Ada hosts (Playing GM), Bo (club) and Cy (guest) join; Big Screen Stage connects
    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Imposter Night",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });

    const cyJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cy" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const cyWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${cyJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, cyWs, stageWs);

    await Promise.all([
      adaWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
      boWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
      cyWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
      stageWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
    ]);

    // 3. Host starts a 1-round Imposter game; Ada stays Playing GM and competes
    adaWs.send({
      type: "room:start_game",
      gameId: "imposter",
      config: {
        packIds: ["builtin-imposter-nigeria"],
        roundCount: 1,
        imposterCount: 1,
        showImposterCategoryHint: true,
        impostersKnowEachOther: true,
        discussionDurationSec: 0,
        voteDurationSec: 30,
        autoRevealOnAllVoted: true,
        difficultyFilter: "all",
      },
    });

    const [adaStart, boStart, cyStart, stageStart] = await Promise.all([
      adaWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "imposter",
      ),
      boWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "imposter",
      ),
      cyWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "imposter",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "imposter",
      ),
    ]);

    // 4. ROLE PRIVACY: exactly 1 Imposter (no word), 2 Crewmates (secret word),
    // Playing GM is not a moderator, and the Big Screen Stage gets zero secrets.
    const adaRoles = adaStart.activeGame?.view as ImposterView;
    const boRoles = boStart.activeGame?.view as ImposterView;
    const cyRoles = cyStart.activeGame?.view as ImposterView;
    const stageRoles = stageStart.activeGame?.view as ImposterView;

    expect(adaRoles.phase).toBe("roles");
    expect(boRoles.phase).toBe("roles");
    expect(cyRoles.phase).toBe("roles");
    expect(stageRoles.phase).toBe("roles");

    // Playing GM competes as a regular player — never receives moderator secrets
    expect(adaRoles.isModerating).toBe(false);
    expect(adaRoles.moderatorSecret).toBeUndefined();
    expect(adaRoles.moderatorVoteProgress).toBeNull();
    expect(adaRoles.myRole === "crewmate" || adaRoles.myRole === "imposter").toBe(true);

    const playerEntries = [
      { id: created.participantId, ws: adaWs, view: adaRoles },
      { id: boJoined.participantId, ws: boWs, view: boRoles },
      { id: cyJoined.participantId, ws: cyWs, view: cyRoles },
    ];
    const imposters = playerEntries.filter((p) => p.view.myRole === "imposter");
    const crewmates = playerEntries.filter((p) => p.view.myRole === "crewmate");
    expect(imposters).toHaveLength(1);
    expect(crewmates).toHaveLength(2);

    const imposter = imposters[0]!;
    const crewmateA = crewmates[0]!;
    const crewmateB = crewmates[1]!;

    // Imposter never sees the secret word or category
    expect(imposter.view.mySecretWord).toBeNull();
    expect(imposter.view.secretCategory).toBeNull();
    expect(imposter.view.moderatorSecret).toBeUndefined();

    // Both Crewmates receive the same non-empty secret word, never imposter identities
    const secretWord = crewmateA.view.mySecretWord;
    expect(typeof secretWord).toBe("string");
    expect((secretWord ?? "").length).toBeGreaterThan(0);
    expect(crewmateB.view.mySecretWord).toBe(secretWord);
    for (const crewmate of crewmates) {
      expect(crewmate.view.fellowImposters).toBeUndefined();
      expect(crewmate.view.moderatorSecret).toBeUndefined();
    }

    // Big Screen Stage sees no role secrets whatsoever
    expect(stageRoles.myRole).toBeNull();
    expect(stageRoles.mySecretWord).toBeNull();
    expect(stageRoles.secretCategory).toBeNull();
    expect(stageRoles.imposterHint).toBeNull();
    expect(stageRoles.fellowImposters).toBeUndefined();
    expect(stageRoles.moderatorSecret).toBeUndefined();
    expect(stageRoles.moderatorVoteProgress).toBeNull();
    expect(stageRoles.reveal).toBeNull();
    expect(stageRoles.isInRound).toBe(false);

    // 5. Everyone confirms their role -> auto-advances into the clue circle
    adaWs.send({ type: "game:action", action: { type: "ack_role" } });
    boWs.send({ type: "game:action", action: { type: "ack_role" } });
    cyWs.send({ type: "game:action", action: { type: "ack_role" } });

    const [adaCircle, boCircle, cyCircle, stageCircle] = await Promise.all([
      adaWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "clue_circle",
      ),
      boWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "clue_circle",
      ),
      cyWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "clue_circle",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "clue_circle",
      ),
    ]);

    expect((adaCircle.view as ImposterView).readyCount).toBe(3);
    expect((boCircle.view as ImposterView).readyCount).toBe(3);
    expect((cyCircle.view as ImposterView).readyCount).toBe(3);
    // Privacy still holds during the clue circle
    const circleViews = [
      { id: created.participantId, view: adaCircle.view as ImposterView },
      { id: boJoined.participantId, view: boCircle.view as ImposterView },
      { id: cyJoined.participantId, view: cyCircle.view as ImposterView },
    ];
    for (const row of circleViews) {
      if (row.id === imposter.id) {
        expect(row.view.myRole).toBe("imposter");
        expect(row.view.mySecretWord).toBeNull();
      } else {
        expect(row.view.myRole).toBe("crewmate");
        expect(row.view.mySecretWord).toBe(secretWord);
      }
    }
    expect((stageCircle.view as ImposterView).myRole).toBeNull();
    expect((stageCircle.view as ImposterView).mySecretWord).toBeNull();

    // 6. Playing GM advances the clue circle -> voting
    adaWs.send({ type: "game:action", action: { type: "gm_next" } });

    const [adaVoting, boVoting, cyVoting, stageVoting] = await Promise.all([
      adaWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "voting",
      ),
      boWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "voting",
      ),
      cyWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "voting",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "voting",
      ),
    ]);

    // Nothing is revealed while voting is open
    for (const msg of [adaVoting, boVoting, cyVoting, stageVoting]) {
      const view = msg.view as ImposterView;
      expect(view.reveal).toBeNull();
      expect(view.votedParticipantIds).toEqual([]);
      expect(view.myVoteTargetId).toBeNull();
      expect(view.moderatorVoteProgress).toBeNull();
    }
    expect((stageVoting.view as ImposterView).myRole).toBeNull();

    // 7. Both Crewmates vote out the Imposter; the Imposter votes for a Crewmate
    crewmateA.ws.send({
      type: "game:action",
      action: { type: "submit_vote", targetParticipantId: imposter.id },
    });
    crewmateB.ws.send({
      type: "game:action",
      action: { type: "submit_vote", targetParticipantId: imposter.id },
    });
    imposter.ws.send({
      type: "game:action",
      action: { type: "submit_vote", targetParticipantId: crewmateA.id },
    });

    const [adaReveal, boReveal, cyReveal, stageReveal] = await Promise.all([
      adaWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "reveal",
      ),
      boWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "reveal",
      ),
      cyWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "reveal",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as ImposterView).phase === "reveal",
      ),
    ]);

    // 8. Reveal: the caught Imposter is unmasked and the crew wins
    const revealViews = [
      adaReveal.view as ImposterView,
      boReveal.view as ImposterView,
      cyReveal.view as ImposterView,
      stageReveal.view as ImposterView,
    ];
    for (const view of revealViews) {
      expect(view.phase).toBe("reveal");
      expect(view.reveal).not.toBeNull();
      expect(view.reveal?.outcome).toBe("crew_wins");
      expect(view.reveal?.accusedParticipantId).toBe(imposter.id);
      expect(view.reveal?.secretWord).toBe(secretWord);
      expect(view.reveal?.imposterIds).toEqual([imposter.id]);
    }

    // 9. Advance reveal -> podium; result commits to Session & Club leaderboards
    adaWs.send({ type: "game:action", action: { type: "gm_next" } });

    const podiumSnap = await adaWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.room.gameHistoryCount === 1,
    );
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    const podiumView = podiumSnap.activeGame?.view as ImposterView;
    expect(podiumView.phase).toBe("podium");
    expect(podiumView.reveal).toBeNull();
    expect(podiumView.moderatorVoteProgress).toBeNull();
    expect(podiumView.moderatorSecret).toBeUndefined();
    expect(podiumView.podium).not.toBeNull();
    expect(podiumView.podium?.winnerLabel).toBeTruthy();

    // Session Leaderboard: both Crewmates tie for 1st (9 placement pts each);
    // the caught Imposter lands 3rd (5 pts) with no win credit.
    for (const crewmate of crewmates) {
      const entry = podiumSnap.sessionLeaderboard.find(
        (e) => e.participantId === crewmate.id,
      );
      expect(entry?.sessionPoints).toBe(9);
      expect(entry?.wins).toBe(1);
      expect(entry?.gamesPlayed).toBe(1);
    }
    const imposterSession = podiumSnap.sessionLeaderboard.find(
      (e) => e.participantId === imposter.id,
    );
    expect(imposterSession?.sessionPoints).toBe(5);
    expect(imposterSession?.wins).toBe(0);
    expect(imposterSession?.gamesPlayed).toBe(1);
    expect(podiumSnap.sessionLeaderboard).toHaveLength(3);

    // All-Time Club Leaderboard also records the Imposter result
    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((e) => e.handle === "ada_detective");
    const boEntry = clubLb.leaderboard.find((e) => e.handle === "bo_bluffer");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["imposter"]);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["imposter"]);
  });

  it("supports built-in and custom Trivia subcategories end-to-end", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-trivia-subcategories",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    // 1. Create a custom Trivia pack filed under a brand-new custom subcategory
    const customPack = await fetchJson<ContentPackFull>(`${address}/api/packs`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        gameId: "trivia",
        title: "Pixel Classics",
        description: "Arcade cabinet deep cuts from the golden decade.",
        category: "90s Arcade Classics",
        items: [
          {
            id: "arcade-01",
            type: "multiple_choice",
            prompt: "Which 1992 arcade fighter introduced Fatalities and a tournament on a hidden island?",
            options: ["Street Fighter II", "Mortal Kombat", "Tekken", "Virtua Fighter"],
            correctIndex: 1,
            category: "Fighting Games",
            difficulty: "medium",
          },
          {
            id: "arcade-02",
            type: "multiple_choice",
            prompt: "Which arcade puzzle game asks players to clear a well using coloured blocks?",
            options: ["Arkanoid", "Tetris", "Centipede", "Contra"],
            correctIndex: 1,
            category: "Puzzle Cabinets",
            difficulty: "easy",
          },
          {
            id: "arcade-03",
            type: "true_false",
            prompt: "Galaga was released in arcades before Pac-Man.",
            correctBool: false,
            category: "Cabinet History",
            difficulty: "hard",
          },
        ],
      }),
    });
    expect(customPack.category).toBe("90s Arcade Classics");
    expect(customPack.isBuiltin).toBe(false);
    expect(customPack.itemCount).toBe(3);

    // 2. Host a room and connect via WebSocket
    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomName: "Subcategory Night", nickname: "Ada" }),
    });
    const code = created.roomCode;

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, stageWs);

    await Promise.all([
      adaWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot",
      ),
    ]);

    // 3. Start Trivia mixing a built-in subcategory with the custom one
    adaWs.send({
      type: "room:start_game",
      gameId: "trivia",
      config: {
        subcategories: ["Nigerian Trivia", "90s Arcade Classics"],
        questionCount: 4,
        shuffleQuestions: true,
      },
    });

    const startedSnap = await adaWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.activeGame?.gameId === "trivia",
    );
    const startedView = startedSnap.activeGame?.view as TriviaView;
    expect(startedView.selectedSubcategories).toContain("Nigerian Trivia");
    expect(startedView.selectedSubcategories).toContain("90s Arcade Classics");
    expect(startedView.selectedSubcategories).toHaveLength(2);
    expect(startedView.totalQuestions).toBe(4);

    // 4. Advance from intro -> Q1 and verify subcategory is shown without secrets
    adaWs.send({ type: "game:action", action: { type: "gm_next" } });

    const q1Msg = await adaWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "game:update" }> =>
        m.type === "game:update" && (m.view as TriviaView).phase === "question",
    );
    const q1View = q1Msg.view as TriviaView;
    expect(q1View.currentQuestion).not.toBeNull();
    expect(q1View.currentQuestion?.subcategory).toBeTruthy();
    expect(["Nigerian Trivia", "90s Arcade Classics"]).toContain(
      q1View.currentQuestion?.subcategory,
    );
    expect(q1View.currentQuestion?.correctIndex).toBeUndefined();
    expect(q1View.currentQuestion?.correctBool).toBeUndefined();
    expect(q1View.currentQuestion?.explanation).toBeUndefined();
    expect(q1View.moderatorSubmissions).toBeUndefined();
  });

  it("runs a full Debate round over WebSockets with validity voting and leaderboard scoring", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-debate-round",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    // 1. Club profiles for the host (Playing GM) and one club player; third debater is a guest
    const kemiClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "kemi_debater",
        displayName: "Kemi",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const tundeClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "tunde_talker",
        displayName: "Tunde",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    // 2. Kemi hosts (Playing GM); Tunde (club) and Zainab (guest) join; Big Screen Stage connects
    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Debate Night",
        nickname: "Kemi",
        clubProfileToken: kemiClub.token,
      }),
    });
    const code = created.roomCode;

    const tundeJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Tunde", clubProfileToken: tundeClub.token }),
    });

    const zainabJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Zainab" }),
    });

    const kemiWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const tundeWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${tundeJoined.deviceToken}`);
    const zainabWs = await connectWs(
      `${wsBase}/ws/rooms/${code}?token=${zainabJoined.deviceToken}`,
    );
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(kemiWs, tundeWs, zainabWs, stageWs);

    await Promise.all([
      kemiWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
      tundeWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
      zainabWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
      stageWs.waitFor((m): m is Extract<ServerMessage, { type: "room:snapshot" }> => m.type === "room:snapshot"),
    ]);

    const socketsByParticipant = new Map<string, TestSocket>([
      [created.participantId, kemiWs],
      [tundeJoined.participantId, tundeWs],
      [zainabJoined.participantId, zainabWs],
    ]);

    // 3. Host starts a 1-round solo Debate; Kemi stays Playing GM and competes
    kemiWs.send({
      type: "room:start_game",
      gameId: "debate",
      config: {
        packIds: ["builtin-debate-controversial"],
        mode: "solo",
        roundCount: 1,
        speakDurationSec: 0,
        judgeDurationSec: 20,
        autoAdvanceOnAllStances: true,
        autoAdvanceOnAllJudged: true,
        difficultyFilter: "all",
      },
    });

    const [kemiStart, tundeStart, zainabStart, stageStart] = await Promise.all([
      kemiWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "debate",
      ),
      tundeWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "debate",
      ),
      zainabWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "debate",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
          m.type === "room:snapshot" && m.activeGame?.gameId === "debate",
      ),
    ]);

    // 4. STANCE PHASE: the topic is public, nobody sees any stance yet, and there is no GM stance preview
    const startViews = [
      kemiStart.activeGame?.view as DebateView,
      tundeStart.activeGame?.view as DebateView,
      zainabStart.activeGame?.view as DebateView,
      stageStart.activeGame?.view as DebateView,
    ];
    for (const view of startViews) {
      expect(view.phase).toBe("stance");
      expect(view.topic).not.toBeNull();
      expect((view.topic?.motion ?? "").length).toBeGreaterThan(0);
      expect(view.topic?.category).toBeTruthy();
      expect(view.entities).toHaveLength(3);
      expect(view.totalEntities).toBe(3);
      expect(view.lockedEntityIds).toEqual([]);
      expect(view.allStancesLocked).toBe(false);
      expect(view.moderatorStances).toBeNull();
      expect(view.isModerating).toBe(false);
      for (const entity of view.entities) {
        expect(entity.stance).toBeNull();
      }
    }

    // 5. Kemi picks AGREE — only Kemi sees her own pick; everyone else sees a locked-in count only
    kemiWs.send({ type: "game:action", action: { type: "pick_stance", stance: "agree" } });

    const [kemiLocked, tundeLocked, zainabLocked, stageLocked] = await Promise.all([
      kemiWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "stance" &&
          (m.view as DebateView).lockedCount === 1,
      ),
      tundeWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "stance" &&
          (m.view as DebateView).lockedCount === 1,
      ),
      zainabWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "stance" &&
          (m.view as DebateView).lockedCount === 1,
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "stance" &&
          (m.view as DebateView).lockedCount === 1,
      ),
    ]);

    const kemiLockedView = kemiLocked.view as DebateView;
    expect(kemiLockedView.myEntityId).toBe(created.participantId);
    expect(kemiLockedView.myStance).toBe("agree");
    expect(kemiLockedView.lockedEntityIds).toEqual([created.participantId]);
    expect(
      kemiLockedView.entities.find((e) => e.entityId === created.participantId)?.stance,
    ).toBe("agree");
    expect(
      kemiLockedView.entities.filter((e) => e.entityId !== created.participantId).every(
        (e) => e.stance === null,
      ),
    ).toBe(true);

    for (const msg of [tundeLocked, zainabLocked, stageLocked]) {
      const view = msg.view as DebateView;
      expect(view.lockedEntityIds).toEqual([created.participantId]);
      expect(view.moderatorStances).toBeNull();
      for (const entity of view.entities) {
        expect(entity.stance).toBeNull();
      }
    }

    // 6. Tunde picks DISAGREE — stances are STILL hidden from Zainab and Stage
    tundeWs.send({ type: "game:action", action: { type: "pick_stance", stance: "disagree" } });

    const [kemiTwo, tundeTwo, zainabTwo, stageTwo] = await Promise.all([
      kemiWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "stance" &&
          (m.view as DebateView).lockedCount === 2,
      ),
      tundeWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "stance" &&
          (m.view as DebateView).lockedCount === 2,
      ),
      zainabWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "stance" &&
          (m.view as DebateView).lockedCount === 2,
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "stance" &&
          (m.view as DebateView).lockedCount === 2,
      ),
    ]);

    expect((kemiTwo.view as DebateView).lockedEntityIds).toHaveLength(2);
    expect((kemiTwo.view as DebateView).myStance).toBe("agree");
    expect((tundeTwo.view as DebateView).myStance).toBe("disagree");
    for (const msg of [zainabTwo, stageTwo]) {
      const view = msg.view as DebateView;
      expect(view.allStancesLocked).toBe(false);
      expect(view.lockedEntityIds).toHaveLength(2);
      for (const entity of view.entities) {
        expect(entity.stance).toBeNull();
      }
    }

    // 7. Zainab picks AGREE -> everyone is locked in, so the debate auto-advances to speaking
    zainabWs.send({ type: "game:action", action: { type: "pick_stance", stance: "agree" } });

    const [kemiSpeak, tundeSpeak, zainabSpeak, stageSpeak] = await Promise.all([
      kemiWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "speaking",
      ),
      tundeWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "speaking",
      ),
      zainabWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "speaking",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "speaking",
      ),
    ]);

    const speakView = kemiSpeak.view as DebateView;
    expect(speakView.allStancesLocked).toBe(true);
    expect(speakView.speakerQueue).toHaveLength(3);
    // Interleaved order: agree, disagree, agree (Tunde is the lone disagree debater)
    expect(speakView.speakerQueue.map((entry) => entry.stance)).toEqual([
      "agree",
      "disagree",
      "agree",
    ]);
    expect(speakView.currentSpeakerIndex).toBe(0);
    expect(speakView.currentSpeaker).not.toBeNull();
    const firstSpeakerId = speakView.currentSpeaker?.speakerParticipantId ?? "";
    expect(firstSpeakerId.length).toBeGreaterThan(0);
    expect(firstSpeakerId).not.toBe(tundeJoined.participantId);
    // Once speaking begins, every stance is public
    for (const entity of speakView.entities) {
      expect(entity.stance).not.toBeNull();
    }
    expect((stageSpeak.view as DebateView).currentSpeaker?.speakerParticipantId).toBe(
      firstSpeakerId,
    );
    expect((tundeSpeak.view as DebateView).currentSpeaker?.speakerParticipantId).toBe(
      firstSpeakerId,
    );
    expect((zainabSpeak.view as DebateView).currentSpeaker?.speakerParticipantId).toBe(
      firstSpeakerId,
    );

    const firstSpeakerWs = socketsByParticipant.get(firstSpeakerId);
    expect(firstSpeakerWs).toBeDefined();
    const firstSpeakerSocket = firstSpeakerWs!;

    // 8. First speaker ends their speech -> judging opens
    firstSpeakerSocket.send({ type: "game:action", action: { type: "finish_speaking" } });

    const [kemiJudging, tundeJudging, zainabJudging, stageJudging] = await Promise.all([
      kemiWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "judging",
      ),
      tundeWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "judging",
      ),
      zainabWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "judging",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "judging",
      ),
    ]);

    const judgingView = kemiJudging.view as DebateView;
    expect(judgingView.currentSpeaker?.speakerParticipantId).toBe(firstSpeakerId);
    expect(judgingView.eligibleVoterCount).toBe(2);
    expect(judgingView.eligibleVoterIds).toHaveLength(2);
    expect(judgingView.eligibleVoterIds).not.toContain(firstSpeakerId);
    expect(judgingView.votedParticipantIds).toEqual([]);
    expect(judgingView.verdict).toBeNull();
    expect(judgingView.moderatorTally).toBeNull();
    expect(judgingView.myVote).toBeNull();
    for (const msg of [tundeJudging, zainabJudging, stageJudging]) {
      const view = msg.view as DebateView;
      expect(view.verdict).toBeNull();
      expect(view.moderatorTally).toBeNull();
      expect(view.myVote).toBeNull();
    }

    // 9. Self-vote rejected: the current speaker cannot judge their own argument
    firstSpeakerSocket.send({
      type: "game:action",
      action: { type: "submit_verdict", vote: "valid" },
    });
    const selfVoteRejected = await firstSpeakerSocket.waitFor(
      (m): m is Extract<ServerMessage, { type: "error" }> =>
        m.type === "error" && m.code === "ACTION_REJECTED",
    );
    expect(selfVoteRejected.message).toMatch(/own argument/i);

    // 10. First eligible voter votes VALID — votes stay secret until the verdict lands
    const voterAId = judgingView.eligibleVoterIds[0]!;
    const voterBId = judgingView.eligibleVoterIds[1]!;
    const voterASocket = socketsByParticipant.get(voterAId);
    const voterBSocket = socketsByParticipant.get(voterBId);
    expect(voterASocket).toBeDefined();
    expect(voterBSocket).toBeDefined();
    const voterA = voterASocket!;
    const voterB = voterBSocket!;

    voterA.send({ type: "game:action", action: { type: "submit_verdict", vote: "valid" } });

    const [voterAUpdate, voterBUpdate, stageMidJudging] = await Promise.all([
      voterA.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "judging" &&
          (m.view as DebateView).votedCount === 1,
      ),
      voterB.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "judging" &&
          (m.view as DebateView).votedCount === 1,
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as DebateView).phase === "judging" &&
          (m.view as DebateView).votedCount === 1,
      ),
    ]);

    const voterAView = voterAUpdate.view as DebateView;
    expect(voterAView.myVote).toBe("valid");
    expect(voterAView.canVote).toBe(false);
    expect(voterAView.verdict).toBeNull();

    const voterBView = voterBUpdate.view as DebateView;
    expect(voterBView.myVote).toBeNull();
    expect(voterBView.canVote).toBe(true);
    expect(voterBView.votedParticipantIds).toEqual([voterAId]);
    expect(voterBView.verdict).toBeNull();
    expect(voterBView.moderatorTally).toBeNull();

    const midJudgingView = stageMidJudging.view as DebateView;
    expect(midJudgingView.votedParticipantIds).toEqual([voterAId]);
    expect(midJudgingView.verdict).toBeNull();
    expect(midJudgingView.moderatorTally).toBeNull();

    // 11. Second voter also votes VALID -> unanimous verdict (100% valid + unanimous bonus)
    voterB.send({ type: "game:action", action: { type: "submit_verdict", vote: "valid" } });

    const [kemiVerdict, tundeVerdict, zainabVerdict, stageVerdict] = await Promise.all([
      kemiWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "verdict",
      ),
      tundeWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "verdict",
      ),
      zainabWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "verdict",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "verdict",
      ),
    ]);

    const verdictMsgView = kemiVerdict.view as DebateView;
    expect(verdictMsgView.verdict).not.toBeNull();
    const verdict = verdictMsgView.verdict!;
    expect(verdict.entityId).toBe(firstSpeakerId);
    expect(verdict.stance).toBe("agree");
    expect(verdict.validCount).toBe(2);
    expect(verdict.invalidCount).toBe(0);
    expect(verdict.totalVotes).toBe(2);
    expect(verdict.validPercent).toBe(100);
    expect(verdict.passed).toBe(true);
    expect(verdict.unanimous).toBe(true);
    // 1000 base points for a 100% valid call + 200 unanimous bonus
    expect(verdict.pointsAwarded).toBe(1200);
    expect(verdict.voters.map((voter) => voter.vote)).toEqual(["valid", "valid"]);

    const stageVerdictView = stageVerdict.view as DebateView;
    expect(stageVerdictView.verdict?.passed).toBe(true);
    expect(stageVerdictView.verdict?.validPercent).toBe(100);
    expect(stageVerdictView.roomSplit).toEqual({
      agreeCount: 1,
      disagreeCount: 0,
      total: 1,
      agreePercent: 100,
    });
    expect(
      stageVerdictView.entities.find((e) => e.entityId === firstSpeakerId)?.score,
    ).toBe(1200);
    expect(
      stageVerdictView.entities.find((e) => e.entityId === firstSpeakerId)?.lastDelta,
    ).toBe(1200);
    expect(stageVerdictView.speakerQueue[0]?.status).toBe("judged");
    expect(stageVerdictView.moderatorTally).toBeNull();
    expect((tundeVerdict.view as DebateView).verdict?.pointsAwarded).toBe(1200);
    expect((zainabVerdict.view as DebateView).verdict?.unanimous).toBe(true);

    // 12. Advance verdict -> second speaker (Tunde, the lone disagree debater)
    kemiWs.send({ type: "game:action", action: { type: "gm_next" } });

    const secondSpeakingMsg = await kemiWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "game:update" }> =>
        m.type === "game:update" &&
        (m.view as DebateView).phase === "speaking" &&
        (m.view as DebateView).currentSpeakerIndex === 1,
    );
    const secondSpeakView = secondSpeakingMsg.view as DebateView;
    expect(secondSpeakView.currentSpeaker?.stance).toBe("disagree");
    const secondSpeakerId = secondSpeakView.currentSpeaker?.speakerParticipantId ?? "";
    expect(secondSpeakerId).toBe(tundeJoined.participantId);

    const secondSpeakerSocket = socketsByParticipant.get(secondSpeakerId)!;
    secondSpeakerSocket.send({ type: "game:action", action: { type: "finish_speaking" } });
    await kemiWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "game:update" }> =>
        m.type === "game:update" &&
        (m.view as DebateView).phase === "judging" &&
        (m.view as DebateView).currentSpeaker?.speakerParticipantId === secondSpeakerId,
    );
    kemiWs.send({ type: "game:action", action: { type: "gm_next" } });
    const secondVerdictMsg = await kemiWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "game:update" }> =>
        m.type === "game:update" && (m.view as DebateView).phase === "verdict",
    );
    const secondVerdict = (secondVerdictMsg.view as DebateView).verdict;
    expect(secondVerdict?.entityId).toBe(secondSpeakerId);
    expect(secondVerdict?.totalVotes).toBe(0);
    expect(secondVerdict?.passed).toBe(false);
    expect(secondVerdict?.pointsAwarded).toBe(0);

    // 13. Advance verdict -> third speaker (the other agree debater)
    kemiWs.send({ type: "game:action", action: { type: "gm_next" } });
    const thirdSpeakingMsg = await kemiWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "game:update" }> =>
        m.type === "game:update" &&
        (m.view as DebateView).phase === "speaking" &&
        (m.view as DebateView).currentSpeakerIndex === 2,
    );
    const thirdSpeakerId = (thirdSpeakingMsg.view as DebateView).currentSpeaker?.speakerParticipantId ?? "";
    expect(thirdSpeakerId.length).toBeGreaterThan(0);
    expect(thirdSpeakerId).not.toBe(firstSpeakerId);
    expect(thirdSpeakerId).not.toBe(secondSpeakerId);

    const thirdSpeakerSocket = socketsByParticipant.get(thirdSpeakerId)!;
    thirdSpeakerSocket.send({ type: "game:action", action: { type: "finish_speaking" } });
    await kemiWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "game:update" }> =>
        m.type === "game:update" &&
        (m.view as DebateView).phase === "judging" &&
        (m.view as DebateView).currentSpeaker?.speakerParticipantId === thirdSpeakerId,
    );
    kemiWs.send({ type: "game:action", action: { type: "gm_next" } });
    await kemiWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "game:update" }> =>
        m.type === "game:update" && (m.view as DebateView).phase === "verdict",
    );

    // 14. Advance verdict -> round summary
    kemiWs.send({ type: "game:action", action: { type: "gm_next" } });

    const [kemiSummary, stageSummary] = await Promise.all([
      kemiWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "round_summary",
      ),
      stageWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" && (m.view as DebateView).phase === "round_summary",
      ),
    ]);

    const summaryView = kemiSummary.view as DebateView;
    expect(summaryView.roundResults).toHaveLength(3);
    expect(summaryView.roundMvp?.entityId).toBe(firstSpeakerId);
    expect(summaryView.roundMvp?.points).toBe(1200);
    expect(summaryView.roomSplit).toEqual({
      agreeCount: 2,
      disagreeCount: 1,
      total: 3,
      agreePercent: 67,
    });
    expect(summaryView.verdict).toBeNull();
    expect((stageSummary.view as DebateView).roundMvp?.entityId).toBe(firstSpeakerId);

    // 15. Advance round summary -> podium; commits to Session & Club leaderboards
    kemiWs.send({ type: "game:action", action: { type: "gm_next" } });

    const podiumSnap = await kemiWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.room.gameHistoryCount === 1,
    );
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    const podiumView = podiumSnap.activeGame?.view as DebateView;
    expect(podiumView.phase).toBe("podium");
    expect(podiumView.podium).not.toBeNull();
    const winnerNickname =
      firstSpeakerId === created.participantId
        ? "Kemi"
        : firstSpeakerId === tundeJoined.participantId
          ? "Tunde"
          : "Zainab";
    expect(podiumView.podium?.winnerLabel).toBe(winnerNickname);
    expect(
      podiumView.podium?.highlights.find((highlight) => highlight.label === "Unanimous Mic-Drops")
        ?.value,
    ).toBe("1 unanimous call");

    // Session Leaderboard: the unanimous first speaker takes 1st (10 placement pts);
    // the two zero-point debaters share 2nd (round((7 + 5) / 2) = 6 pts each).
    expect(podiumSnap.sessionLeaderboard).toHaveLength(3);
    const winnerSession = podiumSnap.sessionLeaderboard.find(
      (entry) => entry.participantId === firstSpeakerId,
    );
    expect(winnerSession?.sessionPoints).toBe(10);
    expect(winnerSession?.wins).toBe(1);
    expect(winnerSession?.gamesPlayed).toBe(1);
    for (const otherId of [
      created.participantId,
      tundeJoined.participantId,
      zainabJoined.participantId,
    ]) {
      if (otherId === firstSpeakerId) continue;
      const entry = podiumSnap.sessionLeaderboard.find((row) => row.participantId === otherId);
      expect(entry?.sessionPoints).toBe(6);
      expect(entry?.wins).toBe(0);
      expect(entry?.gamesPlayed).toBe(1);
    }

    // All-Time Club Leaderboard records the Debate result for both club members
    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const kemiEntry = clubLb.leaderboard.find((entry) => entry.handle === "kemi_debater");
    const tundeEntry = clubLb.leaderboard.find((entry) => entry.handle === "tunde_talker");
    expect(kemiEntry).toBeDefined();
    expect(tundeEntry).toBeDefined();
    expect(kemiEntry?.gamesPlayed).toBe(1);
    expect(tundeEntry?.gamesPlayed).toBe(1);
    expect(kemiEntry?.wins).toBe(firstSpeakerId === created.participantId ? 1 : 0);
    expect(tundeEntry?.wins).toBe(firstSpeakerId === tundeJoined.participantId ? 1 : 0);
    expect(kemiEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["debate"]);
    expect(tundeEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["debate"]);
  });

  it("runs a full secret-safe NPAT round over WebSockets", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-npat-round",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    // 1. Club profiles for the host (Playing GM) and one club player; third racer is a guest
    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_npat",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_npat",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    // 2. Ada hosts (Playing GM); Bo (club) and Cy (guest) join; Big Screen Stage connects
    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "NPAT Race Night",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });

    const cyJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cy" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const cyWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${cyJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, cyWs, stageWs);
    const allSockets = [adaWs, boWs, cyWs, stageWs];

    await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );

    // 3. Host starts a 3-round NPAT game with short timers
    adaWs.send({
      type: "room:start_game",
      gameId: "npat",
      config: {
        packId: "builtin-npat-naija",
        roundCount: 3,
        writeSeconds: 30,
        reviewSeconds: 30,
        allowGroupVeto: true,
      },
    });

    const startSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" && m.activeGame?.gameId === "npat",
        ),
      ),
    );
    const startViews = startSnaps.map((snap) => snap.activeGame?.view as NpatView);
    for (const view of startViews) {
      expect(view.phase).toBe("intro");
      expect(view.categories).toHaveLength(5);
      expect(view.roundNumber).toBe(1);
      expect(view.totalRounds).toBe(3);
      expect(view.roundLetter).toBeNull();
      expect(view.reviewBoard).toBeNull();
      expect(view.moderatorAnswers).toBeNull();
      expect(view.vetoCases).toEqual([]);
      expect(view.isModerating).toBe(false);
      expect(view.standings).toHaveLength(3);
    }
    expect(startViews[0]!.isCompeting).toBe(true);
    expect(startViews[3]!.isCompeting).toBe(false);
    expect(startViews[3]!.myParticipantId).toBeNull();

    // 4. Spin the round letter
    adaWs.send({ type: "game:action", action: { type: "advance_phase" } });
    const spinMsgs = await waitForAllGameUpdates<NpatView>(
      allSockets,
      (view) => view.phase === "letter_spin" && view.roundNumber === 1,
    );
    const spinViews = spinMsgs.map((msg) => msg.view as NpatView);
    const spinView = spinViews[0]!;
    const letter = spinView.roundLetter;
    expect(typeof letter).toBe("string");
    expect(letter).toMatch(/^[A-Z]$/);
    expect(spinView.reviewBoard).toBeNull();
    expect(spinView.myAnswers).toEqual({});
    expect(spinViews[3]!.myAnswers).toBeNull();

    // 5. Enter writing and verify the secret-safe writing projection
    adaWs.send({ type: "game:action", action: { type: "advance_phase" } });
    const writingMsgs = await waitForAllGameUpdates<NpatView>(
      allSockets,
      (view) => view.phase === "writing" && view.roundNumber === 1,
    );
    const writingViews = writingMsgs.map((msg) => msg.view as NpatView);
    const adaWriting = writingViews[0]!;
    const boWriting = writingViews[1]!;
    const cyWriting = writingViews[2]!;
    const stageWriting = writingViews[3]!;
    for (const view of writingViews) {
      expect(view.phase).toBe("writing");
      expect(view.roundLetter).toBe(letter);
      expect(view.submittedCount).toBe(0);
      expect(view.lockedInCount).toBe(0);
      expect(view.submittedIds).toEqual([]);
      expect(view.lockedInIds).toEqual([]);
      expect(view.reviewBoard).toBeNull();
      expect(view.moderatorAnswers).toBeNull();
      expect(view.vetoCases).toEqual([]);
    }
    expect(adaWriting.myAnswers).toEqual({});
    expect(boWriting.myAnswers).toEqual({});
    expect(cyWriting.myAnswers).toEqual({});
    expect(adaWriting.canWrite).toBe(true);
    expect(adaWriting.canLockIn).toBe(true);
    expect(stageWriting.myAnswers).toBeNull();
    expect(stageWriting.canWrite).toBe(false);
    expect(stageWriting.canLockIn).toBe(false);
    expect(stageWriting.canActAsGm).toBe(false);

    const [c0, c1, c2, c3, c4] = adaWriting.categories.map((category) => category.id) as [
      string,
      string,
      string,
      string,
      string,
    ];
    const prefix = letter!;
    const duplicate0 = `${prefix}pple`;
    const duplicate1 = `${prefix}anana`;
    const adaAnswers: Record<string, string> = {
      [c0]: duplicate0,
      [c1]: duplicate1,
      [c2]: `${prefix}da-soup`,
      [c3]: `${prefix}da-song`,
      [c4]: `${prefix}da-shoe`,
    };
    const boAnswers: Record<string, string> = {
      [c0]: duplicate0,
      [c1]: `${prefix}o-dance`,
      [c2]: `${prefix}o-soup`,
      [c3]: "Zzz",
      [c4]: `${prefix}o-shoe`,
    };
    const cyAnswers: Record<string, string> = {
      [c0]: `${prefix}y-spice`,
      [c1]: duplicate1,
      [c2]: `${prefix}y-soup`,
      [c3]: `${prefix}y-song`,
      [c4]: `${prefix}y-shoe`,
    };

    // 6. Ada submits a draft — nobody else sees her words
    adaWs.send({
      type: "game:action",
      action: { type: "submit_answers", answers: adaAnswers },
    });
    const afterAdaMsgs = await waitForAllGameUpdates<NpatView>(
      allSockets,
      (view) => view.phase === "writing" && view.submittedCount === 1,
    );
    const afterAdaViews = afterAdaMsgs.map((msg) => msg.view as NpatView);
    expect(afterAdaViews[0]!.myAnswers).toEqual(adaAnswers);
    expect(afterAdaViews[0]!.submittedIds).toEqual([created.participantId]);
    expect(afterAdaViews[0]!.lockedInIds).toEqual([]);
    for (let index = 0; index < afterAdaViews.length; index += 1) {
      const view = afterAdaViews[index]!;
      expect(view.reviewBoard).toBeNull();
      expect(view.moderatorAnswers).toBeNull();
      if (index === 3) {
        expect(view.myAnswers).toBeNull();
      } else if (index !== 0) {
        expect(view.myAnswers).toEqual({});
      }
      if (index !== 0) {
        const serialized = JSON.stringify(view);
        expect(serialized).not.toContain(`${prefix}da-soup`);
        expect(serialized).not.toContain(`${prefix}da-song`);
        expect(serialized).not.toContain(`${prefix}da-shoe`);
      }
    }

    // 7. Bo submits a draft — Ada never sees Bo's drop and Cy/Stage see neither draft
    boWs.send({
      type: "game:action",
      action: { type: "submit_answers", answers: boAnswers },
    });
    const afterBoMsgs = await waitForAllGameUpdates<NpatView>(
      allSockets,
      (view) => view.phase === "writing" && view.submittedCount === 2,
    );
    const afterBoViews = afterBoMsgs.map((msg) => msg.view as NpatView);
    expect(afterBoViews[0]!.myAnswers).toEqual(adaAnswers);
    expect(afterBoViews[1]!.myAnswers).toEqual(boAnswers);
    expect(afterBoViews[2]!.myAnswers).toEqual({});
    expect(afterBoViews[3]!.myAnswers).toBeNull();
    expect(afterBoViews[0]!.submittedIds).toEqual([created.participantId, boJoined.participantId]);
    for (let index = 0; index < afterBoViews.length; index += 1) {
      const view = afterBoViews[index]!;
      expect(view.reviewBoard).toBeNull();
      expect(view.moderatorAnswers).toBeNull();
      const serialized = JSON.stringify(view);
      if (index === 0) {
        expect(serialized).not.toContain(`${prefix}o-dance`);
        expect(serialized).not.toContain(`${prefix}o-soup`);
        expect(serialized).not.toContain(`${prefix}o-shoe`);
      } else if (index === 1) {
        expect(serialized).not.toContain(`${prefix}da-soup`);
        expect(serialized).not.toContain(`${prefix}da-song`);
        expect(serialized).not.toContain(`${prefix}da-shoe`);
      } else {
        expect(serialized).not.toContain(`${prefix}da-soup`);
        expect(serialized).not.toContain(`${prefix}o-dance`);
      }
    }

    // 8. Cy locks in with answers; Ada and Bo then lock in to open the Cap! review
    cyWs.send({
      type: "game:action",
      action: { type: "lock_in", answers: cyAnswers },
    });
    const afterCyLockMsgs = await waitForAllGameUpdates<NpatView>(
      allSockets,
      (view) => view.phase === "writing" && view.lockedInCount === 1,
    );
    const afterCyLockViews = afterCyLockMsgs.map((msg) => msg.view as NpatView);
    expect(afterCyLockViews[2]!.myLockedIn).toBe(true);
    expect(afterCyLockViews[2]!.myAnswers).toEqual(cyAnswers);
    expect(afterCyLockViews[2]!.lockedInIds).toEqual([cyJoined.participantId]);
    expect(afterCyLockViews[2]!.canWrite).toBe(false);
    expect(afterCyLockViews[0]!.myLockedIn).toBe(false);

    adaWs.send({ type: "game:action", action: { type: "lock_in" } });
    const afterAdaLockMsgs = await waitForAllGameUpdates<NpatView>(
      allSockets,
      (view) => view.phase === "writing" && view.lockedInCount === 2,
    );
    const afterAdaLockView = afterAdaLockMsgs[0]!.view as NpatView;
    expect(afterAdaLockView.myLockedIn).toBe(true);
    expect(afterAdaLockView.lockedInIds).toEqual([
      created.participantId,
      cyJoined.participantId,
    ]);

    boWs.send({ type: "game:action", action: { type: "lock_in" } });
    const reviewMsgs = await waitForAllGameUpdates<NpatView>(
      allSockets,
      (view) => view.phase === "review" && view.roundNumber === 1,
    );
    const reviewViews = reviewMsgs.map((msg) => msg.view as NpatView);
    const adaReview = reviewViews[0]!;
    const stageReview = reviewViews[3]!;
    for (const view of reviewViews) {
      expect(view.phase).toBe("review");
      expect(view.roundLetter).toBe(letter);
      expect(view.reviewBoard).not.toBeNull();
      expect(view.moderatorAnswers).toBeNull();
      expect(view.vetoCases).toEqual([]);
    }

    const totalPointsFor = (view: NpatView, participantId: string): number =>
      (view.reviewBoard?.categories ?? []).reduce((sum, category) => {
        const answer = category.answers.find((row) => row.participantId === participantId);
        return sum + (answer?.points ?? 0);
      }, 0);

    expect(totalPointsFor(adaReview, created.participantId)).toBe(40);
    expect(totalPointsFor(adaReview, boJoined.participantId)).toBe(35);
    expect(totalPointsFor(adaReview, cyJoined.participantId)).toBe(45);
    expect(totalPointsFor(stageReview, boJoined.participantId)).toBe(35);

    const cat0Board = adaReview.reviewBoard!.categories.find((cat) => cat.categoryId === c0)!;
    expect(cat0Board.answers.find((row) => row.participantId === created.participantId)).toMatchObject({
      duplicateCount: 2,
      unique: false,
      points: 5,
    });
    expect(cat0Board.answers.find((row) => row.participantId === boJoined.participantId)).toMatchObject({
      duplicateCount: 2,
      unique: false,
      points: 5,
    });
    expect(cat0Board.answers.find((row) => row.participantId === cyJoined.participantId)).toMatchObject({
      duplicateCount: 1,
      unique: true,
      points: 10,
    });
    const cat1BoardBefore = adaReview.reviewBoard!.categories.find((cat) => cat.categoryId === c1)!;
    const boCat1Before = cat1BoardBefore.answers.find(
      (row) => row.participantId === boJoined.participantId,
    )!;
    expect(boCat1Before).toMatchObject({ unique: true, points: 10, struck: false });
    const cat3Board = adaReview.reviewBoard!.categories.find((cat) => cat.categoryId === c3)!;
    expect(cat3Board.answers.find((row) => row.participantId === boJoined.participantId)).toMatchObject({
      startsWithLetter: false,
      points: 0,
      unique: false,
      duplicateCount: 0,
    });

    // 9. Ada calls Cap! on Bo's answer; a veto strike recalculates its score to 0
    adaWs.send({
      type: "game:action",
      action: {
        type: "flag_answer",
        targetParticipantId: boJoined.participantId,
        categoryId: c1,
      },
    });
    const flaggedMsgs = await waitForAllGameUpdates<NpatView>(
      allSockets,
      (view) => view.phase === "review" && view.vetoCases.length === 1,
    );
    const flaggedViews = flaggedMsgs.map((msg) => msg.view as NpatView);
    const flaggedAda = flaggedViews[0]!;
    expect(flaggedAda.vetoCases[0]).toMatchObject({
      targetParticipantId: boJoined.participantId,
      categoryId: c1,
      answer: boAnswers[c1],
      flaggedBy: [created.participantId],
      strikes: 1,
      keeps: 0,
      vetoStruck: false,
      gmStruck: false,
      gmOverride: "none",
      struck: false,
    });
    expect(flaggedViews[1]!.vetoCases).toHaveLength(1);
    expect(flaggedViews[3]!.vetoCases).toHaveLength(1);
    expect(totalPointsFor(flaggedAda, boJoined.participantId)).toBe(35);

    cyWs.send({
      type: "game:action",
      action: {
        type: "vote_veto",
        targetParticipantId: boJoined.participantId,
        categoryId: c1,
        vote: "strike",
      },
    });
    const struckMsgs = await waitForAllGameUpdates<NpatView>(
      allSockets,
      (view) => view.phase === "review" && view.vetoCases[0]?.strikes === 2,
    );
    const struckViews = struckMsgs.map((msg) => msg.view as NpatView);
    const struckView = struckViews[0]!;
    expect(struckView.vetoCases[0]).toMatchObject({
      strikes: 2,
      keeps: 0,
      vetoStruck: true,
      gmStruck: false,
      gmOverride: "none",
      struck: true,
    });
    expect(
      struckView.vetoCases[0]?.votes
        .map((vote) => vote.voterId)
        .sort(),
    ).toEqual([created.participantId, cyJoined.participantId].sort());
    const boCat1After = struckView.reviewBoard!.categories
      .find((cat) => cat.categoryId === c1)!
      .answers.find((row) => row.participantId === boJoined.participantId)!;
    expect(boCat1After).toMatchObject({
      struck: true,
      unique: false,
      duplicateCount: 0,
      points: 0,
    });
    expect(totalPointsFor(struckView, created.participantId)).toBe(40);
    expect(totalPointsFor(struckView, boJoined.participantId)).toBe(25);
    expect(totalPointsFor(struckView, cyJoined.participantId)).toBe(45);

    // 10. Score Round 1
    adaWs.send({ type: "game:action", action: { type: "advance_phase" } });
    const round1ScoresMsgs = await waitForAllGameUpdates<NpatView>(
      allSockets,
      (view) => view.phase === "round_scores" && view.roundNumber === 1,
    );
    const round1ScoresViews = round1ScoresMsgs.map((msg) => msg.view as NpatView);
    const round1ScoresView = round1ScoresViews[0]!;
    expect(round1ScoresViews[3]!.roundScores).toHaveLength(3);
    expect(round1ScoresView.reviewBoard).not.toBeNull();
    expect(round1ScoresView.vetoCases[0]?.struck).toBe(true);
    const scoresById = new Map(
      round1ScoresView.roundScores.map((row) => [row.participantId, row] as const),
    );
    expect(scoresById.get(created.participantId)).toMatchObject({
      roundPoints: 40,
      totalScore: 40,
      rank: 2,
      uniqueCount: 3,
      duplicateCount: 2,
      struckCount: 0,
      missedCount: 0,
    });
    expect(scoresById.get(boJoined.participantId)).toMatchObject({
      roundPoints: 25,
      totalScore: 25,
      rank: 3,
      uniqueCount: 2,
      duplicateCount: 1,
      struckCount: 1,
      missedCount: 1,
    });
    expect(scoresById.get(cyJoined.participantId)).toMatchObject({
      roundPoints: 45,
      totalScore: 45,
      rank: 1,
      uniqueCount: 4,
      duplicateCount: 1,
      struckCount: 0,
      missedCount: 0,
    });
    const standingsAfterRound1 = new Map(
      round1ScoresView.standings.map((row) => [row.participantId, row] as const),
    );
    expect(standingsAfterRound1.get(created.participantId)?.score).toBe(40);
    expect(standingsAfterRound1.get(boJoined.participantId)?.score).toBe(25);
    expect(standingsAfterRound1.get(cyJoined.participantId)?.score).toBe(45);

    // 11. Play out Rounds 2 and 3 (everyone scores 50 fresh unique answers per round)
    for (let roundNumber = 2; roundNumber <= 3; roundNumber += 1) {
      adaWs.send({ type: "game:action", action: { type: "advance_phase" } });
      const spinMsg = await adaWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as NpatView).phase === "letter_spin" &&
          (m.view as NpatView).roundNumber === roundNumber,
      );
      const roundLetter = (spinMsg.view as NpatView).roundLetter!;
      expect(roundLetter).toMatch(/^[A-Z]$/);

      adaWs.send({ type: "game:action", action: { type: "advance_phase" } });
      const writingMsg = await adaWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as NpatView).phase === "writing" &&
          (m.view as NpatView).roundNumber === roundNumber,
      );
      const roundWritingView = writingMsg.view as NpatView;
      const categoryIds = roundWritingView.categories.map((category) => category.id);
      const makeAnswers = (tag: string): Record<string, string> =>
        Object.fromEntries(
          categoryIds.map((categoryId, index) => [categoryId, `${roundLetter}${tag}${index}`]),
        );

      adaWs.send({
        type: "game:action",
        action: { type: "lock_in", answers: makeAnswers("ada") },
      });
      boWs.send({
        type: "game:action",
        action: { type: "lock_in", answers: makeAnswers("bo") },
      });
      cyWs.send({
        type: "game:action",
        action: { type: "lock_in", answers: makeAnswers("cy") },
      });

      const reviewMsg = await adaWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as NpatView).phase === "review" &&
          (m.view as NpatView).roundNumber === roundNumber,
      );
      expect(totalPointsFor(reviewMsg.view as NpatView, created.participantId)).toBe(50);
      expect(totalPointsFor(reviewMsg.view as NpatView, boJoined.participantId)).toBe(50);
      expect(totalPointsFor(reviewMsg.view as NpatView, cyJoined.participantId)).toBe(50);

      adaWs.send({ type: "game:action", action: { type: "advance_phase" } });
      const roundScoresMsg = await adaWs.waitFor(
        (m): m is Extract<ServerMessage, { type: "game:update" }> =>
          m.type === "game:update" &&
          (m.view as NpatView).phase === "round_scores" &&
          (m.view as NpatView).roundNumber === roundNumber,
      );
      const roundScoresView = roundScoresMsg.view as NpatView;
      const cumulativeBonus = (roundNumber - 1) * 50;
      const roundScoresById = new Map(
        roundScoresView.roundScores.map((row) => [row.participantId, row] as const),
      );
      expect(roundScoresById.get(created.participantId)).toMatchObject({
        roundPoints: 50,
        totalScore: 40 + cumulativeBonus,
        rank: 2,
      });
      expect(roundScoresById.get(boJoined.participantId)).toMatchObject({
        roundPoints: 50,
        totalScore: 25 + cumulativeBonus,
        rank: 3,
      });
      expect(roundScoresById.get(cyJoined.participantId)).toMatchObject({
        roundPoints: 50,
        totalScore: 45 + cumulativeBonus,
        rank: 1,
      });
    }

    // 12. Finish to final_podium and verify session + club leaderboards
    adaWs.send({ type: "game:action", action: { type: "advance_phase" } });
    const podiumSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" && m.room.gameHistoryCount === 1,
        ),
      ),
    );
    const podiumSnap = podiumSnaps[0]!;
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    const podiumView = podiumSnap.activeGame?.view as NpatView;
    expect(podiumView.phase).toBe("final_podium");
    expect(podiumView.podium).not.toBeNull();
    expect(podiumView.podium?.winnerLabel).toBe("Cy");
    expect(podiumView.podium?.entries.map((entry) => entry.participantId)).toEqual([
      cyJoined.participantId,
      created.participantId,
      boJoined.participantId,
    ]);
    expect(podiumView.podium?.entries.map((entry) => entry.score)).toEqual([145, 140, 125]);
    expect(
      podiumView.podium?.highlights.find((highlight) => highlight.label === "Unique Gems")?.value,
    ).toBe("Cy (14 gems)");
    expect(
      podiumView.podium?.highlights.find((highlight) => highlight.label === "Cap! Caller")?.value,
    ).toBe("Ada (1 challenge)");
    expect(
      podiumView.podium?.highlights.find((highlight) => highlight.label === "Rounds Scored")?.value,
    ).toBe("3");

    expect(podiumSnap.sessionLeaderboard).toHaveLength(3);
    const cySession = podiumSnap.sessionLeaderboard.find(
      (entry) => entry.participantId === cyJoined.participantId,
    );
    expect(cySession?.sessionPoints).toBe(10);
    expect(cySession?.wins).toBe(1);
    expect(cySession?.gamesPlayed).toBe(1);
    const adaSession = podiumSnap.sessionLeaderboard.find(
      (entry) => entry.participantId === created.participantId,
    );
    expect(adaSession?.sessionPoints).toBe(7);
    expect(adaSession?.wins).toBe(0);
    expect(adaSession?.gamesPlayed).toBe(1);
    const boSession = podiumSnap.sessionLeaderboard.find(
      (entry) => entry.participantId === boJoined.participantId,
    );
    expect(boSession?.sessionPoints).toBe(5);
    expect(boSession?.wins).toBe(0);
    expect(boSession?.gamesPlayed).toBe(1);

    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((entry) => entry.handle === "ada_npat");
    const boEntry = clubLb.leaderboard.find((entry) => entry.handle === "bo_npat");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.wins).toBe(0);
    expect(boEntry?.wins).toBe(0);
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["npat"]);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["npat"]);
  });

  it("runs a full secret-safe No Talk Am! (Taboo) game over WebSockets", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-taboo-game",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_taboo",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_taboo",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    // 4 competing players = 2 teams of 2, plus Big Screen Stage
    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "No Talk Am Night",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });
    const cyJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cy" }),
    });
    const dayoJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Dayo" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const cyWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${cyJoined.deviceToken}`);
    const dayoWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${dayoJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, cyWs, dayoWs, stageWs);
    const allSockets = [adaWs, boWs, cyWs, dayoWs, stageWs];

    await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );

    // Team A (Terracotta) = Ada + Cy; Team B (Sage) = Bo + Dayo
    adaWs.send({
      type: "room:start_game",
      gameId: "taboo",
      config: {
        packIds: ["builtin-taboo-lagos"],
        teamCount: 2,
        teamAssignments: {
          [created.participantId]: "terracotta-foxes",
          [cyJoined.participantId]: "terracotta-foxes",
          [boJoined.participantId]: "sage-owls",
          [dayoJoined.participantId]: "sage-owls",
        },
        turnSeconds: 45,
        roundsPerTeam: 1,
        tabooPenalty: 1,
        passLimit: 3,
      },
    });

    const startSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" && m.activeGame?.gameId === "taboo",
        ),
      ),
    );
    const startViews = startSnaps.map((snap) => snap.activeGame?.view as TabooView);
    const startView = startViews[0]!;
    expect(startView.phase).toBe("intro");
    expect(startView.teams).toHaveLength(2);
    expect(startView.teams[0]).toMatchObject({
      id: "terracotta-foxes",
      memberIds: [created.participantId, cyJoined.participantId],
      score: 0,
    });
    expect(startView.teams[1]).toMatchObject({
      id: "sage-owls",
      memberIds: [boJoined.participantId, dayoJoined.participantId],
      score: 0,
    });
    expect(startView.totalTurns).toBe(2);
    expect(startView.roundNumber).toBe(1);
    expect(startView.totalRounds).toBe(1);
    expect(startView.currentCard).toBeNull();
    expect(startView.activeClueGiver).toBeNull();
    for (const view of startViews) {
      expect(view.phase).toBe("intro");
      expect(view.currentCard).toBeNull();
    }
    expect(startViews[4]!.viewerRole).toBe("stage");

    // Start the game -> handoff for Team A, still no card exposed
    adaWs.send({ type: "game:action", action: { type: "start_game" } });
    const handoffMsgs = await waitForAllGameUpdates<TabooView>(
      allSockets,
      (view) => view.phase === "handoff" && view.currentTeamId === "terracotta-foxes",
    );
    const handoffViews = handoffMsgs.map((msg) => msg.view as TabooView);
    const adaHandoff = handoffViews[0]!;
    expect(adaHandoff.activeClueGiver?.id).toBe(created.participantId);
    expect(adaHandoff.isCurrentClueGiver).toBe(true);
    expect(adaHandoff.viewerRole).toBe("clue_giver");
    expect(adaHandoff.canStartTurn).toBe(true);
    expect(adaHandoff.currentCard).toBeNull();
    for (const view of handoffViews) {
      expect(view.phase).toBe("handoff");
      expect(view.currentCard).toBeNull();
    }
    expect(handoffViews[4]!.viewerRole).toBe("stage");

    // Enter the turn and check strict card secrecy
    adaWs.send({ type: "game:action", action: { type: "start_turn" } });
    const turnMsgs = await waitForAllGameUpdates<TabooView>(
      allSockets,
      (view) => view.phase === "turn" && view.currentTeamId === "terracotta-foxes",
    );
    const adaTurn = turnMsgs[0]!.view as TabooView;
    const boTurn = turnMsgs[1]!.view as TabooView;
    const cyTurn = turnMsgs[2]!.view as TabooView;
    const dayoTurn = turnMsgs[3]!.view as TabooView;
    const stageTurn = turnMsgs[4]!.view as TabooView;

    expect(adaTurn.viewerRole).toBe("clue_giver");
    expect(adaTurn.isCurrentClueGiver).toBe(true);
    expect(adaTurn.currentCard).not.toBeNull();
    const clueCard = adaTurn.currentCard!;
    expect(clueCard.word.length).toBeGreaterThan(0);
    expect(clueCard.forbidden.length).toBeGreaterThan(0);
    expect(clueCard.category.length).toBeGreaterThan(0);
    expect(adaTurn.canAwardGotIt).toBe(true);
    expect(adaTurn.canPass).toBe(true);
    expect(adaTurn.canBuzzTaboo).toBe(false);

    for (const buzzerView of [boTurn, dayoTurn]) {
      expect(buzzerView.viewerRole).toBe("buzzer_police");
      expect(buzzerView.isCurrentClueGiver).toBe(false);
      expect(buzzerView.currentCard).toEqual(clueCard);
      expect(buzzerView.canBuzzTaboo).toBe(true);
      expect(buzzerView.canAwardGotIt).toBe(false);
    }

    // Clue-Giver's OWN teammate (guesser) and the Big Screen Stage never see the card
    expect(cyTurn.viewerRole).toBe("guesser");
    expect(cyTurn.currentCard).toBeNull();
    expect(cyTurn.canAwardGotIt).toBe(false);
    expect(cyTurn.canBuzzTaboo).toBe(false);
    expect(JSON.stringify(cyTurn)).not.toContain('"forbidden"');
    expect(JSON.stringify(cyTurn)).not.toContain(clueCard.id);
    expect(stageTurn.viewerRole).toBe("stage");
    expect(stageTurn.currentCard).toBeNull();
    expect(stageTurn.canAwardGotIt).toBe(false);
    expect(stageTurn.canBuzzTaboo).toBe(false);
    expect(JSON.stringify(stageTurn)).not.toContain('"forbidden"');
    expect(JSON.stringify(stageTurn)).not.toContain(clueCard.id);

    for (const view of [adaTurn, boTurn, cyTurn, dayoTurn, stageTurn]) {
      expect(view.turnGotItCount).toBe(0);
      expect(view.turnTabooCount).toBe(0);
      expect(view.turnHistory).toEqual([]);
      expect(view.lastBuzz).toBeNull();
    }

    // Clue-Giver marks Got It -> Team A +1 and a fresh card is drawn
    adaWs.send({ type: "game:action", action: { type: "got_it" } });
    const afterGotItMsgs = await waitForAllGameUpdates<TabooView>(
      allSockets,
      (view) => view.phase === "turn" && view.turnGotItCount === 1,
    );
    const afterGotItViews = afterGotItMsgs.map((msg) => msg.view as TabooView);
    const adaAfterGotIt = afterGotItViews[0]!;
    const boAfterGotIt = afterGotItViews[1]!;
    const cyAfterGotIt = afterGotItViews[2]!;
    const stageAfterGotIt = afterGotItViews[4]!;
    expect(adaAfterGotIt.teams.find((team) => team.id === "terracotta-foxes")?.score).toBe(1);
    expect(adaAfterGotIt.teams.find((team) => team.id === "sage-owls")?.score).toBe(0);
    expect(adaAfterGotIt.turnGotItCount).toBe(1);
    expect(adaAfterGotIt.turnTabooCount).toBe(0);
    expect(adaAfterGotIt.lastBuzz).toBeNull();
    expect(adaAfterGotIt.turnHistory).toHaveLength(1);
    expect(adaAfterGotIt.turnHistory[0]).toMatchObject({
      cardId: clueCard.id,
      word: clueCard.word,
      outcome: "got_it",
      pointsDelta: 1,
    });
    expect(adaAfterGotIt.currentCard).not.toBeNull();
    expect(adaAfterGotIt.currentCard?.id).not.toBe(clueCard.id);
    expect(boAfterGotIt.currentCard).toEqual(adaAfterGotIt.currentCard);
    expect(boAfterGotIt.turnHistory).toEqual([]);
    expect(cyAfterGotIt.currentCard).toBeNull();
    expect(cyAfterGotIt.turnHistory).toEqual([]);
    expect(stageAfterGotIt.currentCard).toBeNull();
    expect(stageAfterGotIt.turnHistory).toEqual([]);

    // Opposing Buzzer Police slams TABOO! -> Team A -1, buzz log records Bo
    boWs.send({ type: "game:action", action: { type: "buzz_taboo" } });
    const afterBuzzMsgs = await waitForAllGameUpdates<TabooView>(
      allSockets,
      (view) => view.phase === "turn" && view.turnTabooCount === 1,
    );
    const afterBuzzViews = afterBuzzMsgs.map((msg) => msg.view as TabooView);
    const adaAfterBuzz = afterBuzzViews[0]!;
    const boAfterBuzz = afterBuzzViews[1]!;
    const cyAfterBuzz = afterBuzzViews[2]!;
    const dayoAfterBuzz = afterBuzzViews[3]!;
    const stageAfterBuzz = afterBuzzViews[4]!;
    expect(adaAfterBuzz.teams.find((team) => team.id === "terracotta-foxes")?.score).toBe(0);
    expect(adaAfterBuzz.turnGotItCount).toBe(1);
    expect(adaAfterBuzz.turnTabooCount).toBe(1);
    expect(adaAfterBuzz.lastBuzz).toMatchObject({
      buzzerId: boJoined.participantId,
      buzzerName: "Bo",
    });
    expect(typeof adaAfterBuzz.lastBuzz?.at).toBe("number");
    expect(adaAfterBuzz.turnHistory).toHaveLength(2);
    expect(adaAfterBuzz.turnHistory[1]).toMatchObject({
      outcome: "taboo",
      buzzedByParticipantId: boJoined.participantId,
      buzzedByName: "Bo",
      pointsDelta: -1,
    });
    expect(boAfterBuzz.turnHistory).toEqual([]);
    expect(dayoAfterBuzz.lastBuzz?.buzzerId).toBe(boJoined.participantId);
    expect(cyAfterBuzz.lastBuzz?.buzzerId).toBe(boJoined.participantId);
    expect(stageAfterBuzz.lastBuzz?.buzzerId).toBe(boJoined.participantId);
    expect(cyAfterBuzz.currentCard).toBeNull();
    expect(stageAfterBuzz.currentCard).toBeNull();

    // One more Got It so Team A finishes the turn ahead
    adaWs.send({ type: "game:action", action: { type: "got_it" } });
    const afterSecondGotItMsgs = await waitForAllGameUpdates<TabooView>(
      allSockets,
      (view) => view.phase === "turn" && view.turnGotItCount === 2,
    );
    const adaAfterSecondGotIt = afterSecondGotItMsgs[0]!.view as TabooView;
    expect(adaAfterSecondGotIt.teams.find((team) => team.id === "terracotta-foxes")?.score).toBe(1);
    expect(adaAfterSecondGotIt.turnGotItCount).toBe(2);
    expect(adaAfterSecondGotIt.turnTabooCount).toBe(1);
    expect(adaAfterSecondGotIt.turnHistory).toHaveLength(3);
    expect(adaAfterSecondGotIt.turnHistory.map((record) => record.outcome)).toEqual([
      "got_it",
      "taboo",
      "got_it",
    ]);

    // End turn -> summary makes the full turn history public
    adaWs.send({ type: "game:action", action: { type: "end_turn" } });
    const summaryMsgs = await waitForAllGameUpdates<TabooView>(
      allSockets,
      (view) => view.phase === "turn_summary" && view.currentTeamId === "terracotta-foxes",
    );
    const summaryViews = summaryMsgs.map((msg) => msg.view as TabooView);
    for (const view of summaryViews) {
      expect(view.phase).toBe("turn_summary");
      expect(view.currentCard).toBeNull();
      expect(view.turnGotItCount).toBe(2);
      expect(view.turnTabooCount).toBe(1);
      expect(view.turnHistory).toHaveLength(3);
      expect(view.turnHistory.map((record) => record.outcome)).toEqual([
        "got_it",
        "taboo",
        "got_it",
      ]);
      expect(view.lastBuzz?.buzzerId).toBe(boJoined.participantId);
    }

    // Move to Team B's turn and finish the game
    adaWs.send({ type: "game:action", action: { type: "next_turn" } });
    const secondHandoffMsgs = await waitForAllGameUpdates<TabooView>(
      allSockets,
      (view) => view.phase === "handoff" && view.currentTeamId === "sage-owls",
    );
    const secondHandoffViews = secondHandoffMsgs.map((msg) => msg.view as TabooView);
    expect(secondHandoffViews[1]!.activeClueGiver?.id).toBe(boJoined.participantId);
    expect(secondHandoffViews[1]!.isCurrentClueGiver).toBe(true);
    for (const view of secondHandoffViews) {
      expect(view.currentCard).toBeNull();
    }

    adaWs.send({ type: "game:action", action: { type: "start_turn" } });
    const secondTurnMsgs = await waitForAllGameUpdates<TabooView>(
      allSockets,
      (view) => view.phase === "turn" && view.currentTeamId === "sage-owls",
    );
    const adaSecondTurn = secondTurnMsgs[0]!.view as TabooView;
    const boSecondTurn = secondTurnMsgs[1]!.view as TabooView;
    const cySecondTurn = secondTurnMsgs[2]!.view as TabooView;
    const dayoSecondTurn = secondTurnMsgs[3]!.view as TabooView;
    const stageSecondTurn = secondTurnMsgs[4]!.view as TabooView;
    expect(boSecondTurn.viewerRole).toBe("clue_giver");
    expect(boSecondTurn.currentCard).not.toBeNull();
    expect(dayoSecondTurn.viewerRole).toBe("guesser");
    expect(dayoSecondTurn.currentCard).toBeNull();
    expect(adaSecondTurn.currentCard).toEqual(boSecondTurn.currentCard);
    expect(cySecondTurn.currentCard).toEqual(boSecondTurn.currentCard);
    expect(stageSecondTurn.currentCard).toBeNull();

    adaWs.send({ type: "game:action", action: { type: "end_turn" } });
    await waitForAllGameUpdates<TabooView>(
      allSockets,
      (view) => view.phase === "turn_summary" && view.currentTeamId === "sage-owls",
    );
    adaWs.send({ type: "game:action", action: { type: "next_turn" } });

    const podiumSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" && m.room.gameHistoryCount === 1,
        ),
      ),
    );
    const podiumSnap = podiumSnaps[0]!;
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    const podiumView = podiumSnap.activeGame?.view as TabooView;
    expect(podiumView.phase).toBe("final_podium");
    expect(podiumView.podium).not.toBeNull();
    expect(podiumView.podium?.winnerLabel).toBe("Terracotta Foxes");
    expect(podiumView.podium?.summary).toBe("Terracotta Foxes won with 1 point!");
    expect(podiumView.currentCard).toBeNull();
    expect(podiumView.turnHistory).toEqual([]);
    const podiumHighlights = new Map(
      (podiumView.podium?.highlights ?? []).map((highlight) => [highlight.label, highlight.value]),
    );
    expect(podiumHighlights.get("Cards Cleared")).toBe("2");
    expect(podiumHighlights.get("Taboo Buzzes")).toBe("1");
    expect(podiumHighlights.get("Top Buzzer")).toBe("Bo (1)");
    expect(podiumHighlights.get("Best Turn")).toBe("Terracotta Foxes (+1)");
    expect(podiumHighlights.get("Teams")).toBe("2 squads");

    expect(podiumSnap.sessionLeaderboard).toHaveLength(4);
    const sessionById = new Map(
      podiumSnap.sessionLeaderboard.map((entry) => [entry.participantId, entry] as const),
    );
    for (const winnerId of [created.participantId, cyJoined.participantId]) {
      expect(sessionById.get(winnerId)).toMatchObject({
        sessionPoints: 9,
        wins: 1,
        gamesPlayed: 1,
      });
    }
    for (const loserId of [boJoined.participantId, dayoJoined.participantId]) {
      expect(sessionById.get(loserId)).toMatchObject({
        sessionPoints: 6,
        wins: 0,
        gamesPlayed: 1,
      });
    }

    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((entry) => entry.handle === "ada_taboo");
    const boEntry = clubLb.leaderboard.find((entry) => entry.handle === "bo_taboo");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.wins).toBe(1);
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["taboo"]);
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.wins).toBe(0);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["taboo"]);
  });

  it("runs a full secret-safe Na Who? game over WebSockets", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-nawho-game",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_nawho",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_nawho",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Na Who Night",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });
    const cyJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cy" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const cyWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${cyJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, cyWs, stageWs);
    const allSockets = [adaWs, boWs, cyWs, stageWs];

    await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );

    adaWs.send({
      type: "room:start_game",
      gameId: "nawho",
      config: {
        packIds: ["builtin-nawho-chill", "builtin-nawho-naija"],
        roundCount: 5,
        voteSeconds: 15,
        defendSeconds: 15,
        allowSelfVote: true,
      },
    });

    const startSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" && m.activeGame?.gameId === "nawho",
        ),
      ),
    );
    const startViews = startSnaps.map((snap) => snap.activeGame?.view as NaWhoView);
    for (const view of startViews) {
      expect(view.phase).toBe("intro");
      expect(view.roundNumber).toBe(1);
      expect(view.totalRounds).toBe(5);
      expect(view.prompt).not.toBeNull();
      expect(view.prompt?.prompt.length).toBeGreaterThan(0);
      expect(view.players).toHaveLength(3);
      expect(view.votedIds).toEqual([]);
      expect(view.myVoteTargetId).toBeNull();
      expect(view.reveal).toBeNull();
      expect(view.defend).toBeNull();
      expect(view.podium).toBeNull();
      expect(view.moderatorTally).toBeNull();
    }
    expect(startViews[0]!.isCompeting).toBe(true);
    expect(startViews[3]!.isCompeting).toBe(false);

    // Advance to voting
    adaWs.send({ type: "game:action", action: { type: "gm_next" } });
    const votingMsgs = await waitForAllGameUpdates<NaWhoView>(
      allSockets,
      (view) => view.phase === "voting" && view.roundNumber === 1,
    );
    const votingViews = votingMsgs.map((msg) => msg.view as NaWhoView);
    for (const view of votingViews) {
      expect(view.phase).toBe("voting");
      expect(view.prompt).not.toBeNull();
      expect(view.votedIds).toEqual([]);
      expect(view.votedCount).toBe(0);
      expect(view.eligibleVoterCount).toBe(3);
      expect(view.eligibleVoterIds).toEqual([
        created.participantId,
        boJoined.participantId,
        cyJoined.participantId,
      ]);
      expect(view.myVoteTargetId).toBeNull();
      expect(view.hasVoted).toBe(false);
      expect(view.reveal).toBeNull();
      expect(view.defend).toBeNull();
      expect(view.moderatorTally).toBeNull();
    }

    // Ada secretly votes Bo -> only Ada sees her own pick
    adaWs.send({
      type: "game:action",
      action: { type: "cast_vote", targetId: boJoined.participantId },
    });
    const afterVote1Msgs = await waitForAllGameUpdates<NaWhoView>(
      allSockets,
      (view) => view.phase === "voting" && view.votedCount === 1,
    );
    const afterVote1Views = afterVote1Msgs.map((msg) => msg.view as NaWhoView);
    expect(afterVote1Views[0]!.myVoteTargetId).toBe(boJoined.participantId);
    expect(afterVote1Views[0]!.hasVoted).toBe(true);
    for (let index = 1; index < afterVote1Views.length; index += 1) {
      const view = afterVote1Views[index]!;
      expect(view.myVoteTargetId).toBeNull();
      expect(view.hasVoted).toBe(false);
    }
    for (const view of afterVote1Views) {
      expect(view.votedIds).toEqual([created.participantId]);
      expect(view.votedCount).toBe(1);
      expect(view.reveal).toBeNull();
      expect(view.moderatorTally).toBeNull();
    }
    expect(afterVote1Views[3]!.myVoteTargetId).toBeNull();
    expect(afterVote1Views[3]!.votedIds).toEqual([created.participantId]);

    // Bo secretly votes Cy -> votes still hidden from everyone else and Stage
    boWs.send({
      type: "game:action",
      action: { type: "cast_vote", targetId: cyJoined.participantId },
    });
    const afterVote2Msgs = await waitForAllGameUpdates<NaWhoView>(
      allSockets,
      (view) => view.phase === "voting" && view.votedCount === 2,
    );
    const afterVote2Views = afterVote2Msgs.map((msg) => msg.view as NaWhoView);
    expect(afterVote2Views[0]!.myVoteTargetId).toBe(boJoined.participantId);
    expect(afterVote2Views[1]!.myVoteTargetId).toBe(cyJoined.participantId);
    expect(afterVote2Views[2]!.myVoteTargetId).toBeNull();
    expect(afterVote2Views[3]!.myVoteTargetId).toBeNull();
    expect(afterVote2Views[2]!.hasVoted).toBe(false);
    expect(afterVote2Views[3]!.hasVoted).toBe(false);
    for (const view of afterVote2Views) {
      expect(view.votedIds).toEqual([created.participantId, boJoined.participantId]);
      expect(view.votedCount).toBe(2);
      expect(view.reveal).toBeNull();
      expect(view.moderatorTally).toBeNull();
    }

    // Cy votes for Cy -> all voted, auto-advance to reveal with majority + landslide bonus
    cyWs.send({
      type: "game:action",
      action: { type: "cast_vote", targetId: cyJoined.participantId },
    });
    const revealMsgs = await waitForAllGameUpdates<NaWhoView>(
      allSockets,
      (view) => view.phase === "reveal" && view.roundNumber === 1,
    );
    const adaReveal = revealMsgs[0]!.view as NaWhoView;
    const boReveal = revealMsgs[1]!.view as NaWhoView;
    const cyReveal = revealMsgs[2]!.view as NaWhoView;
    const stageReveal = revealMsgs[3]!.view as NaWhoView;
    for (const view of [adaReveal, boReveal, cyReveal, stageReveal]) {
      expect(view.phase).toBe("reveal");
      expect(view.reveal).not.toBeNull();
      expect(view.myVoteTargetId).toBeNull();
      expect(view.votedIds).toEqual([]);
      expect(view.moderatorTally).toBeNull();
      expect(view.defend).not.toBeNull();
    }

    const firstReveal = adaReveal.reveal!;
    expect(firstReveal.roundNumber).toBe(1);
    expect(firstReveal.totalVotes).toBe(3);
    expect(firstReveal.maxVotes).toBe(2);
    expect(firstReveal.winnerIds).toEqual([cyJoined.participantId]);
    expect(firstReveal.winners).toHaveLength(1);
    expect(firstReveal.winners[0]).toMatchObject({
      id: cyJoined.participantId,
      nickname: "Cy",
      voteCount: 2,
      percent: 67,
    });
    expect(firstReveal.landslide).toBe(true);
    expect(firstReveal.pointsPerMatchingVoter).toBe(150);
    expect(firstReveal.matchingVoterIds).toEqual([
      boJoined.participantId,
      cyJoined.participantId,
    ]);
    expect(firstReveal.tallies).toHaveLength(2);
    expect(firstReveal.tallies[0]).toMatchObject({
      targetId: cyJoined.participantId,
      nickname: "Cy",
      voteCount: 2,
      percent: 67,
      isWinner: true,
    });
    expect(firstReveal.tallies[0]?.voters.map((voter) => voter.nickname)).toEqual(["Bo", "Cy"]);
    expect(firstReveal.tallies[0]?.voters.map((voter) => voter.pointsAwarded)).toEqual([150, 150]);
    expect(firstReveal.tallies[1]).toMatchObject({
      targetId: boJoined.participantId,
      nickname: "Bo",
      voteCount: 1,
      percent: 33,
      isWinner: false,
    });
    expect(firstReveal.tallies[1]?.voters.map((voter) => voter.nickname)).toEqual(["Ada"]);
    expect(firstReveal.tallies[1]?.voters.map((voter) => voter.pointsAwarded)).toEqual([0]);

    expect(adaReveal.reveal?.myPointsAwarded).toBe(0);
    expect(adaReveal.reveal?.iMatchedWinner).toBe(false);
    expect(adaReveal.reveal?.iAmWinner).toBe(false);
    expect(boReveal.reveal?.myPointsAwarded).toBe(150);
    expect(boReveal.reveal?.iMatchedWinner).toBe(true);
    expect(boReveal.reveal?.iAmWinner).toBe(false);
    expect(cyReveal.reveal?.myPointsAwarded).toBe(150);
    expect(cyReveal.reveal?.iMatchedWinner).toBe(true);
    expect(cyReveal.reveal?.iAmWinner).toBe(true);
    expect(stageReveal.reveal?.myPointsAwarded).toBe(0);
    expect(stageReveal.reveal?.iMatchedWinner).toBe(false);
    expect(stageReveal.reveal?.iAmWinner).toBe(false);

    const revealViews = [adaReveal, boReveal, cyReveal, stageReveal];
    for (let index = 0; index < revealViews.length; index += 1) {
      const view = revealViews[index]!;
      expect(view.defend).toMatchObject({
        active: true,
        winnerIds: [cyJoined.participantId],
        winnerNames: ["Cy"],
        seconds: 15,
        iAmDefending: index === 2,
      });
    }
    const playersAfterRound1 = new Map(
      adaReveal.players.map((player) => [player.id, player] as const),
    );
    expect(playersAfterRound1.get(created.participantId)?.score).toBe(0);
    expect(playersAfterRound1.get(boJoined.participantId)?.score).toBe(150);
    expect(playersAfterRound1.get(cyJoined.participantId)).toMatchObject({
      score: 150,
      timesCrowned: 1,
    });

    // Play out Rounds 2-5 where everyone votes for Cy (150 pts each round)
    for (let roundNumber = 2; roundNumber <= 5; roundNumber += 1) {
      adaWs.send({ type: "game:action", action: { type: "gm_next" } });
      const roundVotingMsgs = await waitForAllGameUpdates<NaWhoView>(
        allSockets,
        (view) => view.phase === "voting" && view.roundNumber === roundNumber,
      );
      expect(roundVotingMsgs[0]!.view as NaWhoView).toMatchObject({
        phase: "voting",
        roundNumber,
        votedCount: 0,
      });

      adaWs.send({
        type: "game:action",
        action: { type: "cast_vote", targetId: cyJoined.participantId },
      });
      boWs.send({
        type: "game:action",
        action: { type: "cast_vote", targetId: cyJoined.participantId },
      });
      cyWs.send({
        type: "game:action",
        action: { type: "cast_vote", targetId: cyJoined.participantId },
      });

      const roundRevealMsgs = await waitForAllGameUpdates<NaWhoView>(
        allSockets,
        (view) => view.phase === "reveal" && view.roundNumber === roundNumber,
      );
      const roundReveal = roundRevealMsgs[0]!.view as NaWhoView;
      expect(roundReveal.reveal?.winnerIds).toEqual([cyJoined.participantId]);
      expect(roundReveal.reveal?.landslide).toBe(true);
      expect(roundReveal.reveal?.pointsPerMatchingVoter).toBe(150);
      expect(roundReveal.reveal?.myPointsAwarded).toBe(150);
      expect(roundReveal.reveal?.tallies[0]?.voteCount).toBe(3);
    }

    // Finish to podium and verify leaderboards
    adaWs.send({ type: "game:action", action: { type: "gm_next" } });
    const podiumSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" && m.room.gameHistoryCount === 1,
        ),
      ),
    );
    const podiumSnap = podiumSnaps[0]!;
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    const podiumView = podiumSnap.activeGame?.view as NaWhoView;
    expect(podiumView.phase).toBe("final_podium");
    expect(podiumView.reveal).toBeNull();
    expect(podiumView.defend).toBeNull();
    expect(podiumView.podium).not.toBeNull();
    expect(podiumView.podium?.winnerLabel).toBe("Bo & Cy");
    expect(podiumView.podium?.summary).toBe("Bo & Cy tied at the top with 750 points!");
    expect(podiumView.podium?.roundsPlayed).toBe(5);
    expect(podiumView.podium?.mainCharacter).toEqual({
      playerIds: [cyJoined.participantId],
      names: ["Cy"],
      timesCrowned: 5,
    });
    const podiumHighlights = new Map(
      (podiumView.podium?.highlights ?? []).map((highlight) => [highlight.label, highlight.value]),
    );
    expect(podiumHighlights.get("Main Character of the Night")).toBe("Cy (5x crowned)");
    expect(podiumHighlights.get("Landslide Rounds")).toBe("5 of 5");
    expect(podiumHighlights.get("Votes Cast")).toBe("15");
    expect(podiumHighlights.get("Rounds Played")).toBe("5");

    expect(podiumSnap.sessionLeaderboard).toHaveLength(3);
    const sessionById = new Map(
      podiumSnap.sessionLeaderboard.map((entry) => [entry.participantId, entry] as const),
    );
    for (const winnerId of [boJoined.participantId, cyJoined.participantId]) {
      expect(sessionById.get(winnerId)).toMatchObject({
        sessionPoints: 9,
        wins: 1,
        gamesPlayed: 1,
      });
    }
    expect(sessionById.get(created.participantId)).toMatchObject({
      sessionPoints: 5,
      wins: 0,
      gamesPlayed: 1,
    });

    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((entry) => entry.handle === "ada_nawho");
    const boEntry = clubLb.leaderboard.find((entry) => entry.handle === "bo_nawho");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.wins).toBe(0);
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["nawho"]);
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.wins).toBe(1);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["nawho"]);
  });

  it("runs a full anonymous Banter Battle game over WebSockets", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-banter-game",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_banter",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_banter",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Banter Night",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });
    const cyJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cy" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const cyWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${cyJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, cyWs, stageWs);
    const allSockets = [adaWs, boWs, cyWs, stageWs];

    await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );

    // 3 players => Auto mode resolves to All-In
    adaWs.send({
      type: "room:start_game",
      gameId: "banter",
      config: {
        packIds: [
          "builtin-banter-lagos",
          "builtin-banter-home",
          "builtin-banter-dating",
          "builtin-banter-final",
        ],
        roundCount: 2,
        writeSeconds: 35,
        voteSeconds: 15,
        matchupMode: "auto",
      },
    });

    const startSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" && m.activeGame?.gameId === "banter",
        ),
      ),
    );
    const startViews = startSnaps.map((snap) => snap.activeGame?.view as BanterView);
    for (const view of startViews) {
      expect(view.phase).toBe("intro");
      expect(view.roundNumber).toBe(1);
      expect(view.totalRounds).toBe(2);
      expect(view.roundType).toBe("standard");
      expect(view.roundMultiplier).toBe(1);
      expect(view.matchupMode).toBe("all_in");
      expect(view.myPrompts).toEqual([]);
      expect(view.voting).toBeNull();
      expect(view.matchupReveal).toBeNull();
      expect(view.roundSummary).toBeNull();
      expect(view.moderatorMatchups).toBeNull();
      expect(view.moderatorVoting).toBeNull();
    }
    expect(startViews[0]!.isCompeting).toBe(true);
    expect(startViews[3]!.isCompeting).toBe(false);
    expect(startViews[3]!.isModerating).toBe(false);

    // Round 1 writing
    adaWs.send({ type: "game:action", action: { type: "gm_next" } });
    const writing1Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) => view.phase === "writing" && view.roundNumber === 1,
    );
    const adaWriting1 = writing1Msgs[0]!.view as BanterView;
    const boWriting1 = writing1Msgs[1]!.view as BanterView;
    const cyWriting1 = writing1Msgs[2]!.view as BanterView;
    const stageWriting1 = writing1Msgs[3]!.view as BanterView;
    for (const view of [adaWriting1, boWriting1, cyWriting1]) {
      expect(view.phase).toBe("writing");
      expect(view.roundNumber).toBe(1);
      expect(view.matchupMode).toBe("all_in");
      expect(view.matchupCount).toBe(1);
      expect(view.myPrompts).toHaveLength(1);
      expect(view.myPrompts[0]?.caption).toBe("");
      expect(view.myPrompts[0]?.submitted).toBe(false);
      expect(view.myPrompts[0]?.maxLength).toBe(140);
      expect(view.writingProgress).toMatchObject({
        submittedCount: 0,
        assignedCount: 3,
        connectedCount: 3,
        myAssigned: true,
        mySubmitted: false,
      });
      expect(view.moderatorMatchups).toBeNull();
      expect(view.moderatorVoting).toBeNull();
    }
    const round1Prompt = adaWriting1.myPrompts[0]!.prompt;
    expect(boWriting1.myPrompts[0]?.prompt.id).toBe(round1Prompt.id);
    expect(cyWriting1.myPrompts[0]?.prompt.id).toBe(round1Prompt.id);
    expect(stageWriting1.myPrompts).toEqual([]);
    expect(stageWriting1.writingProgress).toMatchObject({
      submittedCount: 0,
      assignedCount: 3,
      connectedCount: 3,
      myAssigned: false,
      mySubmitted: false,
    });

    const textAda1 = "The generator started singing and my whole street became a choir";
    const textBo1 = "Sharp sharp, make we no miss the last danfo home";
    const textCy1 = "My oga, that NEPA bill is not for this life";

    // Ada submits a caption - nobody else sees it
    adaWs.send({
      type: "game:action",
      action: { type: "submit_caption", text: textAda1 },
    });
    const afterAda1Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) => view.phase === "writing" && view.writingProgress?.submittedCount === 1,
    );
    const afterAda1Views = afterAda1Msgs.map((msg) => msg.view as BanterView);
    expect(afterAda1Views[0]!.myPrompts[0]).toMatchObject({
      caption: textAda1,
      submitted: true,
    });
    expect(afterAda1Views[1]!.myPrompts[0]).toMatchObject({
      caption: "",
      submitted: false,
    });
    expect(afterAda1Views[2]!.myPrompts[0]).toMatchObject({
      caption: "",
      submitted: false,
    });
    expect(JSON.stringify(afterAda1Views[1]!)).not.toContain(textAda1);
    expect(JSON.stringify(afterAda1Views[2]!)).not.toContain(textAda1);
    expect(JSON.stringify(afterAda1Views[3]!)).not.toContain(textAda1);

    // Bo submits a caption - Ada still only sees her own
    boWs.send({
      type: "game:action",
      action: { type: "submit_caption", text: textBo1 },
    });
    const afterBo1Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) => view.phase === "writing" && view.writingProgress?.submittedCount === 2,
    );
    const afterBo1Views = afterBo1Msgs.map((msg) => msg.view as BanterView);
    expect(afterBo1Views[0]!.myPrompts[0]?.caption).toBe(textAda1);
    expect(afterBo1Views[1]!.myPrompts[0]?.caption).toBe(textBo1);
    expect(afterBo1Views[2]!.myPrompts[0]?.caption).toBe("");
    expect(JSON.stringify(afterBo1Views[0]!)).not.toContain(textBo1);
    expect(JSON.stringify(afterBo1Views[2]!)).not.toContain(textBo1);
    expect(JSON.stringify(afterBo1Views[3]!)).not.toContain(textBo1);

    // Cy submits the final caption -> voting opens
    cyWs.send({
      type: "game:action",
      action: { type: "submit_caption", text: textCy1 },
    });
    const voting1Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) =>
        view.phase === "voting" && view.roundNumber === 1 && view.currentMatchupIndex === 0,
    );
    const adaVote1 = voting1Msgs[0]!.view as BanterView;
    const boVote1 = voting1Msgs[1]!.view as BanterView;
    const cyVote1 = voting1Msgs[2]!.view as BanterView;
    const stageVote1 = voting1Msgs[3]!.view as BanterView;
    const voting1Views = [adaVote1, boVote1, cyVote1, stageVote1];
    for (const view of voting1Views) {
      expect(view.phase).toBe("voting");
      expect(view.roundNumber).toBe(1);
      expect(view.roundType).toBe("standard");
      expect(view.roundMultiplier).toBe(1);
      expect(view.matchupMode).toBe("all_in");
      expect(view.matchupCount).toBe(1);
      expect(view.currentMatchupIndex).toBe(0);
      expect(view.writingProgress).toBeNull();
      expect(view.myPrompts).toEqual([]);
      expect(view.matchupReveal).toBeNull();
      expect(view.roundSummary).toBeNull();
      expect(view.moderatorMatchups).toBeNull();
      expect(view.moderatorVoting).toBeNull();
      expect(view.voting).not.toBeNull();
      const voting = view.voting!;
      expect(voting.matchupIndex).toBe(0);
      expect(voting.matchupCount).toBe(1);
      expect(voting.kind).toBe("all_in");
      expect(voting.prompt).toEqual(round1Prompt);
      expect(voting.captions).toHaveLength(3);
      expect(new Set(voting.captions.map((caption) => caption.text))).toEqual(
        new Set([textAda1, textBo1, textCy1]),
      );
      expect(voting.eligibleVoterCount).toBe(3);
      expect(voting.eligibleVoterIds).toEqual([]);
      expect(voting.votedParticipantIds).toEqual([]);
      expect(voting.votedCount).toBe(0);
      expect(voting.myVoteCaptionId).toBeNull();
      expect(voting.multiplier).toBe(1);
      expect(voting.perVotePoints).toBe(100);
      for (const caption of voting.captions) {
        expect(caption.isBlank).toBe(false);
        const rawCaption = caption as unknown as Record<string, unknown>;
        expect(Object.keys(rawCaption).sort()).toEqual([
          "captionId",
          "isBlank",
          "isOwn",
          "text",
        ]);
        expect(rawCaption.authorId).toBeUndefined();
        expect(rawCaption.authorName).toBeUndefined();
      }
      const serializedVoting = JSON.stringify(voting);
      expect(serializedVoting).not.toContain('"authorId"');
      expect(serializedVoting).not.toContain('"authorName"');
      const serializedCaptions = JSON.stringify(voting.captions);
      for (const participantId of [
        created.participantId,
        boJoined.participantId,
        cyJoined.participantId,
      ]) {
        expect(serializedCaptions).not.toContain(participantId);
      }
      for (const name of ["Ada", "Bo", "Cy"]) {
        expect(serializedCaptions).not.toContain(name);
      }
    }
    expect(adaVote1.voting!.captions.filter((caption) => caption.isOwn).map((c) => c.text)).toEqual([
      textAda1,
    ]);
    expect(boVote1.voting!.captions.filter((caption) => caption.isOwn).map((c) => c.text)).toEqual([
      textBo1,
    ]);
    expect(cyVote1.voting!.captions.filter((caption) => caption.isOwn).map((c) => c.text)).toEqual([
      textCy1,
    ]);
    expect(stageVote1.voting!.captions.every((caption) => !caption.isOwn)).toBe(true);
    expect(stageVote1.myParticipantId).toBeNull();
    expect(stageVote1.myNickname).toBeNull();
    expect(adaVote1.isModerating).toBe(false);

    const captionIdByText1 = new Map(
      adaVote1.voting!.captions.map((caption) => [caption.text, caption.captionId] as const),
    );
    const adaCaptionId1 = captionIdByText1.get(textAda1)!;
    const boCaptionId1 = captionIdByText1.get(textBo1)!;
    const cyCaptionId1 = captionIdByText1.get(textCy1)!;
    expect(adaCaptionId1 && boCaptionId1 && cyCaptionId1).toBeTruthy();

    // Ada and Cy vote for Bo's caption (2 votes, while Bo is blocked from self-voting)
    adaWs.send({
      type: "game:action",
      action: { type: "vote_caption", captionId: boCaptionId1 },
    });
    const afterVote1Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) =>
        view.phase === "voting" &&
        view.roundNumber === 1 &&
        view.voting?.votedCount === 1,
    );
    const afterVote1Views = afterVote1Msgs.map((msg) => msg.view as BanterView);
    expect(afterVote1Views[0]!.voting?.myVoteCaptionId).toBe(boCaptionId1);
    expect(afterVote1Views[0]!.voting?.canVote).toBe(false);
    expect(afterVote1Views[1]!.voting?.myVoteCaptionId).toBeNull();
    expect(afterVote1Views[1]!.voting?.canVote).toBe(true);
    expect(afterVote1Views[2]!.voting?.myVoteCaptionId).toBeNull();
    expect(afterVote1Views[3]!.voting?.myVoteCaptionId).toBeNull();
    expect(afterVote1Views[3]!.voting?.votedCount).toBe(1);

    cyWs.send({
      type: "game:action",
      action: { type: "vote_caption", captionId: boCaptionId1 },
    });
    const afterVote2Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) =>
        view.phase === "voting" &&
        view.roundNumber === 1 &&
        view.voting?.votedCount === 2,
    );
    const afterVote2Views = afterVote2Msgs.map((msg) => msg.view as BanterView);
    expect(afterVote2Views[0]!.voting?.myVoteCaptionId).toBe(boCaptionId1);
    expect(afterVote2Views[2]!.voting?.myVoteCaptionId).toBe(boCaptionId1);
    expect(afterVote2Views[1]!.voting?.myVoteCaptionId).toBeNull();
    expect(afterVote2Views[1]!.voting?.canVote).toBe(true);
    expect(afterVote2Views[3]!.voting?.votedCount).toBe(2);
    expect(afterVote2Views[3]!.matchupReveal).toBeNull();
    expect(JSON.stringify(afterVote2Views[3]!.voting)).not.toContain('"authorId"');
    expect(JSON.stringify(afterVote2Views[3]!.voting)).not.toContain('"authorName"');

    // Self-vote is rejected
    boWs.send({
      type: "game:action",
      action: { type: "vote_caption", captionId: boCaptionId1 },
    });
    const selfVoteError = await boWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "error" }> =>
        m.type === "error" && m.code === "ACTION_REJECTED",
    );
    expect(selfVoteError.message).toMatch(/own punchline/i);

    // GM finalizes the matchup -> Clean Sweep for Bo's caption
    adaWs.send({ type: "game:action", action: { type: "gm_next" } });
    const reveal1Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) => view.phase === "matchup_reveal" && view.roundNumber === 1,
    );
    const adaReveal1 = reveal1Msgs[0]!.view as BanterView;
    const boReveal1 = reveal1Msgs[1]!.view as BanterView;
    const cyReveal1 = reveal1Msgs[2]!.view as BanterView;
    const stageReveal1 = reveal1Msgs[3]!.view as BanterView;
    for (const view of [adaReveal1, boReveal1, cyReveal1, stageReveal1]) {
      expect(view.phase).toBe("matchup_reveal");
      expect(view.voting).toBeNull();
      expect(view.roundSummary).toBeNull();
      expect(view.moderatorMatchups).toBeNull();
      expect(view.moderatorVoting).toBeNull();
      expect(view.matchupReveal).not.toBeNull();
      expect(view.matchupReveal?.cleanSweep).toBe(true);
      expect(view.matchupReveal?.totalVotes).toBe(2);
      expect(view.matchupReveal?.multiplier).toBe(1);
      expect(view.matchupReveal?.perVotePoints).toBe(100);
      expect(view.matchupReveal?.winnerAuthorIds).toEqual([boJoined.participantId]);
      expect(view.matchupReveal?.winnerNames).toEqual(["Bo"]);
      expect(view.matchupReveal?.entries).toHaveLength(3);
    }
    const matchup1 = stageReveal1.matchupReveal!;
    const entries1ByAuthor = new Map(
      matchup1.entries.map((entry) => [entry.authorId, entry] as const),
    );
    expect(entries1ByAuthor.get(boJoined.participantId)).toMatchObject({
      text: textBo1,
      authorName: "Bo",
      voteCount: 2,
      votePercent: 100,
      votePoints: 200,
      knockoutBonus: 250,
      pointsAwarded: 450,
      isWinner: true,
      isCleanSweep: true,
      isOwn: false,
    });
    expect(entries1ByAuthor.get(created.participantId)).toMatchObject({
      text: textAda1,
      authorName: "Ada",
      voteCount: 0,
      votePoints: 0,
      knockoutBonus: 0,
      pointsAwarded: 0,
      isWinner: false,
      isCleanSweep: false,
      isOwn: false,
    });
    expect(entries1ByAuthor.get(cyJoined.participantId)).toMatchObject({
      text: textCy1,
      authorName: "Cy",
      voteCount: 0,
      pointsAwarded: 0,
      isWinner: false,
      isCleanSweep: false,
      isOwn: false,
    });
    const boRevealEntries = new Map(
      boReveal1.matchupReveal!.entries.map((entry) => [entry.authorId, entry] as const),
    );
    expect(boRevealEntries.get(boJoined.participantId)?.isOwn).toBe(true);
    expect(boRevealEntries.get(created.participantId)?.isOwn).toBe(false);
    const adaRevealEntries = new Map(
      adaReveal1.matchupReveal!.entries.map((entry) => [entry.authorId, entry] as const),
    );
    expect(adaRevealEntries.get(created.participantId)?.isOwn).toBe(true);
    const cyRevealEntries = new Map(
      cyReveal1.matchupReveal!.entries.map((entry) => [entry.authorId, entry] as const),
    );
    expect(cyRevealEntries.get(cyJoined.participantId)?.isOwn).toBe(true);

    // Round 1 scores
    adaWs.send({ type: "game:action", action: { type: "gm_next" } });
    const round1ScoresMsgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) => view.phase === "round_scores" && view.roundNumber === 1,
    );
    const round1ScoresView = round1ScoresMsgs[0]!.view as BanterView;
    expect(round1ScoresView.matchupReveal).toBeNull();
    expect(round1ScoresView.roundSummary).not.toBeNull();
    const summary1 = round1ScoresView.roundSummary!;
    expect(summary1.roundNumber).toBe(1);
    expect(summary1.roundType).toBe("standard");
    expect(summary1.multiplier).toBe(1);
    expect(summary1.matchups).toHaveLength(1);
    expect(summary1.matchups[0]?.cleanSweep).toBe(true);
    expect(summary1.roundTopIds).toEqual([boJoined.participantId]);
    expect(summary1.roundTopPoints).toBe(450);
    const round1Standings = new Map(
      summary1.standings.map((row) => [row.participantId, row] as const),
    );
    expect(round1Standings.get(boJoined.participantId)).toMatchObject({
      score: 450,
      roundPoints: 450,
      rank: 1,
    });
    expect(round1Standings.get(created.participantId)).toMatchObject({
      score: 0,
      roundPoints: 0,
      rank: 2,
    });
    expect(round1Standings.get(cyJoined.participantId)).toMatchObject({
      score: 0,
      roundPoints: 0,
      rank: 2,
    });
    expect((round1ScoresMsgs[3]!.view as BanterView).roundSummary?.roundTopIds).toEqual([
      boJoined.participantId,
    ]);

    // Round 2 = Double-Points Grand Finale (advances straight into writing!)
    adaWs.send({ type: "game:action", action: { type: "gm_next", expectedPhase: "round_scores" } });
    const writing2Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) => view.phase === "writing" && view.roundNumber === 2,
    );
    const writing2Views = writing2Msgs.map((msg) => msg.view as BanterView);
    expect(writing2Views[0]!.roundType).toBe("final");
    expect(writing2Views[0]!.roundMultiplier).toBe(2);
    expect(writing2Views[0]!.matchupMode).toBe("all_in");
    for (const view of [writing2Views[0]!, writing2Views[1]!, writing2Views[2]!]) {
      expect(view.roundType).toBe("final");
      expect(view.roundMultiplier).toBe(2);
      expect(view.myPrompts).toHaveLength(1);
      expect(view.myPrompts[0]?.caption).toBe("");
      expect(view.writingProgress).toMatchObject({
        submittedCount: 0,
        assignedCount: 3,
        connectedCount: 3,
      });
    }
    expect(writing2Views[3]!.myPrompts).toEqual([]);

    const textAda2 = "The landlord smiled and handed me a bill for the whole street";
    const textBo2 = "My bank alert came in and immediately apologized";
    const textCy2 = "I stepped outside and the sun said good morning in three languages";

    adaWs.send({
      type: "game:action",
      action: { type: "submit_caption", text: textAda2 },
    });
    await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) =>
        view.phase === "writing" &&
        view.roundNumber === 2 &&
        view.writingProgress?.submittedCount === 1,
    );
    boWs.send({
      type: "game:action",
      action: { type: "submit_caption", text: textBo2 },
    });
    const afterBo2Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) =>
        view.phase === "writing" &&
        view.roundNumber === 2 &&
        view.writingProgress?.submittedCount === 2,
    );
    expect(JSON.stringify(afterBo2Msgs[0]!.view as BanterView)).not.toContain(textBo2);
    cyWs.send({
      type: "game:action",
      action: { type: "submit_caption", text: textCy2 },
    });

    const voting2Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) =>
        view.phase === "voting" && view.roundNumber === 2 && view.currentMatchupIndex === 0,
    );
    const adaVote2 = voting2Msgs[0]!.view as BanterView;
    const stageVote2 = voting2Msgs[3]!.view as BanterView;
    for (const view of voting2Msgs.map((msg) => msg.view as BanterView)) {
      expect(view.roundType).toBe("final");
      expect(view.roundMultiplier).toBe(2);
      expect(view.voting?.multiplier).toBe(2);
      expect(view.voting?.perVotePoints).toBe(200);
      expect(view.voting?.captions).toHaveLength(3);
      expect(new Set(view.voting?.captions.map((caption) => caption.text))).toEqual(
        new Set([textAda2, textBo2, textCy2]),
      );
      for (const caption of view.voting?.captions ?? []) {
        const rawCaption = caption as unknown as Record<string, unknown>;
        expect(rawCaption.authorId).toBeUndefined();
        expect(rawCaption.authorName).toBeUndefined();
      }
      expect(JSON.stringify(view.voting)).not.toContain('"authorId"');
      expect(JSON.stringify(view.voting)).not.toContain('"authorName"');
    }
    expect(stageVote2.voting?.captions.every((caption) => !caption.isOwn)).toBe(true);

    const captionIdByText2 = new Map(
      adaVote2.voting!.captions.map((caption) => [caption.text, caption.captionId] as const),
    );
    const adaCaptionId2 = captionIdByText2.get(textAda2)!;
    const cyCaptionId2 = captionIdByText2.get(textCy2)!;
    expect(adaCaptionId2 && cyCaptionId2).toBeTruthy();

    // Ada and Bo vote for Cy's caption; Cy votes for Ada's caption -> no sweep, 2x points
    adaWs.send({
      type: "game:action",
      action: { type: "vote_caption", captionId: cyCaptionId2 },
    });
    await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) =>
        view.phase === "voting" &&
        view.roundNumber === 2 &&
        view.voting?.votedCount === 1,
    );
    boWs.send({
      type: "game:action",
      action: { type: "vote_caption", captionId: cyCaptionId2 },
    });
    await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) =>
        view.phase === "voting" &&
        view.roundNumber === 2 &&
        view.voting?.votedCount === 2,
    );
    cyWs.send({
      type: "game:action",
      action: { type: "vote_caption", captionId: adaCaptionId2 },
    });

    const reveal2Msgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) => view.phase === "matchup_reveal" && view.roundNumber === 2,
    );
    const adaReveal2 = reveal2Msgs[0]!.view as BanterView;
    const stageReveal2 = reveal2Msgs[3]!.view as BanterView;
    expect(adaReveal2.roundMultiplier).toBe(2);
    expect(adaReveal2.matchupReveal).not.toBeNull();
    const matchup2 = stageReveal2.matchupReveal!;
    expect(matchup2.multiplier).toBe(2);
    expect(matchup2.perVotePoints).toBe(200);
    expect(matchup2.totalVotes).toBe(3);
    expect(matchup2.cleanSweep).toBe(false);
    expect(matchup2.winnerAuthorIds).toEqual([cyJoined.participantId]);
    expect(matchup2.winnerNames).toEqual(["Cy"]);
    const entries2ByAuthor = new Map(
      matchup2.entries.map((entry) => [entry.authorId, entry] as const),
    );
    expect(entries2ByAuthor.get(cyJoined.participantId)).toMatchObject({
      text: textCy2,
      authorName: "Cy",
      voteCount: 2,
      votePercent: 67,
      votePoints: 400,
      knockoutBonus: 0,
      pointsAwarded: 400,
      isWinner: true,
      isCleanSweep: false,
    });
    expect(entries2ByAuthor.get(created.participantId)).toMatchObject({
      text: textAda2,
      authorName: "Ada",
      voteCount: 1,
      votePercent: 33,
      votePoints: 200,
      knockoutBonus: 0,
      pointsAwarded: 200,
      isWinner: false,
      isCleanSweep: false,
    });
    expect(entries2ByAuthor.get(boJoined.participantId)).toMatchObject({
      text: textBo2,
      authorName: "Bo",
      voteCount: 0,
      votePercent: 0,
      votePoints: 0,
      pointsAwarded: 0,
      isWinner: false,
      isCleanSweep: false,
    });

    adaWs.send({ type: "game:action", action: { type: "gm_next" } });
    const round2ScoresMsgs = await waitForAllGameUpdates<BanterView>(
      allSockets,
      (view) => view.phase === "round_scores" && view.roundNumber === 2,
    );
    const round2ScoresView = round2ScoresMsgs[0]!.view as BanterView;
    const summary2 = round2ScoresView.roundSummary!;
    expect(summary2).not.toBeNull();
    expect(summary2.roundNumber).toBe(2);
    expect(summary2.roundType).toBe("final");
    expect(summary2.multiplier).toBe(2);
    expect(summary2.matchups).toHaveLength(1);
    expect(summary2.matchups[0]?.multiplier).toBe(2);
    expect(summary2.matchups[0]?.perVotePoints).toBe(200);
    expect(summary2.matchups[0]?.cleanSweep).toBe(false);
    expect(summary2.roundTopIds).toEqual([cyJoined.participantId]);
    expect(summary2.roundTopPoints).toBe(400);
    const round2Standings = new Map(
      summary2.standings.map((row) => [row.participantId, row] as const),
    );
    expect(round2Standings.get(boJoined.participantId)).toMatchObject({
      score: 450,
      roundPoints: 0,
      rank: 1,
    });
    expect(round2Standings.get(cyJoined.participantId)).toMatchObject({
      score: 400,
      roundPoints: 400,
      rank: 2,
    });
    expect(round2Standings.get(created.participantId)).toMatchObject({
      score: 200,
      roundPoints: 200,
      rank: 3,
    });

    // Finish to final_podium and verify leaderboards
    adaWs.send({ type: "game:action", action: { type: "gm_next" } });
    const podiumSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" && m.room.gameHistoryCount === 1,
        ),
      ),
    );
    const podiumSnap = podiumSnaps[0]!;
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    const podiumView = podiumSnap.activeGame?.view as BanterView;
    expect(podiumView.phase).toBe("final_podium");
    expect(podiumView.voting).toBeNull();
    expect(podiumView.matchupReveal).toBeNull();
    expect(podiumView.roundSummary).toBeNull();
    expect(podiumView.podium).not.toBeNull();
    expect(podiumView.podium?.winnerLabel).toBe("Bo");
    expect(podiumView.podium?.winnerNames).toEqual(["Bo"]);
    expect(podiumView.podium?.summary).toBe("Bo takes the Banter crown with 450 points!");
    const podiumHighlights = new Map(
      (podiumView.podium?.highlights ?? []).map((highlight) => [highlight.label, highlight.value]),
    );
    expect(podiumHighlights.get("Banter Champion")).toBe("Bo · 450 pts");
    expect(podiumHighlights.get("Banter Knockouts")).toBe("Bo · 1 clean sweep");
    expect(podiumHighlights.get("Most Voted Punchline")).toBe("Bo · 2 votes");
    expect(podiumHighlights.get("Clashes Played")).toBe("2");
    const podiumStandings = new Map(
      (podiumView.podium?.standings ?? []).map((row) => [row.participantId, row] as const),
    );
    expect(podiumStandings.get(boJoined.participantId)).toMatchObject({ score: 450, rank: 1 });
    expect(podiumStandings.get(cyJoined.participantId)).toMatchObject({ score: 400, rank: 2 });
    expect(podiumStandings.get(created.participantId)).toMatchObject({
      score: 200,
      rank: 3,
      isMe: true,
    });

    expect(podiumSnap.sessionLeaderboard).toHaveLength(3);
    const sessionById = new Map(
      podiumSnap.sessionLeaderboard.map((entry) => [entry.participantId, entry] as const),
    );
    expect(sessionById.get(boJoined.participantId)).toMatchObject({
      sessionPoints: 10,
      wins: 1,
      gamesPlayed: 1,
    });
    expect(sessionById.get(cyJoined.participantId)).toMatchObject({
      sessionPoints: 7,
      wins: 0,
      gamesPlayed: 1,
    });
    expect(sessionById.get(created.participantId)).toMatchObject({
      sessionPoints: 5,
      wins: 0,
      gamesPlayed: 1,
    });

    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((entry) => entry.handle === "ada_banter");
    const boEntry = clubLb.leaderboard.find((entry) => entry.handle === "bo_banter");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.wins).toBe(0);
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["banter"]);
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.wins).toBe(1);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["banter"]);
  });

  it("runs a full Do or Drink party game over WebSockets with secret-safe table cards, podium highlights and leaderboards", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-doordrink-game",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_doordrink",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_doordrink",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    // 3 competing players + Big Screen Stage
    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Do or Drink Night",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });
    const cyJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cy" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const cyWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${cyJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, cyWs, stageWs);
    const allSockets = [adaWs, boWs, cyWs, stageWs];

    await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );

    const participantIds = [
      created.participantId,
      boJoined.participantId,
      cyJoined.participantId,
    ];
    const socketByParticipantId = new Map<string, TestSocket>([
      [created.participantId, adaWs],
      [boJoined.participantId, boWs],
      [cyJoined.participantId, cyWs],
    ]);
    const nicknameById = new Map<string, string>([
      [created.participantId, "Ada"],
      [boJoined.participantId, "Bo"],
      [cyJoined.participantId, "Cy"],
    ]);

    const clearInboxes = () => {
      for (const sock of allSockets) sock.messages.length = 0;
    };

    const awaitSnapshots = (
      predicate: (snap: Extract<ServerMessage, { type: "room:snapshot" }>) => boolean,
    ) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
              m.type === "room:snapshot" && predicate(m),
          ),
        ),
      );

    const actAndAwaitViews = async (
      sender: TestSocket,
      action: Record<string, unknown>,
      predicate: (view: DoOrDrinkView) => boolean,
    ): Promise<DoOrDrinkView[]> => {
      clearInboxes();
      sender.send({ type: "game:action", action });
      const updates = await Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "game:update" }> =>
              m.type === "game:update" && predicate(m.view as DoOrDrinkView),
          ),
        ),
      );
      return updates.map((msg) => msg.view as DoOrDrinkView);
    };

    const viewsByParticipant = (views: DoOrDrinkView[]) => {
      const map = new Map<string, DoOrDrinkView>();
      participantIds.forEach((id, index) => {
        map.set(id, views[index]!);
      });
      return map;
    };

    clearInboxes();
    adaWs.send({
      type: "room:start_game",
      gameId: "doordrink",
      config: {
        packIds: ["builtin-doordrink-naija-chill"],
        roundCount: 6,
        turnSeconds: 0,
        nonAlcoholMode: false,
        includeTableCards: true,
      },
    });
    const startSnaps = await awaitSnapshots((m) => m.activeGame?.gameId === "doordrink");
    const startViews = startSnaps.map((snap) => snap.activeGame?.view as DoOrDrinkView);
    const startView = startViews[0]!;
    expect(startView.phase).toBe("intro");
    expect(startView.totalRounds).toBe(6);
    expect(startView.roundNumber).toBe(1);
    expect(startView.packTitles).toEqual(["Naija Warm-Up"]);
    expect(startView.config.packIds).toEqual(["builtin-doordrink-naija-chill"]);
    expect(startView.players.map((player) => player.nickname)).toEqual(["Ada", "Bo", "Cy"]);
    expect(startView.card).not.toBeNull();
    expect(startView.card?.prompt.length).toBeGreaterThan(0);
    for (const player of startView.players) {
      expect(player).toMatchObject({
        score: 0,
        daresCompleted: 0,
        shotsTaken: 0,
        connected: true,
      });
    }
    for (const view of startViews) {
      expect(view.phase).toBe("intro");
      expect(view.packTitles).toEqual(["Naija Warm-Up"]);
      expect(view.players).toHaveLength(3);
    }
    expect(startViews[3]!.isCompeting).toBe(false);
    expect(startViews[3]!.canResolveSolo).toBe(false);
    expect(startViews[3]!.canRespondTable).toBe(false);

    let currentViews = startViews;

    const skipUntilCardType = async (wanted: "solo" | "table"): Promise<DoOrDrinkView[]> => {
      // The deck is shuffled per game, so skip through cards until the desired type lands.
      for (let attempt = 0; attempt < 80; attempt += 1) {
        if (currentViews[0]!.card?.type === wanted) return currentViews;
        clearInboxes();
        adaWs.send({ type: "game:action", action: { type: "gm_skip_card" } });
        const updates = await Promise.all(
          allSockets.map((sock) =>
            sock.waitFor(
              (m): m is Extract<ServerMessage, { type: "game:update" }> =>
                m.type === "game:update" && (m.view as DoOrDrinkView).card !== null,
            ),
          ),
        );
        currentViews = updates.map((msg) => msg.view as DoOrDrinkView);
      }
      throw new Error(`No Do or Drink card of type ${wanted} appeared after 80 skips.`);
    };

    // Round 1: Solo Hot-Seat dare — the spotlight player completes the dare (did_it)
    currentViews = await skipUntilCardType("solo");
    expect(currentViews[0]!.card?.type).toBe("solo");
    const round1Views = await actAndAwaitViews(
      adaWs,
      { type: "gm_next" },
      (view) => view.phase === "card_active" && view.roundNumber === 1,
    );
    currentViews = round1Views;
    const round1View = round1Views[0]!;
    expect(round1View.phase).toBe("card_active");
    expect(round1View.card?.type).toBe("solo");
    expect(round1View.result).toBeNull();
    const spotlight1Id = round1View.spotlightPlayerId;
    expect(spotlight1Id).toBeTruthy();
    const spotlight1Socket = spotlight1Id
      ? socketByParticipantId.get(spotlight1Id)
      : undefined;
    expect(spotlight1Socket).toBeDefined();

    const round1ByViewer = viewsByParticipant(round1Views);
    expect(round1ByViewer.get(spotlight1Id!)?.isSpotlight).toBe(true);
    expect(round1ByViewer.get(spotlight1Id!)?.canResolveSolo).toBe(true);
    for (const id of participantIds) {
      if (id === spotlight1Id) continue;
      expect(round1ByViewer.get(id)?.isSpotlight).toBe(false);
      // Only the spotlight player or a GM can resolve a dare.
      if (id !== created.participantId) {
        expect(round1ByViewer.get(id)?.canResolveSolo).toBe(false);
      }
    }
    expect(round1Views[3]!.canResolveSolo).toBe(false);

    const round1Shots = round1View.card!.shots;
    const expectedDarePoints = round1Shots >= 2 ? 150 : 100;

    const round1ResultViews = await actAndAwaitViews(
      spotlight1Socket!,
      { type: "resolve_solo", choice: "did_it" },
      (view) => view.phase === "card_result" && view.result?.roundNumber === 1,
    );
    currentViews = round1ResultViews;
    const round1Result = round1ResultViews[0]!.result!;
    expect(round1Result).toMatchObject({
      type: "solo",
      roundNumber: 1,
      spotlightPlayerId: spotlight1Id,
      spotlightNickname: nicknameById.get(spotlight1Id!),
      soloChoice: "did_it",
      soloByGmOverride: false,
      timedOut: false,
      pointsAwarded: expectedDarePoints,
      shotsTaken: 0,
      daresCompleted: true,
      tableEntries: [],
    });
    const round1ResultByViewer = viewsByParticipant(round1ResultViews);
    expect(round1ResultByViewer.get(spotlight1Id!)?.result?.myChoice).toBe("did_it");
    expect(round1ResultByViewer.get(spotlight1Id!)?.result?.myPointsAwarded).toBe(
      expectedDarePoints,
    );
    expect(round1ResultByViewer.get(spotlight1Id!)?.result?.iAmSpotlight).toBe(true);
    for (const id of participantIds) {
      if (id === spotlight1Id) continue;
      const otherView = round1ResultByViewer.get(id)!;
      expect(otherView.result?.iAmSpotlight).toBe(false);
      expect(otherView.result?.myPointsAwarded).toBe(0);
      expect(otherView.result?.myChoice).toBeNull();
    }
    expect(round1ResultViews[3]!.result?.myChoice).toBeNull();
    expect(round1ResultViews[3]!.result?.myPointsAwarded).toBe(0);

    const afterRound1Players = new Map(
      round1ResultViews[0]!.players.map((player) => [player.id, player] as const),
    );
    for (const id of participantIds) {
      const player = afterRound1Players.get(id)!;
      if (id === spotlight1Id) {
        expect(player).toMatchObject({
          score: expectedDarePoints,
          daresCompleted: 1,
          shotsTaken: 0,
          lastDelta: expectedDarePoints,
        });
      } else {
        expect(player).toMatchObject({
          score: 0,
          daresCompleted: 0,
          shotsTaken: 0,
          lastDelta: 0,
        });
      }
    }

    // Round 2: Solo Hot-Seat dare refused — the spotlight player takes the shot(s)
    const round2StartViews = await actAndAwaitViews(
      adaWs,
      { type: "gm_next" },
      (view) => view.phase === "card_active" && view.roundNumber === 2,
    );
    currentViews = round2StartViews;
    currentViews = await skipUntilCardType("solo");
    const round2Views = currentViews;
    const round2View = round2Views[0]!;
    expect(round2View.phase).toBe("card_active");
    expect(round2View.roundNumber).toBe(2);
    expect(round2View.card?.type).toBe("solo");
    const spotlight2Id = round2View.spotlightPlayerId!;
    expect(spotlight2Id).toBeTruthy();
    const spotlight2Socket = socketByParticipantId.get(spotlight2Id)!;
    expect(spotlight2Socket).toBeDefined();
    const round2Shots = round2View.card!.shots;
    const beforeRound2Players = new Map(
      round2View.players.map((player) => [player.id, player] as const),
    );

    const round2ResultViews = await actAndAwaitViews(
      spotlight2Socket,
      { type: "resolve_solo", choice: "shot" },
      (view) => view.phase === "card_result" && view.result?.roundNumber === 2,
    );
    currentViews = round2ResultViews;
    const round2Result = round2ResultViews[0]!.result!;
    expect(round2Result).toMatchObject({
      type: "solo",
      roundNumber: 2,
      spotlightPlayerId: spotlight2Id,
      soloChoice: "shot",
      soloByGmOverride: false,
      timedOut: false,
      pointsAwarded: 0,
      shotsTaken: round2Shots,
      daresCompleted: false,
      tableEntries: [],
    });
    const round2ResultByViewer = viewsByParticipant(round2ResultViews);
    expect(round2ResultByViewer.get(spotlight2Id)?.result?.myChoice).toBe("shot");
    expect(round2ResultByViewer.get(spotlight2Id)?.result?.myPointsAwarded).toBe(0);
    expect(round2ResultByViewer.get(spotlight2Id)?.result?.iAmSpotlight).toBe(true);
    const afterRound2Players = new Map(
      round2ResultViews[0]!.players.map((player) => [player.id, player] as const),
    );
    for (const id of participantIds) {
      const before = beforeRound2Players.get(id)!;
      const after = afterRound2Players.get(id)!;
      if (id === spotlight2Id) {
        expect(after.shotsTaken).toBe(before.shotsTaken + round2Shots);
        expect(after.score).toBe(before.score);
        expect(after.daresCompleted).toBe(before.daresCompleted);
      } else {
        expect(after).toMatchObject({
          score: before.score,
          daresCompleted: before.daresCompleted,
          shotsTaken: before.shotsTaken,
        });
      }
    }

    // Round 3: Table-Wide card — every choice stays hidden until all players lock in
    const round3StartViews = await actAndAwaitViews(
      adaWs,
      { type: "gm_next" },
      (view) => view.phase === "card_active" && view.roundNumber === 3,
    );
    currentViews = round3StartViews;
    currentViews = await skipUntilCardType("table");
    const tableViews = currentViews;
    const tableView = tableViews[0]!;
    expect(tableView.phase).toBe("card_active");
    expect(tableView.roundNumber).toBe(3);
    expect(tableView.card?.type).toBe("table");
    const tableCardId = tableView.card!.id;
    const tableShots = tableView.card!.shots;
    const beforeTablePlayers = new Map(
      tableView.players.map((player) => [player.id, player] as const),
    );
    for (let index = 0; index < tableViews.length; index += 1) {
      const view = tableViews[index]!;
      expect(view.phase).toBe("card_active");
      expect(view.spotlightPlayerId).toBeNull();
      expect(view.isSpotlight).toBe(false);
      expect(view.result).toBeNull();
      expect(view.respondedCount).toBe(0);
      expect(view.respondedIds).toEqual([]);
      expect(view.eligibleResponderCount).toBe(3);
      expect(view.myTableChoice).toBeNull();
      expect(view.canRespondTable).toBe(index < 3);
    }

    const afterAdaTableView = await actAndAwaitViews(
      adaWs,
      { type: "respond_table", choice: "safe" },
      (view) => view.phase === "card_active" && view.respondedCount === 1,
    );
    expect(afterAdaTableView[0]!.respondedIds).toEqual([created.participantId]);
    expect(afterAdaTableView[0]!.myTableChoice).toBe("safe");
    for (const view of afterAdaTableView) {
      expect(view.phase).toBe("card_active");
      expect(view.result).toBeNull();
      // SECURITY CHECK: no response payloads or choices leak before the result.
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain('"choice"');
      expect(serialized).not.toContain('"tableEntries"');
      expect(serialized).not.toContain("tableResponses");
    }
    expect(afterAdaTableView[1]!.myTableChoice).toBeNull();
    expect(afterAdaTableView[2]!.myTableChoice).toBeNull();
    expect(afterAdaTableView[3]!.myTableChoice).toBeNull();

    const afterBoTableView = await actAndAwaitViews(
      boWs,
      { type: "respond_table", choice: "shot" },
      (view) => view.phase === "card_active" && view.respondedCount === 2,
    );
    expect(afterBoTableView[0]!.respondedIds).toEqual([
      created.participantId,
      boJoined.participantId,
    ]);
    expect(afterBoTableView[0]!.myTableChoice).toBe("safe");
    expect(afterBoTableView[1]!.myTableChoice).toBe("shot");
    for (const view of afterBoTableView) {
      expect(view.phase).toBe("card_active");
      expect(view.result).toBeNull();
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain('"choice"');
      expect(serialized).not.toContain('"tableEntries"');
      expect(serialized).not.toContain("tableResponses");
    }
    expect(afterBoTableView[2]!.myTableChoice).toBeNull();
    expect(afterBoTableView[3]!.myTableChoice).toBeNull();

    // Cy locks in last: all connected players responded, so the table closes and results go public.
    const tableResultViews = await actAndAwaitViews(
      cyWs,
      { type: "respond_table", choice: "safe" },
      (view) =>
        view.phase === "card_result" &&
        view.result?.type === "table" &&
        view.result?.roundNumber === 3,
    );
    currentViews = tableResultViews;
    const tableResult = tableResultViews[0]!.result!;
    expect(tableResult.card.id).toBe(tableCardId);
    expect(tableResult).toMatchObject({
      type: "table",
      roundNumber: 3,
      safeCount: 2,
      shotCount: 1,
      missedCount: 0,
      pointsAwarded: 100,
      shotsTaken: tableShots,
    });
    for (const view of tableResultViews) {
      expect(view.phase).toBe("card_result");
      expect(view.spotlightPlayerId).toBeNull();
      expect(view.result?.tableEntries).toHaveLength(3);
    }
    const entriesByPlayer = new Map(
      tableResult.tableEntries.map((entry) => [entry.playerId, entry] as const),
    );
    expect(entriesByPlayer.get(created.participantId)).toMatchObject({
      nickname: "Ada",
      choice: "safe",
      pointsAwarded: 50,
      shotsTaken: 0,
    });
    expect(entriesByPlayer.get(boJoined.participantId)).toMatchObject({
      nickname: "Bo",
      choice: "shot",
      pointsAwarded: 0,
      shotsTaken: tableShots,
    });
    expect(entriesByPlayer.get(cyJoined.participantId)).toMatchObject({
      nickname: "Cy",
      choice: "safe",
      pointsAwarded: 50,
      shotsTaken: 0,
    });
    const tableResultByViewer = viewsByParticipant(tableResultViews);
    expect(tableResultByViewer.get(created.participantId)?.result?.myChoice).toBe("safe");
    expect(tableResultByViewer.get(created.participantId)?.result?.myPointsAwarded).toBe(50);
    expect(tableResultByViewer.get(boJoined.participantId)?.result?.myChoice).toBe("shot");
    expect(tableResultByViewer.get(boJoined.participantId)?.result?.myPointsAwarded).toBe(0);
    expect(tableResultByViewer.get(cyJoined.participantId)?.result?.myChoice).toBe("safe");
    expect(tableResultByViewer.get(cyJoined.participantId)?.result?.myPointsAwarded).toBe(50);
    expect(tableResultViews[3]!.result?.myChoice).toBeNull();
    expect(tableResultViews[3]!.result?.myPointsAwarded).toBe(0);

    const afterTablePlayers = new Map(
      tableResultViews[0]!.players.map((player) => [player.id, player] as const),
    );
    for (const id of participantIds) {
      const before = beforeTablePlayers.get(id)!;
      const after = afterTablePlayers.get(id)!;
      if (id === created.participantId || id === cyJoined.participantId) {
        expect(after.score).toBe(before.score + 50);
        expect(after.shotsTaken).toBe(before.shotsTaken);
      } else {
        expect(after.score).toBe(before.score);
        expect(after.shotsTaken).toBe(before.shotsTaken + tableShots);
      }
    }

    // Rounds 4-6: land on Table-Wide cards and take the safe option so the
    // Bravest / Shot Champion awards stay tied to the scripted rounds above.
    const finishRoundWithSafeTable = async (roundNumber: number) => {
      currentViews = await actAndAwaitViews(
        adaWs,
        { type: "gm_next" },
        (view) => view.phase === "card_active" && view.roundNumber === roundNumber,
      );
      currentViews = await skipUntilCardType("table");
      expect(currentViews[0]!.roundNumber).toBe(roundNumber);
      expect(currentViews[0]!.card?.type).toBe("table");

      currentViews = await actAndAwaitViews(
        adaWs,
        { type: "respond_table", choice: "safe" },
        (view) =>
          view.phase === "card_active" &&
          view.roundNumber === roundNumber &&
          view.respondedCount === 1,
      );
      currentViews = await actAndAwaitViews(
        boWs,
        { type: "respond_table", choice: "safe" },
        (view) =>
          view.phase === "card_active" &&
          view.roundNumber === roundNumber &&
          view.respondedCount === 2,
      );
      currentViews = await actAndAwaitViews(
        cyWs,
        { type: "respond_table", choice: "safe" },
        (view) =>
          view.phase === "card_result" &&
          view.roundNumber === roundNumber &&
          view.result?.type === "table",
      );
      expect(currentViews[0]!.result?.safeCount).toBe(3);
      expect(currentViews[0]!.result?.shotCount).toBe(0);
      expect(currentViews[0]!.result?.missedCount).toBe(0);
    };

    await finishRoundWithSafeTable(4);
    await finishRoundWithSafeTable(5);
    await finishRoundWithSafeTable(6);

    // Advance past the final card -> final_podium commits the game result.
    clearInboxes();
    adaWs.send({ type: "game:action", action: { type: "gm_next" } });
    const podiumSnaps = await awaitSnapshots((m) => m.room.gameHistoryCount === 1);
    const podiumSnap = podiumSnaps[0]!;
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    for (const snap of podiumSnaps) {
      const view = snap.activeGame?.view as DoOrDrinkView;
      expect(view.phase).toBe("final_podium");
      expect(view.card).toBeNull();
      expect(view.result).toBeNull();
      expect(view.spotlightPlayerId).toBeNull();
    }
    const podiumView = podiumSnap.activeGame?.view as DoOrDrinkView;
    expect(podiumView.podium).not.toBeNull();

    const finalPlayers = podiumView.players;
    const finalById = new Map(finalPlayers.map((player) => [player.id, player] as const));
    const expectedDares = (id: string) => (id === spotlight1Id ? 1 : 0);
    const expectedShots = (id: string) =>
      (id === spotlight2Id ? round2Shots : 0) + (id === boJoined.participantId ? tableShots : 0);
    const expectedScores: Record<string, number> = {
      [created.participantId]:
        200 + (spotlight1Id === created.participantId ? expectedDarePoints : 0),
      [boJoined.participantId]:
        150 + (spotlight1Id === boJoined.participantId ? expectedDarePoints : 0),
      [cyJoined.participantId]:
        200 + (spotlight1Id === cyJoined.participantId ? expectedDarePoints : 0),
    };
    for (const id of participantIds) {
      expect(finalById.get(id)).toMatchObject({
        score: expectedScores[id],
        daresCompleted: expectedDares(id),
        shotsTaken: expectedShots(id),
      });
    }

    const bravestExpected = finalPlayers.filter(
      (player) => player.daresCompleted === Math.max(...finalPlayers.map((p) => p.daresCompleted)),
    );
    const shotExpected = finalPlayers.filter(
      (player) => player.shotsTaken === Math.max(...finalPlayers.map((p) => p.shotsTaken)),
    );
    const bravestCount = bravestExpected[0]!.daresCompleted;
    const shotCount = shotExpected[0]!.shotsTaken;
    expect(bravestCount).toBe(1);
    expect(shotCount).toBeGreaterThan(0);
    expect(podiumView.podium?.bravest).toEqual({
      playerIds: bravestExpected.map((player) => player.id),
      names: bravestExpected.map((player) => player.nickname),
      count: 1,
    });
    expect(podiumView.podium?.shotChampion).toEqual({
      playerIds: shotExpected.map((player) => player.id),
      names: shotExpected.map((player) => player.nickname),
      count: shotCount,
    });

    const totalShots = finalPlayers.reduce((sum, player) => sum + player.shotsTaken, 0);
    const totalDares = finalPlayers.reduce((sum, player) => sum + player.daresCompleted, 0);
    expect(totalShots).toBe(round2Shots + tableShots);
    expect(totalDares).toBe(1);
    expect(podiumView.podium).toMatchObject({
      roundsPlayed: 6,
      totalShotsTaken: totalShots,
    });
    const podiumHighlights = new Map(
      (podiumView.podium?.highlights ?? []).map((highlight) => [highlight.label, highlight.value]),
    );
    expect(podiumHighlights.get("Bravest at the Table")).toBe(
      `${bravestExpected.map((player) => player.nickname).join(" & ")} (${bravestCount} ${
        bravestCount === 1 ? "dare" : "dares"
      })`,
    );
    expect(podiumHighlights.get("Shot Champion")).toBe(
      `${shotExpected.map((player) => player.nickname).join(" & ")} (${shotCount} ${
        shotCount === 1 ? "shot" : "shots"
      })`,
    );
    expect(podiumHighlights.get("Rounds Played")).toBe("6");
    expect(podiumHighlights.get("Shots Taken")).toBe(String(totalShots));
    expect(podiumHighlights.get("Dares Completed")).toBe("1");
    expect(podiumHighlights.size).toBe(5);

    const topScore = Math.max(...finalPlayers.map((player) => player.score));
    const winnerNames = finalPlayers
      .filter((player) => player.score === topScore)
      .map((player) => player.nickname);
    expect(topScore).toBeGreaterThan(0);
    expect(podiumView.podium?.winnerLabel).toBe(winnerNames.join(" & "));
    expect(podiumView.podium?.summary).toBe(
      winnerNames.length === 1
        ? `${winnerNames[0]} ruled the table with ${topScore} ${
            topScore === 1 ? "point" : "points"
          }!`
        : `${winnerNames.join(" & ")} tied at the top with ${topScore} points!`,
    );

    // Session leaderboard: placement points from decisive final scores + wins.
    const sortedByScore = [...finalPlayers].sort((a, b) => b.score - a.score);
    const ranks: Record<string, number> = {};
    let previousScore: number | undefined;
    let previousRank: number | undefined;
    for (let index = 0; index < sortedByScore.length; index += 1) {
      const row = sortedByScore[index]!;
      const rank =
        previousScore !== undefined && row.score === previousScore ? previousRank! : index + 1;
      ranks[row.id] = rank;
      previousScore = row.score;
      previousRank = rank;
    }
    const expectedPlacement = computePlacementPoints(
      finalPlayers.map((player) => ({ id: player.id, rank: ranks[player.id]! })),
    );
    expect(podiumSnap.sessionLeaderboard).toHaveLength(3);
    const sessionById = new Map(
      podiumSnap.sessionLeaderboard.map((entry) => [entry.participantId, entry] as const),
    );
    for (const player of finalPlayers) {
      expect(sessionById.get(player.id)).toMatchObject({
        nickname: player.nickname,
        sessionPoints: expectedPlacement[player.id],
        gamesPlayed: 1,
        wins: ranks[player.id] === 1 ? 1 : 0,
        lastGameDelta: expectedPlacement[player.id],
      });
    }

    // All-time club leaderboard: Do or Drink recorded for club-backed players.
    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((entry) => entry.handle === "ada_doordrink");
    const boEntry = clubLb.leaderboard.find((entry) => entry.handle === "bo_doordrink");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.wins).toBe(ranks[created.participantId] === 1 ? 1 : 0);
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["doordrink"]);
    expect(adaEntry?.gameBreakdown[0]?.bestScore).toBe(
      finalById.get(created.participantId)?.score,
    );
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.wins).toBe(ranks[boJoined.participantId] === 1 ? 1 : 0);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["doordrink"]);
    expect(boEntry?.gameBreakdown[0]?.bestScore).toBe(finalById.get(boJoined.participantId)?.score);
  });

  it("syncs room-wide persistent teams into Taboo and honors game-specific team overrides with sessionTeamLeaderboard", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-room-teams-taboo",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ roomName: "Island vs Mainland", nickname: "Ada" }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo" }),
    });
    const cyJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cy" }),
    });
    const dayoJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Dayo" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const cyWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${cyJoined.deviceToken}`);
    const dayoWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${dayoJoined.deviceToken}`);
    openSockets.push(adaWs, boWs, cyWs, dayoWs);
    const allSockets = [adaWs, boWs, cyWs, dayoWs];

    const initialSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );
    expect(initialSnaps[0]!.room.roomTeams.enabled).toBe(false);
    expect(initialSnaps[0]!.sessionTeamLeaderboard).toBeUndefined();
    // Drop the extra snapshots broadcast while the remaining players connected.
    for (const sock of allSockets) sock.messages.length = 0;

    // Enable room-wide persistent teams: Island = Ada + Cy, Mainland = Bo + Dayo.
    const islandRoster = [created.participantId, cyJoined.participantId];
    const mainlandRoster = [boJoined.participantId, dayoJoined.participantId];
    adaWs.send({
      type: "room:update_teams",
      enabled: true,
      teamCount: 2,
      teamNames: ["Island", "Mainland"],
      assignments: {
        [created.participantId]: "terracotta-foxes",
        [cyJoined.participantId]: "terracotta-foxes",
        [boJoined.participantId]: "sage-owls",
        [dayoJoined.participantId]: "sage-owls",
      },
    });
    const teamsSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" &&
            m.room.roomTeams.enabled &&
            m.room.roomTeams.teams[0]?.name === "Island",
        ),
      ),
    );
    const teamsSnap = teamsSnaps[0]!;
    expect(teamsSnap.room.roomTeams.teamCount).toBe(2);
    expect(teamsSnap.room.roomTeams.teams).toEqual([
      {
        id: "terracotta-foxes",
        name: "Island",
        color: "terracotta",
        memberIds: islandRoster,
      },
      {
        id: "sage-owls",
        name: "Mainland",
        color: "sage",
        memberIds: mainlandRoster,
      },
    ]);
    expect(teamsSnap.sessionTeamLeaderboard).toHaveLength(2);
    expect(teamsSnap.sessionTeamLeaderboard?.map((entry) => entry.teamName)).toEqual([
      "Island",
      "Mainland",
    ]);

    // Taboo with useRoomTeams: true inherits the room's persistent teams verbatim.
    adaWs.send({
      type: "room:start_game",
      gameId: "taboo",
      config: {
        packIds: ["builtin-taboo-lagos"],
        useRoomTeams: true,
        turnSeconds: 45,
        roundsPerTeam: 1,
        tabooPenalty: 1,
        passLimit: 3,
      },
    });
    const roomTeamSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" && m.activeGame?.gameId === "taboo",
        ),
      ),
    );
    const roomTeamSnap = roomTeamSnaps[0]!;
    expect(roomTeamSnap.activeGame?.isFinished).toBe(false);
    const roomTeamView = roomTeamSnap.activeGame?.view as TabooView;
    expect(roomTeamView.phase).toBe("intro");
    expect(roomTeamView.config.useRoomTeams).toBe(true);
    expect(roomTeamView.config.teamCount).toBe(2);
    expect(roomTeamView.config.teamNames).toEqual(["Island", "Mainland"]);
    expect(roomTeamView.config.teamAssignments).toEqual({
      [created.participantId]: "terracotta-foxes",
      [cyJoined.participantId]: "terracotta-foxes",
      [boJoined.participantId]: "sage-owls",
      [dayoJoined.participantId]: "sage-owls",
    });
    expect(roomTeamView.teams).toHaveLength(2);
    expect(roomTeamView.teams[0]).toMatchObject({
      id: "terracotta-foxes",
      name: "Island",
      memberIds: islandRoster,
      score: 0,
    });
    expect(roomTeamView.teams[1]).toMatchObject({
      id: "sage-owls",
      name: "Mainland",
      memberIds: mainlandRoster,
      score: 0,
    });
    const roomTeamPlayers = new Map(
      roomTeamView.players.map((player) => [player.id, player] as const),
    );
    expect(roomTeamPlayers.get(created.participantId)).toMatchObject({
      teamId: "terracotta-foxes",
      teamName: "Island",
    });
    expect(roomTeamPlayers.get(dayoJoined.participantId)).toMatchObject({
      teamId: "sage-owls",
      teamName: "Mainland",
    });
    expect(roomTeamSnap.sessionTeamLeaderboard).toHaveLength(2);
    expect(roomTeamSnap.sessionTeamLeaderboard?.map((entry) => entry.teamName)).toEqual([
      "Island",
      "Mainland",
    ]);

    // End the game; the room keeps its persistent teams in the lobby.
    adaWs.send({ type: "room:end_game", returnToLobby: true });
    const lobbySnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" &&
            m.room.status === "lobby" &&
            m.activeGame === null &&
            m.room.roomTeams.enabled &&
            m.room.roomTeams.teams[0]?.name === "Island",
        ),
      ),
    );
    const lobbySnap = lobbySnaps[0]!;
    expect(lobbySnap.room.roomTeams.enabled).toBe(true);
    expect(lobbySnap.room.roomTeams.teams.map((team) => team.name)).toEqual([
      "Island",
      "Mainland",
    ]);
    expect(lobbySnap.room.roomTeams.teams.map((team) => team.memberIds)).toEqual([
      islandRoster,
      mainlandRoster,
    ]);
    expect(lobbySnap.sessionTeamLeaderboard).toHaveLength(2);

    // Taboo with useRoomTeams: false keeps its own Red/Blue rosters (Ada+Bo vs Cy+Dayo).
    adaWs.send({
      type: "room:start_game",
      gameId: "taboo",
      config: {
        packIds: ["builtin-taboo-lagos"],
        useRoomTeams: false,
        teamCount: 2,
        teamNames: ["Red", "Blue"],
        teamAssignments: {
          [created.participantId]: "terracotta-foxes",
          [boJoined.participantId]: "terracotta-foxes",
          [cyJoined.participantId]: "sage-owls",
          [dayoJoined.participantId]: "sage-owls",
        },
        turnSeconds: 45,
        roundsPerTeam: 1,
        tabooPenalty: 1,
        passLimit: 3,
      },
    });
    const overrideSnaps = await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot" &&
            m.activeGame?.gameId === "taboo" &&
            (m.activeGame?.view as TabooView | undefined)?.config.useRoomTeams === false,
        ),
      ),
    );
    const overrideSnap = overrideSnaps[0]!;
    expect(overrideSnap.activeGame?.isFinished).toBe(false);
    const overrideView = overrideSnap.activeGame?.view as TabooView;
    expect(overrideView.phase).toBe("intro");
    expect(overrideView.config.useRoomTeams).toBe(false);
    expect(overrideView.config.teamCount).toBe(2);
    expect(overrideView.config.teamNames).toEqual(["Red", "Blue"]);
    expect(overrideView.config.teamAssignments).toEqual({
      [created.participantId]: "terracotta-foxes",
      [boJoined.participantId]: "terracotta-foxes",
      [cyJoined.participantId]: "sage-owls",
      [dayoJoined.participantId]: "sage-owls",
    });
    expect(overrideView.teams).toHaveLength(2);
    expect(overrideView.teams[0]).toMatchObject({
      id: "terracotta-foxes",
      name: "Red",
      memberIds: [created.participantId, boJoined.participantId],
      score: 0,
    });
    expect(overrideView.teams[1]).toMatchObject({
      id: "sage-owls",
      name: "Blue",
      memberIds: [cyJoined.participantId, dayoJoined.participantId],
      score: 0,
    });
    const overridePlayers = new Map(
      overrideView.players.map((player) => [player.id, player] as const),
    );
    expect(overridePlayers.get(created.participantId)).toMatchObject({
      teamId: "terracotta-foxes",
      teamName: "Red",
    });
    expect(overridePlayers.get(boJoined.participantId)).toMatchObject({
      teamId: "terracotta-foxes",
      teamName: "Red",
    });
    expect(overridePlayers.get(cyJoined.participantId)).toMatchObject({
      teamId: "sage-owls",
      teamName: "Blue",
    });
    expect(overridePlayers.get(dayoJoined.participantId)).toMatchObject({
      teamId: "sage-owls",
      teamName: "Blue",
    });

    // The game-specific override never mutates the room's persistent teams.
    expect(overrideSnap.room.roomTeams.enabled).toBe(true);
    expect(overrideSnap.room.roomTeams.teamCount).toBe(2);
    expect(overrideSnap.room.roomTeams.teams.map((team) => team.name)).toEqual([
      "Island",
      "Mainland",
    ]);
    expect(overrideSnap.room.roomTeams.teams.map((team) => team.memberIds)).toEqual([
      islandRoster,
      mainlandRoster,
    ]);
    // sessionTeamLeaderboard is still returned, scored on the room's persistent teams.
    expect(overrideSnap.sessionTeamLeaderboard).toHaveLength(2);
    expect(overrideSnap.sessionTeamLeaderboard?.map((entry) => entry.teamName)).toEqual([
      "Island",
      "Mainland",
    ]);
    expect(overrideSnap.sessionTeamLeaderboard?.[0]?.memberIds).toEqual(islandRoster);
    expect(overrideSnap.sessionTeamLeaderboard?.[1]?.memberIds).toEqual(mainlandRoster);
    for (const snap of overrideSnaps) {
      const view = snap.activeGame?.view as TabooView;
      expect(view.config.useRoomTeams).toBe(false);
      expect(view.teams.map((team) => team.name)).toEqual(["Red", "Blue"]);
      expect(snap.sessionTeamLeaderboard).toHaveLength(2);
      expect(snap.room.roomTeams.teams.map((team) => team.name)).toEqual([
        "Island",
        "Mainland",
      ]);
    }
  });

  it("runs a full secret-safe On The Dial (Wavelength) game over WebSockets with hidden targets, reveal scoring, podium and leaderboards", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-wavelength-game",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_wavelength",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_wavelength",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "On The Dial Night",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });
    const cyJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cy" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const cyWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${cyJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, cyWs, stageWs);
    const allSockets = [adaWs, boWs, cyWs, stageWs];

    await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );

    // Promote Bo to Playing Co-GM so we cover a Playing GM who is not psychic.
    adaWs.send({ type: "room:set_gm", targetParticipantId: boJoined.participantId, isGm: true });
    await boWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.self.kind === "participant" && m.self.isGm === true,
    );

    const clearInboxes = () => {
      for (const sock of allSockets) sock.messages.length = 0;
    };

    const awaitSnapshots = (
      predicate: (snap: Extract<ServerMessage, { type: "room:snapshot" }>) => boolean,
    ) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
              m.type === "room:snapshot" && predicate(m),
          ),
        ),
      );

    const awaitViews = (predicate: (view: WavelengthView) => boolean) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "game:update" }> =>
              m.type === "game:update" && predicate(m.view as WavelengthView),
          ),
        ),
      ).then((msgs) => msgs.map((msg) => msg.view as WavelengthView));

    const actAndAwaitViews = async (
      sender: TestSocket,
      action: Record<string, unknown>,
      predicate: (view: WavelengthView) => boolean,
    ): Promise<WavelengthView[]> => {
      clearInboxes();
      sender.send({ type: "game:action", action });
      return awaitViews(predicate);
    };

    clearInboxes();
    adaWs.send({
      type: "room:start_game",
      gameId: "wavelength",
      config: {
        mode: "solo",
        totalRounds: 2,
        clueTimeSec: 90,
        guessTimeSec: 90,
        betTimeSec: 30,
        packIds: ["wavelength-naija-culture"],
      },
    });
    const startSnaps = await awaitSnapshots((m) => m.activeGame?.gameId === "wavelength");
    const startViews = startSnaps.map((snap) => snap.activeGame?.view as WavelengthView);
    const [adaStart, boStart, cyStart, stageStart] = startViews as [
      WavelengthView,
      WavelengthView,
      WavelengthView,
      WavelengthView,
    ];

    // Round 1: Ada (first connected player) is the Psychic; Bo is Playing Co-GM.
    expect(adaStart.phase).toBe("clue");
    expect(adaStart.roundNumber).toBe(1);
    expect(adaStart.totalRounds).toBe(2);
    expect(adaStart.packTitles).toEqual(["Naija Culture & Vibe Check"]);
    expect(adaStart.spectrum).not.toBeNull();
    expect(adaStart.spectrum?.leftLabel.length).toBeGreaterThan(0);
    expect(adaStart.spectrum?.rightLabel.length).toBeGreaterThan(0);
    expect(adaStart.viewerRole).toBe("psychic");
    expect(adaStart.isPsychic).toBe(true);
    expect(adaStart.canSubmitClue).toBe(true);
    expect(adaStart.targetPos).not.toBeNull();
    const target1 = adaStart.targetPos!;
    expect(target1).toBeGreaterThanOrEqual(12);
    expect(target1).toBeLessThanOrEqual(88);

    // SECURITY: non-psychic players, the Playing GM (non-psychic Bo), and Stage never see targetPos.
    expect(boStart.isPsychic).toBe(false);
    expect(boStart.viewerRole).toBe("guesser");
    expect(boStart.players.find((p) => p.id === boJoined.participantId)?.isGm).toBe(true);
    expect(boStart.targetPos).toBeNull();
    expect(cyStart.targetPos).toBeNull();
    expect(cyStart.viewerRole).toBe("guesser");
    expect(stageStart.targetPos).toBeNull();
    expect(stageStart.viewerRole).toBe("stage");
    expect(stageStart.canSubmitClue).toBe(false);

    // Psychic broadcasts the clue -> guess phase opens.
    const guessViews = await actAndAwaitViews(
      adaWs,
      { type: "submit_clue", clue: "Lagos hustle money" },
      (view) => view.phase === "guess" && view.roundNumber === 1,
    );
    const [adaGuess, boGuess, cyGuess, stageGuess] = guessViews as [
      WavelengthView,
      WavelengthView,
      WavelengthView,
      WavelengthView,
    ];
    expect(adaGuess.clue).toBe("Lagos hustle money");
    expect(adaGuess.targetPos).toBe(target1);
    expect(boGuess.targetPos).toBeNull();
    expect(cyGuess.targetPos).toBeNull();
    expect(stageGuess.targetPos).toBeNull();
    expect(boGuess.canSetGuess).toBe(true);
    expect(cyGuess.canSetGuess).toBe(true);
    expect(adaGuess.canSetGuess).toBe(false);

    // Bo and Cy lock bullseye dial guesses at the hidden target.
    const boLocked = await actAndAwaitViews(
      boWs,
      { type: "set_guess", position: target1, locked: true },
      (view) => view.phase === "guess" && view.guessesLockedCount === 1,
    );
    expect(boLocked[2]!.guessesLockedCount).toBe(1);
    expect(boLocked[2]!.myGuessLocked).toBe(false);
    // Lock status rows never carry needle positions prior to reveal.
    for (const guesser of boLocked[2]!.guessers) {
      expect(guesser).not.toHaveProperty("position");
    }

    const reveal1Views = await actAndAwaitViews(
      cyWs,
      { type: "set_guess", position: target1, locked: true },
      (view) => view.phase === "reveal" && view.roundNumber === 1,
    );
    const [adaReveal1, boReveal1, cyReveal1, stageReveal1] = reveal1Views as [
      WavelengthView,
      WavelengthView,
      WavelengthView,
      WavelengthView,
    ];
    for (const view of reveal1Views) {
      expect(view.targetPos).toBe(target1);
      expect(view.roundResult).not.toBeNull();
      expect(view.roundResult?.targetPos).toBe(target1);
      expect(view.roundResult?.clue).toBe("Lagos hustle money");
      expect(view.roundResult?.tier).toBe("bullseye");
      expect(view.roundResult?.guessPoints).toBe(8);
      expect(view.roundResult?.synergyPoints).toBe(3);
      expect(view.roundResult?.guesses).toHaveLength(2);
      for (const guess of view.roundResult?.guesses ?? []) {
        expect(guess.tier).toBe("bullseye");
        expect(guess.points).toBe(4);
      }
    }
    expect(boReveal1.roundResult?.guesses.map((g) => g.participantId).sort()).toEqual(
      [boJoined.participantId, cyJoined.participantId].sort(),
    );
    expect(stageReveal1.roundResult?.tier).toBe("bullseye");
    expect(adaReveal1.roundResult?.synergyPoints).toBe(3);
    expect(adaReveal1.canNextRound).toBe(true);
    void cyReveal1;

    // Advance to round 2 -> psychic rotates to Bo; now Playing GM Ada must NOT see targetPos.
    const round2ClueViews = await actAndAwaitViews(
      adaWs,
      { type: "next_round" },
      (view) => view.phase === "clue" && view.roundNumber === 2,
    );
    const [adaR2Clue, boR2Clue, cyR2Clue, stageR2Clue] = round2ClueViews as [
      WavelengthView,
      WavelengthView,
      WavelengthView,
      WavelengthView,
    ];
    expect(boR2Clue.isPsychic).toBe(true);
    expect(boR2Clue.viewerRole).toBe("psychic");
    expect(boR2Clue.targetPos).not.toBeNull();
    const target2 = boR2Clue.targetPos!;
    expect(adaR2Clue.isPsychic).toBe(false);
    expect(adaR2Clue.players.find((p) => p.id === created.participantId)?.isGm).toBe(true);
    expect(adaR2Clue.targetPos).toBeNull();
    expect(cyR2Clue.targetPos).toBeNull();
    expect(stageR2Clue.targetPos).toBeNull();
    expect(boR2Clue.roundResult).toBeNull();

    const round2GuessViews = await actAndAwaitViews(
      boWs,
      { type: "submit_clue", clue: "Owambe entrance music" },
      (view) => view.phase === "guess" && view.roundNumber === 2,
    );
    expect(round2GuessViews[0]!.targetPos).toBeNull();
    expect(round2GuessViews[1]!.targetPos).toBe(target2);
    expect(round2GuessViews[2]!.targetPos).toBeNull();
    expect(round2GuessViews[3]!.targetPos).toBeNull();

    await actAndAwaitViews(
      adaWs,
      { type: "set_guess", position: target2, locked: true },
      (view) => view.phase === "guess" && view.guessesLockedCount === 1,
    );
    const reveal2Views = await actAndAwaitViews(
      cyWs,
      { type: "set_guess", position: target2, locked: true },
      (view) => view.phase === "reveal" && view.roundNumber === 2,
    );
    for (const view of reveal2Views) {
      expect(view.targetPos).toBe(target2);
      expect(view.roundResult?.tier).toBe("bullseye");
      expect(view.roundResult?.guessPoints).toBe(8);
      expect(view.roundResult?.synergyPoints).toBe(3);
    }

    // Final reveal -> next_round finishes the game and commits to Session & Club leaderboards.
    clearInboxes();
    boWs.send({ type: "game:action", action: { type: "next_round" } });
    const podiumSnaps = await awaitSnapshots((m) => m.room.gameHistoryCount === 1);
    const podiumSnap = podiumSnaps[0]!;
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    for (const snap of podiumSnaps) {
      const view = snap.activeGame?.view as WavelengthView;
      expect(view.phase).toBe("podium");
      expect(view.targetPos).toBe(target2);
      expect(view.roundResult?.targetPos).toBe(target2);
      expect(view.podium).not.toBeNull();
      expect(view.podium?.winnerLabel).toBe("Cy");
      expect(view.podium?.summary.length).toBeGreaterThan(0);
    }

    // Cumulative scores: Ada 3+4=7, Bo 4+3=7, Cy 4+4=8.
    const podiumView = podiumSnap.activeGame?.view as WavelengthView;
    const roundsHighlight = podiumView.podium?.highlights.find(
      (h) => h.label === "Rounds Played",
    );
    expect(roundsHighlight?.value).toBe("2");

    const expectedPlacement = computePlacementPoints([
      { id: cyJoined.participantId, rank: 1 },
      { id: created.participantId, rank: 2 },
      { id: boJoined.participantId, rank: 2 },
    ]);
    expect(podiumSnap.sessionLeaderboard).toHaveLength(3);
    const sessionById = new Map(
      podiumSnap.sessionLeaderboard.map((entry) => [entry.participantId, entry] as const),
    );
    expect(sessionById.get(cyJoined.participantId)).toMatchObject({
      nickname: "Cy",
      sessionPoints: expectedPlacement[cyJoined.participantId],
      gamesPlayed: 1,
      wins: 1,
      lastGameDelta: expectedPlacement[cyJoined.participantId],
    });
    expect(sessionById.get(created.participantId)).toMatchObject({
      nickname: "Ada",
      sessionPoints: expectedPlacement[created.participantId],
      gamesPlayed: 1,
      wins: 0,
      lastGameDelta: expectedPlacement[created.participantId],
    });
    expect(sessionById.get(boJoined.participantId)).toMatchObject({
      nickname: "Bo",
      sessionPoints: expectedPlacement[boJoined.participantId],
      gamesPlayed: 1,
      wins: 0,
      lastGameDelta: expectedPlacement[boJoined.participantId],
    });

    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((entry) => entry.handle === "ada_wavelength");
    const boEntry = clubLb.leaderboard.find((entry) => entry.handle === "bo_wavelength");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.wins).toBe(0);
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["wavelength"]);
    expect(adaEntry?.gameBreakdown[0]?.bestScore).toBe(7);
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.wins).toBe(0);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["wavelength"]);
    expect(boEntry?.gameBreakdown[0]?.bestScore).toBe(7);
  });

  it("runs a full secret-safe Word Shake game over WebSockets with unique-word cancellation, reveal, podium and leaderboards", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-wordshake-game",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_wordshake",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_wordshake",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Word Shake Night",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });
    const cyJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cy" }),
    });
    const deeJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Dee" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const cyWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${cyJoined.deviceToken}`);
    const deeWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${deeJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, cyWs, deeWs, stageWs);
    const allSockets = [adaWs, boWs, cyWs, deeWs, stageWs];

    await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );

    // Bo is a Playing Co-GM; Dee is a Moderating Co-GM (sees host spoilers only).
    adaWs.send({ type: "room:set_gm", targetParticipantId: boJoined.participantId, isGm: true });
    await boWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.self.kind === "participant" && m.self.isGm === true,
    );
    adaWs.send({ type: "room:set_gm", targetParticipantId: deeJoined.participantId, isGm: true });
    await deeWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.self.kind === "participant" && m.self.isGm === true,
    );
    deeWs.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    await deeWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" &&
        m.self.kind === "participant" &&
        m.self.gmMode === "moderating",
    );

    const adaId = created.participantId;
    const boId = boJoined.participantId;
    const cyId = cyJoined.participantId;
    const deeId = deeJoined.participantId;

    const clearInboxes = () => {
      for (const sock of allSockets) sock.messages.length = 0;
    };

    const awaitSnapshots = (
      predicate: (snap: Extract<ServerMessage, { type: "room:snapshot" }>) => boolean,
    ) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
              m.type === "room:snapshot" && predicate(m),
          ),
        ),
      );

    const awaitViews = (predicate: (view: WordShakeView) => boolean) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "game:update" }> =>
              m.type === "game:update" && predicate(m.view as WordShakeView),
          ),
        ),
      ).then((msgs) => msgs.map((msg) => msg.view as WordShakeView));

    const actAndAwaitViews = async (
      sender: TestSocket,
      action: Record<string, unknown>,
      predicate: (view: WordShakeView) => boolean,
    ): Promise<WordShakeView[]> => {
      clearInboxes();
      sender.send({ type: "game:action", action });
      return awaitViews(predicate);
    };

    clearInboxes();
    adaWs.send({
      type: "room:start_game",
      gameId: "wordshake",
      config: {
        gridSize: 4,
        minWordLength: 3,
        scoringMode: "unique_only",
        roundCount: 2,
        roundSeconds: 120,
        packIds: ["wordshake-naija-vibes"],
        mode: "solo",
        useRoomTeams: false,
      },
    });
    const startSnaps = await awaitSnapshots((m) => m.activeGame?.gameId === "wordshake");
    const [adaReady, boReady, cyReady, deeReady, stageReady] = startSnaps.map(
      (snap) => snap.activeGame?.view as WordShakeView,
    ) as [WordShakeView, WordShakeView, WordShakeView, WordShakeView, WordShakeView];

    // Ready phase: empty board, no reveal, no spoilers for anyone yet.
    for (const view of [adaReady, boReady, cyReady, deeReady, stageReady]) {
      expect(view.phase).toBe("ready");
      expect(view.board).toEqual([]);
      expect(view.roundNumber).toBe(1);
      expect(view.totalRounds).toBe(2);
      expect(view.lengthBuckets).toEqual([]);
      expect(view.reveal).toBeNull();
      expect(view.awards).toBeNull();
      expect(view.packTitles).toEqual(["Naija Street & Culture"]);
      expect(view.canSubmit).toBe(false);
    }
    // Everyone except the moderating co-GM never receives a moderator spoiler.
    for (const view of [adaReady, boReady, cyReady, stageReady]) {
      expect(view.moderatorSpoiler).toBeNull();
    }
    expect(deeReady.moderatorSpoiler).toEqual({
      feed: [],
      seededThemeWords: [],
      topBoardWords: [],
    });
    expect(adaReady.canActAsGm).toBe(true);
    expect(boReady.canActAsGm).toBe(true);
    expect(boReady.isModerating).toBe(false);
    expect(cyReady.canActAsGm).toBe(false);
    expect(deeReady.canActAsGm).toBe(true);
    expect(deeReady.isModerating).toBe(true);
    expect(stageReady.canActAsGm).toBe(false);

    // Round 1 begins: shared shaken 4x4 board, scores hidden until reveal in unique_only mode.
    const playing1 = await actAndAwaitViews(
      adaWs,
      { type: "gm_start_round", expectedPhase: "ready" },
      (view) => view.phase === "playing" && view.roundNumber === 1,
    );
    const [adaPlay1, boPlay1, cyPlay1, deePlay1, stagePlay1] = playing1 as [
      WordShakeView,
      WordShakeView,
      WordShakeView,
      WordShakeView,
      WordShakeView,
    ];
    for (const view of [adaPlay1, boPlay1, cyPlay1, stagePlay1]) {
      expect(view.phase).toBe("playing");
      expect(view.board).toHaveLength(16);
      expect(view.gridSize).toBe(4);
      expect(view.reveal).toBeNull();
      expect(view.moderatorSpoiler).toBeNull();
      expect(view.players.every((p) => p.roundScore === null)).toBe(true);
      expect(view.players.every((p) => p.words === undefined)).toBe(true);
      expect(view.players.every((p) => p.bestWord === null)).toBe(true);
    }
    expect(adaPlay1.canSubmit).toBe(true);
    expect(boPlay1.canSubmit).toBe(true);
    expect(cyPlay1.canSubmit).toBe(true);
    expect(stagePlay1.canSubmit).toBe(false);
    expect(stagePlay1.myWords).toEqual([]);
    expect(boPlay1.myWords).toEqual([]);
    expect(deePlay1.myWords).toEqual([]);
    expect(deePlay1.moderatorSpoiler).not.toBeNull();
    expect(deePlay1.moderatorSpoiler?.topBoardWords.length).toBeGreaterThan(0);

    // Pick two real words from the shuffled board.
    const board = adaPlay1.board;
    const solved = solveWordShakeBoard(board, 4, 3);
    const candidates = [...solved.commonWords].sort(
      (a, b) => b.length - a.length || a.localeCompare(b),
    );
    expect(candidates.length).toBeGreaterThanOrEqual(2);
    const sharedWord = candidates[0]!;
    const uniqueWord = candidates[1]!;
    const sharedPath = findWordPathOnBoard(board, 4, sharedWord);
    expect(sharedPath).not.toBeNull();

    // Ada traces sharedWord with an explicit path.
    const afterAda = await actAndAwaitViews(
      adaWs,
      { type: "submit_word", word: sharedWord, path: sharedPath },
      (view) =>
        view.phase === "playing" &&
        view.players.find((p) => p.participantId === adaId)?.roundWordCount === 1,
    );
    const [adaAfterAda, boAfterAda, cyAfterAda, deeAfterAda, stageAfterAda] = afterAda as [
      WordShakeView,
      WordShakeView,
      WordShakeView,
      WordShakeView,
      WordShakeView,
    ];
    expect(adaAfterAda.myWords.map((entry) => entry.word)).toEqual([sharedWord]);
    const adaPoints = adaAfterAda.myWords[0]!.points;
    expect(adaPoints).toBeGreaterThan(0);
    expect(adaAfterAda.myTentativePoints).toBe(adaPoints);
    // Playing GM (Bo), other players (Cy) and the TV Stage never see Ada's word or score.
    for (const view of [boAfterAda, cyAfterAda, stageAfterAda]) {
      expect(view.myWords).toEqual([]);
      expect(view.moderatorSpoiler).toBeNull();
      expect(view.reveal).toBeNull();
      expect(view.players.every((p) => p.roundScore === null)).toBe(true);
      expect(JSON.stringify(view)).not.toContain(JSON.stringify(sharedWord));
    }
    // Moderating GM DOES get the live word feed.
    expect(deeAfterAda.moderatorSpoiler?.feed.map((entry) => entry.word)).toEqual([sharedWord]);
    expect(deeAfterAda.moderatorSpoiler?.feed[0]).toMatchObject({
      ownerName: "Ada",
      ownerId: adaId,
      points: adaPoints,
    });

    // Cy submits the SAME word (duplicate accepted while playing; cancelled at reveal).
    const afterCy = await actAndAwaitViews(
      cyWs,
      { type: "submit_word", word: sharedWord },
      (view) =>
        view.phase === "playing" &&
        view.players.find((p) => p.participantId === cyId)?.roundWordCount === 1,
    );
    const [adaAfterCy, boAfterCy, cyAfterCy, , stageAfterCy] = afterCy as [
      WordShakeView,
      WordShakeView,
      WordShakeView,
      WordShakeView,
      WordShakeView,
    ];
    expect(cyAfterCy.myWords.map((entry) => entry.word)).toEqual([sharedWord]);
    expect(adaAfterCy.myWords.map((entry) => entry.word)).toEqual([sharedWord]);
    for (const view of [boAfterCy, stageAfterCy]) {
      expect(view.myWords).toEqual([]);
      expect(view.players.every((p) => p.roundScore === null)).toBe(true);
      expect(JSON.stringify(view)).not.toContain(JSON.stringify(sharedWord));
    }

    // Bo (Playing GM) submits a unique word that nobody else may see yet.
    const afterBo = await actAndAwaitViews(
      boWs,
      { type: "submit_word", word: uniqueWord },
      (view) =>
        view.phase === "playing" &&
        view.players.find((p) => p.participantId === boId)?.roundWordCount === 1,
    );
    const [adaAfterBo, boAfterBo, cyAfterBo, deeAfterBo, stageAfterBo] = afterBo as [
      WordShakeView,
      WordShakeView,
      WordShakeView,
      WordShakeView,
      WordShakeView,
    ];
    expect(boAfterBo.myWords.map((entry) => entry.word)).toEqual([uniqueWord]);
    const boPoints = boAfterBo.myWords[0]!.points;
    expect(boPoints).toBeGreaterThan(0);
    for (const view of [adaAfterBo, cyAfterBo, stageAfterBo]) {
      expect(view.myWords.map((entry) => entry.word)).not.toContain(uniqueWord);
      expect(view.moderatorSpoiler).toBeNull();
      expect(view.players.every((p) => p.roundScore === null)).toBe(true);
      expect(JSON.stringify(view)).not.toContain(JSON.stringify(uniqueWord));
    }
    expect(deeAfterBo.moderatorSpoiler?.feed).toHaveLength(3);
    expect(deeAfterBo.moderatorSpoiler?.seededThemeWords.length).toBe(
      boAfterBo.themeWordCountOnBoard,
    );

    // End round -> reveal cancels the shared duplicate word and pays Bo full marks.
    const reveal1 = await actAndAwaitViews(
      adaWs,
      { type: "gm_end_round", expectedPhase: "playing" },
      (view) => view.phase === "round_reveal" && view.roundNumber === 1,
    );
    const [adaRev1, boRev1, cyRev1, deeRev1, stageRev1] = reveal1 as [
      WordShakeView,
      WordShakeView,
      WordShakeView,
      WordShakeView,
      WordShakeView,
    ];
    expect(adaRev1.canSubmit).toBe(false);
    for (const view of [adaRev1, boRev1, cyRev1, stageRev1]) {
      expect(view.moderatorSpoiler).toBeNull();
    }
    expect(deeRev1.moderatorSpoiler?.feed).toHaveLength(3);
    for (const view of [adaRev1, boRev1, cyRev1, deeRev1, stageRev1]) {
      expect(view.phase).toBe("round_reveal");
      expect(view.reveal).not.toBeNull();
      expect(view.reveal?.roundNumber).toBe(1);
      expect(view.reveal?.scoringMode).toBe("unique_only");
      expect(view.reveal?.totalBoardWords).toBeGreaterThan(0);
      expect(view.reveal?.themeWordsOnBoard.length).toBe(view.themeWordCountOnBoard);
      const cancelled = view.reveal?.cancelledDuplicates ?? [];
      expect(cancelled).toHaveLength(1);
      expect(cancelled[0]?.word).toBe(sharedWord);
      expect([...(cancelled[0]?.foundBy ?? [])].sort()).toEqual(["Ada", "Cy"]);
      expect(view.reveal?.longestWordFound).toMatchObject({
        word: uniqueWord,
        points: boPoints,
        ownerName: "Bo",
      });
      expect(view.reveal?.highestScoringWord).toMatchObject({
        word: uniqueWord,
        points: boPoints,
        ownerName: "Bo",
      });
      const standings = view.reveal?.standings ?? [];
      const adaStanding = standings.find((s) => s.participantId === adaId);
      const boStanding = standings.find((s) => s.participantId === boId);
      const cyStanding = standings.find((s) => s.participantId === cyId);
      expect(adaStanding?.roundScore).toBe(0);
      expect(cyStanding?.roundScore).toBe(0);
      expect(boStanding?.roundScore).toBe(boPoints);
      expect(adaStanding?.cancelledWordCount).toBe(1);
      expect(cyStanding?.cancelledWordCount).toBe(1);
      expect(boStanding?.uniqueWordCount).toBe(1);
      expect(adaStanding?.words?.[0]).toMatchObject({ word: sharedWord, cancelled: true });
      expect(boStanding?.words?.map((entry) => entry.word)).toEqual([uniqueWord]);
      expect(view.players.find((p) => p.participantId === boId)?.totalScore).toBe(boPoints);
      expect(view.players.find((p) => p.participantId === adaId)?.totalScore).toBe(0);
    }

    // Round 2: fresh board, nobody finds words, then reveal with an empty round.
    const playing2 = await actAndAwaitViews(
      adaWs,
      { type: "gm_next", expectedPhase: "round_reveal" },
      (view) => view.phase === "playing" && view.roundNumber === 2,
    );
    for (const view of playing2) {
      expect(view.roundNumber).toBe(2);
      expect(view.totalRounds).toBe(2);
      expect(view.board).toHaveLength(16);
      expect(view.board).not.toEqual(board);
      expect(view.myWords).toEqual([]);
      expect(view.reveal).toBeNull();
      expect(view.players.every((p) => p.roundScore === null)).toBe(true);
      expect(view.players.find((p) => p.participantId === boId)?.totalScore).toBe(boPoints);
    }
    for (const view of playing2.slice(0, 3).concat(playing2[4]!)) {
      expect(view.moderatorSpoiler).toBeNull();
    }
    expect(playing2[3]!.moderatorSpoiler?.feed).toEqual([]);

    const reveal2 = await actAndAwaitViews(
      boWs,
      { type: "gm_end_round", expectedPhase: "playing" },
      (view) => view.phase === "round_reveal" && view.roundNumber === 2,
    );
    for (const view of reveal2) {
      expect(view.reveal?.cancelledDuplicates).toEqual([]);
      expect(view.reveal?.longestWordFound).toBeNull();
      expect(view.reveal?.standings.every((s) => s.roundScore === 0)).toBe(true);
      expect(view.players.find((p) => p.participantId === boId)?.totalScore).toBe(boPoints);
    }

    // Final reveal -> gm_next finishes the game and commits to Session & Club leaderboards.
    clearInboxes();
    boWs.send({ type: "game:action", action: { type: "gm_next", expectedPhase: "round_reveal" } });
    const podiumSnaps = await awaitSnapshots((m) => m.room.gameHistoryCount === 1);
    const podiumSnap = podiumSnaps[0]!;
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    for (const snap of podiumSnaps) {
      const view = snap.activeGame?.view as WordShakeView;
      expect(view.phase).toBe("final_podium");
      expect(view.reveal).toBeNull();
      expect(view.moderatorSpoiler?.feed ?? []).toEqual([]);
      expect(view.awards).not.toBeNull();
      expect(view.awards?.longestWord).toMatchObject({ word: uniqueWord, ownerName: "Bo" });
      expect(view.awards?.bestWord).toMatchObject({ word: uniqueWord, ownerName: "Bo" });
      expect(view.awards?.mostUniqueWords).toMatchObject({ ownerName: "Bo", count: 1 });
      expect(view.awards?.mostCancelledWords?.count).toBe(1);
    }

    const expectedPlacement = computePlacementPoints([
      { id: boId, rank: 1 },
      { id: adaId, rank: 2 },
      { id: cyId, rank: 2 },
    ]);
    expect(podiumSnap.sessionLeaderboard).toHaveLength(4);
    const sessionById = new Map(
      podiumSnap.sessionLeaderboard.map((entry) => [entry.participantId, entry] as const),
    );
    expect(sessionById.get(boId)).toMatchObject({
      nickname: "Bo",
      sessionPoints: expectedPlacement[boId],
      gamesPlayed: 1,
      wins: 1,
      winStreak: 1,
      lastGameDelta: expectedPlacement[boId],
    });
    expect(sessionById.get(adaId)).toMatchObject({
      nickname: "Ada",
      sessionPoints: expectedPlacement[adaId],
      gamesPlayed: 1,
      wins: 0,
      winStreak: 0,
      lastGameDelta: expectedPlacement[adaId],
    });
    expect(sessionById.get(cyId)).toMatchObject({
      nickname: "Cy",
      sessionPoints: expectedPlacement[cyId],
      gamesPlayed: 1,
      wins: 0,
      winStreak: 0,
      lastGameDelta: expectedPlacement[cyId],
    });
    // Moderating Co-GM is not competing: never scores, never appears in game standings.
    expect(sessionById.get(deeId)).toMatchObject({
      nickname: "Dee",
      sessionPoints: 0,
      gamesPlayed: 0,
      wins: 0,
    });
    const podiumView = podiumSnap.activeGame?.view as WordShakeView;
    expect(podiumView.players.map((p) => p.participantId).sort()).toEqual(
      [adaId, boId, cyId].sort(),
    );

    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((entry) => entry.handle === "ada_wordshake");
    const boEntry = clubLb.leaderboard.find((entry) => entry.handle === "bo_wordshake");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.wins).toBe(0);
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["wordshake"]);
    expect(adaEntry?.gameBreakdown[0]?.bestScore).toBe(0);
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.wins).toBe(1);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["wordshake"]);
    expect(boEntry?.gameBreakdown[0]?.bestScore).toBe(boPoints);
  });

  it("runs a full secret-safe Riddle Me This game over WebSockets with hint penalty, turn steals, podium awards and leaderboards", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-riddles-game",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_riddles",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_riddles",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Riddle Night",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });
    const cyJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Cy" }),
    });
    const deeJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Dee" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const cyWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${cyJoined.deviceToken}`);
    const deeWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${deeJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, cyWs, deeWs, stageWs);
    const allSockets = [adaWs, boWs, cyWs, deeWs, stageWs];

    await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );

    // Bo is a Playing Co-GM; Dee is a Moderating Co-GM (sees host spoilers only).
    adaWs.send({ type: "room:set_gm", targetParticipantId: boJoined.participantId, isGm: true });
    await boWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.self.kind === "participant" && m.self.isGm === true,
    );
    adaWs.send({ type: "room:set_gm", targetParticipantId: deeJoined.participantId, isGm: true });
    await deeWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" && m.self.kind === "participant" && m.self.isGm === true,
    );
    deeWs.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    await deeWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" &&
        m.self.kind === "participant" &&
        m.self.gmMode === "moderating",
    );

    const adaId = created.participantId;
    const boId = boJoined.participantId;
    const cyId = cyJoined.participantId;
    const deeId = deeJoined.participantId;
    type RiddlesAnyView = RiddlesPlayerView | RiddlesStageView;

    const clearInboxes = () => {
      for (const sock of allSockets) sock.messages.length = 0;
    };

    const awaitSnapshots = (
      predicate: (snap: Extract<ServerMessage, { type: "room:snapshot" }>) => boolean,
    ) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
              m.type === "room:snapshot" && predicate(m),
          ),
        ),
      );

    const awaitViews = (predicate: (view: RiddlesAnyView) => boolean) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "game:update" }> =>
              m.type === "game:update" && predicate(m.view as RiddlesAnyView),
          ),
        ),
      ).then((msgs) => msgs.map((msg) => msg.view as RiddlesAnyView));

    const actAndAwaitViews = async (
      sender: TestSocket,
      action: Record<string, unknown>,
      predicate: (view: RiddlesAnyView) => boolean,
    ): Promise<RiddlesAnyView[]> => {
      clearInboxes();
      sender.send({ type: "game:action", action });
      return awaitViews(predicate);
    };

    const moderatorSecretOf = (view: RiddlesAnyView) =>
      "moderatorSecret" in view ? view.moderatorSecret : null;

    clearInboxes();
    adaWs.send({
      type: "room:start_game",
      gameId: "riddles",
      config: {
        mode: "turn_based",
        riddleCount: 3,
        turnSeconds: 60,
        stealSeconds: 30,
        hintsEnabled: true,
        difficulty: "all",
        packIds: ["riddles-classic-global"],
        autoAdvance: false,
        useRoomTeams: false,
      },
    });
    const startSnaps = await awaitSnapshots((m) => m.activeGame?.gameId === "riddles");
    const startViews = startSnaps.map((snap) => snap.activeGame?.view as RiddlesAnyView);
    const [adaIntro, boIntro, cyIntro, deeIntro, stageIntroRaw] = startViews as [
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesStageView,
    ];

    // Intro: riddle card is not open yet, and answers are only visible to the Moderating GM.
    for (const view of [adaIntro, boIntro, cyIntro, deeIntro, stageIntroRaw]) {
      expect(view.phase).toBe("intro");
      expect(view.mode).toBe("turn_based");
      expect(view.riddleIndex).toBe(0);
      expect(view.riddleNumber).toBe(1);
      expect(view.totalRiddles).toBe(3);
      expect(view.currentRiddle).toBeNull();
      expect(view.turnHolder).toBeNull();
      expect(view.attempts).toEqual([]);
      expect(view.reveal).toBeNull();
      expect(view.hintRevealed).toBe(false);
    }
    for (const view of [adaIntro, boIntro, cyIntro, stageIntroRaw]) {
      expect(moderatorSecretOf(view)).toBeNull();
    }
    expect(adaIntro.canActAsGm).toBe(true);
    expect(boIntro.canActAsGm).toBe(true);
    expect(boIntro.isModerating).toBe(false);
    expect(deeIntro.canActAsGm).toBe(true);
    expect(deeIntro.isModerating).toBe(true);
    expect(cyIntro.canActAsGm).toBe(false);
    // Intro must NEVER leak Riddle 1's secret before gm_start deals it.
    expect(deeIntro.moderatorSecret).toBeNull();

    // Riddle 1 starts: Ada holds the opening turn.
    const play1 = await actAndAwaitViews(
      adaWs,
      { type: "gm_start", expectedPhase: "intro" },
      (view) => view.phase === "answering" && view.riddleIndex === 0,
    );
    const [adaPlay1, boPlay1, cyPlay1, deePlay1, stagePlay1] = play1 as [
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesStageView,
    ];
    const firstRiddleText = adaPlay1.currentRiddle?.riddle ?? "";
    const firstAnswer = deePlay1.moderatorSecret?.answer ?? "";
    const firstHint = deePlay1.moderatorSecret?.hint ?? "";
    expect(firstRiddleText.length).toBeGreaterThan(0);
    expect(firstAnswer.length).toBeGreaterThan(0);
    expect(firstHint.length).toBeGreaterThan(0);
    for (const view of [adaPlay1, boPlay1, cyPlay1, deePlay1, stagePlay1]) {
      expect(view.phase).toBe("answering");
      expect(view.riddleNumber).toBe(1);
      expect(view.currentRiddle?.riddle).toBe(firstRiddleText);
      expect(view.currentRiddle?.hint).toBeNull();
      expect(view.reveal).toBeNull();
      expect(view.turnHolder).toMatchObject({
        kind: "player",
        participantId: adaId,
        participantName: "Ada",
        isSteal: false,
        stealStep: 0,
      });
    }
    expect(adaPlay1.canAnswerNow).toBe(true);
    expect(adaPlay1.canRequestHint).toBe(true);
    expect(adaPlay1.canPassNow).toBe(true);
    // Playing GM (Bo), regular player (Cy) and Stage never get spoilers.
    for (const view of [adaPlay1, boPlay1, cyPlay1, stagePlay1]) {
      expect(moderatorSecretOf(view)).toBeNull();
    }
    expect(boPlay1.moderatorSecret).toBeNull();
    expect(boPlay1.canAnswerNow).toBe(false);
    expect(cyPlay1.moderatorSecret).toBeNull();
    expect(cyPlay1.canAnswerNow).toBe(false);
    expect(deePlay1.moderatorSecret?.answer).toBe(firstAnswer);
    expect(deePlay1.canAnswerNow).toBe(false);

    // Hint usage: Ada reveals the hint; everyone sees it, only the Moderating GM keeps the answer.
    const hinted = await actAndAwaitViews(
      adaWs,
      { type: "use_hint" },
      (view) => view.phase === "answering" && view.hintRevealed === true,
    );
    const [adaHinted, boHinted, , deeHinted, stageHinted] = hinted as [
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesStageView,
    ];
    for (const view of [adaHinted, boHinted, stageHinted]) {
      expect(view.hintRevealed).toBe(true);
      expect(view.currentRiddle?.hint).toBe(firstHint);
      expect(view.reveal).toBeNull();
    }
    expect(adaHinted.canRequestHint).toBe(false);
    expect(adaHinted.currentRiddle?.hint).toBe(firstHint);
    expect(boHinted.moderatorSecret).toBeNull();
    expect(deeHinted.moderatorSecret?.answer).toBe(firstAnswer);

    // Ada misses -> turn passes to Bo as a Steal chance.
    const missed = await actAndAwaitViews(
      adaWs,
      { type: "submit_answer", guess: "definitely-not-the-answer" },
      (view) =>
        view.phase === "answering" && view.attempts.length === 1,
    );
    const [adaMissed, boMissed, cyMissed, deeMissed, stageMissed] = missed as [
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesStageView,
    ];
    for (const view of [adaMissed, boMissed, cyMissed, deeMissed, stageMissed]) {
      expect(view.phase).toBe("answering");
      expect(view.attempts).toHaveLength(1);
      expect(view.attempts[0]).toMatchObject({
        participantId: adaId,
        participantName: "Ada",
        guess: "definitely-not-the-answer",
        kind: "wrong",
        isSteal: false,
      });
      expect(view.turnHolder).toMatchObject({
        kind: "player",
        participantId: boId,
        participantName: "Bo",
        isSteal: true,
        stealStep: 1,
      });
      expect(view.reveal).toBeNull();
    }
    expect(boMissed.canAnswerNow).toBe(true);
    expect(adaMissed.canAnswerNow).toBe(false);
    expect(deeMissed.moderatorSecret?.answer).toBe(firstAnswer);

    // Bo steals the riddle with the correct answer (hint penalty applied).
    const reveal1 = await actAndAwaitViews(
      boWs,
      { type: "submit_answer", guess: firstAnswer },
      (view) => view.phase === "reveal" && view.reveal !== null,
    );
    const [adaRev1, boRev1, cyRev1, deeRev1, stageRev1] = reveal1 as [
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesStageView,
    ];
    const stealReveal = adaRev1.reveal!;
    expect(stealReveal.outcome).toBe("stolen");
    expect(stealReveal.answer).toBe(firstAnswer);
    expect(stealReveal.isSteal).toBe(true);
    expect(stealReveal.hintUsed).toBe(true);
    expect(stealReveal.winnerParticipantId).toBe(boId);
    expect(stealReveal.winnerName).toBe("Bo");
    expect(stealReveal.winningGuess).toBe(firstAnswer);
    expect(stealReveal.pointsAwarded).toBeGreaterThan(0);
    expect(stealReveal.breakdown?.hintPenalty).toBe(30);
    expect(stealReveal.breakdown?.totalPoints).toBe(stealReveal.pointsAwarded);
    const boStealPoints = stealReveal.pointsAwarded;
    for (const view of [adaRev1, boRev1, cyRev1, deeRev1, stageRev1]) {
      expect(view.phase).toBe("reveal");
      expect(view.turnHolder).toBeNull();
      expect(view.reveal?.outcome).toBe("stolen");
      expect(view.reveal?.answer).toBe(firstAnswer);
      expect(view.reveal?.winningGuess).toBe(firstAnswer);
      expect(view.reveal?.winnerParticipantId).toBe(boId);
      expect(view.reveal?.pointsAwarded).toBe(boStealPoints);
      expect(view.attempts).toHaveLength(2);
      expect(view.attempts[1]).toMatchObject({
        participantId: boId,
        kind: "correct",
        isSteal: true,
      });
      const boSummary = view.players.find((p) => p.participantId === boId);
      expect(boSummary).toMatchObject({
        name: "Bo",
        score: boStealPoints,
        solves: 1,
        steals: 1,
        streak: 1,
      });
      expect(view.players.find((p) => p.participantId === adaId)?.score).toBe(0);
      expect(view.players.find((p) => p.participantId === cyId)?.score).toBe(0);
    }
    expect(boRev1.moderatorSecret).toBeNull();
    expect(cyRev1.moderatorSecret).toBeNull();
    expect(deeRev1.moderatorSecret?.answer).toBe(firstAnswer);
    expect(stageRev1.reveal?.answer).toBe(firstAnswer);
    expect(stageRev1.players.find((p) => p.participantId === deeId)).toBeUndefined();

    // Next riddle -> Riddle 2 opens for Bo (fresh attempts and hidden hint).
    const play2 = await actAndAwaitViews(
      boWs,
      { type: "gm_next", expectedPhase: "reveal", expectedRiddleIndex: 0 },
      (view) =>
        view.phase === "answering" &&
        view.riddleIndex === 1 &&
        view.currentRiddle !== null,
    );
    const [adaPlay2, boPlay2, cyPlay2, deePlay2, stagePlay2] = play2 as [
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesStageView,
    ];
    const secondRiddleText = adaPlay2.currentRiddle?.riddle ?? "";
    const secondAnswer = deePlay2.moderatorSecret?.answer ?? "";
    expect(secondRiddleText.length).toBeGreaterThan(0);
    expect(secondRiddleText).not.toBe(firstRiddleText);
    expect(secondAnswer.length).toBeGreaterThan(0);
    for (const view of [adaPlay2, boPlay2, cyPlay2, deePlay2, stagePlay2]) {
      expect(view.phase).toBe("answering");
      expect(view.riddleIndex).toBe(1);
      expect(view.riddleNumber).toBe(2);
      expect(view.totalRiddles).toBe(3);
      expect(view.currentRiddle?.riddle).toBe(secondRiddleText);
      expect(view.currentRiddle?.hint).toBeNull();
      expect(view.hintRevealed).toBe(false);
      expect(view.attempts).toEqual([]);
      expect(view.reveal).toBeNull();
      expect(view.turnHolder).toMatchObject({
        kind: "player",
        participantId: boId,
        participantName: "Bo",
        isSteal: false,
        stealStep: 0,
      });
      expect(view.players.find((p) => p.participantId === boId)?.score).toBe(boStealPoints);
    }
    for (const view of [adaPlay2, cyPlay2, stagePlay2]) {
      expect(moderatorSecretOf(view)).toBeNull();
    }
    expect(deePlay2.moderatorSecret?.answer).toBe(secondAnswer);

    // Bo solves Riddle 2 cleanly (no hint, no steal) and extends his streak.
    const reveal2 = await actAndAwaitViews(
      boWs,
      { type: "submit_answer", guess: secondAnswer },
      (view) => view.phase === "reveal" && view.reveal !== null,
    );
    const [adaRev2, boRev2, cyRev2, deeRev2, stageRev2] = reveal2 as [
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesPlayerView,
      RiddlesStageView,
    ];
    const solveReveal = boRev2.reveal!;
    expect(solveReveal.outcome).toBe("solved");
    expect(solveReveal.answer).toBe(secondAnswer);
    expect(solveReveal.isSteal).toBe(false);
    expect(solveReveal.hintUsed).toBe(false);
    expect(solveReveal.winnerParticipantId).toBe(boId);
    expect(solveReveal.winnerName).toBe("Bo");
    expect(solveReveal.pointsAwarded).toBeGreaterThan(0);
    expect(solveReveal.breakdown?.hintPenalty).toBe(0);
    expect(solveReveal.breakdown?.streakBonus).toBe(25);
    const boTotalScore = boStealPoints + solveReveal.pointsAwarded;
    for (const view of [adaRev2, boRev2, cyRev2, deeRev2, stageRev2]) {
      expect(view.phase).toBe("reveal");
      expect(view.reveal?.outcome).toBe("solved");
      expect(view.reveal?.answer).toBe(secondAnswer);
      expect(view.players.find((p) => p.participantId === boId)?.score).toBe(boTotalScore);
      expect(view.players.find((p) => p.participantId === boId)?.solves).toBe(2);
      expect(view.players.find((p) => p.participantId === adaId)?.score).toBe(0);
      expect(view.players.find((p) => p.participantId === cyId)?.score).toBe(0);
    }
    expect(stageRev2.reveal?.outcome).toBe("solved");

    // Next riddle -> Riddle 3 opens.
    const play3 = await actAndAwaitViews(
      adaWs,
      { type: "gm_next", expectedPhase: "reveal", expectedRiddleIndex: 1 },
      (view) =>
        view.phase === "answering" &&
        view.riddleIndex === 2 &&
        view.currentRiddle !== null,
    );
    for (const view of play3) {
      expect(view.phase).toBe("answering");
      expect(view.riddleIndex).toBe(2);
      expect(view.riddleNumber).toBe(3);
      expect(view.totalRiddles).toBe(3);
      expect(view.attempts).toEqual([]);
      expect(view.reveal).toBeNull();
      expect(view.hintRevealed).toBe(false);
    }

    // GM skips the final riddle -> game finishes and commits the podium result.
    clearInboxes();
    adaWs.send({
      type: "game:action",
      action: {
        type: "gm_skip_riddle",
        expectedPhase: "answering",
        expectedRiddleIndex: 2,
      },
    });
    const podiumSnaps = await awaitSnapshots((m) => m.room.gameHistoryCount === 1);
    const podiumSnap = podiumSnaps[0]!;
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    for (const snap of podiumSnaps) {
      const view = snap.activeGame?.view as RiddlesAnyView;
      expect(view.phase).toBe("finished");
      expect(view.currentRiddle).toBeNull();
      expect(view.reveal).toBeNull();
      expect(view.turnHolder).toBeNull();
      expect(view.players).toHaveLength(3);
      expect(view.players.map((p) => p.participantId).sort()).toEqual(
        [adaId, boId, cyId].sort(),
      );
      expect(view.players.find((p) => p.participantId === boId)?.score).toBe(boTotalScore);
      expect(view.summaryText).not.toBeNull();
      expect(view.awards.find((a) => a.id === "riddle-master")).toMatchObject({
        winnerName: "Bo",
        detail: "2 riddles solved",
      });
      expect(view.awards.find((a) => a.id === "master-thief")).toMatchObject({
        winnerName: "Bo",
        detail: "1 steal pulled off",
      });
      expect(view.awards.find((a) => a.id === "streak-wizard")).toMatchObject({
        winnerName: "Bo",
      });
    }
    const podiumView = podiumSnap.activeGame?.view as RiddlesPlayerView;
    expect(podiumView.moderatorSecret).toBeNull();

    const expectedPlacement = computePlacementPoints([
      { id: boId, rank: 1 },
      { id: adaId, rank: 2 },
      { id: cyId, rank: 2 },
    ]);
    expect(podiumSnap.sessionLeaderboard).toHaveLength(4);
    const sessionById = new Map(
      podiumSnap.sessionLeaderboard.map((entry) => [entry.participantId, entry] as const),
    );
    expect(sessionById.get(boId)).toMatchObject({
      nickname: "Bo",
      sessionPoints: expectedPlacement[boId],
      gamesPlayed: 1,
      wins: 1,
      winStreak: 1,
      lastGameDelta: expectedPlacement[boId],
    });
    expect(sessionById.get(adaId)).toMatchObject({
      nickname: "Ada",
      sessionPoints: expectedPlacement[adaId],
      gamesPlayed: 1,
      wins: 0,
      winStreak: 0,
      lastGameDelta: expectedPlacement[adaId],
    });
    expect(sessionById.get(cyId)).toMatchObject({
      nickname: "Cy",
      sessionPoints: expectedPlacement[cyId],
      gamesPlayed: 1,
      wins: 0,
      winStreak: 0,
      lastGameDelta: expectedPlacement[cyId],
    });
    // Moderating Co-GM never competes or scores.
    expect(sessionById.get(deeId)).toMatchObject({
      nickname: "Dee",
      sessionPoints: 0,
      gamesPlayed: 0,
      wins: 0,
    });

    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((entry) => entry.handle === "ada_riddles");
    const boEntry = clubLb.leaderboard.find((entry) => entry.handle === "bo_riddles");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.wins).toBe(0);
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["riddles"]);
    expect(adaEntry?.gameBreakdown[0]?.bestScore).toBe(0);
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.wins).toBe(1);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["riddles"]);
    expect(boEntry?.gameBreakdown[0]?.bestScore).toBe(boTotalScore);
  });

  it("runs a full secret-safe Last Peek shootout over WebSockets (briefing -> aiming -> simultaneous reveal -> podium & 3-tier leaderboards)", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-lastpeek-shootout",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_lastpeek",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_lastpeek",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Last Peek Showdown",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });
    const chidiJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Chidi" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const chidiWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${chidiJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, chidiWs, stageWs);
    const allSockets = [adaWs, boWs, chidiWs, stageWs];

    await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );

    const adaId = created.participantId;
    const boId = boJoined.participantId;
    const chidiId = chidiJoined.participantId;
    const socketByPlayerId = new Map<string, TestSocket>([
      [adaId, adaWs],
      [boId, boWs],
      [chidiId, chidiWs],
    ]);

    const clearInboxes = () => {
      for (const sock of allSockets) sock.messages.length = 0;
    };

    const awaitSnapshots = (
      predicate: (snap: Extract<ServerMessage, { type: "room:snapshot" }>) => boolean,
    ) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
              m.type === "room:snapshot" && predicate(m),
          ),
        ),
      );

    const awaitViews = (predicate: (view: LastPeekView) => boolean) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "game:update" }> =>
              m.type === "game:update" && predicate(m.view as LastPeekView),
          ),
        ),
      ).then((msgs) => msgs.map((msg) => msg.view as LastPeekView));

    const actAndAwaitViews = async (
      sender: TestSocket,
      action: Record<string, unknown>,
      predicate: (view: LastPeekView) => boolean,
    ): Promise<LastPeekView[]> => {
      clearInboxes();
      sender.send({ type: "game:action", action });
      return awaitViews(predicate);
    };

    type FourViews = [LastPeekView, LastPeekView, LastPeekView, LastPeekView];
    const asFour = (views: LastPeekView[]): FourViews =>
      views as FourViews;

    clearInboxes();
    adaWs.send({
      type: "room:start_game",
      gameId: "lastpeek",
      config: {
        mode: "solo",
        exchangeCount: 4,
        aimSeconds: 25,
        revealSeconds: 3,
        hotWindowEnabled: true,
        overchargeEnabled: true,
        autoAdvance: false,
        packIds: ["lastpeek-naija-arenas"],
        useRoomTeams: false,
      },
    });
    const startSnaps = await awaitSnapshots((m) => m.activeGame?.gameId === "lastpeek");
    const [adaIntro, boIntro, chidiIntro, stageIntro] = asFour(
      startSnaps.map((snap) => snap.activeGame?.view as LastPeekView),
    );

    // Briefing: nobody has locked, nothing resolved, arena comes from the Naija pack.
    for (const view of [adaIntro, boIntro, chidiIntro, stageIntro]) {
      expect(view.gameId).toBe("lastpeek");
      expect(view.phase).toBe("briefing");
      expect(view.exchangeNumber).toBe(0);
      expect(view.totalExchanges).toBe(4);
      expect(view.mode).toBe("solo");
      expect(view.formatLabel).toBe("Free-for-All");
      expect(view.paused).toBe(false);
      expect(view.lastResolution).toBeNull();
      expect(view.myChoice).toBeNull();
      expect(view.awards).toEqual([]);
      expect(view.canSubmit).toBe(false);
      expect(view.arena.id.startsWith("naija-")).toBe(true);
      expect(view.arena.windowLabels).toHaveLength(3);
      expect(view.players).toHaveLength(3);
      expect(view.players.map((p) => p.nickname).sort()).toEqual(["Ada", "Bo", "Chidi"]);
      expect(view.players.every((p) => p.hasLocked === false)).toBe(true);
      expect(view.players.every((p) => p.score === 0 && p.hits === 0)).toBe(true);
      expect(view.standings).toHaveLength(3);
      expect(view.teamStandings).toEqual([]);
      expect(view.sightlineTargetIds).toEqual([]);
      expect(view.lockedCount).toBe(0);
      expect(view.activeCount).toBe(3);
      expect(view.moderatorIntel).toBeNull();
      expect(view.myHotWindow).toBeNull();
      expect(view.myOverheatedWindow).toBeNull();
    }
    expect(adaIntro.canActAsGm).toBe(true);
    expect(boIntro.canActAsGm).toBe(false);
    expect(chidiIntro.canActAsGm).toBe(false);
    expect(stageIntro.canActAsGm).toBe(false);
    expect(adaIntro.isCompeting).toBe(true);
    expect(stageIntro.isCompeting).toBe(false);
    expect(adaIntro.myId).toBe(adaId);
    expect(stageIntro.myId).toBeNull();
    expect(adaIntro.myOverchargeAvailable).toBe(true);

    // gm_start -> aiming, exchange 1 of 4.
    const aiming1 = asFour(
      await actAndAwaitViews(
        adaWs,
        { type: "gm_start" },
        (view) => view.phase === "aiming" && view.exchangeNumber === 1,
      ),
    );
    const [adaAim1, boAim1, chidiAim1, stageAim1] = aiming1;
    for (const view of aiming1) {
      expect(view.phase).toBe("aiming");
      expect(view.exchangeNumber).toBe(1);
      expect(view.totalExchanges).toBe(4);
      expect(view.paused).toBe(false);
      expect(view.lastResolution).toBeNull();
      expect(view.myChoice).toBeNull();
      expect(view.lockedCount).toBe(0);
      expect(view.activeCount).toBe(3);
      expect(view.players).toHaveLength(3);
      expect(view.players.every((p) => p.hasLocked === false)).toBe(true);
      expect(view.players.every((p) => p.score === 0 && p.hits === 0)).toBe(true);
      expect(view.moderatorIntel).toBeNull();
    }
    expect(adaAim1.canSubmit).toBe(true);
    expect(boAim1.canSubmit).toBe(true);
    expect(chidiAim1.canSubmit).toBe(true);
    expect(stageAim1.canSubmit).toBe(false);
    expect(adaAim1.myHotWindow).not.toBeNull();
    expect(adaAim1.myOverheatedWindow).toBeNull();
    expect(stageAim1.myHotWindow).toBeNull();
    // 3-way Free-for-All: every rival sits in the sightline, and the TV Stage sees none.
    expect([...adaAim1.sightlineTargetIds].sort()).toEqual([boId, chidiId].sort());
    expect([...boAim1.sightlineTargetIds].sort()).toEqual([adaId, chidiId].sort());
    expect([...chidiAim1.sightlineTargetIds].sort()).toEqual([adaId, boId].sort());
    expect(stageAim1.sightlineTargetIds).toEqual([]);

    // Ada locks a charged shot: peek Window 0, aim Window 1 at Bo, with Overcharge.
    const lockedByAda = asFour(
      await actAndAwaitViews(
        adaWs,
        { type: "submit_shot", peekWindow: 0, targetId: boId, aimWindow: 1, overcharge: true },
        (view) => view.phase === "aiming" && view.lockedCount === 1,
      ),
    );
    const [adaLocked1, boLocked1, chidiLocked1, stageLocked1] = lockedByAda;

    // Only Ada ever sees her own pending shot.
    expect(adaLocked1.myChoice).toMatchObject({
      peekWindow: 0,
      targetId: boId,
      aimWindow: 1,
      overcharge: true,
    });
    expect(typeof adaLocked1.myChoice?.lockedAt).toBe("number");
    for (const view of lockedByAda) {
      expect(view.phase).toBe("aiming");
      expect(view.exchangeNumber).toBe(1);
      expect(view.lockedCount).toBe(1);
      expect(view.lastResolution).toBeNull();
      const adaPublic = view.players.find((p) => p.id === adaId);
      expect(adaPublic?.hasLocked).toBe(true);
      // Nothing about the pending shot leaks into the public player record.
      expect(adaPublic?.lastPeekWindow).toBeNull();
      expect(adaPublic?.overheatedWindow).toBeNull();
      expect(adaPublic?.recentPeeks).toEqual([]);
      expect(view.players.find((p) => p.id === boId)?.hasLocked).toBe(false);
      expect(view.players.find((p) => p.id === chidiId)?.hasLocked).toBe(false);
    }

    // Bo, Chidi and the TV Stage only learn that Ada locked — never how or where.
    for (const view of [boLocked1, chidiLocked1, stageLocked1]) {
      expect(view.myChoice).toBeNull();
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain('"pendingChoices"');
      expect(serialized).not.toContain('"peekWindow"');
      expect(serialized).not.toContain('"aimWindow"');
      expect(serialized).not.toContain('"targetId"');
      expect(serialized).not.toContain('"overcharge"');
    }
    expect(stageLocked1.myId).toBeNull();

    // Bo locks: peek Window 1, aiming Window 1 back at Ada (who peeks Window 0 -> a whiff).
    const lockedByBo = asFour(
      await actAndAwaitViews(
        boWs,
        { type: "submit_shot", peekWindow: 1, targetId: adaId, aimWindow: 1, overcharge: false },
        (view) => view.phase === "aiming" && view.lockedCount === 2,
      ),
    );
    const [adaLocked2, boLocked2, chidiLocked2, stageLocked2] = lockedByBo;
    expect(boLocked2.myChoice).toMatchObject({
      peekWindow: 1,
      targetId: adaId,
      aimWindow: 1,
      overcharge: false,
    });
    expect(adaLocked2.myChoice).toMatchObject({ overcharge: true, targetId: boId });
    for (const view of lockedByBo) {
      expect(view.phase).toBe("aiming");
      expect(view.lockedCount).toBe(2);
      expect(view.players.find((p) => p.id === adaId)?.hasLocked).toBe(true);
      expect(view.players.find((p) => p.id === boId)?.hasLocked).toBe(true);
      expect(view.players.find((p) => p.id === chidiId)?.hasLocked).toBe(false);
    }
    for (const view of [chidiLocked2, stageLocked2]) {
      expect(view.myChoice).toBeNull();
      const serialized = JSON.stringify(view);
      expect(serialized).not.toContain('"pendingChoices"');
      expect(serialized).not.toContain('"peekWindow"');
      expect(serialized).not.toContain('"aimWindow"');
      expect(serialized).not.toContain('"targetId"');
      expect(serialized).not.toContain('"overcharge"');
    }

    // Chidi locks the final shot (peek Window 2, aiming Window 1 at Bo) -> instant simultaneous reveal.
    const reveal1 = asFour(
      await actAndAwaitViews(
        chidiWs,
        { type: "submit_shot", peekWindow: 2, targetId: boId, aimWindow: 1, overcharge: false },
        (view) => view.phase === "reveal" && view.exchangeNumber === 1,
      ),
    );
    const [adaRev1, boRev1, chidiRev1, stageRev1] = reveal1;
    for (const view of reveal1) {
      expect(view.phase).toBe("reveal");
      expect(view.exchangeNumber).toBe(1);
      expect(view.myChoice).toBeNull();
      expect(view.lockedCount).toBe(0);
      expect(view.players.every((p) => p.hasLocked === false)).toBe(true);
      expect(view.lastResolution).not.toBeNull();
      expect(view.lastResolution?.exchangeNumber).toBe(1);
      expect(view.lastResolution?.highlight.kind).toBe("overcharge_hit");
    }

    const resolution1 = adaRev1.lastResolution!;
    expect(boRev1.lastResolution).toEqual(resolution1);
    expect(chidiRev1.lastResolution).toEqual(resolution1);
    expect(stageRev1.lastResolution).toEqual(resolution1);
    expect(resolution1.shots).toHaveLength(3);
    expect(resolution1.escapes).toHaveLength(3);
    expect(resolution1.highlight).toMatchObject({
      kind: "overcharge_hit",
      focusParticipantId: adaId,
      involvedIds: [adaId, boId],
    });

    const shotByAttacker = new Map(
      resolution1.shots.map((shot) => [shot.attackerId, shot] as const),
    );
    expect(shotByAttacker.get(adaId)).toMatchObject({
      attackerName: "Ada",
      targetId: boId,
      targetName: "Bo",
      attackerPeekWindow: 0,
      aimWindow: 1,
      targetActualWindow: 1,
      hit: true,
      overcharged: true,
      pointsAwarded: 4,
      streakBonus: 0,
      mutualCrossfire: false,
    });
    expect(shotByAttacker.get(boId)).toMatchObject({
      attackerName: "Bo",
      targetId: adaId,
      targetName: "Ada",
      attackerPeekWindow: 1,
      aimWindow: 1,
      targetActualWindow: 0,
      hit: false,
      overcharged: false,
      pointsAwarded: 0,
      streakBonus: 0,
    });
    expect(shotByAttacker.get(chidiId)).toMatchObject({
      attackerName: "Chidi",
      targetId: boId,
      targetName: "Bo",
      attackerPeekWindow: 2,
      aimWindow: 1,
      targetActualWindow: 1,
      hit: true,
      overcharged: false,
      pointsAwarded: 2,
      streakBonus: 0,
    });

    const escapeById = new Map(
      resolution1.escapes.map((escape) => [escape.participantId, escape] as const),
    );
    const adaEscape1 = escapeById.get(adaId)!;
    expect(adaEscape1.peekWindow).toBe(0);
    expect(adaEscape1.incomingShots).toBe(1);
    expect(adaEscape1.cleanEscape).toBe(adaEscape1.hotWindow);
    expect(adaEscape1.bonusPoints).toBe(adaEscape1.hotWindow ? 2 : 0);
    const boEscape1 = escapeById.get(boId)!;
    expect(boEscape1.peekWindow).toBe(1);
    expect(boEscape1.incomingShots).toBe(2);
    expect(boEscape1.cleanEscape).toBe(false);
    expect(boEscape1.bonusPoints).toBe(0);
    const chidiEscape1 = escapeById.get(chidiId)!;
    expect(chidiEscape1.peekWindow).toBe(2);
    expect(chidiEscape1.incomingShots).toBe(0);
    expect(chidiEscape1.cleanEscape).toBe(false);

    expect(resolution1.scoreDeltas[adaId]).toBe(4 + adaEscape1.bonusPoints);
    expect(resolution1.scoreDeltas[boId]).toBe(0);
    expect(resolution1.scoreDeltas[chidiId]).toBe(2 + chidiEscape1.bonusPoints);
    expect(resolution1.teamScoreDeltas).toEqual({});

    // Public records after exchange 1: windows, hits and Overcharge usage only.
    expect(adaRev1.players.find((p) => p.id === adaId)).toMatchObject({
      score: resolution1.scoreDeltas[adaId],
      hits: 1,
      misses: 0,
      dodges: 1,
      overchargeUsed: true,
      overchargeHits: 1,
      lastPeekWindow: 0,
      overheatedWindow: 0,
      recentPeeks: [0],
    });
    expect(adaRev1.myOverchargeAvailable).toBe(false);
    expect(boRev1.players.find((p) => p.id === boId)).toMatchObject({
      score: 0,
      hits: 0,
      misses: 1,
      dodges: 0,
      overchargeUsed: false,
      lastPeekWindow: 1,
      overheatedWindow: 1,
      recentPeeks: [1],
    });
    expect(chidiRev1.players.find((p) => p.id === chidiId)).toMatchObject({
      score: resolution1.scoreDeltas[chidiId],
      hits: 1,
      misses: 0,
      dodges: 0,
      lastPeekWindow: 2,
      overheatedWindow: 2,
      recentPeeks: [2],
    });

    // Exchanges 2-4: everyone picks a fresh (non-overheated) window and lands a clean hit.
    let revealViews: LastPeekView[] = reveal1;
    for (let exchange = 2; exchange <= 4; exchange += 1) {
      const aimingViews = asFour(
        await actAndAwaitViews(
          adaWs,
          { type: "gm_next_exchange", expectedExchange: exchange - 1 },
          (view) => view.phase === "aiming" && view.exchangeNumber === exchange,
        ),
      );
      const [adaAimN, boAimN, chidiAimN, stageAimN] = aimingViews;
      expect(adaAimN.previousHighlight?.kind).toBe(
        exchange === 2 ? "overcharge_hit" : "crossfire",
      );
      expect(stageAimN.sightlineTargetIds).toEqual([]);
      expect(stageAimN.myChoice).toBeNull();
      expect(stageAimN.canSubmit).toBe(false);
      for (const view of aimingViews) {
        expect(view.phase).toBe("aiming");
        expect(view.exchangeNumber).toBe(exchange);
        expect(view.lastResolution).toBeNull();
        expect(view.lockedCount).toBe(0);
        expect(view.players.every((p) => p.hasLocked === false)).toBe(true);
        expect(view.players.every((p) => p.connected)).toBe(true);
      }

      const playerIds = [adaId, boId, chidiId] as const;
      const playerViews = [adaAimN, boAimN, chidiAimN] as const;
      const peekByPlayer = new Map<string, 0 | 1 | 2>();
      const targetByPlayer = new Map<string, string>();
      for (let i = 0; i < playerIds.length; i += 1) {
        const playerId = playerIds[i]!;
        const playerView = playerViews[i]!;
        expect(playerView.canSubmit).toBe(true);
        const overheated = playerView.myOverheatedWindow;
        // Step one window past the overheated one so the shot is always legal.
        const peekWindow = (((overheated ?? 0) + 1) % 3) as 0 | 1 | 2;
        peekByPlayer.set(playerId, peekWindow);
        expect(playerView.sightlineTargetIds).toHaveLength(2);
        const firstRival = playerView.sightlineTargetIds[0];
        expect(firstRival).toBeDefined();
        targetByPlayer.set(playerId, firstRival!);
      }

      for (let step = 0; step < playerIds.length; step += 1) {
        const playerId = playerIds[step]!;
        const sock = socketByPlayerId.get(playerId)!;
        const peekWindow = peekByPlayer.get(playerId)!;
        const targetId = targetByPlayer.get(playerId)!;
        const aimWindow = peekByPlayer.get(targetId)!;
        const finalLock = step === playerIds.length - 1;
        const msgs = await actAndAwaitViews(
          sock,
          { type: "submit_shot", peekWindow, targetId, aimWindow, overcharge: false },
          (view) =>
            finalLock
              ? view.phase === "reveal" && view.exchangeNumber === exchange
              : view.phase === "aiming" &&
                view.exchangeNumber === exchange &&
                view.lockedCount === step + 1,
        );
        if (finalLock) revealViews = msgs;
      }

      for (const view of revealViews) {
        expect(view.phase).toBe("reveal");
        expect(view.exchangeNumber).toBe(exchange);
        expect(view.myChoice).toBeNull();
      }
      const resolutionN = revealViews[0]!.lastResolution!;
      expect(resolutionN.exchangeNumber).toBe(exchange);
      expect(resolutionN.shots).toHaveLength(3);
      expect(resolutionN.highlight.kind).toBe("crossfire");
      for (const view of revealViews) {
        expect(view.lastResolution).toEqual(resolutionN);
      }
      for (const shot of resolutionN.shots) {
        expect(shot.hit).toBe(true);
        expect(shot.overcharged).toBe(false);
        expect(shot.pointsAwarded).toBe(2 + shot.streakBonus);
        // Ada and Bo trade fire; Chidi piles onto Ada.
        expect(shot.mutualCrossfire).toBe(shot.attackerId !== chidiId);
      }
      if (exchange === 2) {
        expect(resolutionN.shots.every((shot) => shot.streakBonus === 0)).toBe(true);
      }
      if (exchange === 4) {
        expect(resolutionN.shots.every((shot) => shot.streakBonus === 1)).toBe(true);
        expect(resolutionN.shots.every((shot) => shot.pointsAwarded === 3)).toBe(true);
      }
    }

    // Final gm_next_exchange resolves exchange 4 into the podium and commits the result.
    clearInboxes();
    adaWs.send({
      type: "game:action",
      action: { type: "gm_next_exchange", expectedExchange: 4 },
    });
    const podiumSnaps = await awaitSnapshots((m) => m.room.gameHistoryCount === 1);
    const podiumSnap = podiumSnaps[0]!;
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    expect(podiumSnap.activeGame?.gameId).toBe("lastpeek");
    const [adaPodium, boPodium, chidiPodium, stagePodium] = asFour(
      podiumSnaps.map((snap) => snap.activeGame?.view as LastPeekView),
    );

    for (const view of [adaPodium, boPodium, chidiPodium, stagePodium]) {
      expect(view.phase).toBe("podium");
      expect(view.exchangeNumber).toBe(4);
      expect(view.totalExchanges).toBe(4);
      expect(view.myChoice).toBeNull();
      expect(view.canSubmit).toBe(false);
      expect(view.lockedCount).toBe(0);
      expect(view.sightlineTargetIds).toEqual([]);
      expect(view.lastResolution?.exchangeNumber).toBe(4);
      expect(view.lastResolution?.shots.every((shot) => shot.hit)).toBe(true);
      expect(view.standings.map((row) => row.rank)).toEqual([1, 2, 3]);
      expect(view.awards.map((award) => award.id).sort()).toEqual([
        "clutch-shot",
        "daredevil",
        "deadeye",
        "ghost",
      ]);
      for (const award of view.awards) {
        expect([adaId, boId, chidiId]).toContain(award.participantId);
        expect(award.nickname.length).toBeGreaterThan(0);
      }
    }
    expect(stagePodium.awards).toEqual(adaPodium.awards);
    expect(stagePodium.standings).toEqual(adaPodium.standings);
    expect(adaPodium.awards.find((award) => award.id === "daredevil")).toBeDefined();
    expect(adaPodium.awards.find((award) => award.id === "ghost")).toMatchObject({
      participantId: adaId,
      nickname: "Ada",
      stat: "1 dodge",
    });

    // This Game standings: every player scored, ranked by score, and Ada's Overcharge is spent.
    const rankedStandings = adaPodium.standings;
    const championId = rankedStandings[0]!.id;
    expect(rankedStandings.every((row) => row.score > 0)).toBe(true);
    expect(rankedStandings.find((row) => row.id === adaId)).toMatchObject({
      nickname: "Ada",
      hits: 4,
      overchargeUsed: true,
      overchargeHits: 1,
    });
    for (let i = 1; i < rankedStandings.length; i += 1) {
      expect(rankedStandings[i - 1]!.score).toBeGreaterThanOrEqual(rankedStandings[i]!.score);
    }

    // Tonight's Session leaderboard uses placement points from the final ranks.
    const expectedPlacement = computePlacementPoints(
      rankedStandings.map((row) => ({ id: row.id, rank: row.rank })),
    );
    expect(podiumSnap.sessionLeaderboard).toHaveLength(3);
    const sessionById = new Map(
      podiumSnap.sessionLeaderboard.map((entry) => [entry.participantId, entry] as const),
    );
    for (const row of rankedStandings) {
      expect(sessionById.get(row.id)).toMatchObject({
        nickname: row.nickname,
        sessionPoints: expectedPlacement[row.id],
        gamesPlayed: 1,
        wins: row.rank === 1 ? 1 : 0,
        winStreak: row.rank === 1 ? 1 : 0,
        lastGameDelta: expectedPlacement[row.id],
      });
    }

    // All-Time Club Leaderboard records the Last Peek result for both club profiles.
    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((entry) => entry.handle === "ada_lastpeek");
    const boEntry = clubLb.leaderboard.find((entry) => entry.handle === "bo_lastpeek");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.wins).toBe(championId === adaId ? 1 : 0);
    expect(boEntry?.wins).toBe(championId === boId ? 1 : 0);
    const adaFinal = rankedStandings.find((row) => row.id === adaId)!;
    const boFinal = rankedStandings.find((row) => row.id === boId)!;
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["lastpeek"]);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["lastpeek"]);
    expect(adaEntry?.gameBreakdown[0]?.bestScore).toBe(adaFinal.score);
    expect(boEntry?.gameBreakdown[0]?.bestScore).toBe(boFinal.score);
    expect(chidiPodium.isCompeting).toBe(true);
  });

  it("plays a complete Doodle Drift 4-player match over WebSockets with zero secret leaks", async () => {
    instance = await createApp({
      dbPath: ":memory:",
      secret: "test-secret-doodledrift-match",
      registry: createDefaultServerRegistry(),
      builtinPacks: DEFAULT_BUILTIN_PACKS,
    });

    const address = await instance.app.listen({ port: 0, host: "127.0.0.1" });
    const wsBase = address.replace(/^http/, "ws");

    const adaClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "ada_doodledrift",
        displayName: "Ada",
        pin: "1111",
        avatarColor: "terracotta",
        avatarIcon: "op_shade",
      }),
    });

    const boClub = await fetchJson<ClubAuthResponse>(`${address}/api/club/profiles`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        handle: "bo_doodledrift",
        displayName: "Bo",
        pin: "2222",
        avatarColor: "sage",
        avatarIcon: "op_spark",
      }),
    });

    const created = await fetchJson<CreateRoomResponse>(`${address}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        roomName: "Doodle Drift Studio",
        nickname: "Ada",
        clubProfileToken: adaClub.token,
      }),
    });
    const code = created.roomCode;

    const boJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Bo", clubProfileToken: boClub.token }),
    });
    const chidiJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Chidi" }),
    });
    const dayoJoined = await fetchJson<JoinRoomResponse>(`${address}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nickname: "Dayo" }),
    });

    const adaWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${created.deviceToken}`);
    const boWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${boJoined.deviceToken}`);
    const chidiWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${chidiJoined.deviceToken}`);
    const dayoWs = await connectWs(`${wsBase}/ws/rooms/${code}?token=${dayoJoined.deviceToken}`);
    const stageWs = await connectWs(`${wsBase}/ws/rooms/${code}?mode=stage`);
    openSockets.push(adaWs, boWs, chidiWs, dayoWs, stageWs);
    const allSockets = [adaWs, boWs, chidiWs, dayoWs, stageWs];

    await Promise.all(
      allSockets.map((sock) =>
        sock.waitFor(
          (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
            m.type === "room:snapshot",
        ),
      ),
    );

    const adaId = created.participantId;
    const boId = boJoined.participantId;
    const chidiId = chidiJoined.participantId;
    const dayoId = dayoJoined.participantId;
    const playerIds = [adaId, boId, chidiId, dayoId] as const;
    const nicknameById = new Map<string, string>([
      [adaId, "Ada"],
      [boId, "Bo"],
      [chidiId, "Chidi"],
      [dayoId, "Dayo"],
    ]);

    const clearInboxes = () => {
      for (const sock of allSockets) sock.messages.length = 0;
    };

    const awaitSnapshots = (
      predicate: (snap: Extract<ServerMessage, { type: "room:snapshot" }>) => boolean,
    ) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
              m.type === "room:snapshot" && predicate(m),
          ),
        ),
      );

    const awaitViews = (predicate: (view: DoodleDriftView) => boolean) =>
      Promise.all(
        allSockets.map((sock) =>
          sock.waitFor(
            (m): m is Extract<ServerMessage, { type: "game:update" }> =>
              m.type === "game:update" && predicate(m.view as DoodleDriftView),
          ),
        ),
      ).then((msgs) => msgs.map((msg) => msg.view as DoodleDriftView));

    const actAndAwaitViews = async (
      sender: TestSocket,
      action: Record<string, unknown>,
      predicate: (view: DoodleDriftView) => boolean,
    ): Promise<DoodleDriftView[]> => {
      clearInboxes();
      sender.send({ type: "game:action", action });
      return awaitViews(predicate);
    };

    type FiveViews = [
      DoodleDriftView,
      DoodleDriftView,
      DoodleDriftView,
      DoodleDriftView,
      DoodleDriftView,
    ];
    const asFive = (views: DoodleDriftView[]): FiveViews => views as FiveViews;

    const makeDrawing = (seed: number) => ({
      strokes: [
        {
          c: seed % 8,
          w: seed % 3,
          p: [80 + seed * 40, 120, 240 + seed * 30, 260, 420, 300 + seed * 20],
        },
        {
          c: (seed + 3) % 8,
          w: (seed + 1) % 3,
          p: [520, 520, 640, 640],
        },
      ],
    });

    clearInboxes();
    adaWs.send({
      type: "room:start_game",
      gameId: "doodledrift",
      config: {
        mode: "solo",
        drawSeconds: 12,
        interpretSeconds: 8,
        identifySeconds: 6,
        premiereBeatSeconds: 4,
        autoAdvancePremiere: false,
        packIds: ["doodledrift-naija-prompts"],
        useRoomTeams: false,
      },
    });
    const startSnaps = await awaitSnapshots((m) => m.activeGame?.gameId === "doodledrift");
    const [adaBrief, boBrief, chidiBrief, dayoBrief, stageBrief] = asFive(
      startSnaps.map((snap) => snap.activeGame?.view as DoodleDriftView),
    );

    // Briefing: four players, four relay steps, no tasks or secrets yet.
    for (const view of [adaBrief, boBrief, chidiBrief, dayoBrief, stageBrief]) {
      expect(view.phase).toBe("briefing");
      expect(view.paused).toBe(false);
      expect(view.mode).toBe("solo");
      expect(view.relaySteps).toEqual(["draw", "interpret", "redraw", "identify"]);
      expect(view.currentStepIndex).toBe(-1);
      expect(view.totalSteps).toBe(4);
      expect(view.players).toHaveLength(4);
      expect(view.players.map((p) => p.nickname).sort()).toEqual(["Ada", "Bo", "Chidi", "Dayo"]);
      expect(view.players.every((p) => p.score === 0 && p.survivedCount === 0 && p.correctGuesses === 0)).toBe(true);
      expect(view.players.every((p) => p.submittedCurrentStep === false)).toBe(true);
      expect(view.teams).toEqual([]);
      expect(view.submittedCount).toBe(0);
      expect(view.expectedCount).toBe(0);
      expect(view.activeTimerId).toBeNull();
      expect(view.myTask).toBeNull();
      expect(view.premiere).toBeNull();
      expect(view.myFavoriteChainId).toBeNull();
      expect(view.modPreviews).toBeNull();
      expect(view.podiumRecaps).toEqual([]);
      expect(view.featuredChain).toBeNull();
      expect(view.awards).toEqual([]);
      expect(view.winnerIds).toEqual([]);
      expect(view.winningTeamIndex).toBeNull();
      expect(view.rematchNumber).toBe(0);
      expect(view.config.autoAdvancePremiere).toBe(false);
    }
    expect(adaBrief.myPlayerId).toBe(adaId);
    expect(boBrief.myPlayerId).toBe(boId);
    expect(chidiBrief.myPlayerId).toBe(chidiId);
    expect(dayoBrief.myPlayerId).toBe(dayoId);
    expect(stageBrief.myPlayerId).toBeNull();
    expect(stageBrief.isSpectator).toBe(true);
    expect(adaBrief.isSpectator).toBe(false);

    // gm_start -> draw (step 1 of 4).
    const drawViews = asFive(
      await actAndAwaitViews(
        adaWs,
        { type: "gm_start" },
        (view) => view.phase === "draw" && view.currentStepIndex === 0,
      ),
    );
    const [adaDraw, boDraw, chidiDraw, dayoDraw, stageDraw] = drawViews;
    for (const view of drawViews) {
      expect(view.phase).toBe("draw");
      expect(view.currentStepIndex).toBe(0);
      expect(view.totalSteps).toBe(4);
      expect(view.activeTimerId).toBe("doodledrift_step");
      expect(view.submittedCount).toBe(0);
      expect(view.expectedCount).toBe(4);
      expect(view.premiere).toBeNull();
      expect(view.modPreviews).toBeNull();
      expect(view.players.every((p) => p.submittedCurrentStep === false)).toBe(true);
    }
    expect(stageDraw.myTask).toBeNull();
    expect(stageDraw.myPlayerId).toBeNull();

    const playerEntries = [
      { id: adaId, socket: adaWs, view: adaDraw },
      { id: boId, socket: boWs, view: boDraw },
      { id: chidiId, socket: chidiWs, view: chidiDraw },
      { id: dayoId, socket: dayoWs, view: dayoDraw },
    ];
    const drawTaskByPlayer = new Map<string, { chainId: string; prompt: string }>();
    for (const entry of playerEntries) {
      expect(entry.view.myTask?.kind).toBe("draw");
      const task = entry.view.myTask;
      if (!task || task.kind !== "draw") throw new Error(`Expected draw task for ${entry.id}`);
      expect(task.prompt.length).toBeGreaterThan(0);
      expect(task.stepNumber).toBe(1);
      expect(task.totalSteps).toBe(4);
      expect(task.submitted).toBe(false);
      expect(task.submittedDrawing).toBeNull();
      drawTaskByPlayer.set(entry.id, { chainId: task.chainId, prompt: task.prompt });
    }
    const prompts = [...drawTaskByPlayer.values()].map((info) => info.prompt);
    expect(prompts).toHaveLength(4);
    expect(new Set(prompts).size).toBe(4);
    expect([...drawTaskByPlayer.values()].map((info) => info.chainId).sort()).toEqual([
      "chain-1",
      "chain-2",
      "chain-3",
      "chain-4",
    ]);
    const promptByChain = new Map<string, string>();
    for (const info of drawTaskByPlayer.values()) promptByChain.set(info.chainId, info.prompt);

    // SECURITY CHECK (draw): Stage sees zero prompts/drawings; each doodler sees only their own prompt.
    const stageDrawJson = JSON.stringify(stageDraw);
    for (const prompt of prompts) {
      expect(stageDrawJson).not.toContain(prompt);
    }
    expect(stageDrawJson).not.toContain('"strokes"');
    for (const entry of playerEntries) {
      const serialized = JSON.stringify(entry.view);
      expect(serialized).toContain(drawTaskByPlayer.get(entry.id)!.prompt);
      for (const rival of playerEntries) {
        if (rival.id === entry.id) continue;
        expect(serialized).not.toContain(drawTaskByPlayer.get(rival.id)!.prompt);
      }
    }

    const drawnByChain = new Map<string, { playerId: string; drawing: ReturnType<typeof makeDrawing> }>();
    let afterDrawViews: DoodleDriftView[] = drawViews;
    for (let i = 0; i < playerEntries.length; i += 1) {
      const entry = playerEntries[i]!;
      const taskInfo = drawTaskByPlayer.get(entry.id)!;
      const drawing = makeDrawing(i + 1);
      drawnByChain.set(taskInfo.chainId, { playerId: entry.id, drawing });
      const finalSubmission = i === playerEntries.length - 1;
      const msgs = asFive(
        await actAndAwaitViews(
          entry.socket,
          { type: "submit_drawing", drawing },
          (view) =>
            finalSubmission
              ? view.phase === "interpret" && view.currentStepIndex === 1
              : view.phase === "draw" && view.submittedCount === i + 1,
        ),
      );
      afterDrawViews = msgs;
      if (!finalSubmission) {
        for (const view of msgs) {
          expect(view.phase).toBe("draw");
          expect(view.currentStepIndex).toBe(0);
          expect(view.submittedCount).toBe(i + 1);
          expect(view.expectedCount).toBe(4);
          expect(view.players.find((p) => p.id === entry.id)?.submittedCurrentStep).toBe(true);
        }
      }
    }
    const interpretViews = asFive(afterDrawViews);
    const stageInterp = interpretViews[4]!;
    expect(interpretViews[0]!.phase).toBe("interpret");
    for (const view of interpretViews) {
      expect(view.phase).toBe("interpret");
      expect(view.currentStepIndex).toBe(1);
      expect(view.activeTimerId).toBe("doodledrift_step");
      expect(view.submittedCount).toBe(0);
      expect(view.expectedCount).toBe(4);
    }
    expect(stageInterp.myTask).toBeNull();
    expect(JSON.stringify(stageInterp)).not.toContain('"strokes"');
    for (let i = 0; i < playerEntries.length; i += 1) {
      const entry = playerEntries[i]!;
      const view = interpretViews[i]!;
      expect(view.myTask?.kind).toBe("interpret");
      const task = view.myTask;
      if (!task || task.kind !== "interpret") throw new Error(`Expected interpret task for ${entry.id}`);
      expect(task.stepNumber).toBe(2);
      expect(task.totalSteps).toBe(4);
      expect(task.submitted).toBe(false);
      expect(task.timedOutBlank).toBe(false);
      expect(task.hiddenByMod).toBe(false);
      expect(task.drawing.strokes.length).toBeGreaterThan(0);
    }

    // Submit captions -> auto-advance to redraw.
    const captionsByChain = new Map<string, { playerId: string; caption: string }>();
    let afterCaptionViews: DoodleDriftView[] = interpretViews;
    for (let i = 0; i < playerEntries.length; i += 1) {
      const entry = playerEntries[i]!;
      const view = interpretViews[i]!;
      const task = view.myTask;
      if (!task || task.kind !== "interpret") throw new Error(`Expected interpret task for ${entry.id}`);
      const caption = `Sentinel caption ${i + 1} for ${task.chainId}`;
      captionsByChain.set(task.chainId, { playerId: entry.id, caption });
      const finalSubmission = i === playerEntries.length - 1;
      const msgs = asFive(
        await actAndAwaitViews(
          entry.socket,
          { type: "submit_caption", caption },
          (next) =>
            finalSubmission
              ? next.phase === "redraw" && next.currentStepIndex === 2
              : next.phase === "interpret" && next.submittedCount === i + 1,
        ),
      );
      afterCaptionViews = msgs;
      if (!finalSubmission) {
        for (const next of msgs) {
          expect(next.phase).toBe("interpret");
          expect(next.submittedCount).toBe(i + 1);
        }
      }
    }
    const redrawViews = asFive(afterCaptionViews);
    for (const view of redrawViews) {
      expect(view.phase).toBe("redraw");
      expect(view.currentStepIndex).toBe(2);
      expect(view.activeTimerId).toBe("doodledrift_step");
      expect(view.submittedCount).toBe(0);
      expect(view.expectedCount).toBe(4);
    }
    expect(redrawViews[4]!.myTask).toBeNull();
    const stageRedrawJson = JSON.stringify(redrawViews[4]);
    expect(stageRedrawJson).not.toContain('"strokes"');
    for (const info of captionsByChain.values()) {
      expect(stageRedrawJson).not.toContain(info.caption);
    }
    for (let i = 0; i < playerEntries.length; i += 1) {
      const entry = playerEntries[i]!;
      const view = redrawViews[i]!;
      expect(view.myTask?.kind).toBe("redraw");
      const task = view.myTask;
      if (!task || task.kind !== "redraw") throw new Error(`Expected redraw task for ${entry.id}`);
      expect(task.stepNumber).toBe(3);
      expect(task.totalSteps).toBe(4);
      expect(task.submitted).toBe(false);
      expect(task.timedOutBlank).toBe(false);
      expect(task.hiddenByMod).toBe(false);
      expect(task.caption).toBe(captionsByChain.get(task.chainId)?.caption);
    }

    // Submit redraws -> auto-advance to identify.
    const redrawnByChain = new Map<string, { playerId: string; drawing: ReturnType<typeof makeDrawing> }>();
    let afterRedrawViews: DoodleDriftView[] = redrawViews;
    for (let i = 0; i < playerEntries.length; i += 1) {
      const entry = playerEntries[i]!;
      const view = redrawViews[i]!;
      const task = view.myTask;
      if (!task || task.kind !== "redraw") throw new Error(`Expected redraw task for ${entry.id}`);
      const drawing = makeDrawing(i + 10);
      redrawnByChain.set(task.chainId, { playerId: entry.id, drawing });
      const finalSubmission = i === playerEntries.length - 1;
      const msgs = asFive(
        await actAndAwaitViews(
          entry.socket,
          { type: "submit_drawing", drawing },
          (next) =>
            finalSubmission
              ? next.phase === "identify" && next.currentStepIndex === 3
              : next.phase === "redraw" && next.submittedCount === i + 1,
        ),
      );
      afterRedrawViews = msgs;
      if (!finalSubmission) {
        for (const next of msgs) {
          expect(next.phase).toBe("redraw");
          expect(next.submittedCount).toBe(i + 1);
        }
      }
    }
    const identifyViews = asFive(afterRedrawViews);
    for (const view of identifyViews) {
      expect(view.phase).toBe("identify");
      expect(view.currentStepIndex).toBe(3);
      expect(view.activeTimerId).toBe("doodledrift_step");
      expect(view.submittedCount).toBe(0);
      expect(view.expectedCount).toBe(4);
    }
    expect(identifyViews[4]!.myTask).toBeNull();
    const stageIdentifyJson = JSON.stringify(identifyViews[4]);
    for (const prompt of prompts) {
      expect(stageIdentifyJson).not.toContain(prompt);
    }
    expect(stageIdentifyJson).not.toContain('"strokes"');
    expect(stageIdentifyJson).not.toContain('"options"');

    const identifyByChain = new Map<string, { playerId: string; choiceIndex: number }>();
    const guessByPlayer = new Map<string, number>();
    for (let i = 0; i < playerEntries.length; i += 1) {
      const entry = playerEntries[i]!;
      const view = identifyViews[i]!;
      expect(view.myTask?.kind).toBe("identify");
      const task = view.myTask;
      if (!task || task.kind !== "identify") throw new Error(`Expected identify task for ${entry.id}`);
      expect(task.stepNumber).toBe(4);
      expect(task.totalSteps).toBe(4);
      expect(task.submitted).toBe(false);
      expect(task.selectedChoiceIndex).toBeNull();
      expect(task.timedOutBlank).toBe(false);
      expect(task.hiddenByMod).toBe(false);
      expect(task.options).toHaveLength(3);
      expect(task.drawing.strokes.length).toBeGreaterThan(0);
      const expectedPrompt = promptByChain.get(task.chainId);
      const correctIndex = task.options.indexOf(expectedPrompt ?? "");
      expect(correctIndex).toBeGreaterThanOrEqual(0);
      guessByPlayer.set(entry.id, correctIndex);
      identifyByChain.set(task.chainId, { playerId: entry.id, choiceIndex: correctIndex });
    }

    let afterGuessViews: DoodleDriftView[] = identifyViews;
    for (let i = 0; i < playerEntries.length; i += 1) {
      const entry = playerEntries[i]!;
      const choiceIndex = guessByPlayer.get(entry.id)!;
      const finalSubmission = i === playerEntries.length - 1;
      const msgs = asFive(
        await actAndAwaitViews(
          entry.socket,
          { type: "submit_guess", choiceIndex },
          (next) =>
            finalSubmission
              ? next.phase === "premiere"
              : next.phase === "identify" && next.submittedCount === i + 1,
        ),
      );
      afterGuessViews = msgs;
      if (!finalSubmission) {
        for (const next of msgs) {
          expect(next.phase).toBe("identify");
          expect(next.submittedCount).toBe(i + 1);
        }
      }
    }
    const premiereStart = asFive(afterGuessViews);
    for (const view of premiereStart) {
      expect(view.phase).toBe("premiere");
      expect(view.currentStepIndex).toBe(-1);
      expect(view.activeTimerId).toBeNull();
      expect(view.myTask).toBeNull();
      expect(view.premiere).not.toBeNull();
      expect(view.premiere?.chainId).toBe("chain-1");
      expect(view.premiere?.chainNumber).toBe(1);
      expect(view.premiere?.totalChains).toBe(4);
      expect(view.premiere?.revealedBeat).toBe(0);
      expect(view.premiere?.totalBeats).toBe(5);
      expect(view.premiere?.entries).toEqual([]);
      expect(view.premiere?.originalPrompt).toBe(promptByChain.get("chain-1"));
      expect(view.premiere?.ownerId).toBe(drawnByChain.get("chain-1")!.playerId);
      expect(view.premiere?.survived).toBe(false);
      expect(view.premiere?.identifierId).toBeNull();
      expect(view.premiere?.finalGuessText).toBeNull();
      expect(view.premiere?.favoriteVoteCount).toBe(0);
      expect(view.myFavoriteChainId).toBeNull();
      expect(view.modPreviews).toBeNull();
      expect(view.players.every((p) => p.score === 5 && p.survivedCount === 4 && p.correctGuesses === 1)).toBe(true);
    }
    expect(premiereStart[4]!.isSpectator).toBe(true);

    // Beat-by-beat premiere: original prompt -> draw -> interpret -> redraw -> identify.
    const beat1 = asFive(
      await actAndAwaitViews(
        adaWs,
        { type: "gm_next_beat" },
        (view) => view.phase === "premiere" && view.premiere?.revealedBeat === 1,
      ),
    );
    for (const view of beat1) {
      expect(view.premiere?.revealedBeat).toBe(1);
      expect(view.premiere?.entries).toHaveLength(1);
      const first = view.premiere?.entries[0];
      expect(first?.entryIndex).toBe(0);
      expect(first?.kind).toBe("draw");
      expect(first?.authorId).toBe(drawnByChain.get("chain-1")!.playerId);
      expect(first?.hiddenByMod).toBe(false);
      expect(first?.timedOut).toBe(false);
      expect(first?.drawing).toEqual(drawnByChain.get("chain-1")!.drawing);
    }

    const beat2 = asFive(
      await actAndAwaitViews(
        adaWs,
        { type: "gm_next_beat" },
        (view) => view.phase === "premiere" && view.premiere?.revealedBeat === 2,
      ),
    );
    for (const view of beat2) {
      expect(view.premiere?.revealedBeat).toBe(2);
      expect(view.premiere?.entries).toHaveLength(2);
      const captionEntry = view.premiere?.entries[1];
      expect(captionEntry?.kind).toBe("interpret");
      expect(captionEntry?.authorId).toBe(captionsByChain.get("chain-1")!.playerId);
      expect(captionEntry?.caption).toBe(captionsByChain.get("chain-1")!.caption);
    }

    const beat3 = asFive(
      await actAndAwaitViews(
        adaWs,
        { type: "gm_next_beat" },
        (view) => view.phase === "premiere" && view.premiere?.revealedBeat === 3,
      ),
    );
    for (const view of beat3) {
      expect(view.premiere?.revealedBeat).toBe(3);
      expect(view.premiere?.entries).toHaveLength(3);
      const redrawEntry = view.premiere?.entries[2];
      expect(redrawEntry?.kind).toBe("redraw");
      expect(redrawEntry?.authorId).toBe(redrawnByChain.get("chain-1")!.playerId);
      expect(redrawEntry?.drawing).toEqual(redrawnByChain.get("chain-1")!.drawing);
    }

    const beat4 = asFive(
      await actAndAwaitViews(
        adaWs,
        { type: "gm_next_beat" },
        (view) => view.phase === "premiere" && view.premiere?.revealedBeat === 4,
      ),
    );
    const identifyChain1 = identifyByChain.get("chain-1")!;
    for (const view of beat4) {
      expect(view.premiere?.revealedBeat).toBe(4);
      expect(view.premiere?.entries).toHaveLength(4);
      const guessEntry = view.premiere?.entries[3];
      expect(guessEntry?.kind).toBe("identify");
      expect(guessEntry?.authorId).toBe(identifyChain1.playerId);
      expect(guessEntry?.guessText).toBe(promptByChain.get("chain-1"));
      expect(guessEntry?.guessCorrect).toBe(true);
      expect(view.premiere?.survived).toBe(true);
      expect(view.premiere?.identifierId).toBe(identifyChain1.playerId);
      expect(view.premiere?.identifierName).toBe(nicknameById.get(identifyChain1.playerId));
      expect(view.premiere?.finalGuessText).toBe(promptByChain.get("chain-1"));
      const points: Record<string, number> = view.premiere?.pointsAwarded ?? {};
      expect(Object.keys(points)).toHaveLength(4);
      expect(points[identifyChain1.playerId]).toBe(2);
      for (const id of playerIds) {
        if (id === identifyChain1.playerId) continue;
        expect(points[id]).toBe(1);
      }
    }

    // Everyone votes chain-1 as their favorite.
    let voteViews = beat4;
    for (let i = 0; i < playerEntries.length; i += 1) {
      const entry = playerEntries[i]!;
      const msgs = asFive(
        await actAndAwaitViews(
          entry.socket,
          { type: "vote_favorite", chainId: "chain-1" },
          (view) =>
            view.phase === "premiere" &&
            view.premiere?.chainId === "chain-1" &&
            view.premiere?.favoriteVoteCount === i + 1,
        ),
      );
      voteViews = msgs;
      for (const view of msgs) {
        expect(view.premiere?.favoriteVoteCount).toBe(i + 1);
      }
      expect(msgs[i]!.myFavoriteChainId).toBe("chain-1");
      expect(msgs[4]!.myFavoriteChainId).toBeNull();
    }
    expect(voteViews[4]!.premiere?.favoriteVoteCount).toBe(4);

    // Host hides entry 0 (the draw on chain-1): non-moderating views redact the drawing.
    const hiddenAuthorId = drawnByChain.get("chain-1")!.playerId;
    const hideViews = asFive(
      await actAndAwaitViews(
        adaWs,
        { type: "gm_hide_entry", chainId: "chain-1", entryIndex: 0 },
        (view) => view.phase === "premiere" && view.premiere?.entries?.[0]?.hiddenByMod === true,
      ),
    );
    for (const view of hideViews) {
      expect(view.premiere?.entries[0]?.hiddenByMod).toBe(true);
      expect(view.premiere?.entries[0]?.drawing?.strokes).toEqual([]);
      expect(view.modPreviews).toBeNull();
    }

    // Moderating GM sees the hidden entry content in modPreviews; flipping back strips it again.
    clearInboxes();
    adaWs.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    const modSnap = await adaWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" &&
        m.self.kind === "participant" &&
        m.self.gmMode === "moderating",
    );
    const modHostView = modSnap.activeGame?.view as DoodleDriftView;
    expect(modHostView.myTask).toBeNull();
    expect(modHostView.isSpectator).toBe(true);
    expect(modHostView.modPreviews).not.toBeNull();
    const hiddenPreview = modHostView.modPreviews?.find(
      (preview) => preview.chainId === "chain-1" && preview.entryIndex === 0,
    );
    expect(hiddenPreview?.hiddenByMod).toBe(true);
    expect(hiddenPreview?.drawing?.strokes.length).toBe(
      drawnByChain.get("chain-1")!.drawing.strokes.length,
    );
    expect(modHostView.premiere?.entries[0]?.drawing).toEqual(drawnByChain.get("chain-1")!.drawing);

    clearInboxes();
    adaWs.send({ type: "room:set_gm_mode", gmMode: "playing" });
    const playSnap = await adaWs.waitFor(
      (m): m is Extract<ServerMessage, { type: "room:snapshot" }> =>
        m.type === "room:snapshot" &&
        m.self.kind === "participant" &&
        m.self.gmMode === "playing",
    );
    const backHostView = playSnap.activeGame?.view as DoodleDriftView;
    expect(backHostView.modPreviews).toBeNull();
    expect(backHostView.isSpectator).toBe(false);
    expect(backHostView.premiere?.entries[0]?.drawing?.strokes).toEqual([]);

    // Skip to podium: commits the result to session & club leaderboards.
    clearInboxes();
    adaWs.send({ type: "game:action", action: { type: "gm_skip_to_podium" } });
    const podiumSnaps = await awaitSnapshots((m) => m.room.gameHistoryCount === 1);
    const podiumSnap = podiumSnaps[0]!;
    expect(podiumSnap.activeGame?.isFinished).toBe(true);
    expect(podiumSnap.activeGame?.gameId).toBe("doodledrift");
    const [adaPodium, boPodium, chidiPodium, dayoPodium, stagePodium] = asFive(
      podiumSnaps.map((snap) => snap.activeGame?.view as DoodleDriftView),
    );
    const expectedScores: Record<string, number> = Object.fromEntries(
      playerIds.map((id) => [id, id === hiddenAuthorId ? 5 : 6] as const),
    );
    const expectedWinnerIds = playerIds.filter((id) => id !== hiddenAuthorId).sort();
    const expectedContributors = [
      captionsByChain.get("chain-1")!.playerId,
      redrawnByChain.get("chain-1")!.playerId,
      identifyChain1.playerId,
    ].map((id) => nicknameById.get(id));

    for (const view of [adaPodium, boPodium, chidiPodium, dayoPodium, stagePodium]) {
      expect(view.phase).toBe("podium");
      expect(view.paused).toBe(false);
      expect(view.currentStepIndex).toBe(-1);
      expect(view.activeTimerId).toBeNull();
      expect(view.myTask).toBeNull();
      expect(view.premiere).toBeNull();
      expect(view.modPreviews).toBeNull();
      expect(view.podiumRecaps).toHaveLength(4);
      expect(view.podiumRecaps.map((recap) => recap.chainNumber)).toEqual([1, 2, 3, 4]);
      expect(view.podiumRecaps.every((recap) => recap.survived)).toBe(true);
      expect(view.podiumRecaps[0]?.originalPrompt).toBe(promptByChain.get("chain-1"));
      expect(view.podiumRecaps[0]?.favoriteVoteCount).toBe(4);
      expect(view.podiumRecaps[0]?.contributorNames).toEqual(expectedContributors);
      expect(view.featuredChain?.chainId).toBe("chain-1");
      expect(view.featuredChain?.favoriteVoteCount).toBe(4);
      expect(view.featuredChain?.entries[0]?.hiddenByMod).toBe(true);
      expect(view.featuredChain?.entries[0]?.drawing?.strokes).toEqual([]);
      expect(view.awards.map((award) => award.key).sort()).toEqual([
        "crowd_favorite",
        "mind_reader",
        "speed_sketcher",
      ]);
      expect(view.winnerIds.slice().sort()).toEqual(expectedWinnerIds);
      expect(view.winningTeamIndex).toBeNull();
      expect(view.rematchNumber).toBe(0);
      for (const player of view.players) {
        expect(player.score).toBe(expectedScores[player.id]);
        expect(player.survivedCount).toBe(4);
        expect(player.correctGuesses).toBe(1);
        expect(player.favoriteVotesReceived).toBe(player.id === hiddenAuthorId ? 4 : 0);
        expect(player.submittedCurrentStep).toBe(false);
      }
    }
    expect(adaPodium.isSpectator).toBe(false);
    expect(stagePodium.isSpectator).toBe(true);
    expect(stagePodium.myPlayerId).toBeNull();
    expect(stagePodium.podiumRecaps).toEqual(adaPodium.podiumRecaps);
    expect(stagePodium.featuredChain).toEqual(adaPodium.featuredChain);
    expect(stagePodium.awards).toEqual(adaPodium.awards);
    expect(stagePodium.winnerIds).toEqual(adaPodium.winnerIds);
    const crowdFavoriteAward = adaPodium.awards.find((award) => award.key === "crowd_favorite");
    expect(crowdFavoriteAward).toMatchObject({
      winnerId: hiddenAuthorId,
      winnerName: nicknameById.get(hiddenAuthorId),
      stat: "4 votes",
    });
    const mindReaderAward = adaPodium.awards.find((award) => award.key === "mind_reader");
    expect(expectedWinnerIds).toContain(mindReaderAward?.winnerId);
    const speedAward = adaPodium.awards.find((award) => award.key === "speed_sketcher");
    expect(playerIds).toContain(speedAward?.winnerId);
    expect(speedAward?.stat).toMatch(/s avg sketch$/);

    // Tonight's Session leaderboard uses placement points from the final ranks.
    const expectedPlacement = computePlacementPoints([
      ...expectedWinnerIds.map((id) => ({ id, rank: 1 })),
      { id: hiddenAuthorId, rank: 4 },
    ]);
    expect(podiumSnap.sessionLeaderboard).toHaveLength(4);
    const sessionById = new Map(
      podiumSnap.sessionLeaderboard.map((entry) => [entry.participantId, entry] as const),
    );
    for (const id of playerIds) {
      const isWinner = id !== hiddenAuthorId;
      expect(sessionById.get(id)).toMatchObject({
        nickname: nicknameById.get(id),
        sessionPoints: expectedPlacement[id],
        gamesPlayed: 1,
        wins: isWinner ? 1 : 0,
        winStreak: isWinner ? 1 : 0,
        lastGameDelta: expectedPlacement[id],
      });
    }

    // All-Time Club Leaderboard records the Doodle Drift result for both club profiles.
    const clubLb = await fetchJson<{ leaderboard: ClubLeaderboardEntry[] }>(
      `${address}/api/club/leaderboard`,
    );
    const adaEntry = clubLb.leaderboard.find((entry) => entry.handle === "ada_doodledrift");
    const boEntry = clubLb.leaderboard.find((entry) => entry.handle === "bo_doodledrift");
    expect(adaEntry).toBeDefined();
    expect(boEntry).toBeDefined();
    expect(adaEntry?.gamesPlayed).toBe(1);
    expect(boEntry?.gamesPlayed).toBe(1);
    expect(adaEntry?.wins).toBe(adaId === hiddenAuthorId ? 0 : 1);
    expect(boEntry?.wins).toBe(boId === hiddenAuthorId ? 0 : 1);
    expect(adaEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["doodledrift"]);
    expect(boEntry?.gameBreakdown.map((b) => b.gameId)).toEqual(["doodledrift"]);
    expect(adaEntry?.gameBreakdown[0]?.bestScore).toBe(expectedScores[adaId]);
    expect(boEntry?.gameBreakdown[0]?.bestScore).toBe(expectedScores[boId]);
  });
});
