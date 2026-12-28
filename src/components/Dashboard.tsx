import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Download,
  ExternalLink,
  Flame,
  History,
  Layers,
  MessageSquare,
  Settings,
  Smartphone,
} from 'lucide-react';
import type { DaySummary } from '../types/curriculum';
import type { PersistedProgressState } from '../types/state';
import { computeStreak } from '../storage/progressStore';

export function codingDayKey(day: number): string {
  return `day-${day}`;
}

export function designDayKey(day: number): string {
  return `day-${day}`;
}

export interface DashboardProps {
  summaries: DaySummary[];
  progress: PersistedProgressState;
  hasGeminiKey: boolean;
  canInstallApp: boolean;
  hasNativeInstallPrompt: boolean;
  isSharedGithubOrigin?: boolean;
  hasSavedProgress?: boolean;
  transferUrl?: string;
  onInstallApp: () => void;
  onSelectDay: (day: number) => void;
  onOpenCoding: (day: number) => void;
  onOpenDesign: (day: number) => void;
  onOpenSettings: () => void;
  onOpenRestoreProgress?: () => void;
}

const WEEK_TITLES: Record<1 | 2 | 3 | 4, string> = {
  1: 'Week 1 • Core Data Structures & Rate-Limited Ingress',
  2: 'Week 2 • Trees, Tries, Heaps & Safeguards Evaluation Pipelines',
  3: 'Week 3 • Graphs, DAGs, Dynamic Programming & Abuse Detection',
  4: 'Week 4 • Probabilistic Sketches, Staff+ Capstones & Production Readiness',
};

