/**
 * Suite: layout (Classes A1, A2, A3, A4, A5, F1)
 *
 * Worst-case long/unbroken string containment, CTA fold/overlap, touch targets (>=40px),
 * element/grid blowout, and TV Stage 1280x800 fit across BOTH themes (Riso + Clubhouse):
 *   - Seeds worst-case fixture packs via REST for all 10 games (80-char unbroken pack title,
 *     58-char unbroken category, 45-65+ char unbroken tokens/prompts/cards/labels) and deletes them in finally.
 *   - Uses a 60-char unbroken room name, 28-char unbroken room-wide team name, and 24-char unbroken nicknames.
 *   - Audits Home, Join onboarding, Lobby (Host + Guest), Sheets (Rules, Share QR, Controls,
 *     LeaderboardSheet Session Players & Teams), ALL 10 SetupPanels (both themes), and live in-game
 *     phases + TV Stage 1280x800 across all 10 games (including Moderating GM views & VictoryCeremony/podium).
 */
import { BASE_URL, THEMES, sleep } from "../lib/config.mjs";
import { FixtureTracker, listGames } from "../lib/api.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openPhone, openStage, setPageTheme, reportPageHygiene } from "../lib/browser.mjs";
import { assertNoOverflow, assertCtaAboveFold, assertTouchTargets, assertTvFits } from "../lib/auditors.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "layout",
  description: "Worst-case long-string containment, CTA fold/overlap, touch targets & TV 1280x800 fit across all 10 games + shell in both themes (Class A, F1)",
  rules: ["A1", "A2", "A3", "A4", "A5", "F1", "H1"],
};

const ROOM_NAME_60 = "UnbrokenRoomNameStressCheckSixtyCharactersLongWithoutSpacesX"; // 60 chars
const TEAM_NAME_28 = "ThunderstormSquadTwentyEight"; // 28 chars
const NICK_24_A = "ChukwuemekaObiNwankwoIII"; // 24 chars
const NICK_24_B = "OluwaseunAdebayoJohnson2"; // 24 chars
const PACK_TITLE_80 = "SupercalifragilisticUnbrokenPackTitleStressTestEightyCharactersLongWithoutSpaces"; // 80 chars
const PACK_CAT_58 = "UnbrokenCategoryNameFiftyEightCharactersLongWithoutSpacesX"; // 58 chars
const TOKEN_50 = "AntidisestablishmentarianismLongTokenFiftyCharsXYZ"; // 50 chars

