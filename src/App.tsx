import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import type { DayModule } from './types/curriculum';
import type {
  AppSettings,
  CodingProgress,
  DesignProgress,
  DrillCodingProgress,
  DrillDesignProgress,
  PersistedProgressState,
} from './types/state';
import { DAY_SUMMARIES, loadDayModule } from './data/index';
import {
  createTimer,
  loadProgress,
  loadSettings,
  markTodayActive,
  resetProgress,
  saveProgress,
  saveSettings,
} from './storage/progressStore';
import { Dashboard, codingDayKey, designDayKey } from './components/Dashboard';
import { CodingSession } from './components/CodingSession';
import { DesignSession } from './components/DesignSession';
import { SettingsModal } from './components/SettingsModal';
import { InstallAppModal } from './components/InstallAppModal';
import { usePwaInstall } from './hooks/usePwaInstall';

type ActiveView =
  | { kind: 'dashboard' }
  | { kind: 'coding'; day: number }
  | { kind: 'design'; day: number };

export function App(): React.ReactElement {
  const [progress, setProgress] = useState<PersistedProgressState>(() =>
    loadProgress(),
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [view, setView] = useState<ActiveView>({ kind: 'dashboard' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const pwaInstall = usePwaInstall();

  // Lazy-loaded day module cache & load status
  const moduleCacheRef = useRef<Map<number, DayModule>>(new Map());
  const [loadedModule, setLoadedModule] = useState<DayModule | null>(null);
  const [loadingDay, setLoadingDay] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Subtle "Saved on device" toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didMountRef = useRef(false);

  const showToast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Persist progress changes automatically to localStorage
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    saveProgress(progress);
  }, [progress]);

  // Lazy-load week bundle for active coding/design day
  const targetDay = view.kind === 'dashboard' ? null : view.day;

  useEffect(() => {
    if (targetDay === null) {
      setLoadingDay(null);
      setLoadError(null);
      return;
    }

    const cached = moduleCacheRef.current.get(targetDay);
    if (cached) {
      setLoadedModule(cached);
      setLoadingDay(null);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setLoadingDay(targetDay);
    setLoadError(null);

    loadDayModule(targetDay)
      .then((mod: DayModule) => {
        if (cancelled) return;
        moduleCacheRef.current.set(targetDay, mod);
        setLoadedModule(mod);
        setLoadingDay(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const detail =
          err instanceof Error ? err.message : 'Unable to load curriculum module.';
        setLoadError(detail);
        setLoadingDay(null);
      });

    return () => {
      cancelled = true;
    };
  }, [targetDay, reloadNonce]);

  const handleSelectDay = useCallback((day: number) => {
    setProgress((prev) =>
      prev.activeDay === day ? prev : { ...prev, activeDay: day },
    );
  }, []);

  const handleOpenCoding = useCallback((day: number) => {
    setProgress((prev) =>
      prev.activeDay === day ? prev : { ...prev, activeDay: day },
    );
    setView({ kind: 'coding', day });
    window.scrollTo?.({ top: 0 });
  }, []);

  const handleOpenDesign = useCallback((day: number) => {
    setProgress((prev) =>
      prev.activeDay === day ? prev : { ...prev, activeDay: day },
    );
    setView({ kind: 'design', day });
    window.scrollTo?.({ top: 0 });
  }, []);

  const handleBackToDashboard = useCallback(() => {
    setView({ kind: 'dashboard' });
    window.scrollTo?.({ top: 0 });
  }, []);

  const handleUpdateCoding = useCallback(
    (day: number, starterCode: string, updater: (prev: CodingProgress) => CodingProgress) => {
      const key = codingDayKey(day);
      let shouldToast = false;
      setProgress((prev) => {
        const current: CodingProgress = prev.coding[key] ?? {
          phase: 'question',
          timer: createTimer(),
          code: starterCode,
        };
        const nextCoding = updater(current);
        if (nextCoding.phase !== current.phase || nextCoding.completedAtMs !== current.completedAtMs) {
          shouldToast = true;
        }
        const engaged =
          nextCoding.phase !== 'question' ||
          Boolean(nextCoding.lastRun) ||
          Boolean(nextCoding.completedAtMs);

        const nextState: PersistedProgressState = {
          ...prev,
          coding: {
            ...prev.coding,
            [key]: nextCoding,
          },
        };
        return engaged ? markTodayActive(nextState) : nextState;
      });
      if (shouldToast) {
        showToast('Saved on device');
      }
    },
    [showToast],
  );

  const handleUpdateCodingDrill = useCallback(
    (
      drillId: string,
      starterCode: string,
      updater: (prev: DrillCodingProgress) => DrillCodingProgress,
    ) => {
      let newlyCompleted = false;
      let newlyChecked = false;
      setProgress((prev) => {
        const current: DrillCodingProgress = prev.codingDrills[drillId] ?? {
          code: starterCode,
          revealed: false,
          completed: false,
        };
        const nextDrill = updater(current);
        if (nextDrill.completed && !current.completed) {
          newlyCompleted = true;
        } else if (nextDrill.checked && !current.checked) {
          newlyChecked = true;
        }
        return markTodayActive({
          ...prev,
          codingDrills: {
            ...prev.codingDrills,
            [drillId]: nextDrill,
          },
        });
      });
      if (newlyCompleted) {
        showToast('Drill mastered • Saved on device');
      } else if (newlyChecked) {
        showToast('Checked • Saved on device');
      }
    },
    [showToast],
  );

  const handleUpdateDesign = useCallback(
    (day: number, updater: (prev: DesignProgress) => DesignProgress) => {
      const key = designDayKey(day);
      let shouldToast = false;
      setProgress((prev) => {
        const current: DesignProgress = prev.design[key] ?? {
          phase: 'question',
          timer: createTimer(),
          currentStageIndex: 0,
          transcript: [],
          checkedRubricIds: [],
        };
        const nextDesign = updater(current);
        if (nextDesign.phase !== current.phase || nextDesign.completedAtMs !== current.completedAtMs) {
          shouldToast = true;
        }
        const engaged =
          nextDesign.phase !== 'question' ||
          nextDesign.transcript.length > 0 ||
          Boolean(nextDesign.completedAtMs);

        const nextState: PersistedProgressState = {
          ...prev,
          design: {
            ...prev.design,
            [key]: nextDesign,
          },
        };
        return engaged ? markTodayActive(nextState) : nextState;
      });
      if (shouldToast) {
        showToast('Saved on device');
      }
    },
    [showToast],
  );

  const handleUpdateDesignDrill = useCallback(
    (
      drillId: string,
      updater: (prev: DrillDesignProgress) => DrillDesignProgress,
    ) => {
      let newlyCompleted = false;
      setProgress((prev) => {
        const current: DrillDesignProgress = prev.designDrills[drillId] ?? {
          notes: '',
          revealed: false,
          completed: false,
        };
        const nextDrill = updater(current);
        if (nextDrill.completed && !current.completed) {
          newlyCompleted = true;
        }
        return markTodayActive({
          ...prev,
          designDrills: {
            ...prev.designDrills,
            [drillId]: nextDrill,
          },
        });
      });
      if (newlyCompleted) {
        showToast('Drill mastered • Saved on device');
      }
    },
    [showToast],
  );

  const handleSaveSettings = useCallback(
    (next: AppSettings) => {
      setSettings(next);
      saveSettings(next);
      showToast('Settings saved on device');
    },
    [showToast],
  );

  const handleImportProgress = useCallback(
    (next: PersistedProgressState) => {
      setProgress(next);
      saveProgress(next);
      setView({ kind: 'dashboard' });
      showToast('Backup restored • Saved on device');
    },
    [showToast],
  );

  const handleResetProgress = useCallback(() => {
    const empty = resetProgress();
    setProgress(empty);
    setView({ kind: 'dashboard' });
    showToast('Progress reset on device');
  }, [showToast]);

  const handleInstallApp = useCallback(async () => {
    const outcome = await pwaInstall.triggerInstall();
    if (outcome === 'accepted') {
      showToast('Interview Coach installed!');
    } else if (outcome === 'fallback') {
      setInstallModalOpen(true);
    }
  }, [pwaInstall, showToast]);

  const renderMainContent = (): React.ReactElement => {
    if (view.kind === 'dashboard') {
      return (
        <Dashboard
          summaries={DAY_SUMMARIES}
          progress={progress}
          hasGeminiKey={Boolean(settings.geminiApiKey.trim())}
          canInstallApp={!pwaInstall.isInstalled}
          hasNativeInstallPrompt={pwaInstall.hasNativePrompt}
          onInstallApp={() => void handleInstallApp()}
          onSelectDay={handleSelectDay}
          onOpenCoding={handleOpenCoding}
          onOpenDesign={handleOpenDesign}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      );
    }

    if (loadingDay !== null || !loadedModule || loadedModule.day !== view.day) {
      if (loadError) {
        return (
          <div className="app-shell-narrow">
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h1 className="font-display" style={{ fontSize: 20 }}>
                Could not load Day {view.day}
              </h1>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-secondary)' }}>
                {loadError}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => setReloadNonce((n) => n + 1)}
                >
                  <RefreshCw size={16} aria-hidden="true" />
                  <span>Retry Loading Day {view.day}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleBackToDashboard}
                >
                  <ArrowLeft size={16} aria-hidden="true" />
                  <span>Back to Dashboard</span>
                </button>
              </div>
            </div>
          </div>
        );
      }

      return (
        <div className="app-shell-narrow">
          <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
          <div
            className="card"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: 24,
            }}
          >
            <Loader2
              size={20}
              color="var(--accent)"
              aria-hidden="true"
              style={{ animation: 'spin 1s linear infinite' }}
            />
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>
                Loading Day {view.day} curriculum…
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-muted)' }}>
                Preparing problem brief, test suite, and visual trace.
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (view.kind === 'coding') {
      const codingProgress: CodingProgress = progress.coding[
        codingDayKey(loadedModule.day)
      ] ?? {
        phase: 'question',
        timer: createTimer(),
        code: loadedModule.coding.starterCode,
      };

      return (
        <CodingSession
          problem={loadedModule.coding}
          progress={codingProgress}
          drillProgressMap={progress.codingDrills}
          settings={settings}
          onUpdateProgress={(updater) =>
            handleUpdateCoding(
              loadedModule.day,
              loadedModule.coding.starterCode,
              updater,
            )
          }
          onUpdateDrillProgress={(drillId, updater) => {
            const drill = loadedModule.coding.similarDrills.find(
              (d) => d.id === drillId,
            );
            handleUpdateCodingDrill(drillId, drill?.starterCode ?? '', updater);
          }}
          onBack={handleBackToDashboard}
        />
      );
    }

    const designProgress: DesignProgress = progress.design[
      designDayKey(loadedModule.day)
    ] ?? {
      phase: 'question',
      timer: createTimer(),
      currentStageIndex: 0,
      transcript: [],
      checkedRubricIds: [],
    };

    return (
      <DesignSession
        problem={loadedModule.design}
        progress={designProgress}
        drillProgressMap={progress.designDrills}
        settings={settings}
        onUpdateProgress={(updater) =>
          handleUpdateDesign(loadedModule.day, updater)
        }
        onUpdateDrillProgress={handleUpdateDesignDrill}
        onBack={handleBackToDashboard}
      />
    );
  };

  return (
    <>
      {renderMainContent()}

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSaveSettings={handleSaveSettings}
        progress={progress}
        onImportProgress={handleImportProgress}
        onResetProgress={handleResetProgress}
        canInstallApp={!pwaInstall.isInstalled}
        onInstallApp={() => void handleInstallApp()}
      />

      <InstallAppModal
        open={installModalOpen}
        platform={pwaInstall.platform}
        isInAppBrowser={pwaInstall.isInAppBrowser}
        isSharedGithubOrigin={pwaInstall.isSharedGithubOrigin}
        onClose={() => setInstallModalOpen(false)}
      />

      {toastMessage && (
        <div className="toast-pill" role="status" aria-live="polite">
          <CheckCircle2 size={15} color="#7CD4A7" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
    </>
  );
}

export default App;
