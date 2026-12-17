import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { DebtItem, IncomeSource, OcrCapabilities, ParsedPaystubResult, PlanState } from "../types/planner";
import { DEFAULT_EXECUTION } from "../data/presets";

const DEFAULT_CAPABILITIES: OcrCapabilities = {
  macosVision: false,
  gemini: false,
  pypdf: true,
  clientOcrFallback: true,
  maxUploadBytes: 4 * 1024 * 1024,
};

let client: SupabaseClient | null = null;
let currentUser: User | null = null;
let serverCapabilities: OcrCapabilities = { ...DEFAULT_CAPABILITIES };

export function getCapabilities(): OcrCapabilities {
  return serverCapabilities;
}

export function getCurrentUser(): User | null {
  return currentUser;
}

export function getRedirectAuthError(): string | null {
  try {
    const searchParams = new URLSearchParams(window.location.search || "");
    const hashStr = (window.location.hash || "").replace(/^#/, "");
    const hashParams = new URLSearchParams(hashStr);
    const errDesc =
      searchParams.get("error_description") ||
      hashParams.get("error_description") ||
      searchParams.get("error") ||
      hashParams.get("error");
    if (errDesc) {
      if (window.history?.replaceState) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      return errDesc.replace(/\+/g, " ");
    }
  } catch {
    // Ignore malformed query/hash strings
  }
  return null;
}

export async function initCloud(
  onAuthChange: (user: User | null) => void
): Promise<{ configured: boolean; user: User | null; capabilities: OcrCapabilities }> {
  let cfg: {
    supabaseUrl?: string;
    supabasePublishableKey?: string;
    ocrCapabilities?: Partial<OcrCapabilities>;
  } | null = null;

  try {
    const res = await fetch("/api/config");
    if (res.ok) {
      cfg = await res.json();
      if (cfg?.ocrCapabilities) {
        serverCapabilities = { ...serverCapabilities, ...cfg.ocrCapabilities };
      }
    }
  } catch {
    return { configured: false, user: null, capabilities: serverCapabilities };
  }

  if (!cfg?.supabaseUrl || !cfg?.supabasePublishableKey) {
    return { configured: false, user: null, capabilities: serverCapabilities };
  }

  try {
    const { createClient } = await import("@supabase/supabase-js");
    client = createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });

    const { data } = await client.auth.getUser();
    currentUser = data?.user || null;

    client.auth.onAuthStateChange((_event, session) => {
      currentUser = session?.user || null;
      onAuthChange(currentUser);
    });

    return { configured: true, user: currentUser, capabilities: serverCapabilities };
  } catch {
    return { configured: false, user: null, capabilities: serverCapabilities };
  }
}

export async function signInPassword(email: string, password: string) {
  if (!client) throw new Error("Supabase client unavailable.");
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  currentUser = data.user;
  return data;
}

export async function signUpPassword(email: string, password: string) {
  if (!client) throw new Error("Supabase client unavailable.");
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: window.location.origin },
  });
  if (error) throw error;
  currentUser = data.user || null;
  return data;
}

export async function sendMagicLink(email: string) {
  if (!client) throw new Error("Supabase client unavailable.");
  const { error } = await client.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.origin },
  });
  if (error) throw error;
}

export async function signOutCloud() {
  if (!client) return;
  await client.auth.signOut();
  currentUser = null;
}

