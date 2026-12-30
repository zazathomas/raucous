import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { listPacks, getPack } from "../lib/api.mjs";
import { sleep } from "../lib/config.mjs";
import { assertNoSecretLeak } from "../lib/auditors.mjs";

export default {
  id: "banter",
  stressItems: [
    { id: "ql-bn-1", prompt: `Caption when ${TOKEN_50} shows up`, category: PACK_CAT_58, roundType: "standard" },
    { id: "ql-bn-2", prompt: `Grand finale caption for ${TOKEN_50}`, category: PACK_CAT_58, roundType: "final" },
  ],
  async layout(ctx) {
    const { host, guests, packs, hostPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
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
    await returnToLobby(host, ctx.all);
  },

  async secrets(ctx) {
    const { host, alice, bola, chidi, stage, all, report, returnToLobby } = ctx;

    host.send({
      type: "room:start_game",
      gameId: "banter",
      config: {
        packIds: ["builtin-banter-global", "builtin-banter-global-final"],
        roundCount: 2,
        writeSeconds: 45,
        voteSeconds: 30,
        matchupMode: "all_in",
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("writing", 6000)));

    const writeMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    const banterSecret = "QASECRET_BANTER_CAPTION_9911";
    alice.action({ type: "submit_caption", text: banterSecret });
    await sleep(250);

    for (const viewer of [host, bola, chidi, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: writeMarks[viewer.label],
          phases: ["writing"],
          forbiddenSubstrings: [banterSecret],
        },
        report,
        `Banter writing caption secrecy [${viewer.label}]`,
      );
    }

    // Submit remaining captions -> voting; verify anonymous captions (no authorId/authorName)
    const voteMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    host.action({ type: "submit_caption", text: "Host witty punchline" });
    bola.action({ type: "submit_caption", text: "Bola witty punchline" });
    chidi.action({ type: "submit_caption", text: "Chidi witty punchline" });
    await Promise.all(all.map((c) => c.waitPhase("voting", 6000)));
    await sleep(150);

    for (const viewer of [host, alice, bola, chidi, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: voteMarks[viewer.label],
          phases: ["voting"],
          customCheck: (v) => {
            const caps = v.voting?.captions || [];
            for (const cap of caps) {
              if ("authorId" in cap || "authorName" in cap || "participantId" in cap) {
                return `voting caption leaked author metadata: ${Object.keys(cap).join(",")}`;
              }
            }
            return null;
          },
        },
        report,
        `Banter voting caption anonymity [${viewer.label}]`,
      );
    }

    await returnToLobby(host, all);
  },

  async guards(ctx) {
    const { seats, host, p2, p3, p4, all, report, returnToLobby } = ctx;

    /* ================================================================ */
    /* C3 + C4: BANTER — pause holds on disconnect + All-In Clean Sweep */
    /* ================================================================ */
    host.send({
      type: "room:start_game",
      gameId: "banter",
      config: { packIds: ["builtin-banter-global", "builtin-banter-global-final"], roundCount: 2, writeSeconds: 45, voteSeconds: 30, matchupMode: "all_in" },
    });
    await host.waitPhase("intro", 5000);
    host.action({ type: "gm_next" });
    await host.waitPhase("writing", 5000);
    host.action({ type: "submit_caption", text: "Host punchline one" });
    p2.action({ type: "submit_caption", text: "P2 punchline two" });
    p3.action({ type: "submit_caption", text: "P3 punchline three" });
    await sleep(200);
    // Pause while 1 writer (p4) hasn't submitted, then disconnect p4 -> MUST NOT auto-advance! (Pass 6)
    host.action({ type: "gm_pause_toggle" });
    await host.waitView((v) => v.paused === true, 4000);
    p4.close();
    await sleep(500);
    report.check("P2", "C3", "Banter disconnect while paused does not auto-advance writing phase", host.view?.phase === "writing" && host.view?.paused === true, `phase=${host.view?.phase} paused=${host.view?.paused}`);
    host.action({ type: "gm_pause_toggle" });
    await host.waitView((v) => v.paused === false, 4000);
    // Note Pass 15/24 P3: resume after paused disconnect stays in writing until GM advances
    await sleep(250);
    if (host.view?.phase === "writing") {
      report.finding("P3", "C3", "Banter resume after paused writer disconnect does not auto-advance (known Pass-15..24 P3)");
      host.action({ type: "gm_next" });
    }
    await host.waitPhase("voting", 5000);
    // C4: Banter All-In Clean Sweep reachable when all other players vote for Host's caption (Pass 6)
    const hostCapId = host.view?.voting?.captions?.find((c) => c.isOwn)?.captionId;
    const p2CapId = p2.view?.voting?.captions?.find((c) => c.isOwn)?.captionId;
    p2.action({ type: "vote_caption", captionId: hostCapId });
    p3.action({ type: "vote_caption", captionId: hostCapId });
    // Host votes for p2? No, to test Clean Sweep on Host, if host doesn't vote or if 2/2 cast votes go to Host...
    // Wait: author can't vote for own caption! So in 3-player All-In, Host votes for P2 unless clean sweep checks votes on non-self.
    // Let's close voting with 2/2 votes cast for Host to confirm clean sweep triggers when all cast votes go to one caption!
    await sleep(200);
    host.action({ type: "gm_next" });
    await host.waitPhase("matchup_reveal", 5000);
    const hostEntry = (host.view?.matchupReveal?.entries || []).find((e) => e.authorId === seats[0].participantId);
    report.check(
      "P2",
      "C4",
      "Banter All-In Clean Sweep bonus triggers when all cast votes land on one caption",
      hostEntry?.isCleanSweep === true && (hostEntry?.knockoutBonus || 0) > 0,
      JSON.stringify({ isCleanSweep: hostEntry?.isCleanSweep, knockoutBonus: hostEntry?.knockoutBonus, votes: hostEntry?.voteCount }),
    );

    // Reconnect p4 on the same client so the shared hook table stays live for later adapters
    const p4FrameMark = p4.frames.length;
    p4.closed = false;
    await p4.connect();
    await p4.waitFor((c) => c.frames.length > p4FrameMark, 4000);
    await sleep(120);
    await returnToLobby(host, all);
  },

  async copy(ctx) {
    const { host, all, hostPhone, tvPage, report, returnToLobby } = ctx;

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

    // Return hostPhone cleanly to the Lobby before starting the game over WS
    const banterBackBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
    if (await banterBackBtn.count()) {
      await banterBackBtn.click();
      await hostPhone.page.waitForSelector("text=At the Table", { timeout: 5000 }).catch(() => {});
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
  },
};
