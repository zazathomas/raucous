import { PACK_CAT_58, TOKEN_50 } from "../lib/stress.mjs";
import { sleep } from "../lib/config.mjs";
import { assertNoSecretLeak, assertPauseRejects, assertUiHygiene } from "../lib/auditors.mjs";
import { openPhone, openStage } from "../lib/browser.mjs";

/**
 * Shared suite tables reuse WS clients across adapters; re-open any dropped
 * socket cleanly before driving actions.
 */
async function ensureConnected(client) {
  if (!client) return;
  if (!client.closed && client.ws && client.ws.readyState === 1) return;
  const frameMark = client.frames.length;
  client.closed = false;
  await client.connect();
  await client.waitFor((c) => c.frames.length > frameMark, 5000);
}

/* -------------------------------------------------------------------------- */
/* Fixtures & small helpers                                                   */
/* -------------------------------------------------------------------------- */

// 20-char unbroken window labels (LastPeekArenaItem.windowLabels max = 20).
const WINDOW_LABEL_20_A = "UnbrokenWindowLabelA";
const WINDOW_LABEL_20_B = "UnbrokenWindowLabelB";
const WINDOW_LABEL_20_C = "UnbrokenWindowLabelC";

// ArenaScene SVG viewBox geometry (ArenaScene.tsx) for real pointer aim taps.
const ARENA_VIEW_W = 390;
const ARENA_VIEW_H = 292;
const ARENA_WINDOW_CENTER_X = [92, 195, 298];
const ARENA_WINDOW_CENTER_Y = 132;

/** Builds a guaranteed-valid submit_shot payload from a client's live view. */
function buildShot(client, { overcharge = false } = {}) {
  const view = client?.view || {};
  const overheated = view.myOverheatedWindow ?? null;
  const peekWindow = [0, 1, 2].find((w) => w !== overheated) ?? 0;
  const aimWindow = (peekWindow + 1) % 3;
  const targetId =
    (view.sightlineTargetIds || [])[0] ||
    (view.players || []).map((p) => p.id).find((id) => id !== view.myId) ||
    null;
  return { type: "submit_shot", peekWindow, targetId, aimWindow, overcharge };
}

function visibleButtons(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("button")]
      .filter((b) => {
        const r = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none";
      })
      .map((b) => `${(b.innerText || "").replace(/\s+/g, " ").trim()} ${b.getAttribute("aria-label") || ""}`.trim()),
  );
}

