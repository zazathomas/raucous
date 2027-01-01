import { getAvatarColor, TEAM_PRESETS } from "@raucous/shared";
import type { ParticipantPublic, RoomTeamsState } from "@raucous/shared";
import { Check, Shield, Shuffle, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { JSX } from "react";

import { AvatarBadge, Button, Card, Pill } from "./ui";

export interface RoomTeamsUpdatePayload {
  enabled?: boolean;
  teamCount?: number;
  teamNames?: string[];
  assignments?: Record<string, string>;
  shuffle?: boolean;
}

const TEAM_COUNT_OPTIONS = [2, 3, 4] as const;

export function resolveTeamNameCommit(
  drafts: readonly string[],
  index: number,
  currentName: string,
  presetName: string | undefined,
): { drafts: string[]; nextName: string | null } {
  const trimmed = (drafts[index] ?? "").trim().slice(0, 28);
  const finalName = trimmed || presetName || `Team ${index + 1}`;
  const nextDrafts = [...drafts];
  nextDrafts[index] = finalName;
  return {
    drafts: nextDrafts,
    nextName: finalName === currentName ? null : finalName,
  };
}

export function RoomTeamsCard({
  roomTeams,
  participants,
  isGm,
  onUpdateTeams,
}: {
  roomTeams: RoomTeamsState;
  participants: ParticipantPublic[];
  isGm: boolean;
  onUpdateTeams: (payload: RoomTeamsUpdatePayload) => void;
}): JSX.Element | null {
  const [nameDrafts, setNameDrafts] = useState<string[]>([]);
  const focusedIdxRef = useRef<number | null>(null);

  useEffect(() => {
    setNameDrafts((prev) =>
      roomTeams.teams.map((t, idx) =>
        focusedIdxRef.current === idx && prev[idx] !== undefined ? prev[idx] : t.name,
      ),
    );
  }, [roomTeams.teams]);

  // Non-GM players only see the card once the GM turns Room-Wide Teams on.
  if (!isGm && !roomTeams.enabled) {
    return null;
  }

  const byId = new Map(participants.map((p) => [p.id, p]));
  const moderatingGms = participants.filter((p) => p.isGm && p.gmMode === "moderating");

  const buildCurrentAssignments = (): Record<string, string> => {
    const map: Record<string, string> = {};
    for (const team of roomTeams.teams) {
      for (const memberId of team.memberIds) {
        map[memberId] = team.id;
      }
    }
    return map;
  };

  const handleCycleMember = (participantId: string, currentTeamId: string) => {
    if (!isGm || roomTeams.teams.length < 2) return;
    const idx = roomTeams.teams.findIndex((t) => t.id === currentTeamId);
    const nextTeam = roomTeams.teams[(idx + 1) % roomTeams.teams.length];
    if (!nextTeam) return;
    const nextAssignments = buildCurrentAssignments();
    nextAssignments[participantId] = nextTeam.id;
    onUpdateTeams({ assignments: nextAssignments });
  };

  const commitTeamName = (index: number) => {
    if (!isGm) return;
    const preset = TEAM_PRESETS[index];
    const currentTeam = roomTeams.teams[index];
    if (!currentTeam) return;
    const { drafts, nextName } = resolveTeamNameCommit(
      nameDrafts,
      index,
      currentTeam.name,
      preset?.name,
    );
    setNameDrafts(drafts);
    if (nextName === null) return;
    const nextNames = roomTeams.teams.map((t, i) => (i === index ? nextName : t.name));
    onUpdateTeams({ teamNames: nextNames });
  };

  return (
    <Card className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cobalt-soft text-cobalt">
            <Shield size={18} />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold leading-tight text-ink">
              Room-Wide Teams
            </h2>
            <p className="text-[11px] font-medium text-stone">
              Keep the same squads across Charades, Taboo &amp; Debate (or override per game).
            </p>
          </div>
        </div>

        {isGm ? (
          <button
            type="button"
            role="switch"
            aria-checked={roomTeams.enabled}
            aria-label="Toggle Room-Wide Teams"
            onClick={() => onUpdateTeams({ enabled: !roomTeams.enabled })}
            className={`btn-tactile inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer ${
              roomTeams.enabled
                ? "border-sage bg-sage text-white"
                : "border-line-strong bg-card-alt text-stone hover:text-ink"
            }`}
          >
            {roomTeams.enabled ? (
              <>
                <Check size={13} strokeWidth={3} /> On
              </>
            ) : (
              "Off"
            )}
          </button>
        ) : (
          <Pill tone="cobalt">Synced</Pill>
        )}
      </div>

      {roomTeams.enabled ? (
        <div className="space-y-3 pt-0.5">
          {isGm ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone">
                  Squads:
                </span>
                {TEAM_COUNT_OPTIONS.map((count) => {
                  const active = roomTeams.teamCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      onClick={() => onUpdateTeams({ teamCount: count })}
                      className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border px-2.5 text-sm font-bold cursor-pointer ${
                        active
                          ? "border-ink bg-ink text-cream"
                          : "border-line-strong bg-card text-ink hover:bg-card-alt"
                      }`}
                    >
                      {count}
                    </button>
                  );
                })}
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-[40px]"
                onClick={() => onUpdateTeams({ shuffle: true })}
              >
                <Shuffle size={14} /> Shuffle Teams
              </Button>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {roomTeams.teams.map((team, idx) => {
              const swatch = getAvatarColor(team.color);
              return (
                <div
                  key={team.id}
                  className="min-w-0 space-y-2 rounded-2xl border border-line bg-card-alt/65 p-3"
                  style={{ borderTop: `4px solid ${swatch.hex}` }}
                >
                  <div className="flex items-center justify-between gap-2">
                    {isGm ? (
                      <input
                        value={nameDrafts[idx] ?? team.name}
                        onChange={(e) => {
                          const next = [...nameDrafts];
                          next[idx] = e.target.value;
                          setNameDrafts(next);
                        }}
                        onFocus={() => {
                          focusedIdxRef.current = idx;
                        }}
                        onBlur={() => {
                          focusedIdxRef.current = null;
                          commitTeamName(idx);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.currentTarget.blur();
                          }
                        }}
                        maxLength={28}
                        aria-label={`Room team ${idx + 1} name`}
                        className="font-display h-10 min-h-[40px] min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1.5 py-1 text-base font-bold text-ink focus:border-line-strong focus:bg-card focus:outline-none"
                      />
                    ) : (
                      <span className="font-display block min-w-0 flex-1 truncate text-sm font-bold text-ink">
                        {team.name}
                      </span>
                    )}
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-card px-2 py-0.5 text-[10px] font-bold text-stone">
                      <Users size={10} /> {team.memberIds.length}
                    </span>
                  </div>

                  {team.memberIds.length === 0 ? (
                    <p className="text-[11px] font-medium text-stone">
                      No players assigned yet.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {team.memberIds.map((memberId) => {
                        const member = byId.get(memberId);
                        if (!member) return null;
                        if (isGm) {
                          return (
                            <button
                              key={member.id}
                              type="button"
                              title="Tap to move to next team"
                              onClick={() => handleCycleMember(member.id, team.id)}
                              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-card py-0.5 pl-1 pr-2.5 text-xs font-semibold text-ink transition-transform hover:border-ink active:scale-95 cursor-pointer"
                            >
                              <AvatarBadge
                                color={member.avatarColor}
                                icon={member.avatarIcon}
                                size="xs"
                              />
                              <span className="max-w-[100px] truncate">{member.nickname}</span>
                            </button>
                          );
                        }
                        return (
                          <span
                            key={member.id}
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-line bg-card py-0.5 pl-1 pr-2.5 text-xs font-semibold text-ink"
                          >
                            <AvatarBadge
                              color={member.avatarColor}
                              icon={member.avatarIcon}
                              size="xs"
                            />
                            <span className="max-w-[100px] truncate">{member.nickname}</span>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-medium text-stone">
            <span>
              {isGm
                ? "Tap any player chip to move them, or click a team name to rename."
                : "Teams carry into Charades, Taboo, Debate & Tonight's Session."}
            </span>
            {moderatingGms.length > 0 ? (
              <span>
                Moderating (sitting out):{" "}
                <strong className="text-ink">
                  {moderatingGms.map((p) => p.nickname).join(", ")}
                </strong>
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </Card>
  );
}
