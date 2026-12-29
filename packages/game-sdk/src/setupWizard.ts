import { createElement, Fragment, useEffect, useState, type ReactElement, type ReactNode } from "react";

export interface SetupWizardStep {
  /** Stable identifier for the step (e.g. "packs", "teams", "rules") */
  id: string;
  /** Compact 1-2 word pill label shown in the step bar (e.g. "Decks", "Teams", "Rules") */
  shortLabel: string;
  /** Full step title shown above the step bar (e.g. "Categories & Decks") */
  title: string;
  /** Optional helper line under the step title */
  subtitle?: string;
  /** Step body rendered when this step is active */
  content: ReactNode;
}

export interface SetupWizardProps {
  steps: readonly SetupWizardStep[];
  /** Optional accent color (defaults to var(--g-terracotta, #C94124)) */
  accentColor?: string;
  /** Optional summary strip rendered on the final step above the footer */
  summary?: ReactNode;
  /** Optional compact action in the step header (e.g. Reset defaults button) */
  headerAction?: ReactNode;
  /** Dedicated setup flow hooks forwarded from GameSetupProps */
  onBackToLobby?: () => void;
  onStartGame?: () => void;
  canStart?: boolean;
  startHint?: string | null;
  startLabel?: string;
  /** Optional initial step index (defaults to 0) */
  initialStep?: number;
}

function chevronLeftIcon(): ReactElement {
  return createElement(
    "svg",
    {
      width: 16,
      height: 16,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 2.5,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
    },
    createElement("path", { d: "m15 18-6-6 6-6" }),
  );
}

function chevronRightIcon(): ReactElement {
  return createElement(
    "svg",
    {
      width: 16,
      height: 16,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 2.5,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
    },
    createElement("path", { d: "m9 18 6-6-6-6" }),
  );
}

function checkIcon(): ReactElement {
  return createElement(
    "svg",
    {
      width: 12,
      height: 12,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: 3,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
    },
    createElement("path", { d: "M20 6 9 17l-5-5" }),
  );
}

function playIcon(): ReactElement {
  return createElement(
    "svg",
    {
      width: 16,
      height: 16,
      viewBox: "0 0 24 24",
      fill: "currentColor",
      "aria-hidden": "true",
    },
    createElement("polygon", { points: "6 4 20 12 6 20 6 4" }),
  );
}

/**
 * Shared forward-navigation step wizard for all game SetupPanels.
 * Renders one focused step at a time with clickable step pills, progress bar,
 * and a sticky Back / Next / Start Game footer in the Dedicated Setup Flow.
 */
