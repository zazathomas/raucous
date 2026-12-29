/**
 * Suite: copy (Classes E1, E2, E3, E4)
 *
 * Covers copy, edition scoping, and state-text invariants:
 *   - E1: Do or Drink Zero-Alcohol copy audit (built-in packs static check, live WS view + timer metadata + UI DOM
 *         in nonAlcoholic=true mode, and normal mode uses shot wording)
 *   - E2: Edition scoping (Banter Global edition never shows/injects Naija packs/prompts/copy, fallback stays in
 *         Global edition; Banter 4p Duels hint & 5p clash summary; Banter rules vs Clean Sweep math; NPAT Classic header)
 *   - E3: Vocabulary/state copy (Debate Valid / Not Buying It vocabulary, zero-vote neutral stamp "NO VOTES CAST",
 *         Trivia moderating GM 1-member squad singular "1 player", NPAT paused review hint, Nawho aborted-defend rejoin copy)
 *   - E4: All-blank / empty states (Banter all-blank voting capability check)
 */
import { sleep } from "../lib/config.mjs";
import { FixtureTracker, listPacks, getPack } from "../lib/api.mjs";
import { discoverGames, loadAdapters } from "../lib/registry.mjs";
import { setupRoomTable, RoomClient } from "../lib/ws.mjs";
import { launchBrowser, createPageErrorBag, openPhone, openStage, reportPageHygiene } from "../lib/browser.mjs";
import { SuiteReporter } from "../lib/report.mjs";

export const META = {
  name: "copy",
  description: "Zero-Alcohol copy, edition scoping, vocabulary/state copy & all-blank states (Class E)",
  rules: ["E1", "E2", "E3", "E4", "H1"],
};

const ALCOHOL_RE = /\b(shots?|alcohol|beer|wine|vodka|tequila|whiskey|whisky|liquor|booze|drinking|sips?|chug|drunk|tipsy)\b/i;

function collectStrings(node, path = "view", out = []) {
  if (node === null || node === undefined) return out;
  if (typeof node === "string") {
    out.push({ path, value: node });
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((v, i) => collectStrings(v, `${path}[${i}]`, out));
    return out;
  }
  if (typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (k === "id" || k === "packId" || k === "gameId" || k === "icon") continue;
      collectStrings(v, `${path}.${k}`, out);
    }
  }
  return out;
}

async function returnToLobby(host, all) {
  host.send({ type: "room:end_game", returnToLobby: true });
  await Promise.all(all.map((c) => c.waitFor((x) => x.activeGame === null, 5000)));
  await sleep(120);
}