export async function loadUserPlan(): Promise<PlanState | null> {
  if (!client || !currentUser) return null;
  const uid = currentUser.id;

  const [profRes, incRes, debtRes] = await Promise.all([
    client.from("financial_profiles").select("*").eq("user_id", uid).maybeSingle(),
    client.from("income_sources").select("*").eq("user_id", uid).order("sort_order", { ascending: true }),
    client.from("debts").select("*").eq("user_id", uid).order("sort_order", { ascending: true }),
  ]);

  if (profRes.error) throw profRes.error;
  if (!profRes.data) return null;

  const profile = profRes.data as Record<string, any>;
  const rawInv = (profile.investing || {}) as Record<string, any>;
  const rawExec = (rawInv.execution || {}) as Record<string, any>;

  const incomes: IncomeSource[] = (incRes.data || []).map((i: any) => ({
    label: i.label || "Paystub",
    paystub_net: Number(i.paystub_net || 0),
    frequency: i.frequency || "biweekly",
  }));

  const debts: DebtItem[] = (debtRes.data || []).map((d: any) => ({
    category: d.category || "other",
    name: d.name || "Debt",
    balance: Number(d.balance || 0),
    apr: Number(d.apr || 0),
    min_payment: Number(d.min_payment || 0),
    credit_limit: Number(d.credit_limit || 0),
  }));

  return {
    incomes: incomes.length ? incomes : [{ label: "Primary Job", paystub_net: 0, frequency: "biweekly" }],
    extra_income: Number(profile.extra_income || 0),
    expenses: {
      rent: Number(profile.expenses?.rent ?? 0),
      utilities: Number(profile.expenses?.utilities ?? 0),
      groceries: Number(profile.expenses?.groceries ?? 0),
      transport: Number(profile.expenses?.transport ?? 0),
      other: Number(profile.expenses?.other ?? 0),
    },
    debts,
    credit_tier: profile.credit_tier || "fair",
    strategy: profile.strategy || "avalanche",
    extra_debt_pct: Number(profile.extra_debt_pct ?? 85),
    emergency_fund_current: Number(profile.emergency_fund_current ?? 0),
    emergency_fund_target: Number(profile.emergency_fund_target ?? 1500),
    investing: {
      initial: Number(rawInv.initial ?? 1000),
      monthly_invest: Number(rawInv.monthly_invest ?? 150),
      years: Number(rawInv.years ?? 40),
      roll_freed_debt: rawInv.roll_freed_debt ?? true,
      adjust_contrib_for_inflation: rawInv.adjust_contrib_for_inflation ?? true,
      inflation: 0.025,
      execution: {
        brokerage: rawExec.brokerage || DEFAULT_EXECUTION.brokerage,
        invest_style: rawExec.invest_style || DEFAULT_EXECUTION.invest_style,
        target_portfolio: rawExec.target_portfolio || DEFAULT_EXECUTION.target_portfolio,
        has_401k_match: rawExec.has_401k_match ?? true,
        match_monthly_cap: Number(rawExec.match_monthly_cap ?? 200),
        holdings: {
          VTI: Number(rawExec.holdings?.VTI ?? 0),
          VXUS: Number(rawExec.holdings?.VXUS ?? 0),
          BND: Number(rawExec.holdings?.BND ?? 0),
        },
        rebalance_deposit: Number(rawExec.rebalance_deposit ?? rawInv.monthly_invest ?? 150),
        checklist: rawExec.checklist || {},
      },
    },
  };
}

export async function saveUserPlan(payload: PlanState): Promise<boolean> {
  if (!client || !currentUser) return false;
  const { error } = await client.rpc("save_apexledger_plan", {
    p_credit_tier: payload.credit_tier || "fair",
    p_strategy: payload.strategy || "avalanche",
    p_extra_debt_pct: Number(payload.extra_debt_pct ?? 85),
    p_extra_income: Number(payload.extra_income ?? 0),
    p_emergency_fund_current: Number(payload.emergency_fund_current ?? 0),
    p_emergency_fund_target: Number(payload.emergency_fund_target ?? 1500),
    p_expenses: payload.expenses || {},
    p_investing: payload.investing || {},
    p_incomes: (payload.incomes || []).map((inc) => ({
      label: inc.label || "Paystub",
      paystub_net: Number(inc.paystub_net || 0),
      frequency: inc.frequency || "biweekly",
    })),
    p_debts: (payload.debts || []).map((d) => ({
      category: d.category || "other",
      name: d.name || "Debt",
      balance: Number(d.balance || 0),
      apr: Number(d.apr || 0),
      min_payment: Number(d.min_payment || 0),
      credit_limit: Number(d.credit_limit || 0),
    })),
  });
  if (error) throw error;
  return true;
}

export async function recordPaystubScan(
  file: File | null,
  parsed: Partial<ParsedPaystubResult>,
  archiveFile: boolean
): Promise<string | null> {
  if (!client || !currentUser) return null;
  const uid = currentUser.id;
  let storagePath: string | null = null;

  if (archiveFile && file) {
    if (file.size > 10 * 1024 * 1024) {
      throw new Error("Archived file exceeds 10 MB Supabase Vault limit.");
    }
    const safeName = (file.name || "paystub.pdf").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
    const path = `${uid}/${Date.now()}_${safeName}`;
    const { error: upErr } = await client.storage.from("paystubs").upload(path, file, {
      upsert: false,
      contentType: file.type || "application/octet-stream",
    });
    if (upErr) throw upErr;
    storagePath = path;
  }

  const { error } = await client.from("paystub_scans").insert({
    user_id: uid,
    file_name: (file?.name || "paystub").slice(0, 120),
    employer_label: parsed.employer ? String(parsed.employer).slice(0, 80) : null,
    detected_net_pay: parsed.net_pay ?? null,
    detected_gross_pay: parsed.gross_pay ?? null,
    detected_frequency: parsed.frequency ?? null,
    storage_path: storagePath,
  });
  if (error) throw error;
  return storagePath;
}
