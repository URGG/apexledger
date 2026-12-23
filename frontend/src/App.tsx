import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { LiveQuotesPayload, MainViewId, MarketPayload, PlanResponse, PlanState } from "./types/planner";
import { DEFAULT_EXECUTION, PRESETS, type PresetKey } from "./data/presets";
import { useThemePalette } from "./hooks/useElementSize";
import { calculatePlan, fetchLiveQuotes, fetchMarketData, runPredictiveModel } from "./services/api";
import { getRedirectAuthError, initCloud, loadUserPlan, saveUserPlan } from "./services/cloud";
import { TooltipProvider } from "./components/common/Tooltip";
import { Header } from "./components/layout/Header";
import { HeroMetrics } from "./components/layout/HeroMetrics";
import { CashflowView } from "./components/views/CashflowView";
import { ExecuteView } from "./components/views/ExecuteView";
import { MarketsView } from "./components/views/MarketsView";
import { ForecastView } from "./components/views/ForecastView";
import { AuthModal } from "./components/modals/AuthModal";

const LOCAL_STORAGE_KEY = "apexledger_guest_state_v2";
const LAST_UID_KEY = "apexledger_last_uid_v1";
const THEME_KEY = "apexledger_theme_v1";

function cloneState(src: PlanState): PlanState {
  return JSON.parse(JSON.stringify(src)) as PlanState;
}

function normalizeState(raw: Partial<PlanState>): PlanState {
  const base = cloneState(PRESETS.cards_and_car);
  const rawInv = (raw.investing || {}) as Partial<PlanState["investing"]>;
  const rawExec = (rawInv.execution || {}) as Partial<PlanState["investing"]["execution"]>;
  return {
    ...base,
    ...raw,
    incomes: raw.incomes?.length ? raw.incomes : base.incomes,
    debts: Array.isArray(raw.debts) ? raw.debts : [],
    expenses: { ...base.expenses, ...(raw.expenses || {}) },
    spending_items: Array.isArray(raw.spending_items) ? raw.spending_items : base.spending_items || [],
    use_itemized_spending:
      typeof raw.use_itemized_spending === "boolean"
        ? raw.use_itemized_spending
        : Boolean(raw.spending_items?.length),
    investing: {
      ...base.investing,
      ...rawInv,
      execution: {
        ...DEFAULT_EXECUTION,
        ...rawExec,
        holdings: { ...DEFAULT_EXECUTION.holdings, ...(rawExec.holdings || {}) },
        checklist: { ...(rawExec.checklist || {}) },
        rebalance_deposit: rawExec.rebalance_deposit ?? rawInv.monthly_invest ?? base.investing.monthly_invest,
      },
    },
  };
}

function readInitialBoot(): {
  state: PlanState;
  preset: PresetKey | "__custom__";
  customized: boolean;
} {
  try {
    const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (saved) {
      return {
        state: normalizeState(JSON.parse(saved)),
        preset: "__custom__",
        customized: true,
      };
    }
  } catch {
    // Fall back to default preset cleanly
  }
  return {
    state: cloneState(PRESETS.cards_and_car),
    preset: "cards_and_car",
    customized: false,
  };
}