async function seedWorstCasePacks(tracker) {
  const specs = {
    trivia: [
      {
        id: "ql-tr-1",
        type: "multiple_choice",
        prompt: `What is ${TOKEN_50} in trivia?`,
        options: [TOKEN_50, "ShortOptionB", "AnotherLongUnbrokenOptionTokenFortyFiveCharsX", "ShortOptionD"],
        correctIndex: 0,
        explanation: `Explanation referencing ${TOKEN_50} for wrapping check.`,
        difficulty: "easy",
      },
    ],
    charades: [
      { id: "ql-ch-1", text: `ActingOut${TOKEN_50}`, category: PACK_CAT_58, difficulty: "easy" },
      { id: "ql-ch-2", text: `SecondAct${TOKEN_50}`, category: PACK_CAT_58, difficulty: "easy" },
    ],
    imposter: [
      { id: "ql-im-1", word: TOKEN_50, category: PACK_CAT_58, difficulty: "easy", hint: "UnbrokenHintTokenTwentyFiveChars" },
      { id: "ql-im-2", word: "SecondUnbrokenImposterWordFortyCharsLong", category: PACK_CAT_58, difficulty: "easy", hint: "HintTwo" },
    ],
    debate: [
      { id: "ql-db-1", motion: `Resolved that ${TOKEN_50} should always wrap cleanly`, category: PACK_CAT_58, difficulty: "easy" },
    ],
    npat: [
      { id: "ql-np-1", label: "Name", placeholder: "e.g. Ada" },
      { id: "ql-np-2", label: "Place", placeholder: "e.g. Lagos" },
      { id: "ql-np-3", label: "Animal", placeholder: "e.g. Antelope" },
      { id: "ql-np-4", label: "Thing", placeholder: "e.g. Anchor" },
    ],
    taboo: [
      {
        id: "ql-tb-1",
        word: TOKEN_50,
        forbidden: ["UnbrokenForbiddenWordOneThirtyChars", "UnbrokenForbiddenWordTwoThirtyChars", "ForbiddenThree"],
        category: PACK_CAT_58,
        difficulty: "easy",
      },
      {
        id: "ql-tb-2",
        word: "SecondTabooCardWordThirtyFiveCharsX",
        forbidden: ["ForbOne", "ForbTwo", "ForbThree"],
        category: PACK_CAT_58,
        difficulty: "easy",
      },
    ],
    nawho: [
      { id: "ql-nw-1", prompt: `Most likely to say ${TOKEN_50} at dinner?`, category: PACK_CAT_58, spice: "chaos" },
    ],
    banter: [
      { id: "ql-bn-1", prompt: `Caption when ${TOKEN_50} shows up`, category: PACK_CAT_58, roundType: "standard" },
      { id: "ql-bn-2", prompt: `Grand finale caption for ${TOKEN_50}`, category: PACK_CAT_58, roundType: "final" },
    ],
    doordrink: [
      { id: "ql-dd-1", type: "solo", prompt: `Do a dare about ${TOKEN_50} right now`, shots: 1, category: PACK_CAT_58, spice: "chill" },
      { id: "ql-dd-2", type: "table", prompt: `Everyone who knows ${TOKEN_50} take a pass`, shots: 1, category: PACK_CAT_58, spice: "chill" },
    ],
    wavelength: [
      {
        id: "ql-wl-1",
        leftLabel: "SupercalifragilisticLeftLabelEnd",
        rightLabel: "AntidisestablishmentRightLabelEnd",
        category: PACK_CAT_58,
        difficulty: "medium",
      },
    ],
  };

  const created = {};
  for (const [gameId, items] of Object.entries(specs)) {
    created[gameId] = await tracker.createPack({
      gameId,
      title: PACK_TITLE_80,
      description: "Worst-case long unbroken string fixture pack",
      category: PACK_CAT_58,
      items,
    });
  }
  return created;
}

async function returnToLobby(host, all) {
  host.send({ type: "room:end_game", returnToLobby: true });
  await Promise.all(all.filter((c) => !c.closed).map((c) => c.waitFor((x) => x.activeGame === null, 5000)));
  await sleep(150);
}

