import { PACK_CAT_58, TOKEN_50 } from "../lib/stress.mjs";
import { sleep } from "../lib/config.mjs";
import { assertNoSecretLeak, assertPauseRejects, assertUiHygiene } from "../lib/auditors.mjs";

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

const STRESS_PROMPTS = [
  {
    id: "ql-dd-1",
    prompt: `Sketch ${TOKEN_50} riding a bicycle`,
    decoys: [
      `A cyclist carrying ${TOKEN_50}`,
      `A bicycle painted like ${TOKEN_50}`,
      `A busy race through ${PACK_CAT_58}`,
    ],
    difficulty: "easy",
    tag: "QA Stress",
  },
  {
    id: "ql-dd-2",
    prompt: `A goat driving a danfo past ${TOKEN_50}`,
    decoys: [
      `A goat riding a bicycle past ${TOKEN_50}`,
      `A ram driving a keke past ${TOKEN_50}`,
      `A hen crossing a road near ${PACK_CAT_58}`,
    ],
    difficulty: "medium",
    tag: "Naija Stress",
  },
  {
    id: "ql-dd-3",
    prompt: `A masquerade taking a selfie near ${TOKEN_50}`,
    decoys: [
      `A masquerade chasing a taxi near ${TOKEN_50}`,
      `An auntie posing for a photo near ${TOKEN_50}`,
      `A crowd watching a dance at ${PACK_CAT_58}`,
    ],
    difficulty: "hard",
    tag: "Chaos",
  },
  {
    id: "ql-dd-4",
    prompt: `A chicken running a POS stand beside ${TOKEN_50}`,
    decoys: [
      `A chicken swiping a card beside ${TOKEN_50}`,
      `A goat running a suya stand beside ${TOKEN_50}`,
      `A parrot counting notes inside ${PACK_CAT_58}`,
    ],
    difficulty: "medium",
    tag: "Market",
  },
];

const QA_DRAWING = {
  strokes: [
    { c: 1, w: 1, p: [110, 170, 250, 270, 410, 210, 560, 390] },
    { c: 2, w: 2, p: [290, 540, 500, 630, 650, 510] },
  ],
};

const QA_DRAWING_ALT = {
  strokes: [
    { c: 3, w: 0, p: [140, 240, 340, 340, 540, 240, 700, 360] },
    { c: 4, w: 1, p: [260, 660, 480, 710, 670, 610] },
  ],
};

function qaDrawing(index = 0) {
  return index % 2 === 0 ? QA_DRAWING : QA_DRAWING_ALT;
}

function waitForTask(client, kind, timeoutMs = 6000) {
  return client.waitView((v) => v?.phase === kind && v?.myTask?.kind === kind, timeoutMs);
}

function actionForCurrentTask(client, caption = "A mysterious doodle", guessIndex = 0) {
  const task = client?.view?.myTask;
  if (!task) return null;
  if (task.kind === "draw" || task.kind === "redraw") {
    return { type: "submit_drawing", drawing: qaDrawing(0) };
  }
  if (task.kind === "interpret") {
    return { type: "submit_caption", caption };
  }
  return { type: "submit_guess", choiceIndex: guessIndex };
}

async function drawOnCanvas(page, canvasLocator) {
  if (!(await canvasLocator.count())) return false;
  await canvasLocator.scrollIntoViewIfNeeded().catch(() => {});
  const box = await canvasLocator.boundingBox();
  if (!box) return false;
  const paths = [
    [
      [0.16, 0.24],
      [0.34, 0.42],
      [0.56, 0.22],
      [0.76, 0.54],
    ],
    [
      [0.24, 0.72],
      [0.48, 0.56],
      [0.72, 0.8],
    ],
  ];
  for (const points of paths) {
    const [first, ...rest] = points;
    await page.mouse.move(box.x + box.width * first[0], box.y + box.height * first[1]);
    await page.mouse.down();
    for (const [nx, ny] of rest) {
      await page.mouse.move(box.x + box.width * nx, box.y + box.height * ny, { steps: 4 });
      await sleep(15);
    }
    await page.mouse.up();
    await sleep(100);
  }
  await sleep(140);
  return true;
}

function competingClients(host, guests) {
  return [host, ...guests].filter(
    (c) => c && !(c.self?.isGm && c.self?.gmMode === "moderating"),
  );
}