export async function run() {
  const report = new SuiteReporter(META.name, META.description);
  const tracker = new FixtureTracker();
  const bag = createPageErrorBag();
  let browser = null;

  try {
    browser = await launchBrowser();

    /* ================================================================== */
    /* E1: Do or Drink Zero-Alcohol Copy Audit                            */
    /* ================================================================== */
    const ddPacks = (await listPacks("doordrink")).filter((p) => p.isBuiltin);
    const unrewritable = [];
    for (const meta of ddPacks) {
      const full = await getPack(meta.id);
      for (const item of full.items || []) {
        const m = String(item.prompt || "").match(/\b(beer|wine|vodka|tequila|whiskey|whisky|liquor|booze|drinks?|drinking|sips?|chug|drunk|tipsy)\b/i);
        if (m && !item.altNonAlcohol) {
          unrewritable.push({ pack: meta.id, id: item.id, term: m[0] });
        }
      }
    }
    report.check("P2", "E1", "Do or Drink built-in prompts contain no unrewritable alcohol words", unrewritable.length === 0, JSON.stringify(unrewritable.slice(0, 4)));

    // Live Zero-Alcohol game (WS view + timer metadata + Phone & TV DOM)
    const table = await setupRoomTable(tracker, {
      tag: "C",
      roomName: "QA Scan Copy Table",
      names: ["CopyHost", "CopyP2", "CopyP3", "CopyP4", "CopyP5"],
      stage: true,
    });
    const { roomCode, seats, host, guests, stage, all } = table;
    const hostPhone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[0], theme: "riso", label: "copy-host", bag });
    const guestPhone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[1], theme: "clubhouse", label: "copy-guest", bag });
    const tvPage = await openStage(browser, tracker, { roomCode, theme: "riso", label: "copy-stage", bag });
    await hostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 });

    const ddZeroPack = await tracker.createPack({
      gameId: "doordrink",
      title: "QAScan Pass Penalty Deck",
      description: "Verifies zero-alcohol rewrite",
      category: "QA Copy",
      items: [
        { id: "qc-dd-1", type: "solo", prompt: "Take 1 shot if you ever missed a flight", altNonAlcohol: "Take 1 pass penalty if you ever missed a flight", shots: 1, category: "QA Copy", spice: "chill" },
        { id: "qc-dd-2", type: "table", prompt: "Take 2 shots if you check your phone first thing", shots: 2, category: "QA Copy", spice: "chaos" },
      ],
    });

    host.send({
      type: "room:start_game",
      gameId: "doordrink",
      config: { packIds: [ddZeroPack.id], roundCount: 6, turnSeconds: 30, nonAlcoholMode: true, includeTableCards: true },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("card_active", 6000)));
    await sleep(300);

    // Check timer metadata label (Pass 1 QA-DOD-01)
    const timerLabels = (host.timers || []).map((t) => t.label || "");
    const timerAlcoholHits = timerLabels.filter((lbl) => ALCOHOL_RE.test(lbl));
    report.check("P2", "E1", "Do or Drink Zero-Alcohol timer metadata has no alcohol/shot wording", timerAlcoholHits.length === 0, JSON.stringify(timerLabels));

    // Check WS view strings
    const viewHits = collectStrings(host.view).filter((s) => ALCOHOL_RE.test(s.value));
    report.check("P2", "E1", "Do or Drink Zero-Alcohol WS view contains no alcohol/shot wording", viewHits.length === 0, JSON.stringify(viewHits.slice(0, 4)));

    // Check Phone + TV DOM (allow documented brand title "Do or Drink" and intentional "Zero-Alcohol" mode badge)
    const stripAllowedChrome = (txt) =>
      txt
        .replace(/do\s+or\s+drink(\s+standings)?/gi, "")
        .replace(/zero[-\s]alcohol(\s+mode)?/gi, "")
        .replace(/non[-\s]alcoholic/gi, "");
    for (const [label, pg] of [["host phone", hostPhone.page], ["guest phone", guestPhone.page], ["TV stage", tvPage.page]]) {
      const domTxt = await pg.evaluate(() => document.body.innerText);
      const cleaned = stripAllowedChrome(domTxt);
      const m = cleaned.match(ALCOHOL_RE);
      report.check("P2", "E1", `Do or Drink Zero-Alcohol ${label} DOM has no alcohol/shot copy`, !m, m ? `matched "${m[0]}"` : "clean");
      if (/do\s+or\s+drink/i.test(domTxt)) {
        // Documented brand chrome (Pass 1 QA-DOD-02) - informational only
        report.note(`Zero-Alcohol ${label} preserves game brand title "Do or Drink" (documented QA-DOD-02)`);
      }
    }

    // Normal mode (nonAlcoholMode: false) waiting copy should reference shot, not "take the penalty" (Pass 2 P3-1)
    await returnToLobby(host, all);
    host.send({
      type: "room:start_game",
      gameId: "doordrink",
      config: { packIds: [ddZeroPack.id], roundCount: 6, turnSeconds: 30, nonAlcoholMode: false, includeTableCards: false },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("card_active", 6000)));
    await sleep(250);
    const nonSpotPage = host.view?.spotlightPlayerId === seats[0].participantId ? guestPhone.page : hostPhone.page;
    const normalDom = await nonSpotPage.evaluate(() => document.body.innerText);
    report.check("P2", "E1", "Do or Drink normal mode does not use Zero-Alcohol 'take the penalty' waiting copy", !/take the penalty/i.test(normalDom), normalDom.slice(0, 140));
    await returnToLobby(host, all);

    /* ================================================================== */
    /* E2: Edition Scoping (Banter Global + NPAT Classic + Setup copy)    */
    /* ================================================================== */
    // Load all builtin banter packs to map prompts -> packId
    const banterPackMetas = (await listPacks("banter")).filter((p) => p.isBuiltin);
    const naijaBanterPrompts = new Set();
    for (const pm of banterPackMetas) {
      if (/naija/i.test(pm.category)) {
        const full = await getPack(pm.id);
        for (const it of full.items || []) naijaBanterPrompts.add(String(it.prompt || "").trim());
      }
    }

    // Check Banter SetupPanel with Global edition selected + 5p clash summary + 4p duels hint
    await hostPhone.page.locator('button[aria-pressed]').filter({ hasText: "Banter Battle" }).first().click();
    await hostPhone.page.waitForSelector("text=GM editable", { timeout: 8000 });
    await sleep(500);

    // Click Global edition filter pill in Banter SetupPanel (Step 1), then step through to final summary step
    const globalPill = hostPhone.page.locator("button").filter({ hasText: /^Global/i }).first();
    if (await globalPill.count()) {
      await globalPill.click();
      await sleep(300);
      // Advance to the final step so the summary estimate strip renders
      for (let i = 0; i < 4; i += 1) {
        const nextBtn = hostPhone.page.locator('[data-setup-nav="next"]').first();
        if (!(await nextBtn.count())) break;
        await nextBtn.click();
        await sleep(200);
      }
      const setupTxt = await hostPhone.page.evaluate(() => document.body.innerText);
      // Verify estimate/copy does not say "Naija banter" when Global-only is selected (Pass 5)
      report.check(
        "P2",
        "E2",
        "Banter SetupPanel with Global edition selected does not say 'Naija banter'",
        !/minutes of naija banter/i.test(setupTxt),
        (setupTxt.match(/.{0,30}naija.{0,30}/i) || ["clean"])[0],
      );
      // With 5 players & default 3 rounds in Auto/Duels mode, summary must say 5 clashes (2×2 + 1 finale), never stale '4 clashes'
      report.check(
        "P2",
        "E2",
        "Banter 5-player 3-round setup summary shows '5 clashes' (never incorrect '4 clashes')",
        /\b5 clashes\b/i.test(setupTxt) && !/\b4 clashes\b/i.test(setupTxt),
        (setupTxt.match(/.{0,30}\d+\s+clash.{0,30}/i) || ["none"])[0],
      );
    }

    // Check Banter rules bullet vs Clean Sweep math (known Pass-17..24 P3)
    const rulesBtn = hostPhone.page.locator('button[aria-label^="? Rules for"]').first();
    if (await rulesBtn.count()) {
      await rulesBtn.click();
      await hostPhone.page.waitForSelector('div[role="dialog"]', { timeout: 4000 });
      await sleep(250);
      const rulesTxt = await hostPhone.page.locator('div[role="dialog"]').first().innerText();
      if (/Grand Finale doubles everything/i.test(rulesTxt)) {
        report.finding("P3", "E2", "Banter rules bullet says 'Grand Finale doubles everything' while Clean Sweep +250 is not doubled (known Pass-17..24 P3)", rulesTxt.match(/.*doubles everything.*/i)?.[0] || "");
      } else {
        report.pass("E2", "Banter rules bullet matches Clean Sweep non-doubled math");
      }
      await hostPhone.page.keyboard.press("Escape").catch(() => {});
      await sleep(250);
    }

    // Start Banter with ONLY builtin-banter-global (standard only!) -> round 2 finale MUST draw from Global Grand Finale, NEVER Naija (Pass 12)
    host.send({
      type: "room:start_game",
      gameId: "banter",
      config: {
        packIds: ["builtin-banter-global"],
        roundCount: 2,
        writeSeconds: 35,
        voteSeconds: 20,
        matchupMode: "all_in",
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    await sleep(250);
    const banterIntroDom = await hostPhone.page.evaluate(() => document.body.innerText);
    const banterIntroTv = await tvPage.page.evaluate(() => document.body.innerText);
    report.check(
      "P2",
      "E2",
      "Banter Global-only intro (phone & TV) has no hardcoded 'Naija' copy",
      !/\bnaija\b/i.test(banterIntroDom) && !/\bnaija\b/i.test(banterIntroTv),
      `phone=${(banterIntroDom.match(/.{0,25}naija.{0,25}/i) || ["clean"])[0]} tv=${(banterIntroTv.match(/.{0,25}naija.{0,25}/i) || ["clean"])[0]}`,
    );

    // Round 1 (standard) -> submit all blank to ALSO test E4 (all-blank voting) -> reveal -> Round 2 (finale fallback)
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("writing", 6000)));
    const r1Prompt = String(host.view?.myPrompts?.[0]?.prompt?.prompt || "").trim();
    report.check("P2", "E2", "Banter Global-only R1 prompt is not from a Naija pack", !naijaBanterPrompts.has(r1Prompt), r1Prompt.slice(0, 70));

    // Close R1 writing with all captions blank -> check E4 (all-blank voting canVote)
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("voting", 6000)));
    await sleep(150);
    const allBlank = (host.view?.voting?.captions || []).every((c) => c.isBlank);
    if (allBlank && host.view?.voting?.canVote === true) {
      report.finding("P3", "E4", "Banter all-blank voting still sets voting.canVote=true when all captions are blank (known Pass-18..24 P3)");
    } else if (allBlank) {
      report.pass("E4", "Banter all-blank voting sets canVote=false");
    }
    // Advance through R1 voting -> reveal -> round_scores -> R2 (Grand Finale!)
    host.action({ type: "gm_next" });
    await host.waitPhase("matchup_reveal", 5000);
    host.action({ type: "gm_next" });
    await host.waitPhase("round_scores", 5000);
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("writing", 6000)));
    const r2Prompt = String(host.view?.myPrompts?.[0]?.prompt?.prompt || "").trim();
    report.check(
      "P2",
      "E2",
      "Banter Global-only Grand Finale fallback draws Global prompt (never Naija)",
      host.view?.roundType === "final" && !naijaBanterPrompts.has(r2Prompt) && !/\b(jollof|danfo|lagos|naija|owambe)\b/i.test(r2Prompt),
      `roundType=${host.view?.roundType} prompt="${r2Prompt.slice(0, 70)}"`,
    );
    await returnToLobby(host, all);

    // NPAT Classic edition setup header must not hardcode "Naija notebook race" (Pass 6)
    await hostPhone.page.locator('button[aria-pressed]').filter({ hasText: "Name · Place" }).first().click();
    await hostPhone.page.waitForSelector("text=GM editable", { timeout: 8000 });
    await sleep(400);
    const classicPill = hostPhone.page.locator("button").filter({ hasText: /^Classic/i }).first();
    if (await classicPill.count()) {
      await classicPill.click();
      await sleep(300);
      const step1Txt = await hostPhone.page.evaluate(() => document.body.innerText);
      const nextBtn = hostPhone.page.locator('[data-setup-nav="next"]').first();
      if (await nextBtn.count()) {
        await nextBtn.click();
        await sleep(250);
      }
      const step2Txt = await hostPhone.page.evaluate(() => document.body.innerText);
      const npatSetupTxt = `${step1Txt}\n${step2Txt}`;
      report.check("P2", "E2", "NPAT Classic edition setup header does not hardcode 'Naija notebook race'", !/naija notebook race/i.test(npatSetupTxt));
    }
    const npatBackBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
    if (await npatBackBtn.count()) {
      await npatBackBtn.click();
      await hostPhone.page.waitForSelector("text=At the Table", { timeout: 5000 }).catch(() => {});
    }

    /* ================================================================== */
    /* E3: Vocabulary & State Copy Checks                                 */
    /* ================================================================== */

    // 1. Debate: zero-vote verdict stamp must be neutral "NO VOTES CAST" (not "NOT BUYING IT"),
    //    and judging copy uses "Not Buying It" (no stale "VALID OR CAP?" header)
    host.send({
      type: "room:start_game",
      gameId: "debate",
      config: {
        packIds: ["builtin-debate-controversial"],
        mode: "solo",
        useRoomTeams: false,
        roundCount: 1,
        speakDurationSec: 30,
        judgeDurationSec: 20,
        autoAdvanceOnAllStances: true,
        autoAdvanceOnAllJudged: true,
        difficultyFilter: "all",
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("stance", 6000)));
    for (const c of [host, ...guests]) c.action({ type: "pick_stance", stance: "agree" });
    await Promise.all(all.map((c) => c.waitPhase("speaking", 6000)));
    host.action({ type: "gm_next", expectedPhase: "speaking" });
    await Promise.all(all.map((c) => c.waitPhase("judging", 6000)));
    await sleep(250);
    const voterPage = host.view?.currentSpeaker?.speakerParticipantId === seats[1].participantId ? hostPhone.page : guestPhone.page;
    const judgeDom = await voterPage.evaluate(() => document.body.innerText);
    const judgeTv = await tvPage.page.evaluate(() => document.body.innerText);
    report.check(
      "P2",
      "E3",
      "Debate judging screen vote CTA uses 'Not Buying It' vocabulary",
      /not buying it/i.test(judgeDom),
      judgeDom.replace(/\s+/g, " ").slice(0, 120),
    );
    if (/valid or cap/i.test(judgeDom) || /valid or cap/i.test(judgeTv)) {
      report.finding("P3", "E3", "Debate judging header chip still uses 'VALID OR CAP?' slang alongside Valid / Not Buying It (known Pass-2 DEBATE-COPY-01 P3)");
    } else {
      report.pass("E3", "Debate judging header uses consistent Valid / Not Buying It copy");
    }
    // Advance judging with 0 votes -> zero-vote verdict check (0 pts awarded is P2; neutral stamp vs PARTIAL VOTE is P3 DEB-01)
    host.action({ type: "gm_next", expectedPhase: "judging" });
    await Promise.all(all.map((c) => c.waitPhase("verdict", 6000)));
    await sleep(350);
    const verdictDom = await hostPhone.page.evaluate(() => document.body.innerText);
    const verdictTv = await tvPage.page.evaluate(() => document.body.innerText);
    report.check(
      "P2",
      "E3",
      "Debate zero-vote verdict awards 0 points and does not pass",
      host.view?.verdict?.totalVotes === 0 && host.view?.verdict?.pointsAwarded === 0 && host.view?.verdict?.passed === false,
      JSON.stringify({ total: host.view?.verdict?.totalVotes, pts: host.view?.verdict?.pointsAwarded, passed: host.view?.verdict?.passed }),
    );
    if (/partial vote.*not buying it/i.test(verdictDom) || /partial vote.*not buying it/i.test(verdictTv)) {
      report.finding("P3", "E3", "Debate zero-vote verdict stamp reads 'PARTIAL VOTE · NOT BUYING IT' instead of neutral 'NO VOTES CAST' (known Pass-3 DEB-01 P3)");
    } else {
      report.pass("E3", "Debate zero-vote verdict stamp uses neutral 'NO VOTES CAST'");
    }
    await returnToLobby(host, all);

    // 2. NPAT paused review static hint (Pass 11 P3)
    host.send({
      type: "room:start_game",
      gameId: "npat",
      config: { packId: "builtin-npat-classic", roundCount: 3, writeSeconds: 30, reviewSeconds: 30, allowGroupVeto: true },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "advance_phase" });
    await Promise.all(all.map((c) => c.waitPhase("writing", 10000)));
    const npatLetter = host.view.roundLetter;
    const npatCat0 = host.view.categories[0].id;
    host.action({ type: "lock_in", answers: { [npatCat0]: `${npatLetter}lpha` } });
    host.action({ type: "advance_phase" });
    await Promise.all(all.map((c) => c.waitPhase("review", 6000)));
    host.action({ type: "pause_timer" });
    await host.waitView((v) => v.paused === true, 4000);
    await sleep(250);
    const npatPausedDom = await guestPhone.page.evaluate(() => document.body.innerText);
    report.check(
      "P2",
      "E3",
      "NPAT paused review displays paused indicator and hides/disables Challenge button",
      /paused/i.test(npatPausedDom) && (await guestPhone.page.locator('button:has-text("Challenge")').count()) === 0,
    );
    await returnToLobby(host, all);

    // 3. Trivia moderating GM leaderboard pluralization ("1 player", not "1 players") (Pass 8 P3)
    const modRoom = await setupRoomTable(tracker, {
      tag: "M",
      roomName: "QA Scan Plural Table",
      names: ["ModHost", "Solo1", "Solo2"],
      stage: false,
    });
    modRoom.host.send({ type: "room:set_gm_mode", gmMode: "moderating" });
    await modRoom.host.waitFor((c) => c.self?.gmMode === "moderating", 4000);
    const modPhone = await openPhone(browser, tracker, { path: `/room/${modRoom.roomCode}`, session: modRoom.seats[0], theme: "riso", label: "copy-mod-trivia", bag });
    await modPhone.page.waitForSelector("text=At the Table", { timeout: 8000 });
    modRoom.host.send({
      type: "room:start_game",
      gameId: "trivia",
      config: {
        packIds: ["builtin-trivia-general"],
        subcategories: [],
        questionCount: 1,
        timePerQuestionSec: 20,
        mode: "teams",
        useRoomTeams: false,
        teamCount: 2,
      },
    });
    await modRoom.host.waitPhase("intro", 5000);
    modRoom.host.action({ type: "gm_next" });
    await modRoom.host.waitPhase("question", 5000);
    modRoom.host.action({ type: "gm_next" });
    await modRoom.host.waitPhase("reveal", 5000);
    modRoom.host.action({ type: "gm_next" });
    await modRoom.host.waitView((v) => v.phase === "leaderboard" || v.phase === "podium", 5000);
    await sleep(300);
    const modLbDom = await modPhone.page.evaluate(() => document.body.innerText);
    report.check("P2", "E3", "Trivia moderating GM 1-member squad does not render '1 players'", !/\b1 players\b/i.test(modLbDom));
    await modPhone.ctx.close();

    // 4. Nawho aborted-defend rejoin copy (Pass 3 / Pass 18 P3)
    host.send({
      type: "room:start_game",
      gameId: "nawho",
      config: { packIds: ["builtin-nawho-global"], roundCount: 5, voteSeconds: 20, defendSeconds: 20, allowSelfVote: false },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("voting", 6000)));
    // Everyone votes for CopyP5 so CopyP5 is sole crowned winner
    const p5Id = seats[4].participantId;
    for (const c of [host, guests[0], guests[1], guests[2]]) {
      c.action({ type: "cast_vote", targetId: p5Id });
    }
    guests[3].action({ type: "cast_vote", targetId: seats[0].participantId });
    await Promise.all(all.map((c) => c.waitPhase("reveal", 6000)));
    await sleep(200);
    if (host.view?.defend?.active) {
      // Disconnect sole winner CopyP5 mid-defend -> defend spotlight aborts
      guests[3].close();
      await host.waitView((v) => v.defend?.active === false, 5000);
      await sleep(250);
      // Reconnect CopyP5
      const p5Back = tracker.trackClient(new RoomClient("CopyP5Back", roomCode, seats[4].deviceToken));
      await p5Back.connect();
      await sleep(300);
      const afterRejoinDom = await hostPhone.page.evaluate(() => document.body.innerText);
      if (/survived the defen/i.test(afterRejoinDom)) {
        report.finding("P3", "E3", "Nawho aborted defend spotlight copy flips to 'survived the defence' after winner rejoins (known Pass-3/18 P3)");
      } else {
        report.pass("E3", "Nawho aborted defend spotlight copy stays aborted after winner rejoins");
      }
    }
    await returnToLobby(host, all.filter((c) => !c.closed));

    // Tier-2 adapter hooks for games not covered by the inline copy blocks.
    // Use a fresh live table so future adapters never inherit sockets closed by the inline checks above.
    const copyManifests = await discoverGames();
    const copyAdapters = await loadAdapters();
    const copyHookGames = copyManifests.filter((m) => typeof copyAdapters.get(m.id)?.copy === "function");
    if (copyHookGames.length > 0) {
      const hookTable = await setupRoomTable(tracker, {
        tag: "C",
        roomName: "QA Scan Copy Hooks",
        names: ["CopyHookHost", "CopyHookP2", "CopyHookP3", "CopyHookP4", "CopyHookP5"],
        stage: true,
      });
      const hookHostPhone = await openPhone(browser, tracker, { path: `/room/${hookTable.roomCode}`, session: hookTable.seats[0], theme: "riso", label: "copy-hook-host", bag });
      const hookGuestPhone = await openPhone(browser, tracker, { path: `/room/${hookTable.roomCode}`, session: hookTable.seats[1], theme: "clubhouse", label: "copy-hook-guest", bag });
      const hookTvPage = await openStage(browser, tracker, { roomCode: hookTable.roomCode, theme: "riso", label: "copy-hook-stage", bag });
      await hookHostPhone.page.waitForSelector("text=At the Table", { timeout: 10000 }).catch(() => {});
      for (const m of copyHookGames) {
        await copyAdapters.get(m.id).copy({
          roomCode: hookTable.roomCode, seats: hookTable.seats, host: hookTable.host, guests: hookTable.guests, stage: hookTable.stage, all: hookTable.all,
          tracker, browser, report, hostPhone: hookHostPhone, guestPhone: hookGuestPhone, tvPage: hookTvPage, returnToLobby, sleep, manifest: m,
        });
      }
      await hookHostPhone.ctx.close().catch(() => {});
      await hookGuestPhone.ctx.close().catch(() => {});
      await hookTvPage.ctx.close().catch(() => {});
    }

    reportPageHygiene(bag, report, "H1");
  } finally {
    await tracker.cleanup();
    if (browser) await browser.close();
  }

  return report.finish();
}
