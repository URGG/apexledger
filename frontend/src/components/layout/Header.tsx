import type { MainViewId } from "../../types/planner";
import { PRESET_OPTIONS, type PresetKey } from "../../data/presets";
import { CustomSelect } from "../common/CustomSelect";

interface HeaderProps {
  activeView: MainViewId;
  onSelectView: (v: MainViewId) => void;
  activePreset: PresetKey | "__custom__";
  onSelectPreset: (p: PresetKey) => void;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  syncLabel: string;
  isSynced: boolean;
  onOpenAuth: () => void;
}

const NAV_ITEMS: Array<{ id: MainViewId; label: string }> = [
  { id: "cashflow", label: "Overview & Debt" },
  { id: "execute", label: "How to Invest" },
  { id: "markets", label: "Market Explorer" },
  { id: "forecast", label: "40-Year Plan" },
];

export function Header({
  activeView,
  onSelectView,
  activePreset,
  onSelectPreset,
  theme,
  onToggleTheme,
  syncLabel,
  isSynced,
  onOpenAuth,
}: HeaderProps) {
  return (
    <header className="app-header">
      <div className="container header-inner">
        <div className="brand">
          <div className="brand-logo" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
              <rect width="24" height="24" rx="7" fill="currentColor" className="logo-bg" />
              <path
                d="M6.5 16.5V12.5M12 16.5V8.5M17.5 16.5V6.5"
                stroke="#ffffff"
                strokeWidth="2.3"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div>
            <span className="brand-name">ApexLedger</span>
          </div>
        </div>

        <nav className="main-nav" id="main-nav" role="tablist" aria-label="Main Sections">
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`view-${item.id}`}
                data-view={item.id}
                className={`nav-pill ${active ? "is-active" : ""}`}
                onClick={() => onSelectView(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="header-actions">
          <CustomSelect
            id="preset-select"
            options={PRESET_OPTIONS}
            value={activePreset}
            fallbackLabel="Custom Plan"
            pill
            menuRight
            onChange={(val) => onSelectPreset(val as PresetKey)}
          />

          <button
            type="button"
            id="print-plan-btn"
            className="icon-btn"
            title="Print or Save PDF Summary"
            aria-label="Print or save PDF summary"
            onClick={() => window.print()}
          >
            ⎙
          </button>

          <button
            type="button"
            id="theme-toggle-btn"
            className="icon-btn"
            title="Switch Light / Dark Theme"
            aria-label="Toggle color theme"
            onClick={onToggleTheme}
          >
            <span id="theme-icon">{theme === "dark" ? "☀" : "☾"}</span>
          </button>

          <button type="button" id="open-auth-btn" className="btn-account" onClick={onOpenAuth}>
            <span className={`sync-dot ${isSynced ? "is-synced" : ""}`} id="sync-dot" />
            <span id="auth-btn-text">{syncLabel}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