export function SetupWizard({
  steps,
  accentColor = "var(--g-terracotta, #C94124)",
  summary,
  headerAction,
  onBackToLobby,
  onStartGame,
  canStart = true,
  startHint = null,
  startLabel = "Start Game",
  initialStep = 0,
}: SetupWizardProps): ReactElement | null {
  const maxIndex = Math.max(0, steps.length - 1);
  const [stepIndex, setStepIndex] = useState(() =>
    Math.min(Math.max(0, initialStep), maxIndex),
  );

  useEffect(() => {
    setStepIndex((prev) => (prev > maxIndex ? maxIndex : prev));
  }, [maxIndex]);

  if (steps.length === 0) return null;

  const safeIndex = Math.min(Math.max(0, stepIndex), maxIndex);
  const activeStep = steps[safeIndex]!;
  const isFirstStep = safeIndex === 0;
  const isLastStep = safeIndex === maxIndex;
  const nextStep = !isLastStep ? steps[safeIndex + 1] : null;
  const progressPct = Math.round(((safeIndex + 1) / steps.length) * 100);
  const hasDedicatedFooter = Boolean(onStartGame || onBackToLobby);

  const goToStep = (target: number) => {
    const clamped = Math.min(Math.max(0, target), maxIndex);
    if (clamped === safeIndex) return;
    setStepIndex(clamped);
    try {
      const win = globalThis as unknown as {
        scrollTo?: (options: { top: number; behavior?: string }) => void;
      };
      win.scrollTo?.({ top: 0, behavior: "auto" });
    } catch {
      /* ignore in non-browser environments */
    }
  };

  const secondaryBtnStyle = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    minHeight: 50,
    padding: "0 16px",
    borderRadius: "var(--g-radius-btn, 14px)",
    border: "var(--g-border-w, 1.5px) solid var(--g-border-strong, #D0C2AE)",
    background: "var(--g-card, #FFFFFF)",
    color: "var(--g-ink, #1E1814)",
    fontFamily: "var(--g-font-sans, inherit)",
    fontWeight: 700,
    fontSize: 14,
    cursor: "pointer",
    flexShrink: 0,
  } as const;

  const leftButton = !isFirstStep
    ? createElement(
        "button",
        {
          type: "button",
          "data-setup-nav": "back",
          className: "g-setup-wizard-nav-secondary btn-tactile",
          onClick: () => goToStep(safeIndex - 1),
          style: secondaryBtnStyle,
        },
        chevronLeftIcon(),
        "Back",
      )
    : onBackToLobby
      ? createElement(
          "button",
          {
            type: "button",
            "data-setup-nav": "lobby",
            className: "g-setup-wizard-nav-secondary btn-tactile",
            onClick: onBackToLobby,
            style: secondaryBtnStyle,
          },
          chevronLeftIcon(),
          "Lobby",
        )
      : null;

  const rightButton =
    !isLastStep && nextStep
      ? createElement(
          "button",
          {
            type: "button",
            "data-setup-nav": "next",
            className: "g-setup-wizard-nav-primary g-btn-primary btn-tactile",
            onClick: () => goToStep(safeIndex + 1),
            style: {
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              flex: 1,
              minWidth: 0,
              minHeight: 50,
              padding: "0 18px",
              borderRadius: "var(--g-radius-btn, 14px)",
              border: "var(--g-border-w, 1px) solid transparent",
              background: "var(--g-terracotta, #C94124)",
              color: "#FFFFFF",
              fontFamily: "var(--g-font-sans, inherit)",
              fontWeight: 800,
              fontSize: 15,
              cursor: "pointer",
            },
          },
          createElement(
            "span",
            {
              style: {
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              },
            },
            `Next: ${nextStep.shortLabel}`,
          ),
          chevronRightIcon(),
        )
      : onStartGame
        ? createElement(
            "button",
            {
              type: "button",
              "data-setup-nav": "start",
              disabled: !canStart,
              className: "g-setup-wizard-nav-primary g-btn-primary btn-tactile",
              onClick: onStartGame,
              style: {
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                flex: 1,
                minWidth: 0,
                minHeight: 52,
                padding: "0 18px",
                borderRadius: "var(--g-radius-btn, 14px)",
                border: "var(--g-border-w, 1px) solid transparent",
                background: "var(--g-terracotta, #C94124)",
                color: "#FFFFFF",
                fontFamily: "var(--g-font-sans, inherit)",
                fontWeight: 800,
                fontSize: 15,
                cursor: canStart ? "pointer" : "not-allowed",
                opacity: canStart ? 1 : 0.55,
              },
            },
            playIcon(),
            createElement(
              "span",
              {
                style: {
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                },
              },
              startLabel,
            ),
          )
        : null;

  const navButtons = createElement(
    "div",
    { style: { display: "flex", alignItems: "stretch", gap: 10 } },
    leftButton,
    rightButton,
  );

  const stepButtons = steps.map((step, idx) => {
    const active = idx === safeIndex;
    const complete = idx < safeIndex;
    return createElement(
      "button",
      {
        key: step.id,
        type: "button",
        "data-setup-step": step.id,
        "data-setup-step-index": idx,
        "data-active": active ? "true" : "false",
        "data-complete": complete ? "true" : "false",
        "aria-current": active ? "step" : undefined,
        className: "g-setup-wizard-step",
        onClick: () => goToStep(idx),
        style: {
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          minHeight: 44,
          minWidth: 0,
          padding: "6px 8px",
          borderRadius: "var(--g-radius-btn, 12px)",
          border: active
            ? `2px solid ${accentColor}`
            : complete
              ? "1.5px solid var(--g-sage-border, #BFE0D3)"
              : "1px solid var(--g-border, #E3D9C8)",
          background: active
            ? "var(--g-terracotta-soft, #FCE9E3)"
            : complete
              ? "var(--g-sage-soft, #E3F2EC)"
              : "var(--g-card-alt, #F3ECDF)",
          color: active || complete ? "var(--g-ink, #1E1814)" : "var(--g-muted, #6D6258)",
          fontFamily: "var(--g-font-sans, inherit)",
          fontWeight: active ? 800 : 700,
          fontSize: 12,
          lineHeight: 1.15,
          cursor: "pointer",
          textAlign: "left" as const,
        },
      },
      createElement(
        "span",
        {
          "aria-hidden": "true",
          style: {
            width: 20,
            height: 20,
            borderRadius: 999,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            fontSize: 11,
            fontWeight: 900,
            fontVariantNumeric: "tabular-nums",
            background: active
              ? accentColor
              : complete
                ? "var(--g-sage, #287458)"
                : "var(--g-card, #FFFFFF)",
            color: active || complete ? "#FFFFFF" : "var(--g-muted, #6D6258)",
            border:
              active || complete ? "none" : "1px solid var(--g-border-strong, #D0C2AE)",
          },
        },
        complete ? checkIcon() : idx + 1,
      ),
      createElement(
        "span",
        {
          style: {
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          },
        },
        step.shortLabel,
      ),
    );
  });

  const footerNode = hasDedicatedFooter
    ? createElement(
        Fragment,
        null,
        createElement("div", { style: { height: 16 }, "aria-hidden": "true" }),
        createElement(
          "div",
          {
            "data-setup-wizard-footer": "true",
            className: "g-setup-wizard-footer-fixed",
            style: {
              position: "fixed",
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 30,
              borderTop: "var(--g-border-w, 1px) solid var(--g-border, #E3D9C8)",
              background: "color-mix(in srgb, var(--g-cream, #FBF7EE) 96%, transparent)",
              backdropFilter: "blur(8px)",
            },
          },
          createElement(
            "div",
            {
              style: {
                maxWidth: "42rem",
                margin: "0 auto",
                padding: "12px 16px max(12px, var(--safe-bottom, 0px))",
              },
            },
            isLastStep && startHint
              ? createElement(
                  "p",
                  {
                    style: {
                      margin: "0 0 8px",
                      textAlign: "center",
                      fontSize: 12,
                      fontWeight: 600,
                      color: "var(--g-muted, #6D6258)",
                    },
                  },
                  startHint,
                )
              : null,
            navButtons,
          ),
        ),
      )
    : createElement(
        "div",
        { "data-setup-wizard-footer": "true", style: { marginTop: 4 } },
        navButtons,
      );

  return createElement(
    "div",
    {
      "data-setup-wizard": "true",
      "data-setup-step-current": activeStep.id,
      "data-setup-step-count": steps.length,
      style: {
        display: "flex",
        flexDirection: "column",
        gap: 14,
        width: "100%",
        minWidth: 0,
      },
    },
    createElement(
      "div",
      {
        className: "g-setup-wizard-header",
        style: {
          background: "var(--g-card, #FFFFFF)",
          border: "var(--g-border-w, 1px) solid var(--g-border, #E3D9C8)",
          borderRadius: "var(--g-radius-card, 20px)",
          boxShadow: "var(--g-card-shadow, 0 2px 0 rgba(30,24,20,0.06))",
          padding: "12px 14px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        },
      },
      createElement(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          },
        },
        createElement(
          "div",
          { style: { minWidth: 0, flex: 1 } },
          createElement(
            "div",
            {
              style: {
                fontSize: 11,
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "var(--g-muted, #6D6258)",
                fontVariantNumeric: "tabular-nums",
              },
            },
            `Step ${safeIndex + 1} of ${steps.length}`,
          ),
          createElement(
            "div",
            {
              style: {
                fontFamily: "var(--g-font-display, inherit)",
                fontSize: 17,
                fontWeight: 800,
                lineHeight: 1.2,
                color: "var(--g-ink, #1E1814)",
                marginTop: 2,
              },
            },
            activeStep.title,
          ),
          activeStep.subtitle
            ? createElement(
                "div",
                {
                  style: {
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--g-muted, #6D6258)",
                    lineHeight: 1.35,
                    marginTop: 2,
                  },
                },
                activeStep.subtitle,
              )
            : null,
        ),
        headerAction ? createElement("div", { style: { flexShrink: 0 } }, headerAction) : null,
      ),
      createElement(
        "nav",
        {
          "aria-label": "Setup steps",
          className: "g-setup-wizard-steps",
          style: {
            display: "grid",
            gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))`,
            gap: 6,
          },
        },
        ...stepButtons,
      ),
      createElement(
        "div",
        {
          "aria-hidden": "true",
          style: {
            height: 4,
            borderRadius: 999,
            background: "var(--g-card-alt, #F3ECDF)",
            overflow: "hidden",
          },
        },
        createElement("div", {
          style: {
            height: "100%",
            width: `${progressPct}%`,
            borderRadius: 999,
            background: accentColor,
            transition: "width 180ms ease",
          },
        }),
      ),
    ),
    createElement(
      "div",
      {
        "data-setup-step-panel": activeStep.id,
        style: {
          display: "flex",
          flexDirection: "column",
          gap: 14,
          minWidth: 0,
        },
      },
      activeStep.content,
      isLastStep && summary ? summary : null,
    ),
    footerNode,
  );
}