export default {
  id: "lastpeek",

  /**
   * Worst-case arena items for layout stress (50-char tokens, 20-char window labels)
   * and the 1-item custom pack isolation check (R1).
   */
  stressItems: [
    {
      id: "ql-lp-1",
      name: TOKEN_50,
      location: `Zone ${TOKEN_50}`,
      flavor: `Hold the line at ${TOKEN_50} while the crowd screams in the stands.`,
      windowLabels: [WINDOW_LABEL_20_A, WINDOW_LABEL_20_B, WINDOW_LABEL_20_C],
      paletteKey: "neon",
    },
    {
      id: "ql-lp-2",
      name: `Arena ${PACK_CAT_58}`.slice(0, 60),
      location: PACK_CAT_58,
      flavor: `Squad battle across ${TOKEN_50} with zero cover.`,
      windowLabels: [WINDOW_LABEL_20_B, WINDOW_LABEL_20_C, WINDOW_LABEL_20_A],
      paletteKey: "harbor",
    },
  ],

  /**
   * A1/A2/A3/A4/A5/A6: briefing -> aiming -> reveal -> podium across host phone
   * (Playing GM), guest phone, moderating GM phone (ModeratorView) and Big Screen
   * TV Stage (1280x800) in BOTH themes, using the worst-case arena stress pack +
   * 28-char Room Teams squad names.
   */
  async layout(ctx) {
    const { host, guests, packs, hostPhone, guestPhone, modPhone, tvPage, auditLiveScreens, returnToLobby, all } = ctx;
    await ensureConnected(guests[0]);

    const packIds = packs?.lastpeek?.id ? [packs.lastpeek.id] : [];

    host.send({
      type: "room:start_game",
      gameId: "lastpeek",
      config: {
        mode: "teams",
        exchangeCount: 4,
        aimSeconds: 25,
        revealSeconds: 10,
        hotWindowEnabled: true,
        overchargeEnabled: true,
        autoAdvance: false,
        packIds,
        useRoomTeams: true,
        teamCount: 2,
      },
    });
    await host.waitPhase("briefing", 6000);
    await sleep(350);

    await auditLiveScreens("Last Peek briefing", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        { page: hostPhone.page, label: "Start Shootout CTA", regex: /Start Shootout/i, foldSeverity: "P3" },
      ],
    });

    host.action({ type: "gm_start" });
    await host.waitPhase("aiming", 6000);
    await sleep(300);

    // Host (Playing GM) locks an Overcharge shot so the aiming audit also stresses the
    // "Shot locked" banner (24-char rival nickname), used-overcharge state and TV readiness.
    const hostTarget = (host.view?.sightlineTargetIds || [])[0];
    if (hostTarget) {
      host.action({
        type: "submit_shot",
        peekWindow: 0,
        targetId: hostTarget,
        aimWindow: 1,
        overcharge: true,
      });
      await host.waitView((v) => v.phase === "aiming" && v.myChoice !== null && v.lockedCount === 1, 4000).catch(() => {});
      await sleep(200);
    }

    await auditLiveScreens("Last Peek aiming (host locked + Overcharge)", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
    });

    host.action({ type: "gm_force_fire", expectedExchange: host.view?.exchangeNumber ?? 1 });
    await host.waitPhase("reveal", 6000);
    await sleep(350);
    await auditLiveScreens("Last Peek reveal", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        { page: hostPhone.page, label: "Next Exchange CTA", regex: /Next Exchange/i, foldSeverity: "P3" },
      ],
    });

    host.action({ type: "gm_end_match" });
    await host.waitPhase("podium", 6000);
    await sleep(400);
    await auditLiveScreens("Last Peek podium", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        { page: hostPhone.page, label: "Rematch/Play Again CTA", regex: /Rematch|Play Again/i, foldSeverity: "P3" },
      ],
    });

    await returnToLobby(host, all);
  },

  /**
   * B1: During aiming, after the Host (Playing GM) locks a shot with Overcharge armed,
   * regular guests and the TV Stage (WS projection + rendered DOM) must NEVER receive the
   * host's pending choice (peekWindow / aimWindow / targetId / overcharge / myChoice).
   * Moderating GM receives readiness-only moderatorIntel (names, never pick windows).
   */
  async secrets(ctx) {
    const { host, modGm, alice, bola, chidi, stage, tvPage, all, report, returnToLobby } = ctx;

    await ensureConnected(modGm);
    await ensureConnected(alice);
    await ensureConnected(bola);
    await ensureConnected(chidi);
    await ensureConnected(stage);

    const hostId = host.self?.participantId;
    const marks = Object.fromEntries([host, alice, bola, chidi, stage].map((c) => [c.label, c.markFrameIndex()]));
    const modMark = modGm.markFrameIndex();

    host.send({
      type: "room:start_game",
      gameId: "lastpeek",
      config: {
        mode: "solo",
        exchangeCount: 4,
        aimSeconds: 25,
        revealSeconds: 6,
        hotWindowEnabled: true,
        overchargeEnabled: true,
        autoAdvance: false,
        packIds: [],
        useRoomTeams: false,
      },
    });
    await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitPhase("briefing", 6000)));

    host.action({ type: "gm_start" });
    await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitPhase("aiming", 6000)));
    await sleep(150);

    // Host locks a distinctive shot: Peek window 2 (Right), Aim window 0 (Left), Overcharge armed.
    const hostTarget = (host.view?.sightlineTargetIds || [])[0];
    if (!hostTarget) {
      report.finding("P1", "B1", "Last Peek secrets: host had no sightline target during aiming", JSON.stringify(host.view?.sightlineTargetIds));
      await returnToLobby(host, all);
      return;
    }
    host.action({
      type: "submit_shot",
      peekWindow: 2,
      targetId: hostTarget,
      aimWindow: 0,
      overcharge: true,
    });
    const hostLocked = await host.waitView(
      (v) =>
        v.phase === "aiming" &&
        v.myChoice !== null &&
        v.myChoice.overcharge === true &&
        v.myChoice.peekWindow === 2 &&
        v.myChoice.aimWindow === 0 &&
        v.lockedCount === 1,
      4000,
    );
    await sleep(220);

    report.check(
      "P2",
      "B1",
      "Last Peek Host (Playing GM) locks a hidden Overcharge shot during aiming",
      hostLocked,
      JSON.stringify(host.view?.myChoice),
    );

    // Moderating GM MUST receive readiness-only moderatorIntel (never pick windows).
    const intel = modGm.view?.moderatorIntel || null;
    const intelJson = JSON.stringify(intel || {});
    report.check(
      "P1",
      "B1",
      "Last Peek Moderating GM receives readiness-only moderatorIntel (locked names, no cover/aim/Overcharge windows)",
      modGm.view?.isModerating === true &&
        intel !== null &&
        Array.isArray(intel.lockedNames) &&
        intel.lockedNames.length === 1 &&
        Array.isArray(intel.waitingNames) &&
        intel.waitingNames.length === 3 &&
        !/peekWindow|aimWindow|targetId|"overcharge"|lockedAt/i.test(intelJson),
      intelJson,
    );

    // Non-locking guests + Stage: raw WS frames (briefing + aiming) must never carry the host's
    // pending choice under any key, and no viewer state may expose per-player pick windows.
    for (const viewer of [alice, bola, chidi, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: marks[viewer.label],
          phases: ["briefing", "aiming"],
          forbiddenKeys: ["myChoice", "pendingChoices", "overcharge", "lockedAt", "peekWindow", "aimWindow", "targetId"],
          customCheck: (v) => {
            if (v.myChoice) return "myChoice leaked to non-locking viewer";
            if (v.moderatorIntel) return "moderatorIntel leaked to non-moderating viewer";
            for (const p of v.players || []) {
              if (p && (p.peekWindow !== undefined || p.aimWindow !== undefined || p.targetId !== undefined || p.overcharge !== undefined)) {
                return "per-player pending choice fields leaked";
              }
            }
            return null;
          },
        },
        report,
        `Last Peek [${viewer.label}]`,
      );
    }

    // Playing GM (host) legitimately holds its OWN myChoice, but must never see moderatorIntel
    // or any pendingChoices container / rival pick windows.
    assertNoSecretLeak(
      host,
      {
        fromIndex: marks[host.label],
        phases: ["briefing", "aiming"],
        forbiddenKeys: ["pendingChoices"],
        customCheck: (v) => {
          if (v.moderatorIntel) return "moderatorIntel leaked to Playing GM";
          if (v.myChoice && v.myId !== hostId) return "another player's myChoice leaked to host";
          for (const p of v.players || []) {
            if (p && (p.peekWindow !== undefined || p.aimWindow !== undefined || p.targetId !== undefined || p.overcharge !== undefined)) {
              return "per-player pending choice fields leaked";
            }
          }
          return null;
        },
      },
      report,
      "Last Peek [host Playing GM]",
    );

    // Moderating GM must also never receive the pending pick windows in raw frames.
    assertNoSecretLeak(
      modGm,
      {
        fromIndex: modMark,
        phases: ["briefing", "aiming"],
        forbiddenKeys: ["myChoice", "pendingChoices", "overcharge", "lockedAt", "peekWindow", "aimWindow", "targetId"],
      },
      report,
      "Last Peek [moderating GM]",
    );

    // Guest projected state: sees lockedCount = 1 + hasLocked = true, but myChoice stays null.
    const hostPublicInGuest = (bola.view?.players || []).find((p) => p.id === hostId);
    report.check(
      "P1",
      "B1",
      "Last Peek guest projected state sees lockedCount=1 and host hasLocked=true without any pending pick",
      bola.view?.lockedCount === 1 &&
        bola.view?.myChoice === null &&
        hostPublicInGuest?.hasLocked === true &&
        hostPublicInGuest?.peekWindow === undefined &&
        hostPublicInGuest?.aimWindow === undefined,
      JSON.stringify({ lockedCount: bola.view?.lockedCount, hasLocked: hostPublicInGuest?.hasLocked, myChoice: bola.view?.myChoice }),
    );

    // TV Stage rendered DOM must only show lock readiness, never a player's locked pick.
    if (tvPage?.page) {
      await sleep(250);
      const stageText = await tvPage.page.evaluate(() => document.body.innerText);
      const leakedDom = /Shot locked:|→ Aim|ready · locked in|PEEK BLOCKED/i.test(stageText);
      const showsReadiness = /locked/i.test(stageText);
      report.check(
        "P1",
        "B1",
        "Last Peek TV Stage DOM shows only lock readiness and never a pending cover/aim/Overcharge pick",
        !leakedDom && showsReadiness,
        `leakedDom=${leakedDom} showsReadiness=${showsReadiness} snippet=${stageText.replace(/\s+/g, " ").slice(0, 120)}`,
      );
    }

    await returnToLobby(host, all);
  },

  /**
   * C1/C2/C3/C4: pause contract, stale expectedExchange double-tap guard, anti-peek
   * (moderator intel peek block), overheated window lockout on exchange 2, non-GM guest
   * sees zero GM buttons (WS + DOM), real Playwright aiming flow, 2-tap confirm on End Match,
   * in-engine Rematch reset, and Squad Battle (preset squad names) render.
   */
  async guards(ctx) {
    const { seats, host, p2, p3, p4, all, hostPhone, browser, bag, tracker, roomCode, report, returnToLobby } = ctx;

    await ensureConnected(p2);
    await ensureConnected(p3);
    await ensureConnected(p4);

    const players = [host, p2, p3, p4].filter(Boolean);
    const guestPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[1],
      theme: "riso",
      label: "guards-lastpeek-guest",
      bag,
    });

    try {
      await guestPhone.page.waitForSelector("text=At the Table", { timeout: 10000 }).catch(() => {});

      /* ================================================================ */
      /* 1) Solo Free-for-All: anti-peek, pause contract, guest guards,   */
      /*    exchange 2 overheat lockout, Playwright aiming + 2-tap end    */
      /* ================================================================ */
      host.send({
        type: "room:start_game",
        gameId: "lastpeek",
        config: {
          mode: "solo",
          exchangeCount: 4,
          aimSeconds: 25,
          revealSeconds: 10,
          hotWindowEnabled: true,
          overchargeEnabled: true,
          autoAdvance: false,
          packIds: [],
          useRoomTeams: false,
        },
      });
      await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitPhase("briefing", 6000)));
      await sleep(120);

      report.check(
        "P2",
        "C4",
        "Last Peek 4-player solo match starts in briefing as a Free-for-All with 4 competitors",
        host.view?.phase === "briefing" &&
          host.view?.formatLabel === "Free-for-All" &&
          host.view?.players?.length === 4 &&
          host.view?.activeCount === 4,
        `phase=${host.view?.phase} format=${host.view?.formatLabel} players=${host.view?.players?.length} active=${host.view?.activeCount}`,
      );

      host.action({ type: "gm_start" });
      await Promise.all(players.map((c) => c.waitPhase("aiming", 6000)));
      await sleep(150);

      // Anti-peek: GM flips to Moderating (sees readiness-only intel) then back to Playing in the
      // SAME aiming exchange -> must be peek-blocked from firing.
      host.send({ type: "room:set_gm_mode", gmMode: "moderating" });
      const modSeen = await host.waitFor(
        (c) => c.self?.gmMode === "moderating" && c.view?.isModerating === true && c.view?.moderatorIntel !== null,
        4000,
      );
      const intelJson = JSON.stringify(host.view?.moderatorIntel || {});
      host.send({ type: "room:set_gm_mode", gmMode: "playing" });
      await host.waitFor((c) => c.self?.gmMode === "playing" && c.view?.isModerating === false, 4000);
      await sleep(150);

      const hostTarget =
        (host.view?.sightlineTargetIds || [])[0] ||
        players.filter((c) => c !== host).map((c) => c.self?.participantId).find(Boolean);
      const hostBlockedErr = await host.actExpectError({
        type: "submit_shot",
        peekWindow: 0,
        targetId: hostTarget,
        aimWindow: 1,
        overcharge: false,
      });
      report.check(
        "P1",
        "C4",
        "Last Peek GM who viewed moderator intel cannot fire in that same exchange after switching back to Playing",
        modSeen &&
          !/peekWindow|aimWindow|targetId|"overcharge"|lockedAt/i.test(intelJson) &&
          host.view?.peekBlocked === true &&
          host.view?.canSubmit === false &&
          Boolean(hostBlockedErr) &&
          /peeked at moderator intel/i.test(hostBlockedErr.message) &&
          host.view?.lockedCount === 0,
        `modSeen=${modSeen} intel=${intelJson} peekBlocked=${host.view?.peekBlocked} canSubmit=${host.view?.canSubmit} err=${hostBlockedErr?.message}`,
      );

      // C3: pause contract blocks both player submit_shot and host gm_force_fire.
      host.action({ type: "gm_pause_toggle" });
      await host.waitView((v) => v.paused === true, 4000);
      const snapshot = () => ({
        phase: host.view?.phase,
        paused: host.view?.paused,
        exchangeNumber: host.view?.exchangeNumber,
        lockedCount: host.view?.lockedCount,
        scores: (host.view?.players || []).map((p) => `${p.id}:${p.score}`).join(","),
      });
      await assertPauseRejects(
        p2,
        [{ name: "submit_shot", action: buildShot(p2) }],
        snapshot,
        report,
        "Last Peek aiming player",
      );
      await assertPauseRejects(
        host,
        [{ name: "gm_force_fire", action: { type: "gm_force_fire", expectedExchange: 1 } }],
        snapshot,
        report,
        "Last Peek host",
      );
      host.action({ type: "gm_pause_toggle" });
      await host.waitView((v) => v.paused === false, 4000);

      // Non-GM guest: every GM action rejected over WS, and zero GM buttons in the rendered DOM.
      const guestErrBefore = p2.errors.length;
      const gmActions = [
        { type: "gm_start" },
        { type: "gm_force_fire", expectedExchange: 1 },
        { type: "gm_pause_toggle" },
        { type: "gm_next_exchange", expectedExchange: 1 },
        { type: "gm_end_match" },
        { type: "gm_rematch" },
      ];
      for (const action of gmActions) {
        await p2.actExpectError(action, 3000);
      }
      const gmRejections = p2.errors.length - guestErrBefore;
      await hostPhone.page.waitForSelector('[aria-label="Host controls"]', { timeout: 8000 }).catch(() => {});
      await guestPhone.page.waitForSelector("button.lp-lock-btn", { timeout: 8000 }).catch(() => {});
      await sleep(250);
      const guestBtnTexts = await visibleButtons(guestPhone.page);
      const guestGmHits = guestBtnTexts.filter((t) =>
        /Host controls|Fire Now|End Match|Start Shootout|Next Exchange|Pause shootout|Resume shootout|^Pause\b|^Resume\b/i.test(t),
      );
      const guestHostControls = await guestPhone.page.locator('[aria-label="Host controls"]').count();
      const hostHostControls = await hostPhone.page.locator('[aria-label="Host controls"]').count();
      report.check(
        "P2",
        "C4",
        "Last Peek non-GM guest is rejected on every GM action and sees zero GM/Host control buttons in the DOM",
        gmRejections === gmActions.length &&
          guestGmHits.length === 0 &&
          guestHostControls === 0 &&
          hostHostControls > 0 &&
          host.view?.phase === "aiming" &&
          host.view?.lockedCount === 0,
        `rejections=${gmRejections}/${gmActions.length} guestGmHits=${JSON.stringify(guestGmHits)} guestHostControls=${guestHostControls} hostHostControls=${hostHostControls}`,
      );

      // Resolve exchange 1: host is peek-blocked, so p2/p3/p4 all locking auto-resolves.
      for (const c of [p2, p3, p4]) {
        c.action(buildShot(c));
        await sleep(90);
      }
      await host.waitPhase("reveal", 5000);
      await sleep(150);
      report.check(
        "P2",
        "C4",
        "Last Peek exchange resolution locks every competitor's peeked window as their overheated window and clears peek-block",
        host.view?.phase === "reveal" &&
          host.view?.peekBlocked === false &&
          (host.view?.players || []).length === 4 &&
          (host.view?.players || []).every((p) => p.overheatedWindow !== null),
        JSON.stringify({
          phase: host.view?.phase,
          peekBlocked: host.view?.peekBlocked,
          overheated: (host.view?.players || []).map((p) => `${p.nickname}:${p.overheatedWindow}`),
        }),
      );

      // C2: duplicate gm_next_exchange(expectedExchange=1) advances exactly one exchange.
      host.action({ type: "gm_next_exchange", expectedExchange: 1 });
      host.action({ type: "gm_next_exchange", expectedExchange: 1 });
      await host.waitPhase("aiming", 5000);
      await sleep(250);
      report.check(
        "P2",
        "C2",
        "Last Peek duplicate gm_next_exchange(expectedExchange=1) advances exactly one exchange (to exchange 2)",
        host.view?.phase === "aiming" && host.view?.exchangeNumber === 2 && host.view?.lockedCount === 0,
        `phase=${host.view?.phase} exchange=${host.view?.exchangeNumber} lockedCount=${host.view?.lockedCount}`,
      );

      // Exchange 2: the window each player peeked last exchange is now OVERHEATED and rejected.
      await Promise.all(players.map((c) => c.waitPhase("aiming", 4000)));
      const p2Overheated = p2.view?.myOverheatedWindow;
      const overheatErr = await p2.actExpectError({
        type: "submit_shot",
        peekWindow: p2Overheated,
        targetId: (p2.view?.sightlineTargetIds || [])[0],
        aimWindow: typeof p2Overheated === "number" ? (p2Overheated + 1) % 3 : 1,
        overcharge: false,
      });
      report.check(
        "P2",
        "C4",
        "Last Peek rejects a shot from the player's overheated window on exchange 2",
        typeof p2Overheated === "number" &&
          Boolean(overheatErr) &&
          /overheated/i.test(overheatErr.message) &&
          host.view?.phase === "aiming" &&
          host.view?.exchangeNumber === 2 &&
          host.view?.lockedCount === 0,
        `overheated=${p2Overheated} err=${overheatErr?.message} phase=${host.view?.phase} locked=${host.view?.lockedCount}`,
      );

      // Mobile DOM: the overheated cover button is visibly disabled.
      await hostPhone.page
        .waitForSelector('button[aria-label*="overheated, unavailable"]', { timeout: 6000 })
        .catch(() => {});
      const ohCount = await hostPhone.page.locator('button[aria-label*="overheated, unavailable"]').count();
      const ohDisabled = ohCount > 0 ? await hostPhone.page.locator('button[aria-label*="overheated, unavailable"]').first().isDisabled() : false;
      report.check(
        "P2",
        "C4",
        "Last Peek overheated cover window button is disabled in the exchange 2 mobile DOM",
        ohCount === 1 && ohDisabled,
        `count=${ohCount} disabled=${ohDisabled}`,
      );

      // A valid non-overheated shot from guest p2 is accepted.
      const p2Valid = buildShot(p2);
      p2.action(p2Valid);
      const p2Locked = await host.waitView((v) => v.lockedCount === 1, 4000);
      report.check(
        "P2",
        "C4",
        "Last Peek accepts a shot from a non-overheated window on exchange 2",
        p2Locked && host.view?.players?.find((p) => p.id === p2.self?.participantId)?.hasLocked === true,
        `lockedCount=${host.view?.lockedCount}`,
      );

      // C1 real Playwright aiming flow on hostPhone: cover tap + scope aim pointer tap +
      // Overcharge toggle + LOCK SHOT button.
      let uiLockOk = false;
      let uiLockDetail = "skipped";
      if (hostPhone?.page) {
        const phonePage = hostPhone.page;
        await phonePage.waitForSelector("button.lp-lock-btn", { timeout: 8000 }).catch(() => {});
        const hostOverheated = host.view?.myOverheatedWindow;
        const peekIdx = [0, 1, 2].find((w) => w !== hostOverheated) ?? 0;
        const aimIdx = (peekIdx + 1) % 3;
        const coverBtns = phonePage.locator('[role="group"][aria-label="Choose your cover window"] button');
        const coverCount = await coverBtns.count();
        let coverOk = false;
        if (coverCount === 3 && !(await coverBtns.nth(peekIdx).isDisabled())) {
          await coverBtns.nth(peekIdx).click();
          coverOk = true;
          await sleep(100);
        }
        const stage = phonePage.locator('[role="group"][aria-label*="first-person scope view in"]').first();
        let aimTapped = false;
        if ((await stage.count()) > 0) {
          await stage.scrollIntoViewIfNeeded().catch(() => {});
          const box = await stage.boundingBox();
          if (box) {
            const x = box.x + (box.width * ARENA_WINDOW_CENTER_X[aimIdx]) / ARENA_VIEW_W;
            const y = box.y + (box.height * ARENA_WINDOW_CENTER_Y) / ARENA_VIEW_H;
            await phonePage.mouse.click(x, y);
            aimTapped = true;
            await sleep(120);
          }
        }
        const lockBtn = phonePage.locator("button.lp-lock-btn").first();
        await phonePage
          .waitForFunction(
            () => {
              const b = document.querySelector("button.lp-lock-btn");
              return Boolean(b && !b.disabled);
            },
            undefined,
            { timeout: 4000 },
          )
          .catch(() => {});
        const overchargeBtn = phonePage.locator('button[aria-label="Toggle Overcharge for a plus four hit"]').first();
        let overchargeArmed = false;
        if ((await overchargeBtn.count()) > 0 && (await overchargeBtn.isEnabled())) {
          await overchargeBtn.click();
          await sleep(90);
          overchargeArmed = (await overchargeBtn.getAttribute("aria-pressed")) === "true";
        }
        const lockText = (await lockBtn.innerText().catch(() => "")).replace(/\s+/g, " ");
        const lockEnabled = await lockBtn.isEnabled().catch(() => false);
        if (lockEnabled) {
          await lockBtn.click();
        }
        const lockOk = await host
          .waitView(
            (v) =>
              v.phase === "aiming" &&
              v.exchangeNumber === 2 &&
              v.myChoice !== null &&
              v.myChoice.overcharge === true,
            4000,
          )
          .catch(() => false);
        const myChoice = host.view?.myChoice;
        uiLockOk =
          coverOk &&
          aimTapped &&
          overchargeArmed &&
          lockEnabled &&
          /LOCK SHOT/i.test(lockText) &&
          lockOk &&
          myChoice?.peekWindow === peekIdx &&
          myChoice?.aimWindow === aimIdx &&
          myChoice?.overcharge === true &&
          (host.view?.sightlineTargetIds || []).includes(myChoice?.targetId);
        uiLockDetail = `coverOk=${coverOk} aimTapped=${aimTapped} overchargeArmed=${overchargeArmed} lockEnabled=${lockEnabled} lockText="${lockText}" lockOk=${lockOk} peek=${myChoice?.peekWindow}/${peekIdx} aim=${myChoice?.aimWindow}/${aimIdx} overcharge=${myChoice?.overcharge}`;
        report.check(
          "P1",
          "C1",
          "Last Peek Playwright aiming flow (cover tap, scope aim pointer tap, Overcharge toggle, LOCK SHOT) locks an Overcharge shot",
          uiLockOk,
          uiLockDetail,
        );
      }

      // Resolve exchange 2 via host Fire Now, then exercise the End Match 2-tap confirm.
      host.action({ type: "gm_force_fire", expectedExchange: 2 });
      await host.waitPhase("reveal", 5000);
      await sleep(300);

      const page = hostPhone.page;
      // Wait for the reveal-only GM control so the End Match button carries the reveal label.
      await page
        .getByRole("button", { name: /Next Exchange/i })
        .first()
        .waitFor({ state: "visible", timeout: 5000 })
        .catch(() => {});
      const endBtn = page.getByRole("button", { name: /^End Match$/i }).first();
      const endCount = await endBtn.count();
      let armed = false;
      if (endCount > 0) {
        await endBtn.click();
        await sleep(220);
        const armedBtn = page.getByRole("button", { name: /Tap again to end match/i }).first();
        armed = (await armedBtn.count()) > 0;
        report.check(
          "P2",
          "C4",
          "Last Peek first tap on End Match arms confirmation without ending the match",
          armed && host.view?.phase === "reveal",
          `armed=${armed} phase=${host.view?.phase} endButtons=${endCount}`,
        );
        if (armed) {
          await armedBtn.click();
        }
      } else {
        report.finding("P2", "C4", "Last Peek reveal: End Match button missing on host phone", "getByRole('button', { name: /^End Match$/i }) count=0");
      }
      await host.waitPhase("podium", 5000).catch(() => {});
      await sleep(200);
      report.check(
        "P2",
        "C4",
        "Last Peek second tap on End Match ends the match to Final Podium",
        armed && host.view?.phase === "podium" && host.isFinished === true,
        `armed=${armed} phase=${host.view?.phase} isFinished=${host.isFinished}`,
      );

      // In-engine Rematch via the expanded PlayerView podium (VictoryCeremony replaces the
      // board until "Show Detailed Game Breakdown" is expanded).
      await sleep(250);
      const breakdownBtn = page.getByRole("button", { name: /Show Detailed Game Breakdown/i }).first();
      if ((await breakdownBtn.count()) > 0) {
        await breakdownBtn.click();
        await sleep(350);
      }
      const rematchBtn = page.locator(".lp-scope button").filter({ hasText: /Rematch/i }).first();
      let rematchOk = false;
      if ((await rematchBtn.count()) > 0) {
        await rematchBtn.click();
        rematchOk = await host
          .waitView(
            (v) =>
              v.phase === "aiming" &&
              v.exchangeNumber === 1 &&
              (v.players || []).length === 4 &&
              (v.players || []).every((p) => p.score === 0 && p.overchargeUsed === false),
            5000,
          )
          .catch(() => false);
      }
      report.check(
        "P2",
        "C4",
        "Last Peek Playwright in-engine Rematch resets to aiming exchange 1 with zeroed scores",
        rematchOk,
        `phase=${host.view?.phase} exchange=${host.view?.exchangeNumber} scores=${JSON.stringify((host.view?.players || []).map((p) => p.score))}`,
      );

      await returnToLobby(host, all);

      /* ================================================================ */
      /* 2) Squad Battle (preset squads) renders cleanly                  */
      /* ================================================================ */
      const errMarkSquad = {
        host: host.errors.length,
        p2: p2.errors.length,
        p3: p3.errors.length,
        p4: p4.errors.length,
      };
      host.send({
        type: "room:start_game",
        gameId: "lastpeek",
        config: {
          mode: "teams",
          exchangeCount: 4,
          aimSeconds: 25,
          revealSeconds: 10,
          hotWindowEnabled: true,
          overchargeEnabled: true,
          autoAdvance: false,
          packIds: [],
          useRoomTeams: false,
          teamCount: 2,
          teamNames: ["Terracotta Foxes", "Sage Owls"],
          teamAssignments: {
            [host.self.participantId]: "side-0",
            [p2.self.participantId]: "side-0",
            [p3.self.participantId]: "side-1",
            [p4.self.participantId]: "side-1",
          },
        },
      });
      await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitPhase("briefing", 6000)));
      await sleep(300);
      await hostPhone.page
        .waitForFunction(() => /Squad Battle/i.test(document.body.innerText), undefined, { timeout: 5000 })
        .catch(() => {});
      const squadBriefText = await hostPhone.page.evaluate(() => document.body.innerText);
      report.check(
        "P2",
        "C4",
        "Last Peek Squad Battle briefing renders preset squad names on the host phone",
        /Squad Battle/i.test(squadBriefText) && /Terracotta Foxes/.test(squadBriefText) && /Sage Owls/.test(squadBriefText),
        squadBriefText.replace(/\s+/g, " ").slice(0, 160),
      );

      host.action({ type: "gm_start" });
      await Promise.all(players.map((c) => c.waitPhase("aiming", 6000)));
      await sleep(200);
      const teams = host.view?.teamStandings || [];
      const foxes = teams.find((t) => t.name === "Terracotta Foxes");
      const owls = teams.find((t) => t.name === "Sage Owls");
      const squadStateOk =
        host.view?.mode === "teams" &&
        host.view?.formatLabel === "Squad Battle" &&
        teams.length === 2 &&
        foxes?.memberIds?.length === 2 &&
        owls?.memberIds?.length === 2 &&
        foxes.memberIds.includes(host.self.participantId) &&
        owls.memberIds.includes(p4.self.participantId);

      // All 4 operatives fire -> reveal shows Squad Totals for both squads.
      for (const c of players) {
        c.action(buildShot(c));
        await sleep(80);
      }
      await host.waitPhase("reveal", 5000);
      await sleep(300);
      await hostPhone.page
        .waitForFunction(() => /Squad Totals/i.test(document.body.innerText), undefined, { timeout: 5000 })
        .catch(() => {});
      const squadRevealText = await hostPhone.page.evaluate(() => document.body.innerText);
      const squadRevealOk =
        host.view?.phase === "reveal" &&
        host.view?.lastResolution?.shots?.length === 4 &&
        (host.view?.teamStandings || []).length === 2 &&
        /Squad Totals/i.test(squadRevealText) &&
        /Terracotta Foxes/.test(squadRevealText) &&
        /Sage Owls/.test(squadRevealText);
      report.check(
        "P2",
        "C4",
        "Last Peek Squad Battle resolves a 4-player exchange and renders preset squad totals",
        squadStateOk && squadRevealOk,
        `state=${squadStateOk} reveal=${squadRevealOk} teams=${JSON.stringify(teams.map((t) => ({ name: t.name, members: t.memberIds.length, score: t.score })))}`,
      );

      host.action({ type: "gm_end_match" });
      await host.waitPhase("podium", 5000);
      await sleep(350);
      await hostPhone.page
        .waitForFunction(() => /Terracotta Foxes/.test(document.body.innerText), undefined, { timeout: 5000 })
        .catch(() => {});
      const squadPodiumText = await hostPhone.page.evaluate(() => document.body.innerText);
      const newErrors = {
        host: host.errors.length - errMarkSquad.host,
        p2: p2.errors.length - errMarkSquad.p2,
        p3: p3.errors.length - errMarkSquad.p3,
        p4: p4.errors.length - errMarkSquad.p4,
      };
      report.check(
        "P2",
        "C4",
        "Last Peek Squad Battle podium renders cleanly with both squads and zero action errors across all players",
        host.view?.phase === "podium" &&
          (host.view?.teamStandings || []).length === 2 &&
          (host.view?.teamStandings || []).every((t) => t.name === "Terracotta Foxes" || t.name === "Sage Owls") &&
          /Terracotta Foxes/.test(squadPodiumText) &&
          /Sage Owls/.test(squadPodiumText) &&
          newErrors.host === 0 &&
          newErrors.p2 === 0 &&
          newErrors.p3 === 0 &&
          newErrors.p4 === 0,
        `phase=${host.view?.phase} errors=${JSON.stringify(newErrors)} snippet=${squadPodiumText.replace(/\s+/g, " ").slice(0, 140)}`,
      );

      await returnToLobby(host, all);

      /* ================================================================ */
      /* 3) 3-squad Squad Battle with custom names (phone + TV Stage)     */
      /* ================================================================ */
      const squadThreeNames = ["Crimson Kites", "Jade Wolves", "Amber Drift"];
      const tvPage = await openStage(browser, tracker, {
        roomCode,
        theme: "riso",
        label: "guards-lastpeek-stage-3squad",
        bag,
      });
      try {
        host.send({
          type: "room:start_game",
          gameId: "lastpeek",
          config: {
            mode: "teams",
            exchangeCount: 4,
            aimSeconds: 25,
            revealSeconds: 10,
            hotWindowEnabled: true,
            overchargeEnabled: true,
            autoAdvance: false,
            packIds: [],
            useRoomTeams: false,
            teamCount: 3,
            teamNames: squadThreeNames,
            teamAssignments: {
              [host.self.participantId]: "side-0",
              [p2.self.participantId]: "side-0",
              [p3.self.participantId]: "side-1",
              [p4.self.participantId]: "side-2",
            },
          },
        });
        await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitPhase("briefing", 6000)));
        await sleep(300);
        await hostPhone.page
          .waitForFunction(() => /Crimson Kites/.test(document.body.innerText), undefined, { timeout: 5000 })
          .catch(() => {});
        await tvPage.page
          .waitForFunction(() => /Crimson Kites/.test(document.body.innerText), undefined, { timeout: 5000 })
          .catch(() => {});
        const threePhoneText = await hostPhone.page.evaluate(() => document.body.innerText);
        const threeStageText = await tvPage.page.evaluate(() => document.body.innerText);
        const threeTeams = host.view?.teamStandings || [];
        const threeStateOk =
          host.view?.mode === "teams" &&
          host.view?.formatLabel === "Squad Battle" &&
          threeTeams.length === 3 &&
          squadThreeNames.every((name) => threeTeams.some((t) => t.name === name)) &&
          threeTeams.every((t) => (t.memberIds || []).length >= 1);
        const threeRenderOk = squadThreeNames.every(
          (name) => threePhoneText.includes(name) && threeStageText.includes(name),
        );
        report.check(
          "P2",
          "C4",
          "Last Peek 3-squad Squad Battle renders three distinct custom squads on phone and TV Stage",
          threeStateOk && threeRenderOk,
          `state=${threeStateOk} render=${threeRenderOk} teams=${JSON.stringify(
            threeTeams.map((t) => ({ name: t.name, members: t.memberIds.length })),
          )}`,
        );
        await returnToLobby(host, all);
      } finally {
        await tvPage.ctx.close().catch(() => {});
      }
    } finally {
      await guestPhone.ctx.close().catch(() => {});
    }
  },

  /**
   * E2/E5: SetupPanel edition copy + UI hygiene, and accurate live format copy
   * (Free-for-All vs. Squad Battle) across briefing/aiming/reveal/podium on host phone,
   * guest phone and the Big Screen TV Stage.
   */
  async copy(ctx) {
    const { host, all, hostPhone, guestPhone, tvPage, report, returnToLobby } = ctx;

    // 1) Dedicated Setup Flow copy: edition filter pills + no stale "Subcategory".
    const card = hostPhone.page.locator("button[aria-pressed]").filter({ hasText: "Last Peek" }).first();
    if (await card.count()) {
      await card.click();
      await hostPhone.page.waitForSelector('[data-setup-wizard="true"]', { timeout: 8000 }).catch(() => {});
      await sleep(300);
      const setupTxt = await hostPhone.page.evaluate(() => document.body.innerText);
      const pills = hostPhone.page.locator('[role="group"][aria-label="Arena edition filter"] button[aria-pressed]');
      const pillCount = await pills.count();
      const pillLabels = await pills.allInnerTexts().catch(() => []);
      report.check(
        "P2",
        "E2",
        "Last Peek setup labels 'Arena Editions' with edition filter pills and no stale 'Subcategory'",
        /Arena Editions/i.test(setupTxt) &&
          !/subcategor(y|ies)/i.test(setupTxt) &&
          pillCount >= 2 &&
          pillLabels.some((l) => /all editions/i.test(l)),
        `pills=${pillCount} labels=${JSON.stringify(pillLabels.slice(0, 6))}`,
      );
      await assertUiHygiene(hostPhone.page, report, "Last Peek Copy Setup [arena]");
      const backBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
      if (await backBtn.count()) {
        await backBtn.click();
        await hostPhone.page.waitForSelector("text=At the Table", { timeout: 6000 }).catch(() => {});
        await sleep(150);
      }
    } else {
      report.finding("P2", "E2", "Last Peek Copy Setup: lobby game picker card missing", 'No button[aria-pressed] matches "Last Peek"');
    }

    // 2) Live format copy across all phases on host phone, guest phone and TV stage.
    const runFormat = async ({ mode, expected, forbidden, label, extraConfig = {} }) => {
      host.send({
        type: "room:start_game",
        gameId: "lastpeek",
        config: {
          mode,
          exchangeCount: 4,
          aimSeconds: 20,
          revealSeconds: 5,
          hotWindowEnabled: true,
          overchargeEnabled: true,
          autoAdvance: false,
          packIds: [],
          useRoomTeams: false,
          ...extraConfig,
        },
      });
      await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitPhase("briefing", 6000)));

      const surfaces = [];
      const capture = async (phaseLabel) => {
        await sleep(350);
        for (const [pageLabel, page] of [
          ["host phone", hostPhone.page],
          ["guest phone", guestPhone.page],
          ["TV stage", tvPage.page],
        ]) {
          await assertUiHygiene(page, report, `Last Peek Copy [${mode} ${phaseLabel}] ${pageLabel}`);
          const text = await page.evaluate(() => document.body.innerText);
          surfaces.push({ name: `${phaseLabel} — ${pageLabel}`, text });
        }
      };

      await capture("briefing");

      host.action({ type: "gm_start" });
      await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitPhase("aiming", 6000)));
      await capture("aiming");

      host.action({ type: "gm_force_fire", expectedExchange: 1 });
      await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitPhase("reveal", 6000)));
      await capture("reveal");

      host.action({ type: "gm_end_match" });
      await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitPhase("podium", 6000)));
      await capture("podium");

      const combined = surfaces.map((s) => s.text).join("\n");
      report.check(
        "P2",
        "E2",
        `Last Peek ${label} displays accurate format copy across every live surface`,
        expected.test(combined) && !forbidden.test(combined),
        `expected=${expected.test(combined)} forbidden=${forbidden.test(combined)}`,
      );

      await returnToLobby(host, all);
    };

    await runFormat({
      mode: "solo",
      expected: /Free-for-All/i,
      forbidden: /Squad Battle|1v1 Duel/i,
      label: "Free-for-All",
    });
    await runFormat({
      mode: "teams",
      expected: /Squad Battle/i,
      forbidden: /Free-for-All/i,
      label: "Squad Battle",
      extraConfig: { teamCount: 2 },
    });
  },
};