export const Dashboard: React.FC<DashboardProps> = ({
  summaries,
  progress,
  hasGeminiKey,
  canInstallApp,
  hasNativeInstallPrompt,
  isSharedGithubOrigin = false,
  hasSavedProgress = false,
  transferUrl,
  onInstallApp,
  onSelectDay,
  onOpenCoding,
  onOpenDesign,
  onOpenSettings,
  onOpenRestoreProgress,
}) => {
  const activeSummary = useMemo(
    () =>
      summaries.find((s) => s.day === progress.activeDay) ?? summaries[0],
    [summaries, progress.activeDay],
  );

  const [expandedWeeks, setExpandedWeeks] = useState<Record<number, boolean>>(() => ({
    [activeSummary?.week ?? 1]: true,
  }));

  const stats = useMemo(() => {
    const codingDone = Object.values(progress.coding).filter((c) =>
      Boolean(c.completedAtMs),
    ).length;
    const designDone = Object.values(progress.design).filter((d) =>
      Boolean(d.completedAtMs),
    ).length;
    const coreCompleted = codingDone + designDone;

    const codingDrillsDone = Object.values(progress.codingDrills).filter(
      (d) => d.completed,
    ).length;
    const designDrillsDone = Object.values(progress.designDrills).filter(
      (d) => d.completed,
    ).length;
    const drillsMastered = codingDrillsDone + designDrillsDone;

    const streak = computeStreak(progress.activeDates);
    const pct = Math.min(100, Math.round((coreCompleted / 60) * 100));

    return { coreCompleted, drillsMastered, streak, pct };
  }, [progress]);

  const toggleWeek = (week: 1 | 2 | 3 | 4): void => {
    setExpandedWeeks((prev) => ({ ...prev, [week]: !prev[week] }));
  };

  if (!activeSummary) {
    return null;
  }

  const todayCoding = progress.coding[codingDayKey(activeSummary.day)];
  const todayDesign = progress.design[designDayKey(activeSummary.day)];
  const isCodingDone = Boolean(todayCoding?.completedAtMs);
  const isDesignDone = Boolean(todayDesign?.completedAtMs);

  return (
    <div>
      {/* Compact Editorial Top Bar */}
      <header className="sticky-topbar">
        <div className="sticky-topbar-inner" style={{ maxWidth: 1080 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div
              aria-hidden="true"
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                backgroundColor: 'var(--accent)',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 4px 12px rgba(200, 90, 50, 0.25)',
              }}
            >
              <BookOpen size={19} strokeWidth={2.2} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h1
                className="font-display"
                style={{
                  fontSize: 'clamp(16px, 3.8vw, 19px)',
                  lineHeight: 1.25,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                The Interview Training App
              </h1>
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--ink-muted)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                Anthropic Staff+ Safeguards Evals • 30-Day Python Sprint
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={onOpenSettings}
            aria-label="Open settings"
            data-testid="open-settings-btn"
            style={{ padding: '0 13px', flexShrink: 0 }}
          >
            <span style={{ position: 'relative', display: 'inline-flex' }}>
              <Settings size={17} aria-hidden="true" />
              {hasGeminiKey && (
                <span
                  title="Gemini API key configured"
                  aria-label="Gemini API key configured"
                  style={{
                    position: 'absolute',
                    top: -2,
                    right: -3,
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    backgroundColor: 'var(--sage)',
                    border: '1.5px solid #FFFFFF',
                  }}
                />
              )}
            </span>
            <span>Settings</span>
          </button>
        </div>
      </header>

      <main className="app-shell">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {/* 1-Tap Progress Transfer Banner on Legacy github.io Link */}
          {isSharedGithubOrigin && hasSavedProgress && transferUrl && (
            <section
              aria-label="Move saved progress to the installable app"
              data-testid="cross-origin-transfer-banner"
              className="card"
              style={{
                padding: '15px 16px',
                borderColor: 'var(--sage-border)',
                backgroundColor: 'var(--sage-soft)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ minWidth: 0, flex: '1 1 220px' }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 14.5,
                    color: 'var(--ink)',
                    lineHeight: 1.35,
                  }}
                >
                  Move your saved progress to the installable app
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: 'var(--ink-secondary)',
                    lineHeight: 1.45,
                    marginTop: 2,
                  }}
                >
                  Your completed days are stored on this older web link. Tap once
                  to copy them into the dedicated app so nothing gets lost.
                </div>
              </div>

              <a
                href={transferUrl}
                className="btn btn-primary"
                data-testid="cross-origin-transfer-btn"
                style={{ padding: '0 16px', flexShrink: 0, textDecoration: 'none' }}
              >
                <ExternalLink size={16} aria-hidden="true" />
                <span>Move Progress</span>
              </a>
            </section>
          )}

          {/* Android / Mobile Install App Card (hides automatically once installed) */}
          {canInstallApp && (
            <section
              aria-label="Install app on your phone"
              className="card"
              style={{
                padding: '14px 16px',
                borderColor: 'var(--accent-border)',
                backgroundColor: 'var(--accent-soft)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0, flex: '1 1 200px' }}>
                <div
                  aria-hidden="true"
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 11,
                    backgroundColor: '#FFFFFF',
                    border: '1px solid var(--accent-border)',
                    color: 'var(--accent)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <Smartphone size={19} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--ink)', lineHeight: 1.3 }}>
                    Install on your phone
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.4 }}>
                    {hasNativeInstallPrompt
                      ? 'One-tap full-screen app with offline Python.'
                      : 'Full-screen Android & iPhone app — works offline.'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary"
                data-testid="install-pwa-btn"
                onClick={onInstallApp}
                style={{ padding: '0 16px', flexShrink: 0 }}
              >
                <Download size={16} aria-hidden="true" />
                <span>Install App</span>
              </button>
            </section>
          )}

          {/* Calm Summary Progress Card */}
          <section className="card" aria-label="30-day sprint progress">
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.08em',
                    color: 'var(--accent)',
                  }}
                >
                  Sprint Cadence
                </span>
                <h2
                  className="font-display"
                  style={{ fontSize: 22, marginTop: 2, lineHeight: 1.3 }}
                >
                  Day {activeSummary.day} of 30
                </h2>
              </div>
              <span className="badge badge-neutral font-mono">
                {stats.pct}% Complete
              </span>
            </div>

            {/* Terracotta Progress Bar */}
            <div
              role="progressbar"
              aria-valuenow={stats.coreCompleted}
              aria-valuemin={0}
              aria-valuemax={60}
              aria-label="Completed core interview sessions"
              style={{
                width: '100%',
                height: 8,
                borderRadius: 999,
                backgroundColor: 'var(--bg-subtle)',
                overflow: 'hidden',
                marginBottom: 18,
              }}
            >
              <div
                style={{
                  width: `${stats.pct}%`,
                  height: '100%',
                  borderRadius: 999,
                  backgroundColor: 'var(--accent)',
                  transition: 'width 260ms ease',
                }}
              />
            </div>

            <div className="stats-grid">
              <div className="card-subtle" style={{ padding: '12px 14px' }}>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
                  Core Sessions
                </div>
                <div
                  className="font-mono"
                  style={{ fontSize: 19, fontWeight: 700, marginTop: 2 }}
                >
                  {stats.coreCompleted}/60
                </div>
              </div>
              <div className="card-subtle" style={{ padding: '12px 14px' }}>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', fontWeight: 600 }}>
                  Mastered Drills
                </div>
                <div
                  className="font-mono"
                  style={{ fontSize: 19, fontWeight: 700, marginTop: 2 }}
                >
                  {stats.drillsMastered}/150
                </div>
              </div>
              <div className="card-subtle" style={{ padding: '12px 14px' }}>
                <div
                  style={{
                    fontSize: 11.5,
                    color: 'var(--ink-muted)',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <Flame size={13} color="var(--accent)" aria-hidden="true" />
                  <span>Streak</span>
                </div>
                <div
                  className="font-mono"
                  style={{ fontSize: 19, fontWeight: 700, marginTop: 2 }}
                >
                  {stats.streak}-day
                </div>
              </div>
            </div>

            {stats.coreCompleted === 0 && onOpenRestoreProgress && (
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 12,
                  borderTop: '1px dashed var(--border-strong)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    fontSize: 13,
                    color: 'var(--ink-secondary)',
                    lineHeight: 1.45,
                    flex: '1 1 190px',
                  }}
                >
                  Already completed earlier days on another link or phone?
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  data-testid="dashboard-restore-progress-btn"
                  onClick={onOpenRestoreProgress}
                  style={{ padding: '0 14px', flexShrink: 0, fontSize: 13 }}
                >
                  <History size={15} aria-hidden="true" />
                  <span>Restore Progress</span>
                </button>
              </div>
            )}
          </section>

          {/* Featured Today Section */}
          <section aria-labelledby="today-heading">
            <div style={{ marginBottom: 14 }}>
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--ink-muted)',
                  marginBottom: 4,
                }}
              >
                Week {activeSummary.week} • {activeSummary.bookAnchor}
              </div>
              <h2
                id="today-heading"
                className="font-display"
                style={{ fontSize: 'clamp(19px, 4.2vw, 24px)', lineHeight: 1.35 }}
              >
                Today: Day {activeSummary.day} — {activeSummary.theme}
              </h2>
            </div>

            <div className="today-grid">
              {/* Coding Card */}
              <article
                className="card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 18,
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 12,
                    }}
                  >
                    <span className="badge badge-terracotta">
                      <Code2 size={13} aria-hidden="true" />
                      <span>Coding • 30 min • Python 3</span>
                    </span>
                    {isCodingDone && (
                      <span className="badge badge-sage">
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>Completed</span>
                      </span>
                    )}
                  </div>

                  <h3
                    className="font-display"
                    style={{ fontSize: 18.5, lineHeight: 1.4, marginBottom: 10 }}
                  >
                    {activeSummary.codingTitle}
                  </h3>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <span className="badge badge-neutral">
                      <Layers size={12} aria-hidden="true" />
                      <span>Visual DS: {activeSummary.codingDsLabel}</span>
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-primary btn-lg btn-full"
                  data-testid="open-coding-cta"
                  onClick={() => onOpenCoding(activeSummary.day)}
                >
                  <span>
                    {todayCoding?.phase === 'sprint'
                      ? `Resume Day ${activeSummary.day} Coding`
                      : todayCoding?.phase === 'followups'
                        ? `Continue Day ${activeSummary.day} Follow-Ups`
                        : isCodingDone
                          ? 'Review Coding Session'
                          : `Start Day ${activeSummary.day} Coding`}
                  </span>
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              </article>

              {/* System Design Card */}
              <article
                className="card"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 18,
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 12,
                    }}
                  >
                    <span className="badge badge-neutral">
                      <MessageSquare size={13} aria-hidden="true" />
                      <span>System Design • 30 min • Guided Studio</span>
                    </span>
                    {isDesignDone && (
                      <span className="badge badge-sage">
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>Completed</span>
                      </span>
                    )}
                  </div>

                  <h3
                    className="font-display"
                    style={{ fontSize: 18.5, lineHeight: 1.4, marginBottom: 10 }}
                  >
                    {activeSummary.designTitle}
                  </h3>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <span className="badge badge-neutral">
                      Clarify → Whiteboard → Trade-Offs
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-dark btn-lg btn-full"
                  data-testid="open-design-cta"
                  onClick={() => onOpenDesign(activeSummary.day)}
                >
                  <span>
                    {todayDesign?.phase === 'sprint'
                      ? `Resume Day ${activeSummary.day} Design`
                      : isDesignDone
                        ? 'Review Design Session'
                        : `Start Day ${activeSummary.day} Design`}
                  </span>
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              </article>
            </div>
          </section>

          {/* Scrollable Mobile 30-Day Pill Strip */}
          <section aria-label="Quick 30-day selector">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 8,
              }}
            >
              <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--ink-secondary)' }}>
                Jump to Any Day (1–30)
              </h3>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                Tap a day to preview
              </span>
            </div>

            <div className="scroll-strip" role="list">
              {summaries.map((item) => {
                const isSelected = item.day === activeSummary.day;
                const cDone = Boolean(progress.coding[codingDayKey(item.day)]?.completedAtMs);
                const dDone = Boolean(progress.design[designDayKey(item.day)]?.completedAtMs);

                return (
                  <button
                    key={item.day}
                    type="button"
                    role="listitem"
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => {
                      onSelectDay(item.day);
                      setExpandedWeeks((prev) => ({ ...prev, [item.week]: true }));
                    }}
                    style={{
                      minHeight: 44,
                      minWidth: 56,
                      padding: '6px 12px',
                      borderRadius: 12,
                      border: isSelected
                        ? '1.5px solid var(--accent)'
                        : '1px solid var(--border)',
                      backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--surface)',
                      color: isSelected ? 'var(--accent)' : 'var(--ink)',
                      display: 'inline-flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      flexShrink: 0,
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: 13,
                    }}
                  >
                    <span className="font-mono">D{item.day}</span>
                    <span style={{ display: 'inline-flex', gap: 4 }}>
                      <span
                        title={cDone ? 'Coding completed' : 'Coding pending'}
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          backgroundColor: cDone ? 'var(--sage)' : '#DDD8CE',
                        }}
                      />
                      <span
                        title={dDone ? 'Design completed' : 'Design pending'}
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          backgroundColor: dDone ? 'var(--sage)' : '#DDD8CE',
                        }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Week 1–4 Expandable 30-Day Roadmap */}
          <section aria-label="30-day curriculum roadmap">
            <h3
              className="font-display"
              style={{ fontSize: 18, marginBottom: 12 }}
            >
              30-Day Curriculum Roadmap
            </h3>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {([1, 2, 3, 4] as const).map((week) => {
                const weekDays = summaries.filter((s) => s.week === week);
                const isOpen = Boolean(expandedWeeks[week]);
                const weekDoneCount = weekDays.reduce((acc, s) => {
                  const c = progress.coding[codingDayKey(s.day)]?.completedAtMs ? 1 : 0;
                  const d = progress.design[designDayKey(s.day)]?.completedAtMs ? 1 : 0;
                  return acc + c + d;
                }, 0);

                return (
                  <div key={week} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => toggleWeek(week)}
                      style={{
                        width: '100%',
                        minHeight: 54,
                        padding: '14px 18px',
                        border: 'none',
                        background: 'transparent',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--ink)' }}>
                          {WEEK_TITLES[week]}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                          {weekDoneCount} / {weekDays.length * 2} sessions completed
                        </div>
                      </div>
                      {isOpen ? (
                        <ChevronUp size={18} color="var(--ink-muted)" aria-hidden="true" />
                      ) : (
                        <ChevronDown size={18} color="var(--ink-muted)" aria-hidden="true" />
                      )}
                    </button>

                    {isOpen && (
                      <div
                        style={{
                          borderTop: '1px solid var(--border)',
                          padding: '10px 14px 14px',
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                          gap: 10,
                        }}
                      >
                        {weekDays.map((item) => {
                          const selected = item.day === activeSummary.day;
                          const cDone = Boolean(
                            progress.coding[codingDayKey(item.day)]?.completedAtMs,
                          );
                          const dDone = Boolean(
                            progress.design[designDayKey(item.day)]?.completedAtMs,
                          );

                          return (
                            <div
                              key={item.day}
                              style={{
                                padding: 14,
                                borderRadius: 12,
                                border: selected
                                  ? '1.5px solid var(--accent)'
                                  : '1px solid var(--border)',
                                backgroundColor: selected
                                  ? 'var(--accent-soft)'
                                  : 'var(--surface-tint)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 8,
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: 8,
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => onSelectDay(item.day)}
                                  style={{
                                    minHeight: 44,
                                    border: 'none',
                                    background: 'transparent',
                                    padding: '4px 0',
                                    textAlign: 'left',
                                    cursor: 'pointer',
                                    fontWeight: 700,
                                    fontSize: 13.5,
                                    color: selected ? 'var(--accent)' : 'var(--ink)',
                                  }}
                                >
                                  Day {item.day} — {item.theme}
                                </button>
                                <span
                                  className="font-mono"
                                  style={{
                                    fontSize: 11,
                                    color: cDone && dDone ? 'var(--sage)' : 'var(--ink-muted)',
                                    fontWeight: 700,
                                    flexShrink: 0,
                                  }}
                                >
                                  {(cDone ? 1 : 0) + (dDone ? 1 : 0)}/2
                                </span>
                              </div>

                              <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                                <div>
                                  <strong>Code:</strong> {item.codingTitle}
                                </div>
                                <div>
                                  <strong>Design:</strong> {item.designTitle}
                                </div>
                              </div>

                              <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  onClick={() => onOpenCoding(item.day)}
                                  style={{
                                    flex: 1,
                                    minHeight: 44,
                                    fontSize: 12.5,
                                    padding: '0 10px',
                                  }}
                                >
                                  {cDone ? '✓ Coding' : 'Coding'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  onClick={() => onOpenDesign(item.day)}
                                  style={{
                                    flex: 1,
                                    minHeight: 44,
                                    fontSize: 12.5,
                                    padding: '0 10px',
                                  }}
                                >
                                  {dDone ? '✓ Design' : 'Design'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};

export default Dashboard;
