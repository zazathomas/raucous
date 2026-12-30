import { TOKEN_50, PACK_CAT_58 } from "../lib/stress.mjs";
import { sleep } from "../lib/config.mjs";
import { RoomClient } from "../lib/ws.mjs";
import { assertNoSecretLeak, assertPauseRejects } from "../lib/auditors.mjs";

export default {
  id: "nawho",
  stressItems: [{ id: "ql-nw-1", prompt: `Most likely to say ${TOKEN_50} at dinner?`, category: PACK_CAT_58, spice: "chaos" }],
  async layout(ctx) {
    const { host, guests, seats, packs, hostPhone, auditLiveScreens, returnToLobby, sleep } = ctx;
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
    for (const c of [host, guests[0], guests[2], guests[3]]) {
      c.action({ type: "cast_vote", targetId: c === host ? seats[1].participantId : seats[0].participantId });
    }
    await host.waitPhase("reveal", 5000);
    host.action({ type: "gm_end_game" });
    await host.waitPhase("podium", 5000);
    await sleep(400);
    await auditLiveScreens("Nawho podium", { phones: [{ page: hostPhone.page, label: "host", blowoutSeverity: "P3" }] });
    await returnToLobby(host, ctx.all);
  },

  async secrets(ctx) {
    const { seats, host, modGm, alice, bola, chidi, stage, all, report, returnToLobby } = ctx;

    host.send({
      type: "room:start_game",
      gameId: "nawho",
      config: {
        packIds: ["builtin-nawho-global"],
        roundCount: 5,
        voteSeconds: 30,
        defendSeconds: 15,
        allowSelfVote: false,
      },
    });
    await Promise.all(all.map((c) => c.waitPhase("intro", 6000)));
    const marks = Object.fromEntries(all.map((c) => [c.label, c.markFrameIndex()]));
    host.action({ type: "gm_next" });
    await Promise.all(all.map((c) => c.waitPhase("voting", 6000)));
    const chidiId = seats.find((s) => s.nickname === "Chidi").participantId;
    alice.action({ type: "cast_vote", targetId: chidiId });
    await modGm.waitView((v) => (v.moderatorTally?.totalVotes || 0) >= 1, 4000);
    await sleep(150);

    for (const viewer of [host, bola, chidi, stage]) {
      assertNoSecretLeak(
        viewer,
        {
          fromIndex: marks[viewer.label],
          phases: ["voting"],
          forbiddenKeys: ["moderatorTally", "reveal"],
          customCheck: (v) => (v.myVoteTargetId !== null ? `unexpected myVoteTargetId=${v.myVoteTargetId}` : null),
        },
        report,
        `Nawho voting secrecy [${viewer.label}]`,
      );
    }
    report.check(
      "P2",
      "B1",
      "Nawho moderating GM sees live moderatorTally",
      modGm.view?.moderatorTally?.totalVotes === 1 && modGm.view?.moderatorTally?.votes?.[0]?.targetId === chidiId,
    );

    await returnToLobby(host, all);
  },

  async guards(ctx) {
    const { seats, host, p2, p3, p4, all, report, returnToLobby } = ctx;

    host.send({
      type: "room:start_game",
      gameId: "nawho",
      config: {
        packIds: ["builtin-nawho-chill"],
        roundCount: 5,
        voteSeconds: 30,
        defendSeconds: 15,
        allowSelfVote: false,
      },
    });
    await host.waitPhase("intro", 5000);

    // Non-GM (p2) cannot advance the game with gm_next
    const beforePhase = host.view?.phase;
    const nonGmErr = await p2.actExpectError({ type: "gm_next" });
    report.check(
      "P2",
      "C3",
      "Nawho non-GM gm_next is rejected",
      nonGmErr !== null && host.view?.phase === beforePhase,
      nonGmErr ? `err=${nonGmErr.code}:${nonGmErr.message}` : "no error returned",
    );

    host.action({ type: "gm_next" });
    await Promise.all([host, p2, p3, p4].map((c) => c.waitPhase("voting", 5000)));

    // Pause contract during voting: cast_vote rejected while paused, then succeeds after resume
    host.action({ type: "gm_pause_toggle" });
    await p2.waitView((v) => v.paused === true, 4000);
    await assertPauseRejects(
      p2,
      [{ name: "Nawho cast_vote", action: { type: "cast_vote", targetId: seats[0].participantId } }],
      () => ({ phase: host.view?.phase, votedCount: host.view?.votedCount }),
      report,
      "Nawho voting paused",
    );
    host.action({ type: "gm_pause_toggle" });
    await p2.waitView((v) => v.paused === false, 4000);

    const resumeTarget = seats[2].participantId;
    p2.action({ type: "cast_vote", targetId: resumeTarget });
    const hostSawVote = await host.waitView((v) => (v.votedCount || 0) >= 1, 4000);
    const p2TargetOk = await p2.waitView((v) => v.myVoteTargetId === resumeTarget, 2000);
    report.check(
      "P2",
      "C3",
      "Nawho cast_vote succeeds after timer resume",
      hostSawVote && p2TargetOk,
      `votedCount=${host.view?.votedCount} myVoteTargetId=${p2.view?.myVoteTargetId}`,
    );

    await returnToLobby(host, all);
  },

  async copy(ctx) {
    const { roomCode, seats, host, guests, all, hostPhone, tracker, report, returnToLobby } = ctx;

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
      // Restore the original CopyP5 client connection so the shared hook table stays live
      p5Back.close();
      await sleep(150);
      const frameMark = guests[3].frames.length;
      guests[3].closed = false;
      await guests[3].connect();
      await guests[3].waitFor((c) => c.frames.length > frameMark, 4000);
      await sleep(120);
    }
    await returnToLobby(host, all);
  },
};