export function App() {
  const initialBoot = useRef(readInitialBoot());
  const [planState, setPlanState] = useState<PlanState>(initialBoot.current.state);
  const [activePreset, setActivePreset] = useState<PresetKey | "__custom__">(initialBoot.current.preset);
  const [hasCustomEdits, setHasCustomEdits] = useState(initialBoot.current.customized);

  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  const [activeView, setActiveView] = useState<MainViewId>("cashflow");
  const [planResp, setPlanResp] = useState<PlanResponse | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);

  const [marketPayload, setMarketPayload] = useState<MarketPayload | null>(null);
  const [liveQuotes, setLiveQuotes] = useState<LiveQuotesPayload | null>(null);
  const [autoLive, setAutoLive] = useState(true);
  const [lastQuoteTime, setLastQuoteTime] = useState<string | null>(null);
  const [marketStatus, setMarketStatus] = useState("Loading live market data...");
  const [marketLoading, setMarketLoading] = useState(false);
  const [selectedSymbol, setSelectedSymbol] = useState("VTI");
  const [selectedTimeframe, setSelectedTimeframe] = useState("1y");

  const [user, setUser] = useState<User | null>(null);
  const [syncState, setSyncState] = useState<{ label: string; synced: boolean }>({
    label: "Save Plan",
    synced: false,
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [redirectAuthError, setRedirectAuthError] = useState<string | null>(null);

  const rebManualRef = useRef(false);
  const skipNextSaveRef = useRef(false);
  const abortCtrlRef = useRef<AbortController | null>(null);
  const cloudTimerRef = useRef<number | null>(null);
  const stateRef = useRef(planState);
  stateRef.current = planState;
  const userRef = useRef(user);
  userRef.current = user;

  const palette = useThemePalette(theme);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0c0d11" : "#f5f6f8");
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Ignore storage failures in private browsing
    }
  }, [theme]);

  const persistLocalAndCloud = useCallback((payload: PlanState) => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage failures
    }
    const activeUser = userRef.current;
    if (!activeUser) return;
    try {
      localStorage.setItem(LAST_UID_KEY, activeUser.id);
    } catch {
      // Ignore storage failures
    }

    setSyncState({ label: "Saving...", synced: false });
    if (cloudTimerRef.current) window.clearTimeout(cloudTimerRef.current);
    cloudTimerRef.current = window.setTimeout(async () => {
      try {
        await saveUserPlan(payload);
        setSyncState({ label: "Synced", synced: true });
      } catch {
        setSyncState({ label: "Retry Sync", synced: false });
      }
    }, 900);
  }, []);

  const executePlanRequest = useCallback(
    async (payload: PlanState, skipSave: boolean) => {
      if (abortCtrlRef.current) abortCtrlRef.current.abort();
      const ctrl = new AbortController();
      abortCtrlRef.current = ctrl;

      try {
        const res = await calculatePlan(payload, ctrl.signal);
        setPlanError(null);
        setPlanResp(res);
        if (!skipSave) {
          persistLocalAndCloud(payload);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setPlanError(err instanceof Error ? err.message : "Unable to connect to the calculation server right now.");
      }
    },
    [persistLocalAndCloud]
  );

  // Debounced reactive calculation whenever planState changes
  const firstRunRef = useRef(true);
  useEffect(() => {
    const skipSave = skipNextSaveRef.current || firstRunRef.current;
    skipNextSaveRef.current = false;
    if (firstRunRef.current) {
      firstRunRef.current = false;
      executePlanRequest(planState, true);
      return;
    }
    const timer = window.setTimeout(() => executePlanRequest(planState, skipSave), 160);
    return () => window.clearTimeout(timer);
  }, [planState, executePlanRequest]);

  const loadQuotes = useCallback(async (force = false) => {
    try {
      const q = await fetchLiveQuotes(force);
      if (Object.keys(q.quotes || {}).length) {
        setLiveQuotes(q);
        setLastQuoteTime(new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      }
    } catch {
      // Non-blocking background quote poll
    }
  }, []);

  const loadMarket = useCallback(async (force = false) => {
    setMarketLoading(true);
    if (force) setMarketStatus("Fetching live Yahoo Finance quotes & updating model...");
    try {
      const payload = await fetchMarketData(force);
      setMarketPayload(payload);
      if (Object.keys(payload.assets || {}).length) {
        setMarketStatus(`${payload.source} • Updated ${payload.fetched_at || "recently"}`);
      } else {
        setMarketStatus("Market API offline — connect to internet and click Refresh Live Quotes.");
      }
    } catch (err) {
      setMarketStatus(err instanceof Error ? err.message : "Unable to reach market data API.");
    } finally {
      setMarketLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!autoLive || (activeView !== "markets" && activeView !== "execute")) return;
    loadQuotes(false);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadQuotes(false);
      }
    }, 20000);
    return () => window.clearInterval(id);
  }, [autoLive, activeView, loadQuotes]);

  const mergedMarketPayload = useMemo<MarketPayload | null>(() => {
    if (!marketPayload) return null;
    if (!liveQuotes?.quotes) return marketPayload;
    const nextAssets: MarketPayload["assets"] = {};
    for (const [sym, asset] of Object.entries(marketPayload.assets || {})) {
      const q = liveQuotes.quotes[sym];
      nextAssets[sym] = q
        ? {
            ...asset,
            latest_price: q.latest_price,
            prev_close: q.prev_close,
            day_change: q.day_change,
            day_change_pct: q.day_change_pct,
            market_state: q.market_state,
            intraday_points: q.intraday_points,
          }
        : asset;
    }
    return { ...marketPayload, assets: nextAssets };
  }, [marketPayload, liveQuotes]);

  const syncFromCloudOrSeed = useCallback(async (cloudUser: User | null) => {
    if (!cloudUser) return;
    try {
      setSyncState({ label: "Loading...", synced: false });
      const cloud = await loadUserPlan();
      let prevUid: string | null = null;
      try {
        prevUid = localStorage.getItem(LAST_UID_KEY);
        localStorage.setItem(LAST_UID_KEY, cloudUser.id);
      } catch {
        prevUid = null;
      }

      if (cloud) {
        skipNextSaveRef.current = true;
        rebManualRef.current =
          cloud.investing.execution.rebalance_deposit !== cloud.investing.monthly_invest;
        setActivePreset("__custom__");
        setHasCustomEdits(true);
        setPlanState(cloud);
      } else if (!prevUid || prevUid === cloudUser.id) {
        await saveUserPlan(stateRef.current);
      } else {
        rebManualRef.current = false;
        setActivePreset("blank");
        setHasCustomEdits(false);
        setPlanState(cloneState(PRESETS.blank));
      }
      setSyncState({ label: "Synced", synced: true });
    } catch {
      setSyncState({ label: "Retry Sync", synced: false });
    }
  }, []);

  // Parallel boot: market + live quote fetch + Supabase auth initialization
  useEffect(() => {
    loadMarket(false);
    loadQuotes(false);

    let alive = true;
    const redirErr = getRedirectAuthError();

    initCloud(async (nextUser) => {
      if (!alive) return;
      setUser(nextUser);
      if (nextUser) {
        setSyncState({ label: "Synced", synced: true });
        await syncFromCloudOrSeed(nextUser);
      } else {
        setSyncState({ label: "Save Plan", synced: false });
      }
    }).then(async ({ user: initUser }) => {
      if (!alive) return;
      setUser(initUser);
      if (initUser) {
        setSyncState({ label: "Synced", synced: true });
        await syncFromCloudOrSeed(initUser);
      } else if (redirErr) {
        setRedirectAuthError(redirErr);
        setAuthModalOpen(true);
      }
    });

    return () => {
      alive = false;
    };
  }, [loadMarket, loadQuotes, syncFromCloudOrSeed]);

  const handleUpdateState = useCallback(
    (updater: (prev: PlanState) => PlanState) => {
      setHasCustomEdits(true);
      setActivePreset("__custom__");
      setPlanState(updater);
    },
    []
  );

  const handleUpdateMonthlyInvest = useCallback((val: number) => {
    setHasCustomEdits(true);
    setActivePreset("__custom__");
    setPlanState((prev) => ({
      ...prev,
      investing: {
        ...prev.investing,
        monthly_invest: val,
        execution: {
          ...prev.investing.execution,
          rebalance_deposit: rebManualRef.current ? prev.investing.execution.rebalance_deposit : val,
        },
      },
    }));
  }, []);

  const handleSelectPreset = (key: PresetKey) => {
    const preset = PRESETS[key];
    if (!preset) return;
    if (hasCustomEdits) {
      const ok = window.confirm("Replace your current numbers with this sample scenario?");
      if (!ok) return;
    }
    rebManualRef.current = false;
    setActivePreset(key);
    setHasCustomEdits(false);
    setPlanState(cloneState(preset));
  };

  const handleSignOutCleanup = () => {
    if (cloudTimerRef.current) window.clearTimeout(cloudTimerRef.current);
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
      localStorage.removeItem(LAST_UID_KEY);
    } catch {
      // Ignore
    }
    rebManualRef.current = false;
    setUser(null);
    setSyncState({ label: "Save Plan", synced: false });
    setActivePreset("cards_and_car");
    setHasCustomEdits(false);
    setPlanState(cloneState(PRESETS.cards_and_car));
  };

  return (
    <TooltipProvider>
      <Header
        activeView={activeView}
        onSelectView={setActiveView}
        activePreset={activePreset}
        onSelectPreset={handleSelectPreset}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
        syncLabel={syncState.label}
        isSynced={syncState.synced}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      <main className="container page-body">
        {planError && (
          <div id="plan-error-banner" className="plan-alert" role="alert">
            <span id="plan-error-text">{planError}</span>
            <button
              type="button"
              id="retry-plan-btn"
              className="soft-btn"
              onClick={() => executePlanRequest(planState, false)}
            >
              Retry
            </button>
          </div>
        )}

        <HeroMetrics plan={planResp} targetMix={planState.investing.execution.target_portfolio} />

        <CashflowView
          active={activeView === "cashflow"}
          state={planState}
          plan={planResp}
          user={user}
          palette={palette}
          onUpdateState={handleUpdateState}
          onUpdateMonthlyInvest={handleUpdateMonthlyInvest}
          onJumpToExecute={() => setActiveView("execute")}
        />

        <ExecuteView
          active={activeView === "execute"}
          state={planState}
          plan={planResp}
          liveQuotes={liveQuotes}
          onUpdateState={handleUpdateState}
          onMarkRebManual={() => {
            rebManualRef.current = true;
          }}
        />

        <MarketsView
          active={activeView === "markets"}
          marketPayload={mergedMarketPayload}
          statusMessage={marketStatus}
          loading={marketLoading}
          autoLive={autoLive}
          marketState={liveQuotes?.market_state || "CLOSED"}
          lastQuoteTime={lastQuoteTime}
          selectedSymbol={selectedSymbol}
          timeframe={selectedTimeframe}
          palette={palette}
          onSelectSymbol={setSelectedSymbol}
          onTimeframeChange={setSelectedTimeframe}
          onToggleAutoLive={() => setAutoLive((prev) => !prev)}
          onRefresh={() => {
            loadMarket(true);
            loadQuotes(true);
          }}
          onRunPredict={runPredictiveModel}
        />

        <ForecastView
          active={activeView === "forecast"}
          plan={planResp}
          targetMix={planState.investing.execution.target_portfolio}
          palette={palette}
        />
      </main>

      <AuthModal
        open={authModalOpen}
        user={user}
        initialError={redirectAuthError}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={async (u) => {
          setUser(u);
          if (u) {
            setSyncState({ label: "Synced", synced: true });
            await syncFromCloudOrSeed(u);
          }
        }}
        onForceSync={async () => {
          setSyncState({ label: "Saving...", synced: false });
          try {
            await saveUserPlan(planState);
            setSyncState({ label: "Synced", synced: true });
          } catch (err) {
            setSyncState({ label: "Retry Sync", synced: false });
            throw err;
          }
        }}
        onAfterSignOut={handleSignOutCleanup}
      />
    </TooltipProvider>
  );
}
export default App;