export default {
  id: "doodledrift",

  /**
   * Worst-case prompt items for layout stress (50-char tokens, 58-char category
   * decoys) and the 1-item custom pack isolation check (R1).
   */
  stressItems: STRESS_PROMPTS,

  /**
   * A1/A2/A3/A4/A5/A6: full 4-step playthrough briefing -> draw -> interpret ->
   * redraw -> identify -> premiere -> podium across host phone (Playing GM),
   * non-GM guest phone, moderating GM phone and Big Screen TV Stage in BOTH
   * themes, using real pointer/canvas drawing where possible + zero secret leaks
   * on Stage & non-GM phones during creation steps.
   */
  async layout(ctx) {
    const {
      host,
      guests,
      packs,
      hostPhone,
      guestPhone,
      modPhone,
      tvPage,
      auditLiveScreens,
      returnToLobby,
      all,
      report,
    } = ctx;
    const competing = competingClients(host, guests);
    await Promise.all(competing.map((c) => ensureConnected(c)));
    const nonGmGuest = guests[0] ?? competing.find((c) => c !== host);
    const packIds = packs?.doodledrift?.id ? [packs.doodledrift.id] : [];
    const captionsByParticipant = new Map(
      competing.map((c, idx) => [c.self.participantId, `QA Layout caption sentinel ${idx + 1}`]),
    );
    const stageMark = ctx.stage?.markFrameIndex?.() ?? 0;
    const guestMark = nonGmGuest?.markFrameIndex?.() ?? 0;

    host.send({
      type: "room:start_game",
      gameId: "doodledrift",
      config: {
        mode: "solo",
        drawSeconds: 60,
        interpretSeconds: 30,
        identifySeconds: 25,
        premiereBeatSeconds: 10,
        autoAdvancePremiere: false,
        packIds,
        useRoomTeams: false,
      },
    });
    await host.waitPhase("briefing", 6000);
    await Promise.all(competing.map((c) => c.waitPhase("briefing", 6000)));
    await sleep(350);

    await auditLiveScreens("Doodle Drift briefing", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        {
          page: hostPhone.page,
          label: "Start Sketching CTA",
          regex: /Start Sketching/i,
          foldSeverity: "P3",
        },
      ],
    });

    /* ------------------------------ draw ------------------------------ */
    host.action({ type: "gm_start" });
    await host.waitPhase("draw", 6000);
    await Promise.all(competing.map((c) => waitForTask(c, "draw", 6000)));
    await sleep(300);

    const prompts = competing.map((c) => c.view?.myTask?.prompt).filter(Boolean);
    const ownPrompt = nonGmGuest?.view?.myTask?.prompt ?? "";
    const rivalPrompts = competing
      .filter((c) => c !== nonGmGuest)
      .map((c) => c.view?.myTask?.prompt)
      .filter(Boolean);

    const readAllText = (page) =>
      page.evaluate(() => `${document.body.innerText || ""}\n${document.body.textContent || ""}`);
    const stageDrawText = await readAllText(tvPage.page);
    const guestDrawText = await readAllText(guestPhone.page);
    const modDrawText = await readAllText(modPhone.page);
    const stageDrawLeaks = prompts.filter((p) => stageDrawText.includes(p));
    const modDrawLeaks = prompts.filter((p) => modDrawText.includes(p));
    const guestRivalLeaks = rivalPrompts.filter((p) => guestDrawText.includes(p));

    report.check(
      "P1",
      "B1",
      "Doodle Drift draw phase TV Stage projection has myTask=null and no mod previews",
      ctx.stage?.view?.myTask === null && ctx.stage?.view?.modPreviews === null,
      JSON.stringify({
        myTask: ctx.stage?.view?.myTask,
        modPreviews: ctx.stage?.view?.modPreviews,
      }),
    );
    report.check(
      "P1",
      "B1",
      "Doodle Drift draw phase TV Stage DOM contains zero secret prompts",
      stageDrawLeaks.length === 0,
      `leaks=${JSON.stringify(stageDrawLeaks.slice(0, 2))}`,
    );
    report.check(
      "P1",
      "B1",
      "Doodle Drift draw phase Moderating GM phone DOM contains zero secret prompts",
      modDrawLeaks.length === 0,
      `leaks=${JSON.stringify(modDrawLeaks.slice(0, 2))}`,
    );
    report.check(
      "P1",
      "B1",
      "Doodle Drift draw phase non-GM guest phone DOM shows only its own prompt",
      ownPrompt.length > 0 && guestDrawText.includes(ownPrompt) && guestRivalLeaks.length === 0,
      `own=${guestDrawText.includes(ownPrompt)} rivalLeaks=${JSON.stringify(guestRivalLeaks.slice(0, 2))}`,
    );

    await auditLiveScreens("Doodle Drift draw", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
    });

    const drawCanvas = hostPhone.page.locator('canvas[aria-label="Sketch the secret prompt"]').first();
    const hostDrew = await drawOnCanvas(hostPhone.page, drawCanvas);
    const inkAfterDraw = await hostPhone.page.locator(".dd-ink-meter").first().innerText().catch(() => "");
    const drawSealBtn = hostPhone.page.locator('button:has-text("Seal Sketch")').first();
    let hostSealedDraw = false;
    if (await drawSealBtn.count()) {
      await drawSealBtn.click().catch(() => {});
      hostSealedDraw = await host
        .waitView((v) => v.phase === "draw" && v.myTask?.submitted === true, 5000)
        .catch(() => false);
    }
    report.check(
      "P2",
      "C1",
      "Doodle Drift host phone pointer drawing seals a valid sketch",
      hostDrew && /^[1-9]\d*\//.test(inkAfterDraw.trim()) && hostSealedDraw,
      `drew=${hostDrew} ink=${inkAfterDraw} sealed=${hostSealedDraw}`,
    );
    if (!hostSealedDraw) {
      host.action({ type: "submit_drawing", drawing: QA_DRAWING });
      await host.waitView((v) => v.phase === "draw" && v.myTask?.submitted === true, 4000).catch(() => {});
    }

    const others = competing.filter((c) => c !== host);
    for (let i = 0; i < others.length; i += 1) {
      const client = others[i];
      const finalSubmission = i === others.length - 1;
      client.action({ type: "submit_drawing", drawing: qaDrawing(i) });
      if (finalSubmission) {
        await host.waitView((v) => v.phase === "interpret", 6000);
      } else {
        await host.waitView((v) => v.phase === "draw" && v.submittedCount === i + 2, 4000);
      }
    }

    /* ---------------------------- interpret ---------------------------- */
    await Promise.all(competing.map((c) => waitForTask(c, "interpret", 6000)));
    await sleep(300);
    await auditLiveScreens("Doodle Drift interpret", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
    });

    const hostCaption =
      captionsByParticipant.get(host.self.participantId) ?? "QA Layout caption sentinel 1";
    await hostPhone.page.waitForSelector("#dd-caption-input", { timeout: 6000 }).catch(() => {});
    let hostCaptioned = false;
    const captionInput = hostPhone.page.locator("#dd-caption-input").first();
    if (await captionInput.count()) {
      await captionInput.fill(hostCaption).catch(() => {});
      await hostPhone.page
        .locator('button:has-text("Send Caption")')
        .first()
        .click()
        .catch(() => {});
      hostCaptioned = await host
        .waitView((v) => v.phase === "interpret" && v.myTask?.submitted === true, 5000)
        .catch(() => false);
    }
    if (!hostCaptioned) {
      host.action({ type: "submit_caption", caption: hostCaption });
      await host.waitView((v) => v.phase === "interpret" && v.myTask?.submitted === true, 4000).catch(() => {});
    }
    for (let i = 0; i < others.length; i += 1) {
      const client = others[i];
      const caption =
        captionsByParticipant.get(client.self.participantId) ?? `QA Layout caption sentinel ${i + 2}`;
      const finalSubmission = i === others.length - 1;
      client.action({ type: "submit_caption", caption });
      if (finalSubmission) {
        await host.waitView((v) => v.phase === "redraw", 6000);
      } else {
        await host.waitView((v) => v.phase === "interpret" && v.submittedCount === i + 2, 4000);
      }
    }

    /* ------------------------------ redraw ----------------------------- */
    await Promise.all(competing.map((c) => waitForTask(c, "redraw", 6000)));
    await sleep(300);
    const captionsList = [...captionsByParticipant.values()];
    const stageRedrawText = `${await tvPage.page.evaluate(() => document.body.innerText)}\n${await tvPage.page.evaluate(() => document.body.textContent || "")}`;
    const stageRedrawPromptLeaks = prompts.filter((p) => stageRedrawText.includes(p));
    const stageRedrawCaptionLeaks = captionsList.filter((c) => stageRedrawText.includes(c));
    report.check(
      "P1",
      "B1",
      "Doodle Drift redraw step TV Stage DOM leaks zero prompts or captions before premiere",
      stageRedrawPromptLeaks.length === 0 && stageRedrawCaptionLeaks.length === 0,
      `prompts=${JSON.stringify(stageRedrawPromptLeaks.slice(0, 2))} captions=${JSON.stringify(stageRedrawCaptionLeaks.slice(0, 2))}`,
    );
    await auditLiveScreens("Doodle Drift redraw", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
    });

    const redrawCanvas = hostPhone.page.locator('canvas[aria-label="Redraw the caption"]').first();
    const hostRedrew = await drawOnCanvas(hostPhone.page, redrawCanvas);
    const inkAfterRedraw = await hostPhone.page.locator(".dd-ink-meter").first().innerText().catch(() => "");
    const redrawSealBtn = hostPhone.page.locator('button:has-text("Seal Sketch")').first();
    let hostSealedRedraw = false;
    if (await redrawSealBtn.count()) {
      await redrawSealBtn.click().catch(() => {});
      hostSealedRedraw = await host
        .waitView((v) => v.phase === "redraw" && v.myTask?.submitted === true, 5000)
        .catch(() => false);
    }
    report.check(
      "P2",
      "C1",
      "Doodle Drift host phone pointer redraw seals a valid sketch",
      hostRedrew && /^[1-9]\d*\//.test(inkAfterRedraw.trim()) && hostSealedRedraw,
      `drew=${hostRedrew} ink=${inkAfterRedraw} sealed=${hostSealedRedraw}`,
    );
    if (!hostSealedRedraw) {
      host.action({ type: "submit_drawing", drawing: QA_DRAWING_ALT });
      await host.waitView((v) => v.phase === "redraw" && v.myTask?.submitted === true, 4000).catch(() => {});
    }
    for (let i = 0; i < others.length; i += 1) {
      const client = others[i];
      const finalSubmission = i === others.length - 1;
      client.action({ type: "submit_drawing", drawing: qaDrawing(i + 1) });
      if (finalSubmission) {
        await host.waitView((v) => v.phase === "identify", 6000);
      } else {
        await host.waitView((v) => v.phase === "redraw" && v.submittedCount === i + 2, 4000);
      }
    }

    /* ----------------------------- identify ---------------------------- */
    await Promise.all(competing.map((c) => waitForTask(c, "identify", 6000)));
    await sleep(300);
    const stageIdentifyText = `${await tvPage.page.evaluate(() => document.body.innerText)}\n${await tvPage.page.evaluate(() => document.body.textContent || "")}`;
    const stageIdentifyPromptLeaks = prompts.filter((p) => stageIdentifyText.includes(p));
    const stageIdentifyCaptionLeaks = captionsList.filter((c) => stageIdentifyText.includes(c));
    report.check(
      "P1",
      "B1",
      "Doodle Drift identify step TV Stage DOM leaks zero prompts or captions before premiere",
      stageIdentifyPromptLeaks.length === 0 && stageIdentifyCaptionLeaks.length === 0,
      `prompts=${JSON.stringify(stageIdentifyPromptLeaks.slice(0, 2))} captions=${JSON.stringify(stageIdentifyCaptionLeaks.slice(0, 2))}`,
    );
    await auditLiveScreens("Doodle Drift identify", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
    });

    const optionButtons = hostPhone.page.locator('[role="group"][aria-label="Prompt choices"] button');
    const optionCount = await optionButtons.count();
    let hostGuessed = false;
    if (optionCount > 0) {
      await optionButtons.first().click().catch(() => {});
      hostGuessed = await host
        .waitView((v) => v.phase === "identify" && v.myTask?.submitted === true, 5000)
        .catch(() => false);
    }
    if (!hostGuessed) {
      host.action({ type: "submit_guess", choiceIndex: 0 });
      await host.waitView((v) => v.phase === "identify" && v.myTask?.submitted === true, 4000).catch(() => {});
    }
    for (let i = 0; i < others.length; i += 1) {
      const client = others[i];
      const finalSubmission = i === others.length - 1;
      client.action({ type: "submit_guess", choiceIndex: 0 });
      if (finalSubmission) {
        await host.waitView((v) => v.phase === "premiere", 6000);
      } else {
        await host.waitView((v) => v.phase === "identify" && v.submittedCount === i + 2, 4000);
      }
    }

    /* ----------------------------- premiere ---------------------------- */
    await host.waitPhase("premiere", 6000);
    await Promise.all(competing.map((c) => c.waitPhase("premiere", 6000)));
    await sleep(350);
    await auditLiveScreens("Doodle Drift premiere beat 0", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
    });

    const nextBeatButton = hostPhone.page
      .locator('[aria-label="Host premiere controls"] button')
      .filter({ hasText: /Next Beat/i })
      .first();
    if (await nextBeatButton.count()) {
      await nextBeatButton.click();
    } else {
      host.action({ type: "gm_next_beat" });
    }
    await host
      .waitView((v) => v.phase === "premiere" && (v.premiere?.revealedBeat ?? 0) >= 1, 5000)
      .catch(() => {});
    await sleep(300);
    await auditLiveScreens("Doodle Drift premiere beat 1", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
    });

    const skipPodiumButton = hostPhone.page
      .locator('[aria-label="Host premiere controls"] button')
      .filter({ hasText: /Skip to Podium/i })
      .first();
    if (await skipPodiumButton.count()) {
      await skipPodiumButton.click();
    } else {
      host.action({ type: "gm_skip_to_podium" });
    }
    await host.waitPhase("podium", 6000);
    await Promise.all(competing.map((c) => c.waitPhase("podium", 6000)));
    await sleep(400);
    await auditLiveScreens("Doodle Drift podium", {
      phones: [
        { page: hostPhone.page, label: "host", blowoutSeverity: "P3" },
        { page: guestPhone.page, label: "guest", blowoutSeverity: "P3" },
        { page: modPhone.page, label: "mod-gm", blowoutSeverity: "P3" },
      ],
      ctaChecks: [
        {
          page: hostPhone.page,
          label: "Play Again / Victory CTA",
          regex: /Play Again|Rematch|Back to Lobby|Full Scores/i,
          foldSeverity: "P3",
        },
      ],
    });

    // Raw-WS secret audit across every creation phase (briefing..identify).
    const creationPhases = ["briefing", "draw", "interpret", "redraw", "identify"];
    if (ctx.stage) {
      assertNoSecretLeak(
        ctx.stage,
        {
          fromIndex: stageMark,
          phases: creationPhases,
          forbiddenSubstrings: [...prompts, ...captionsList],
          forbiddenKeys: ["myTask", "modPreviews", "premiere", "featuredChain"],
          customCheck: (v) => {
            if (v.myTask) return "myTask leaked to TV Stage";
            if (v.modPreviews) return "modPreviews leaked to TV Stage";
            if (v.premiere) return "premiere leaked to TV Stage during creation";
            if (JSON.stringify(v).includes('"strokes"')) return "drawing strokes leaked to TV Stage";
            return null;
          },
        },
        report,
        "Doodle Drift layout [TV Stage]",
      );
    }
    if (nonGmGuest) {
      assertNoSecretLeak(
        nonGmGuest,
        {
          fromIndex: guestMark,
          phases: creationPhases,
          forbiddenKeys: ["modPreviews"],
          customCheck: (v) => {
            if (v.modPreviews) return "modPreviews leaked to non-GM guest";
            if (v.premiere) return "premiere leaked to guest during creation";
            const json = JSON.stringify(v);
            const promptHits = prompts.filter((p) => json.includes(p));
            if (promptHits.length > 1) return `multiple secret prompts visible (${promptHits.length})`;
            const captionHits = captionsList.filter((c) => json.includes(c));
            if (captionHits.length > 1) return `multiple captions visible (${captionHits.length})`;
            return null;
          },
        },
        report,
        "Doodle Drift layout [non-GM guest]",
      );
    }

    await returnToLobby(host, all);
  },

  /**
   * B1: Sentinel-prompt secret-projection audit across briefing -> draw ->
   * interpret -> redraw -> identify -> premiere for Stage, Playing GM,
   * Moderating Co-GM and regular players.
   */
  async secrets(ctx) {
    const { host, modGm, alice, bola, chidi, stage, tvPage, all, tracker, report, returnToLobby } = ctx;
    await Promise.all(
      [host, modGm, alice, bola, chidi, stage].map((c) => ensureConnected(c)),
    );

    const secretPack = await tracker.createPack({
      gameId: "doodledrift",
      title: "QA Secrets DoodleDrift",
      description: "Sentinel prompts for projection checks",
      category: "QA Secrets",
      items: [
        {
          id: "qs-dd-1",
          prompt: "Sentinel secret prompt alpha",
          decoys: ["Sentinel decoy one alpha", "Sentinel decoy two alpha"],
          difficulty: "easy",
        },
        {
          id: "qs-dd-2",
          prompt: "Sentinel secret prompt bravo",
          decoys: ["Sentinel decoy one bravo", "Sentinel decoy two bravo"],
          difficulty: "easy",
        },
        {
          id: "qs-dd-3",
          prompt: "Sentinel secret prompt charlie",
          decoys: ["Sentinel decoy one charlie", "Sentinel decoy two charlie"],
          difficulty: "easy",
        },
        {
          id: "qs-dd-4",
          prompt: "Sentinel secret prompt delta",
          decoys: ["Sentinel decoy one delta", "Sentinel decoy two delta"],
          difficulty: "easy",
        },
      ],
    });

    const competing = [host, alice, bola, chidi].filter(Boolean);
    const marks = Object.fromEntries(
      [host, modGm, alice, bola, chidi, stage].filter(Boolean).map((c) => [c.label, c.markFrameIndex()]),
    );
    const captionsByPlayer = new Map(
      competing.map((c, idx) => [c.self.participantId, `Sentinel caption ${idx + 1} sealed`]),
    );
    const captionsList = [...captionsByPlayer.values()];

    host.send({
      type: "room:start_game",
      gameId: "doodledrift",
      config: {
        mode: "solo",
        drawSeconds: 60,
        interpretSeconds: 30,
        identifySeconds: 25,
        premiereBeatSeconds: 10,
        autoAdvancePremiere: false,
        packIds: [secretPack.id],
        useRoomTeams: false,
      },
    });
    await Promise.all(
      [host, modGm, alice, bola, chidi, stage].filter(Boolean).map((c) => c.waitPhase("briefing", 6000)),
    );
    await sleep(150);

    report.check(
      "P2",
      "B1",
      "Doodle Drift secrets pack starts with 4 competing doodlers (Moderating Co-GM is a spectator)",
      host.view?.phase === "briefing" &&
        host.view?.players?.length === 4 &&
        modGm.view?.isSpectator === true &&
        stage.view?.isSpectator === true,
      `phase=${host.view?.phase} players=${host.view?.players?.length} modSpec=${modGm.view?.isSpectator} stageSpec=${stage.view?.isSpectator}`,
    );

    host.action({ type: "gm_start" });
    await Promise.all(competing.map((c) => waitForTask(c, "draw", 6000)));
    await Promise.all([modGm.waitPhase("draw", 6000), stage.waitPhase("draw", 6000)]);
    await sleep(160);

    const prompts = competing.map((c) => c.view?.myTask?.prompt).filter(Boolean);
    const promptByPlayer = new Map(
      competing.map((c) => [c.self.participantId, c.view?.myTask?.prompt ?? ""]),
    );
    report.check(
      "P1",
      "B1",
      "Doodle Drift sentinel pack deals 4 unique secret prompts to the 4 doodlers",
      prompts.length === 4 &&
        new Set(prompts).size === 4 &&
        prompts.every((p) => /^Sentinel secret prompt /.test(p)),
      JSON.stringify(prompts),
    );

    let ownOnlyOk = true;
    let ownOnlyDetail = "";
    for (const client of competing) {
      const json = JSON.stringify(client.view);
      const own = promptByPlayer.get(client.self.participantId) ?? "";
      const hits = prompts.filter((p) => json.includes(p));
      if (!json.includes(own) || hits.length !== 1 || hits[0] !== own) {
        ownOnlyOk = false;
        ownOnlyDetail = `${client.label}: own=${json.includes(own)} hits=${JSON.stringify(hits)}`;
        break;
      }
    }
    report.check(
      "P1",
      "B1",
      "Doodle Drift draw phase: each doodler sees only their own secret prompt",
      ownOnlyOk,
      ownOnlyDetail || "ok",
    );
    report.check(
      "P1",
      "B1",
      "Doodle Drift draw phase: Moderating Co-GM and TV Stage receive myTask=null and zero prompts",
      modGm.view?.myTask === null &&
        stage.view?.myTask === null &&
        !prompts.some((p) => JSON.stringify(modGm.view).includes(p)) &&
        !prompts.some((p) => JSON.stringify(stage.view).includes(p)),
      JSON.stringify({
        modTask: modGm.view?.myTask,
        stageTask: stage.view?.myTask,
      }),
    );

    /* draw submissions -> interpret */
    for (let i = 0; i < competing.length; i += 1) {
      competing[i].action({ type: "submit_drawing", drawing: qaDrawing(i) });
      await sleep(80);
    }
    await Promise.all(competing.map((c) => waitForTask(c, "interpret", 6000)));
    await Promise.all([modGm.waitPhase("interpret", 6000), stage.waitPhase("interpret", 6000)]);
    await sleep(160);

    for (const client of competing) {
      const task = client.view?.myTask;
      if (
        !task ||
        task.kind !== "interpret" ||
        task.hiddenByMod ||
        task.timedOutBlank ||
        task.drawing.strokes.length === 0
      ) {
        report.finding(
          "P2",
          "B1",
          `Doodle Drift interpret task malformed for ${client.label}`,
          JSON.stringify(task),
        );
      }
    }

    /* caption submissions -> redraw */
    for (const client of competing) {
      client.action({
        type: "submit_caption",
        caption: captionsByPlayer.get(client.self.participantId),
      });
      await sleep(80);
    }
    await Promise.all(competing.map((c) => waitForTask(c, "redraw", 6000)));
    await Promise.all([modGm.waitPhase("redraw", 6000), stage.waitPhase("redraw", 6000)]);
    await sleep(160);

    const redrawSeenCaptions = new Set();
    for (const client of competing) {
      const task = client.view?.myTask;
      if (
        !task ||
        task.kind !== "redraw" ||
        task.hiddenByMod ||
        task.timedOutBlank ||
        !captionsList.includes(task.caption)
      ) {
        report.finding(
          "P2",
          "B1",
          `Doodle Drift redraw task malformed for ${client.label}`,
          JSON.stringify(task),
        );
      } else {
        redrawSeenCaptions.add(task.caption);
      }
    }
    report.check(
      "P2",
      "B1",
      "Doodle Drift redraw step rotates captions across doodlers without leaking hidden/blank markers",
      redrawSeenCaptions.size === 4,
      `seen=${redrawSeenCaptions.size}`,
    );

    /* redraw submissions -> identify */
    for (let i = 0; i < competing.length; i += 1) {
      competing[i].action({ type: "submit_drawing", drawing: qaDrawing(i + 10) });
      await sleep(80);
    }
    await Promise.all(competing.map((c) => waitForTask(c, "identify", 6000)));
    await Promise.all([modGm.waitPhase("identify", 6000), stage.waitPhase("identify", 6000)]);
    await sleep(160);

    const guessChoices = [];
    for (const client of competing) {
      const task = client.view?.myTask;
      if (!task || task.kind !== "identify" || task.options?.length !== 3 || task.hiddenByMod) {
        report.finding(
          "P2",
          "B1",
          `Doodle Drift identify task malformed for ${client.label}`,
          JSON.stringify(task),
        );
        guessChoices.push({ client, choiceIndex: 0 });
        continue;
      }
      const correctIndex = task.options.findIndex((option) => prompts.includes(option));
      guessChoices.push({ client, choiceIndex: correctIndex >= 0 ? correctIndex : 0 });
    }

    const tvText = `${await tvPage.page.evaluate(() => document.body.innerText)}\n${await tvPage.page.evaluate(() => document.body.textContent || "")}`;
    const tvPromptLeaks = prompts.filter((p) => tvText.includes(p));
    const tvCaptionLeaks = captionsList.filter((c) => tvText.includes(c));
    report.check(
      "P1",
      "B1",
      "Doodle Drift identify step TV Stage DOM contains zero prompts or captions before premiere",
      tvPromptLeaks.length === 0 && tvCaptionLeaks.length === 0,
      `prompts=${JSON.stringify(tvPromptLeaks.slice(0, 2))} captions=${JSON.stringify(tvCaptionLeaks.slice(0, 2))}`,
    );

    /* guess submissions -> premiere */
    for (const { client, choiceIndex } of guessChoices) {
      client.action({ type: "submit_guess", choiceIndex });
      await sleep(80);
    }
    await Promise.all(competing.map((c) => c.waitPhase("premiere", 6000)));
    await Promise.all([modGm.waitPhase("premiere", 6000), stage.waitPhase("premiere", 6000)]);
    await sleep(160);

    report.check(
      "P2",
      "B1",
      "Doodle Drift enters host-paced premiere with beat 0 revealed on every surface",
      competing.every((c) => c.view?.premiere?.revealedBeat === 0) &&
        stage.view?.premiere?.revealedBeat === 0 &&
        modGm.view?.premiere?.revealedBeat === 0 &&
        stage.view?.activeTimerId === null,
      `stageBeat=${stage.view?.premiere?.revealedBeat} modBeat=${modGm.view?.premiere?.revealedBeat} timer=${stage.view?.activeTimerId}`,
    );

    const creationPhases = ["briefing", "draw", "interpret", "redraw", "identify"];

    assertNoSecretLeak(
      stage,
      {
        fromIndex: marks[stage.label],
        phases: creationPhases,
        forbiddenSubstrings: [...prompts, ...captionsList],
        forbiddenKeys: ["myTask", "modPreviews", "premiere", "featuredChain"],
        customCheck: (v) => {
          if (v.myTask) return "myTask leaked to TV Stage";
          if (v.modPreviews) return "modPreviews leaked to TV Stage";
          if (v.premiere) return "premiere leaked to TV Stage during creation";
          if (JSON.stringify(v).includes('"strokes"')) return "drawing strokes leaked to TV Stage";
          return null;
        },
      },
      report,
      "Doodle Drift secrets [TV Stage]",
    );

    assertNoSecretLeak(
      modGm,
      {
        fromIndex: marks[modGm.label],
        phases: creationPhases,
        forbiddenKeys: ["myTask"],
        customCheck: (v) => {
          if (v.myTask) return "myTask leaked to Moderating Co-GM";
          const json = JSON.stringify(v);
          const hit = prompts.find((p) => json.includes(p));
          if (hit) return `secret prompt leaked to Moderating Co-GM: ${hit.slice(0, 24)}`;
          return null;
        },
      },
      report,
      "Doodle Drift secrets [Moderating GM]",
    );

    for (const client of competing) {
      assertNoSecretLeak(
        client,
        {
          fromIndex: marks[client.label],
          phases: creationPhases,
          forbiddenKeys: ["modPreviews"],
          customCheck: (v) => {
            if (v.modPreviews) return "modPreviews leaked to non-moderating viewer";
            if (v.premiere) return "premiere leaked during creation";
            const json = JSON.stringify(v);
            const promptHits = prompts.filter((p) => json.includes(p));
            if (promptHits.length > 1) return `multiple secret prompts visible (${promptHits.length})`;
            const captionHits = captionsList.filter((c) => json.includes(c));
            if (captionHits.length > 1) return `multiple captions visible (${captionHits.length})`;
            return null;
          },
        },
        report,
        `Doodle Drift secrets [${client.label}]`,
      );
    }

    await returnToLobby(host, all);
  },

  /**
   * C1/C2/C3/C4: non-GM action guards, out-of-step submission guards, pause
   * contract, auto-advance on all submissions, 2-tap End Match confirm on the
   * host phone, and in-engine Play Again rematch reset.
   */
  async guards(ctx) {
    const { host, p2, p3, p4, all, hostPhone, report, returnToLobby } = ctx;
    await Promise.all([host, p2, p3, p4].map((c) => ensureConnected(c)));
    const players = [host, p2, p3, p4].filter(Boolean);

    host.send({
      type: "room:start_game",
      gameId: "doodledrift",
      config: {
        mode: "solo",
        drawSeconds: 60,
        interpretSeconds: 30,
        identifySeconds: 25,
        premiereBeatSeconds: 10,
        autoAdvancePremiere: false,
        packIds: [],
        useRoomTeams: false,
      },
    });
    await Promise.all(players.map((c) => c.waitPhase("briefing", 6000)));
    await sleep(150);

    host.action({ type: "gm_start" });
    await Promise.all(players.map((c) => waitForTask(c, "draw", 6000)));
    await sleep(150);

    const gmActions = [
      { type: "gm_start" },
      { type: "gm_advance_step" },
      { type: "gm_toggle_pause" },
      { type: "gm_next_beat" },
      { type: "gm_next_chain" },
      { type: "gm_skip_to_podium" },
      { type: "gm_end_match" },
      { type: "gm_rematch" },
    ];
    const errBefore = p2.errors.length;
    for (const action of gmActions) {
      await p2.actExpectError(action, 3000);
    }
    const gmRejections = p2.errors.length - errBefore;
    report.check(
      "P2",
      "C4",
      "Doodle Drift non-GM guest is rejected on every GM action",
      gmRejections === gmActions.length && host.view?.phase === "draw",
      `rejections=${gmRejections}/${gmActions.length} phase=${host.view?.phase}`,
    );

    const beforeWrongPhase = p2.errors.length;
    const captionErr = await p2.actExpectError({ type: "submit_caption", caption: "wrong phase" });
    const guessErr = await p2.actExpectError({ type: "submit_guess", choiceIndex: 0 });
    report.check(
      "P2",
      "C4",
      "Doodle Drift rejects out-of-step caption and guess submissions",
      Boolean(captionErr) &&
        Boolean(guessErr) &&
        p2.errors.length === beforeWrongPhase + 2 &&
        host.view?.phase === "draw",
      `captionErr=${captionErr?.message} guessErr=${guessErr?.message}`,
    );

    // Pause contract
    host.action({ type: "gm_toggle_pause" });
    await host.waitView((v) => v.paused === true, 4000);
    const snapshot = () => ({
      phase: host.view?.phase,
      paused: host.view?.paused,
      step: host.view?.currentStepIndex,
      submitted: host.view?.submittedCount,
      scores: (host.view?.players || []).map((p) => `${p.id}:${p.score}`).join(","),
    });
    await assertPauseRejects(
      p2,
      [{ name: "submit_drawing", action: { type: "submit_drawing", drawing: QA_DRAWING } }],
      snapshot,
      report,
      "Doodle Drift draw player",
    );
    await assertPauseRejects(
      host,
      [{ name: "gm_advance_step", action: { type: "gm_advance_step" } }],
      snapshot,
      report,
      "Doodle Drift host",
    );
    host.action({ type: "gm_toggle_pause" });
    await host.waitView((v) => v.paused === false, 4000);

    // All 4 submit -> auto-advance to interpret.
    for (const client of players) {
      client.action({ type: "submit_drawing", drawing: QA_DRAWING });
      await sleep(80);
    }
    await Promise.all(players.map((c) => c.waitPhase("interpret", 6000)));
    await sleep(180);
    report.check(
      "P2",
      "C4",
      "Doodle Drift auto-advances to interpret once all 4 players seal their sketches",
      host.view?.phase === "interpret" && host.view?.currentStepIndex === 1,
      `phase=${host.view?.phase} step=${host.view?.currentStepIndex}`,
    );

    const staleErr = await p2.actExpectError({ type: "submit_drawing", drawing: QA_DRAWING });
    report.check(
      "P2",
      "C2",
      "Doodle Drift rejects a duplicate drawing submission from a previous step",
      Boolean(staleErr) && host.view?.phase === "interpret",
      `err=${staleErr?.message} phase=${host.view?.phase}`,
    );
    const earlyPremiereErr = await host.actExpectError({ type: "gm_next_beat" });
    report.check(
      "P2",
      "C4",
      "Doodle Drift rejects premiere beat advance before the premiere starts",
      Boolean(earlyPremiereErr) && host.view?.phase === "interpret",
      `err=${earlyPremiereErr?.message} phase=${host.view?.phase}`,
    );

    // 2-tap End Match on host phone
    await hostPhone.page.waitForSelector('button:has-text("End Match")', { timeout: 6000 }).catch(() => {});
    const endBtn = hostPhone.page.locator('button:has-text("End Match")').first();
    const endCount = await endBtn.count();
    let armed = false;
    if (endCount > 0) {
      await endBtn.scrollIntoViewIfNeeded().catch(() => {});
      await endBtn.click();
      await sleep(250);
      armed = (await hostPhone.page.locator('[data-armed-confirm="gm-end-match"]').count()) > 0;
      report.check(
        "P2",
        "C4",
        "Doodle Drift first tap on End Match arms confirmation without ending the match",
        armed && host.view?.phase === "interpret",
        `armed=${armed} phase=${host.view?.phase}`,
      );
      if (armed) {
        await hostPhone.page.locator('[data-armed-confirm="gm-end-match"]').first().click();
      }
    } else {
      report.finding(
        "P2",
        "C4",
        "Doodle Drift End Match button missing on host phone during relay step",
        `count=0 phase=${host.view?.phase}`,
      );
    }
    await host.waitPhase("podium", 6000).catch(() => {});
    await sleep(250);
    report.check(
      "P2",
      "C4",
      "Doodle Drift second tap on End Match ends the match to Final Podium",
      armed && host.view?.phase === "podium" && host.isFinished === true,
      `armed=${armed} phase=${host.view?.phase} finished=${host.isFinished}`,
    );

    // In-engine Play Again rematch (VictoryCeremony may cover the board until expanded).
    const breakdownBtn = hostPhone.page
      .getByRole("button", { name: /Show Detailed Game Breakdown/i })
      .first();
    if (await breakdownBtn.count()) {
      await breakdownBtn.click();
      await sleep(350);
    }
    const rematchBtn = hostPhone.page.getByRole("button", { name: /Play Again/i }).first();
    let rematchOk = false;
    if (await rematchBtn.count()) {
      await rematchBtn.click();
      rematchOk = await host
        .waitView(
          (v) =>
            v.phase === "briefing" &&
            v.rematchNumber === 1 &&
            (v.players || []).every((p) => p.score === 0),
          5000,
        )
        .catch(() => false);
    }
    report.check(
      "P2",
      "C4",
      "Doodle Drift Playwright Play Again resets to briefing with zeroed scores",
      rematchOk,
      `phase=${host.view?.phase} rematch=${host.view?.rematchNumber} scores=${JSON.stringify((host.view?.players || []).map((p) => p.score))}`,
    );

    await returnToLobby(host, all);
  },

  /**
   * E1/E2/E5: SetupPanel edition copy + UI hygiene, and accurate live format
   * copy (Solo Sketch Relay vs. Squad Relay) across every phase on host phone,
   * guest phone and TV Stage.
   */
  async copy(ctx) {
    const { host, guests, all, hostPhone, guestPhone, tvPage, report, returnToLobby } = ctx;

    // 1) Dedicated Setup Flow copy: edition filter pills + no stale "Subcategory".
    const card = hostPhone.page.locator("button[aria-pressed]").filter({ hasText: "Doodle Drift" }).first();
    if (await card.count()) {
      await card.click();
      await hostPhone.page.waitForSelector('[data-setup-wizard="true"]', { timeout: 8000 }).catch(() => {});
      await sleep(300);
      const setupTxt = await hostPhone.page.evaluate(() => document.body.innerText);
      const pills = hostPhone.page.locator(
        '[role="group"][aria-label="Prompt edition filter"] button[aria-pressed]',
      );
      const pillCount = await pills.count();
      const pillLabels = await pills.allInnerTexts().catch(() => []);
      report.check(
        "P2",
        "E2",
        "Doodle Drift setup labels 'Sketch Prompt Editions' with edition filter pills and no stale 'Subcategory'",
        /Prompt Editions/i.test(setupTxt) &&
          !/subcategor(y|ies)/i.test(setupTxt) &&
          pillCount >= 2 &&
          pillLabels.some((l) => /all editions/i.test(l)),
        `pills=${pillCount} labels=${JSON.stringify(pillLabels.slice(0, 6))}`,
      );
      await assertUiHygiene(hostPhone.page, report, "Doodle Drift Copy Setup [editions]");
      const backBtn = hostPhone.page.locator('[data-setup-back-lobby="true"]').first();
      if (await backBtn.count()) {
        await backBtn.click();
        await hostPhone.page.waitForSelector("text=At the Table", { timeout: 6000 }).catch(() => {});
        await sleep(150);
      }
    } else {
      report.finding(
        "P2",
        "E2",
        "Doodle Drift Copy Setup: lobby game picker card missing",
        'No button[aria-pressed] matches "Doodle Drift"',
      );
    }

    // 2) Live format copy across all phases on host phone, guest phone and TV stage.
    const runFormat = async ({ mode, expected, forbidden, label }) => {
      const clients = competingClients(host, guests);
      await Promise.all(clients.map((c) => ensureConnected(c)));
      host.send({
        type: "room:start_game",
        gameId: "doodledrift",
        config: {
          mode,
          drawSeconds: 60,
          interpretSeconds: 30,
          identifySeconds: 25,
          premiereBeatSeconds: 10,
          autoAdvancePremiere: false,
          packIds: [],
          useRoomTeams: false,
          teamCount: 2,
        },
      });
      await host.waitPhase("briefing", 6000);
      await Promise.all(clients.map((c) => c.waitPhase("briefing", 6000)));

      const surfaces = [];
      const capture = async (phaseLabel) => {
        await sleep(320);
        for (const [pageLabel, page] of [
          ["host phone", hostPhone.page],
          ["guest phone", guestPhone.page],
          ["TV stage", tvPage.page],
        ]) {
          await assertUiHygiene(page, report, `Doodle Drift Copy [${mode} ${phaseLabel}] ${pageLabel}`);
          const text = await page.evaluate(() => document.body.innerText);
          surfaces.push({ name: `${phaseLabel} — ${pageLabel}`, text });
        }
      };

      await capture("briefing");

      host.action({ type: "gm_start" });
      await host.waitPhase("draw", 6000);

      let guard = 0;
      while (
        guard < 8 &&
        host.view &&
        ["draw", "interpret", "redraw", "identify"].includes(host.view.phase)
      ) {
        guard += 1;
        const phase = host.view.phase;
        await Promise.all(clients.map((c) => waitForTask(c, phase, 6000)));
        await capture(phase);
        const actions = clients
          .map((client) => ({
            client,
            action: actionForCurrentTask(client, "QA copy caption sentinel"),
          }))
          .filter((entry) => Boolean(entry.action));
        for (const entry of actions) {
          entry.client.action(entry.action);
          await sleep(60);
        }
        await host.waitView((v) => v.phase !== phase, 6000);
      }

      await host.waitPhase("premiere", 6000);
      await Promise.all(clients.map((c) => c.waitPhase("premiere", 6000)));
      await capture("premiere");

      host.action({ type: "gm_next_beat" });
      await host
        .waitView((v) => v.phase === "premiere" && (v.premiere?.revealedBeat ?? 0) >= 1, 4000)
        .catch(() => {});
      await sleep(150);
      host.action({ type: "gm_skip_to_podium" });
      await host.waitPhase("podium", 6000);
      await Promise.all(clients.map((c) => c.waitPhase("podium", 6000)));
      await capture("podium");

      const combined = surfaces.map((s) => s.text).join("\n");
      report.check(
        "P2",
        "E2",
        `Doodle Drift ${label} displays accurate format copy across every live surface`,
        expected.test(combined) && !forbidden.test(combined),
        `expected=${expected.test(combined)} forbidden=${forbidden.test(combined)}`,
      );

      await returnToLobby(host, all);
    };

    await runFormat({
      mode: "solo",
      expected: /Solo (Sketch )?Relay/i,
      forbidden: /Squad (Sketch )?Relay/i,
      label: "Solo Sketch Relay",
    });
    await runFormat({
      mode: "teams",
      expected: /Squad Relay/i,
      forbidden: /Solo (Sketch )?Relay/i,
      label: "Squad Relay",
    });
  },
};
