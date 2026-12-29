import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { setupRoomTable } from "../lib/ws.mjs";
import { openPhone } from "../lib/browser.mjs";
import { sleep } from "../lib/config.mjs";
import { assertSecretGateLocked } from "../lib/auditors.mjs";

export default {
  id: "imposter",
  inlineCoverage: ["secrets", "guards", "copy"],
  stressItems: [
    { id: "ql-im-1", word: TOKEN_50, category: PACK_CAT_58, difficulty: "easy", hint: "UnbrokenHintTokenTwentyFiveChars" },
    { id: "ql-im-2", word: "SecondUnbrokenImposterWordFortyCharsLong", category: PACK_CAT_58, difficulty: "easy", hint: "HintTwo" },
  ],
  async layout(ctx) {
    const { host, guests, packs, hostPhone, modPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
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
    await returnToLobby(host, ctx.all);
  },

/**
   * P0B class regression: a secret reveal card must be shielded by default, Ready/ack must be
   * locked until a fresh peek, and a server deal-version change must automatically re-shield
   * and re-lock the gate (never flash the new secret or bypass peek-to-ready).
   */
  async regressionSecretReset({ report, tracker, browser, bag }) {
    const table = await setupRoomTable(tracker, {
      tag: "R",
      roomName: "QA Secret Gate Class Table",
      names: ["ShieldHost", "ShieldP2", "ShieldP3", "ShieldP4"],
      stage: false,
    });
    const { roomCode, seats, host } = table;
    const phone = await openPhone(browser, tracker, { path: `/room/${roomCode}`, session: seats[0], theme: "riso", label: "regression-secret", bag });
    try {
      await phone.page.waitForSelector("text=At the Table", { timeout: 10000 });
      host.send({
        type: "room:start_game",
        gameId: "imposter",
        config: {
          packIds: ["builtin-imposter-everyday"],
          roundCount: 2,
          imposterCount: 1,
          showImposterCategoryHint: true,
          impostersKnowEachOther: true,
          discussionDurationSec: 60,
          voteDurationSec: 30,
          autoRevealOnAllVoted: false,
          difficultyFilter: "all",
        },
      });
      await host.waitPhase("roles", 5000);
      await sleep(400);
      const markersFor = (view) => {
        const m = [];
        if (view?.mySecretWord) m.push(view.mySecretWord);
        if (view?.myRole === "imposter") {
          m.push("YOU ARE THE IMPOSTER");
          m.push("Blend in. Listen close. Survive the vote.");
        }
        return m;
      };
      const firstMarkers = markersFor(host.view);
      const revealRe = /reveal|peek/i;
      const readyRe = /ready/i;
      await assertSecretGateLocked(phone.page, report, "Secret reveal gate before first peek (class P0B)", {
        secretMarkers: firstMarkers,
        revealRegex: revealRe,
        readyRegex: readyRe,
      });
      const revealBtn = phone.page.locator("button").filter({ hasText: /Tap to Reveal Your Secret Role|Reveal My Card|Peek My Secret Card/i }).first();
      await revealBtn.click();
      await sleep(200);
      const readyBtn = phone.page.locator("button").filter({ hasText: /I've Seen My Role|Ready/i }).first();
      const enabledAfterPeek = (await readyBtn.count()) > 0 && (await readyBtn.isEnabled().catch(() => false));
      report.check("P1", "P0B", "Secret reveal gate unlocks Ready after a fresh peek (class P0B)", enabledAfterPeek, `readyEnabled=${enabledAfterPeek}`);

      const dvBefore = host.view?.dealVersion;
      host.action({ type: "gm_skip_round" });
      const redealt = await host.waitView((v) => typeof v?.dealVersion === "number" && v.dealVersion > dvBefore, 4000);
      await sleep(400);
      const combinedMarkers = [...new Set([...firstMarkers, ...markersFor(host.view)])];
      await assertSecretGateLocked(phone.page, report, "Secret reveal gate after deal-version change (class P0B)", {
        secretMarkers: combinedMarkers,
        revealRegex: revealRe,
        readyRegex: readyRe,
      });
      const revealBtn2 = phone.page.locator("button").filter({ hasText: /Tap to Reveal Your Secret Role|Reveal My Card|Peek My Secret Card/i }).first();
      await revealBtn2.click();
      await sleep(200);
      const readyBtn2 = phone.page.locator("button").filter({ hasText: /I've Seen My Role/i }).first();
      const readyEnabled2 = (await readyBtn2.count()) > 0 && (await readyBtn2.isEnabled().catch(() => false));
      report.check("P1", "P0B", "Secret reveal gate reopens cleanly after fresh peek post-redeal (class P0B)", redealt && readyEnabled2, `redealt=${redealt} readyEnabled=${readyEnabled2}`);
      if (readyEnabled2) await readyBtn2.click();
      await host.waitFor((c) => (c.view?.readyParticipantIds || []).includes(seats[0].participantId), 2500).catch(() => {});
      report.check("P1", "P0B", "Fresh peek allows ready/ack after deal-version change (class P0B)", (host.view?.readyParticipantIds || []).includes(seats[0].participantId), `ready=${JSON.stringify(host.view?.readyParticipantIds || [])}`);
    } finally {
      await phone.ctx.close().catch(() => {});
    }
  },
};
