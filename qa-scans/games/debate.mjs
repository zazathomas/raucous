import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { sleep } from "../lib/config.mjs";
import { assertNoSecretLeak, assertDoubleTapAdvancesOnce, assertPauseRejects } from "../lib/auditors.mjs";

export default {
  id: "debate",
  stressItems: [
    { id: "ql-db-1", motion: `Resolved that ${TOKEN_50} should always wrap cleanly`, category: PACK_CAT_58, difficulty: "easy" },
  ],
  async layout(ctx) {
    const { host, guests, packs, hostPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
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
    await sleep(500);
    await auditLiveScreens("Debate verdict", { phones: [{ page: hostPhone.page, label: "host" }] });
    await returnToLobby(host, ctx.all);
  },

  async secrets(ctx) {
    const { seats, host, modGm, alice, bola, chidi, stage, all, byId, report, returnToLobby } = ctx;

    host.send({
      type: "room:start_game",
      gameId: "debate",
      config: {
        packIds: ["builtin-debate-controversial"],
        mode: "solo",
        useRoomTeams: false,
        roundCount: 1,
        speakDurationSec: 60,
        judgeDurationSec: 30,
        autoAdvanceOnAllStances: true,
        autoAdvanceOnAllJudged: false,
        difficultyFilter: "all",
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("stance", 6000)));
    const stanceMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    alice.action({ type: "pick_stance", stance: "agree" });
    await modGm.waitView((v) => v.lockedCount >= 1, 4000);
    await sleep(120);

    for (const viewer of [host, bola, chidi, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: stanceMarks[viewer.label],
          phases: ["stance"],
          forbiddenKeys: ["moderatorStances", "moderatorTally"],
          customCheck: (v) => {
            const leaked = (v.entities || []).filter((e) => e.stance !== null && e.entityId !== viewer.self?.participantId);
            return leaked.length > 0 ? `other entity stance leaked: ${JSON.stringify(leaked)}` : null;
          },
        },
        report,
        `Debate hidden stances [${viewer.label}]`,
      );
    }

    // Lock remaining stances -> speaking -> judging
    host.action({ type: "pick_stance", stance: "disagree" });
    bola.action({ type: "pick_stance", stance: "agree" });
    chidi.action({ type: "pick_stance", stance: "disagree" });
    await Promise.all(all.map((c) => c.waitPhase("speaking", 6000)));

    const curSpeakerId = host.view.currentSpeaker?.speakerParticipantId;
    const curSpeaker = byId.get(curSpeakerId);
    curSpeaker.action({ type: "finish_speaking" });
    await Promise.all(all.map((c) => c.waitPhase("judging", 6000)));

    const judgeMarks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    const voterId = host.view.eligibleVoterIds.find((id) => id !== seats[0].participantId);
    const voterClient = byId.get(voterId);
    voterClient.action({ type: "submit_verdict", vote: "valid" });
    await modGm.waitView((v) => v.votedCount >= 1, 4000);
    await sleep(120);

    for (const viewer of [host, curSpeaker, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: judgeMarks[viewer.label],
          phases: ["judging"],
          forbiddenKeys: ["moderatorTally", "verdict"],
        },
        report,
        `Debate judging unrevealed votes [${viewer.label}]`,
      );
    }
    report.check(
      "P2",
      "B1",
      "Debate moderating GM sees live moderatorTally during judging",
      modGm.view?.moderatorTally !== null && modGm.view?.moderatorTally?.validCount === 1,
    );

    await returnToLobby(host, all);
  },

  async guards(ctx) {
    const { host, p2, p3, p4, byId, all, hostPhone, report, returnToLobby } = ctx;

    host.send({
      type: "room:start_game",
      gameId: "debate",
      config: {
        packIds: ["builtin-debate-controversial", "builtin-debate-occupations"],
        mode: "solo",
        useRoomTeams: false,
        roundCount: 1,
        speakDurationSec: 60,
        judgeDurationSec: 30,
        autoAdvanceOnAllStances: true,
        autoAdvanceOnAllJudged: true,
        difficultyFilter: "all",
      },
    });
    await host.waitPhase("stance", 5000);
    await sleep(200);

    // Stale expectedPhase is no-op
    host.action({ type: "gm_next", expectedPhase: "verdict" });
    await sleep(200);
    report.check("P2", "C1", "Debate stale gm_next(expectedPhase=verdict) is a silent no-op", host.view?.phase === "stance");

    // Raw-WS double gm_skip_topic: must stay in stance (P2); cosmetic double-draw without debounce is known Pass-12/13 P3
    const topic0 = host.view?.topic?.id;
    const seenTopics = new Set([topic0]);
    const startFrameIdx = host.markFrameIndex();
    host.action({ type: "gm_skip_topic" });
    host.action({ type: "gm_skip_topic" });
    await sleep(450);
    for (const f of host.rawFrames.slice(startFrameIdx)) {
      const tid = f.msg?.view?.topic?.id;
      if (tid) seenTopics.add(tid);
    }
    report.check("P2", "C1", "Debate raw-WS double gm_skip_topic stays in stance phase", host.view?.phase === "stance", `phase=${host.view?.phase}`);
    if (seenTopics.size > 2) {
      report.finding(
        "P3",
        "C1",
        "Debate raw-WS double gm_skip_topic draws 2 topics without server debounce (known Pass-12/13 P3)",
        `distinctTopicsSeen=${seenTopics.size}`,
      );
    } else {
      report.pass("C1", "Debate raw-WS double gm_skip_topic debounced to 1 topic draw");
    }

    // Lock stances -> speaking -> UI double-tap "Done — Open Validity Vote" must stop in judging
    for (const c of [host, p2, p3, p4]) c.action({ type: "pick_stance", stance: "agree" });
    await host.waitPhase("speaking", 5000);
    await sleep(450);
    const openJudgeBtn = hostPhone.page.locator('button:has-text("Open Validity Vote"), button:has-text("Open Judging"), button:has-text("End Speech")').first();
    if (await openJudgeBtn.count()) {
      await assertDoubleTapAdvancesOnce(
        hostPhone.page,
        openJudgeBtn,
        {
          getSnapshot: () => ({ phase: host.view?.phase }),
          isSingleAdvance: (b, a) => b.phase === "speaking" && a.phase === "judging",
          driftPx: 8,
          gapMs: 55,
          settleMs: 450,
        },
        report,
        "Debate speaking->judging rapid double-tap does not skip judging",
      );
    } else {
      host.action({ type: "gm_next", expectedPhase: "speaking" });
      await host.waitPhase("judging", 5000);
    }

    // C3: Debate paused judging MUST reject submit_verdict and set canVote=false (Pass 14)
    host.action({ type: "gm_pause_toggle" });
    const voterId = host.view.eligibleVoterIds[0];
    const voter = byId.get(voterId);
    await Promise.all([host, voter].map((c) => c.waitView((v) => v.paused === true, 4000)));
    report.check("P2", "C3", "Debate paused judging sets voter canVote=false", voter.view?.canVote === false, `canVote=${voter.view?.canVote}`);
    await assertPauseRejects(
      voter,
      [{ name: "Debate submit_verdict", action: { type: "submit_verdict", vote: "valid" } }],
      () => ({ phase: host.view?.phase, votedCount: host.view?.votedCount }),
      report,
      "Debate judging paused",
    );

    await returnToLobby(host, all);
  },

  async copy(ctx) {
    const { seats, host, guests, all, hostPhone, guestPhone, tvPage, report, returnToLobby } = ctx;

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
  },
};
