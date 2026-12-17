import { useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { AuthMode } from "../../types/planner";
import { sendMagicLink, signInPassword, signOutCloud, signUpPassword } from "../../services/cloud";

interface AuthModalProps {
  open: boolean;
  user: User | null;
  initialError: string | null;
  onClose: () => void;
  onAuthSuccess: (user: User | null) => Promise<void>;
  onForceSync: () => Promise<void>;
  onAfterSignOut: () => void;
}

export function AuthModal({
  open,
  user,
  initialError,
  onClose,
  onAuthSuccess,
  onForceSync,
  onAfterSignOut,
}: AuthModalProps) {
  const [authMode, setAuthMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<{ text: string; tone: "info" | "success" | "error" } | null>(null);
  const [syncBtnText, setSyncBtnText] = useState("Sync Now");
  const [syncBusy, setSyncBusy] = useState(false);

  const modalRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const forceBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (initialError && !user) {
      setMsg({ text: initialError, tone: "error" });
    }
  }, [initialError, user]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = setTimeout(() => {
      if (user) forceBtnRef.current?.focus();
      else emailRef.current?.focus();
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "Tab" && modalRef.current) {
        const focusables = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, user, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg({ text: "Connecting to Supabase...", tone: "info" });

    try {
      if (authMode === "magic") {
        await sendMagicLink(email.trim());
        setMsg({ text: "Magic link sent! Check your email to finish signing in.", tone: "success" });
      } else if (authMode === "signup") {
        const data = await signUpPassword(email.trim(), password);
        if (data.session) {
          setMsg({ text: "Account created & signed in!", tone: "success" });
          await onAuthSuccess(data.user);
        } else {
          setMsg({
            text: "Account created! Check your email inbox to confirm your address, then sign in.",
            tone: "success",
          });
        }
      } else {
        const data = await signInPassword(email.trim(), password);
        setMsg({ text: "Signed in!", tone: "success" });
        await onAuthSuccess(data.user);
        onClose();
      }
    } catch (err) {
      setMsg({
        text: err instanceof Error ? err.message : "Authentication failed.",
        tone: "error",
      });
    }
  };

  const handleSyncClick = async () => {
    setSyncBusy(true);
    setSyncBtnText("Saving...");
    try {
      await onForceSync();
      setSyncBtnText("Synced ✓");
    } catch {
      setSyncBtnText("Sync Failed — Retry");
    } finally {
      setSyncBusy(false);
      setTimeout(() => setSyncBtnText("Sync Now"), 2000);
    }
  };

  const handleSignOut = async () => {
    await signOutCloud();
    onAfterSignOut();
    onClose();
  };

  return (
    <div
      id="auth-modal-backdrop"
      className="auth-backdrop"
      hidden={!open}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={modalRef} className="auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title">
        <div className="surface-head" style={{ marginBottom: 10 }}>
          <h3 id="auth-modal-title" style={{ margin: 0 }}>
            Save Your Plan Across Devices
          </h3>
          <button type="button" id="close-auth-btn" className="soft-btn" aria-label="Close modal" onClick={onClose}>
            ✕
          </button>
        </div>

        {!user ? (
          <div id="auth-logged-out-view">
            <p className="subcopy" style={{ marginBottom: 14 }}>
              Sign in with Supabase to sync your paystubs, debts, checklist, and portfolio securely across phone and desktop.
            </p>

            <div className="segmented-control" id="auth-mode-tabs" role="tablist" style={{ marginBottom: 14, width: "100%" }}>
              {(
                [
                  ["signin", "Sign In"],
                  ["signup", "Create Account"],
                  ["magic", "Magic Link"],
                ] as const
              ).map(([mode, label]) => {
                const active = authMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`seg-btn ${active ? "is-active" : ""}`}
                    style={{ flex: 1 }}
                    onClick={() => {
                      setAuthMode(mode);
                      setMsg(null);
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <form id="auth-form" className="dynamic-list" onSubmit={handleSubmit}>
              <label>
                Email Address
                <input
                  ref={emailRef}
                  type="email"
                  id="auth-email"
                  required
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>

              {authMode !== "magic" && (
                <label id="auth-password-wrap">
                  Password (min 6 chars)
                  <input
                    type="password"
                    id="auth-password"
                    minLength={6}
                    required
                    placeholder="••••••••"
                    autoComplete={authMode === "signup" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
              )}

              {msg && (
                <div
                  id="auth-msg"
                  className={`auth-msg ${msg.tone === "error" ? "is-error" : msg.tone === "success" ? "is-success" : ""}`}
                  aria-live="polite"
                >
                  {msg.text}
                </div>
              )}

              <button type="submit" id="auth-submit-btn" className="btn-primary" style={{ width: "100%", padding: 11 }}>
                {authMode === "magic" ? "Send Magic Login Link" : authMode === "signup" ? "Create Free Account" : "Sign In"}
              </button>
            </form>
          </div>
        ) : (
          <div id="auth-logged-in-view">
            <div className="advice-item tone-good" style={{ marginBottom: 14 }}>
              <span className="advice-tag">Synced with Supabase</span>
              <div className="advice-title" id="auth-user-email">
                {user.email || "Signed-in User"}
              </div>
              <div className="advice-detail">Your edits auto-save privately under Row-Level Security.</div>
            </div>
            <div className="step-footer" style={{ marginTop: 0, borderTop: "none", paddingTop: 0 }}>
              <button
                ref={forceBtnRef}
                type="button"
                id="force-sync-btn"
                className="primary-soft-btn"
                disabled={syncBusy}
                onClick={handleSyncClick}
              >
                {syncBtnText}
              </button>
              <button type="button" id="sign-out-btn" className="soft-btn" onClick={handleSignOut}>
                Sign Out
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