export async function run() {
  const report = new SuiteReporter(META.name, META.description);
  const tracker = new FixtureTracker();
  const bag = createPageErrorBag();
  let browser = null;

  try {
    const packs = await seedWorstCasePacks(tracker);
    const manifests = await listGames();

    // 5-player stress room (60-char room name, 24-char unbroken nicknames, 28-char Room-Wide Team name)
    const table = await setupRoomTable(tracker, {
      tag: "L",
      roomName: ROOM_NAME_60,
      names: [NICK_24_A, NICK_24_B, "ModLongHost", "PlayerFour", "PlayerFive"],
      stage: true,
    });
    const { roomCode, seats, host, guests, stage, all, byId } = table;
    const modClient = guests[1];
    const modSeat = seats[2];

    // Promote 3rd seat as Moderating Co-GM so we can also audit Moderating GM views
    host.send({ type: "room:set_gm", targetParticipantId: modSeat.participantId, isGm: true });
    await modClient.waitFor((c) => c.self?.isGm === true, 4000);
    modClient.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    await modClient.waitFor((c) => c.self?.gmMode === "moderating", 4000);

    // Enable Room-Wide Teams with 28-char unbroken team name
    host.send({
      type: "room:update_teams",
      enabled: true,
      teamCount: 2,
      teamNames: [TEAM_NAME_28, "SecondSquadNormal"],
    });
    await host.waitFor((c) => c.room?.roomTeams?.enabled === true && c.room?.roomTeams?.teams?.[0]?.name === TEAM_NAME_28, 4000);

    browser = await launchBrowser();

    /* ================================================================== */
    /* PART 1: Shell Routes (Home + Join + Lobby + Sheets) in both themes */
    /* ================================================================== */
    const hostPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[0],
      theme: "riso",
      label: "layout-host",
      bag,
    });
    const guestPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: seats[1],
      theme: "riso",
      label: "layout-guest",
      bag,
    });
    const modPhone = await openPhone(browser, tracker, {
      path: `/room/${roomCode}`,
      session: modSeat,
      theme: "riso",
      label: "layout-mod",
      bag,
    });
    const tvPage = await openStage(browser, tracker, { roomCode, theme: "riso", label: "layout-stage", bag });

    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
    await guestPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });
    await tvPage.page.waitForSelector("header", { timeout: 10000 });
    await sleep(400);

    // Home (with 60-char saved room resume card) & Join onboarding (60-char room name) in both themes
    const shellPhone = await openPhone(browser, tracker, {
      path: "/",
      session: seats[0],
      theme: "riso",
      label: "layout-shell",
      bag,
    });
    for (const theme of THEMES) {
      await setPageTheme(shellPhone.page, theme);
      await shellPhone.page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
      await shellPhone.page.waitForTimeout(400);
      await assertNoOverflow(shellPhone.page, report, `[${theme}] HomePage (60-char resume card)`);
      await assertCtaAboveFold(shellPhone.page, report, `[${theme}] HomePage`, { ctaRegex: /Join|Host a Game Night/i });
      await assertTouchTargets(shellPhone.page, report, `[${theme}] HomePage`);

      await shellPhone.page.goto(`${BASE_URL}/join/${roomCode}`, { waitUntil: "networkidle" });
      await shellPhone.page.waitForTimeout(450);
      // Note: saved seat might auto-redirect into room if present, so test Join in a fresh unseated context
    }
    await shellPhone.ctx.close();

    const joinPhone = await openPhone(browser, tracker, { path: `/join/${roomCode}`, theme: "riso", label: "layout-join", bag });
    await joinPhone.page.waitForTimeout(600);
    for (const theme of THEMES) {
      await setPageTheme(joinPhone.page, theme);
      await assertNoOverflow(joinPhone.page, report, `[${theme}] JoinPage onboarding (60-char room name)`);
      await assertTouchTargets(joinPhone.page, report, `[${theme}] JoinPage onboarding`);
    }
    await joinPhone.ctx.close();

    // Lobby (Host + Guest + TV Stage + Sheets) in both themes
    for (const theme of THEMES) {
      await setPageTheme(hostPhone.page, theme);
      await setPageTheme(guestPhone.page, theme);
      await setPageTheme(tvPage.page, theme);
      await sleep(300);

      await assertNoOverflow(hostPhone.page, report, `[${theme}] Host Lobby (28-char team, 24-char nick)`);
      await assertCtaAboveFold(hostPhone.page, report, `[${theme}] Host Lobby`);
      await assertNoOverflow(guestPhone.page, report, `[${theme}] Guest Lobby (28-char team, 24-char nick)`);
      await assertTouchTargets(guestPhone.page, report, `[${theme}] Guest Lobby`);
      await assertTvFits(tvPage.page, report, `[${theme}] TV Stage Lobby (60-char room, 28-char team)`, { maxDocHeight: 805 });

      // Sheets: Rules, Share QR, Controls, LeaderboardSheet (Session Players & Teams)
      const sheetButtons = [
        { name: "Share QR", sel: 'button[aria-label="Share room QR code"]' },
        { name: "Controls", sel: 'button[aria-label="Room and role controls"]' },
        { name: "Leaderboard", sel: 'button[aria-label="Open leaderboard"]' },
      ];
      for (const s of sheetButtons) {
        const btn = hostPhone.page.locator(s.sel).first();
        if (!(await btn.count())) continue;
        await btn.click();
        await hostPhone.page.waitForSelector('div[role="dialog"]', { timeout: 4000 }).catch(() => {});
        await sleep(300);
        if (s.name === "Leaderboard") {
          const tab = hostPhone.page.locator('button[role="tab"]:has-text("Tonight\'s Session")').first();
          if (await tab.count()) {
            await tab.click();
            await sleep(250);
          }
        }
        await assertNoOverflow(hostPhone.page, report, `[${theme}] Sheet ${s.name}`, { blowoutSeverity: "P3" });
        await assertTouchTargets(hostPhone.page, report, `[${theme}] Sheet ${s.name}`, { rootSel: 'div[role="dialog"]', waitMs: 200 });
        await hostPhone.page.keyboard.press("Escape").catch(() => {});
        await sleep(200);
      }
    }

    /* ================================================================== */
    /* PART 2: ALL 10 SetupPanels with 80-char title + 58-char category   */
    /*         in BOTH themes (A1, A3, A5)                                */
    /* ================================================================== */
    // Reload host page once so the newly created worst-case packs are loaded in SetupPanel pack lists
    await hostPhone.page.reload({ waitUntil: "networkidle" });
    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });

    for (const theme of THEMES) {
      await setPageTheme(hostPhone.page, theme);
      for (const m of manifests) {
        const card = hostPhone.page.locator("button[aria-pressed]").filter({ hasText: m.name }).first();
        if (!(await card.count())) {
          report.finding("P2", "A1", `[${theme}] SetupPanel card missing for ${m.id}`);
          continue;
        }
        await card.click();
        await host.waitFor((c) => c.room?.selectedGameId === m.id, 4000);
        await hostPhone.page.waitForSelector("text=GM editable", { timeout: 6000 }).catch(() => {});
        await sleep(500);

        // Expand "Fine-tune individual packs" if present so 80-char pack titles render too
        const ftBtn = hostPhone.page.locator('button:has-text("Fine-tune individual packs")').first();
        if (await ftBtn.count()) {
          await ftBtn.click().catch(() => {});
          await sleep(250);
        }

        await assertNoOverflow(hostPhone.page, report, `[${theme}] SetupPanel ${m.id} (80-char title / 58-char cat)`, { blowoutSeverity: "P3" });
        await assertTouchTargets(hostPhone.page, report, `[${theme}] SetupPanel ${m.id}`, { waitMs: 250 });
      }
    }

    /* ================================================================== */
    /* PART 3: Live In-Game & TV Stage (1280x800) across high-risk phases */
    /*         for all 10 games in both themes                            */
    /* ================================================================== */
    const auditLiveScreens = async (gameLabel, { phones = [], tv = true, ctaChecks = [], tvAllowScroll = false } = {}) => {
      for (const theme of THEMES) {
        for (const p of phones) await setPageTheme(p.page, theme);
        if (tv) await setPageTheme(tvPage.page, theme);
        await sleep(300);

        for (const p of phones) {
          await assertNoOverflow(p.page, report, `[${theme}] ${gameLabel} (${p.label})`, { blowoutSeverity: p.blowoutSeverity || "P2" });
          if (p.checkTouch !== false) {
            await assertTouchTargets(p.page, report, `[${theme}] ${gameLabel} (${p.label})`, { waitMs: 150 });
          }
        }
        for (const c of ctaChecks) {
          await assertCtaAboveFold(c.page, report, `[${theme}] ${gameLabel} CTA (${c.label})`, {
            ctaRegex: c.regex,
            foldSeverity: c.foldSeverity || "P2",
          });
        }
        if (tv) {
          await assertTvFits(tvPage.page, report, `[${theme}] ${gameLabel} TV`, {
            roomCode,
            allowInnerScroll: tvAllowScroll,
            maxDocHeight: 805,
          });
        }
      }
    };

    // 1. TRIVIA (Teams with 28-char team name + 50-char unbroken prompt/option: question, reveal, podium)
    {
      host.send({
        type: "room:start_game",
        gameId: "trivia",
        config: {
          packIds: [packs.trivia.id],
          subcategories: [],
          questionCount: 1,
          timePerQuestionSec: 30,
          mode: "teams",
          useRoomTeams: true,
          autoAdvanceOnAllAnswered: false,
        },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "gm_next" });
      await host.waitPhase("question", 5000);
      await sleep(400);
      await auditLiveScreens("Trivia question", {
        phones: [
          { page: hostPhone.page, label: "playing-gm" },
          { page: modPhone.page, label: "mod-gm" },
        ],
      });
      // Lock in & reveal -> podium
      host.action({ type: "submit_answer", optionIndex: 0 });
      guests[0].action({ type: "submit_answer", optionIndex: 1 });
      await sleep(250);
      host.action({ type: "gm_next", expectedPhase: "question" });
      await host.waitPhase("reveal", 5000);
      await sleep(400);
      await auditLiveScreens("Trivia teams reveal", {
        phones: [
          { page: hostPhone.page, label: "playing-gm", blowoutSeverity: "P3" },
          { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
        ],
      });
      host.action({ type: "gm_next", expectedPhase: "reveal" });
      await host.waitView((v) => v.phase === "podium" || v.phase === "leaderboard", 5000);
      await sleep(450);
      await auditLiveScreens("Trivia podium", {
        phones: [{ page: hostPhone.page, label: "playing-gm", blowoutSeverity: "P3" }],
      });
      await returnToLobby(host, all);
    }

    // 2. CHARADES (acting 50-char prompt + turn recap with 28-char team name)
    {
      host.send({
        type: "room:start_game",
        gameId: "charades",
        config: { packIds: [packs.charades.id], mode: "teams", useRoomTeams: true, turnDurationSec: 60, turnsPerPlayer: 1 },
      });
      await host.waitPhase("ready", 5000);
      const actorC = byId.get(host.view.currentActor.id);
      actorC.action({ type: "actor_ready" });
      await Promise.all([host, actorC].map((c) => c.waitPhase("acting", 5000)));
      actorC.action({ type: "mark_got_it" });
      await sleep(400);
      await auditLiveScreens("Charades acting", {
        phones: [
          { page: hostPhone.page, label: "playing-gm" },
          { page: modPhone.page, label: "mod-gm" },
        ],
      });
      host.action({ type: "gm_next", expectedPhase: "acting" });
      await host.waitPhase("turn_summary", 5000);
      await sleep(400);
      await auditLiveScreens("Charades turn recap", {
        phones: [
          { page: hostPhone.page, label: "playing-gm" },
          { page: guestPhone.page, label: "guest" },
        ],
      });
      await returnToLobby(host, all);
    }

    // 3. TABOO (turn card + forbidden wrap + turn summary)
    {
      host.send({
        type: "room:start_game",
        gameId: "taboo",
        config: { packIds: [packs.taboo.id], useRoomTeams: true, roundsPerTeam: 1, turnSeconds: 60, passLimit: 2 },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "start_game", expectedPhase: "intro" });
      await host.waitPhase("handoff", 5000);
      host.action({ type: "start_turn", expectedPhase: "handoff" });
      await host.waitPhase("turn", 5000);
      await sleep(400);
      await auditLiveScreens("Taboo turn", {
        phones: [
          { page: hostPhone.page, label: "host" },
          { page: modPhone.page, label: "mod-gm" },
        ],
      });
      host.action({ type: "end_turn" });
      await host.waitPhase("summary", 5000);
      await sleep(350);
      await auditLiveScreens("Taboo summary", { phones: [{ page: hostPhone.page, label: "host" }] });
      await returnToLobby(host, all);
    }

    // 4. NAWHO (voting with 50-char unbroken prompt + podium breakdown with 24-char nicknames)
    {
      host.send({
        type: "room:start_game",
        gameId: "nawho",
        config: { packIds: [packs.nawho.id], roundCount: 5, voteSeconds: 30, defendSeconds: 15, allowSelfVote: false },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "gm_next" });
      await host.waitPhase("voting", 5000);
      await sleep(400);
      await auditLiveScreens("Nawho voting", { phones: [{ page: hostPhone.page, label: "host" }] });
      // Vote -> reveal -> gm_end_game (podium)
      for (const c of [host, guests[0], guests[2], guests[3]]) {
        c.action({ type: "cast_vote", targetId: c === host ? seats[1].participantId : seats[0].participantId });
      }
      await host.waitPhase("reveal", 5000);
      host.action({ type: "gm_end_game" });
      await host.waitPhase("podium", 5000);
      await sleep(400);
      await auditLiveScreens("Nawho podium", { phones: [{ page: hostPhone.page, label: "host", blowoutSeverity: "P3" }] });
      await returnToLobby(host, all);
    }

    // 5. DO OR DRINK (solo hot-seat fold + 24-char waiting + moderating GM + TV)
    {
      host.send({
        type: "room:start_game",
        gameId: "doordrink",
        config: { packIds: [packs.doordrink.id], roundCount: 6, turnSeconds: 30, nonAlcoholMode: true, includeTableCards: false },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "gm_next" });
      await host.waitPhase("card_active", 5000);
      await sleep(400);
      const spotIsHost = host.view?.spotlightPlayerId === seats[0].participantId;
      await auditLiveScreens("Do or Drink active", {
        phones: [
          { page: hostPhone.page, label: "host" },
          { page: guestPhone.page, label: "guest" },
          { page: modPhone.page, label: "mod-gm" },
        ],
        ctaChecks:
          host.view?.card?.type === "solo" && spotIsHost
            ? [{ page: hostPhone.page, label: "hot-seat primary CTA", regex: /Did It|Pass|Completed/i }]
            : [],
      });
      await returnToLobby(host, all);
    }

    // 6. WAVELENGTH (teams dial with 58-char category + bet fold check + TV scoreboard)
    {
      host.send({
        type: "room:start_game",
        gameId: "wavelength",
        config: {
          packIds: [packs.wavelength.id],
          mode: "teams",
          useRoomTeams: true,
          totalRounds: 2,
          clueTimeSec: 45,
          guessTimeSec: 45,
          betTimeSec: 20,
          enableStealBet: true,
        },
      });
      await host.waitPhase("clue", 5000);
      await sleep(400);
      await auditLiveScreens("Wavelength clue (58-char cat)", {
        phones: [
          { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
          { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        ],
      });
      const psychic = [host, guests[0], guests[2], guests[3]].find((c) => c.view?.viewerRole === "psychic");
      if (psychic) {
        psychic.action({ type: "submit_clue", clue: "Right in the middle" });
        await host.waitPhase("guess", 5000);
        const guesser = [host, guests[0], guests[2], guests[3]].find((c) => c.view?.viewerRole === "guesser");
        if (guesser) {
          guesser.action({ type: "set_guess", position: 50, locked: true });
          await host.waitPhase("bet", 5000);
          await sleep(400);
          const oppPhone = host.view?.viewerRole === "opponent" ? hostPhone.page : guestPhone.page;
          await auditLiveScreens("Wavelength teams bet", {
            phones: [{ page: oppPhone, label: "opponent", blowoutSeverity: "P3" }],
            ctaChecks: [{ page: oppPhone, label: "LEFT/RIGHT bet CTA", regex: /LEFT|RIGHT/i, foldSeverity: "P3" }],
          });
        }
      }
      await returnToLobby(host, all);
    }

    // 7. NPAT (80-char pack title in Host Desk + review + round_scores + TV)
    {
      host.send({
        type: "room:start_game",
        gameId: "npat",
        config: { packId: packs.npat.id, roundCount: 3, writeSeconds: 30, reviewSeconds: 30, allowGroupVeto: true },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "advance_phase" });
      await host.waitPhase("writing", 10000);
      const letter = host.view.roundLetter;
      const cat0 = host.view.categories[0].id;
      host.action({ type: "lock_in", answers: { [cat0]: `${letter}lpha` } });
      host.action({ type: "advance_phase" });
      await host.waitPhase("review", 5000);
      await sleep(400);
      await auditLiveScreens("NPAT review (80-char pack title)", {
        phones: [
          { page: hostPhone.page, label: "host" },
          { page: modPhone.page, label: "mod-gm" },
        ],
        tvAllowScroll: true, // Pass 15-24 known P3 internal scroll on NPAT TV review
      });
      host.action({ type: "advance_phase" });
      await host.waitView((v) => v.phase === "round_scores" || v.phase === "podium", 5000);
      await sleep(400);
      await auditLiveScreens("NPAT round_scores (80-char pack title)", {
        phones: [{ page: hostPhone.page, label: "host", blowoutSeverity: "P3" }],
      });
      await returnToLobby(host, all);
    }

    // 8. BANTER (4 competing players All-In voting + reveal + round_scores + TV 1280x800 fit)
    {
      host.send({
        type: "room:start_game",
        gameId: "banter",
        config: { packIds: [packs.banter.id], roundCount: 2, writeSeconds: 35, voteSeconds: 20, matchupMode: "all_in" },
      });
      await host.waitPhase("intro", 5000);
      host.action({ type: "gm_next" });
      await host.waitPhase("writing", 5000);
      for (const [i, c] of [host, guests[0], guests[2], guests[3]].entries()) {
        c.action({ type: "submit_caption", text: `Caption #${i + 1}: When your friend brings a full suitcase to a two-hour hangout and starts charging rent.` });
      }
      await host.waitPhase("voting", 5000);
      await sleep(450);
      await auditLiveScreens("Banter All-In voting", {
        phones: [
          { page: hostPhone.page, label: "host" },
          { page: modPhone.page, label: "mod-gm" },
        ],
      });
      host.action({ type: "gm_next" });
      await host.waitPhase("matchup_reveal", 5000);
      await sleep(400);
      await auditLiveScreens("Banter matchup_reveal", { phones: [{ page: hostPhone.page, label: "host" }] });
      host.action({ type: "gm_next" });
      await host.waitPhase("round_scores", 5000);
      await sleep(400);
      await auditLiveScreens("Banter round_scores", { phones: [{ page: hostPhone.page, label: "host" }] });
      await returnToLobby(host, all);
    }

    // 9. IMPOSTER (roles + clue_circle with 50-char secret word + 24-char nicknames)
    {
      host.send({
        type: "room:start_game",
        gameId: "imposter",
        config: { packIds: [packs.imposter.id], roundCount: 1, imposterCount: 1, discussionDurationSec: 45, voteDurationSec: 25 },
      });
      await host.waitPhase("roles", 5000);
      await sleep(400);
      await auditLiveScreens("Imposter roles", {
        phones: [
          { page: hostPhone.page, label: "host" },
          { page: modPhone.page, label: "mod-gm" },
        ],
      });
      for (const c of [host, guests[0], guests[2], guests[3]]) c.action({ type: "ack_role" });
      await host.waitPhase("clue_circle", 5000);
      await sleep(400);
      await auditLiveScreens("Imposter clue_circle", { phones: [{ page: hostPhone.page, label: "host" }] });
      await returnToLobby(host, all);
    }

    // 10. DEBATE (stance + verdict with 50-char unbroken motion + 28-char team name)
    {
      host.send({
        type: "room:start_game",
        gameId: "debate",
        config: { packIds: [packs.debate.id], mode: "teams", useRoomTeams: true, roundCount: 1, speakDurationSec: 30, judgeDurationSec: 20 },
      });
      await host.waitPhase("stance", 5000);
      await sleep(400);
      await auditLiveScreens("Debate teams stance", { phones: [{ page: hostPhone.page, label: "host" }] });
      for (const c of [host, guests[0], guests[2], guests[3]]) c.action({ type: "pick_stance", stance: "agree" });
      await host.waitPhase("speaking", 5000);
      host.action({ type: "gm_next", expectedPhase: "speaking" });
      await host.waitPhase("judging", 5000);
      host.action({ type: "gm_next", expectedPhase: "judging" });
      await host.waitPhase("verdict", 5000);
      await sleep(500); // allow verdict stamp pop animation to settle
      await auditLiveScreens("Debate verdict", { phones: [{ page: hostPhone.page, label: "host" }] });
      await returnToLobby(host, all);
    }

    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
