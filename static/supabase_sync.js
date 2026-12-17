/**
 * Supabase Auth, transactional Postgres RLS sync, private Paystub Vault helper,
 * and server OCR capability discovery.
 */
window.ApexCloud = (() => {
  let client = null;
  let currentUser = null;
  let serverCapabilities = {
    macosVision: false,
    gemini: false,
    pypdf: true,
    clientOcrFallback: true,
    maxUploadBytes: 4 * 1024 * 1024,
  };

  function getRedirectAuthError() {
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
    } catch (_err) {
      // Ignore malformed URL params
    }
    return null;
  }

  async function init(onAuthChange) {
    let cfg = null;
    try {
      const res = await fetch("/api/config");
      if (res.ok) {
        cfg = await res.json();
        if (cfg?.ocrCapabilities) {
          serverCapabilities = { ...serverCapabilities, ...cfg.ocrCapabilities };
        }
      }
    } catch (_err) {
      return { configured: false, user: null, capabilities: serverCapabilities };
    }

    if (
      !window.supabase ||
      typeof window.supabase.createClient !== "function" ||
      !cfg?.supabaseUrl ||
      !cfg?.supabasePublishableKey
    ) {
      return { configured: false, user: null, capabilities: serverCapabilities };
    }

    try {
      client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, {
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
        if (typeof onAuthChange === "function") {
          onAuthChange(currentUser);
        }
      });

      return { configured: true, user: currentUser, capabilities: serverCapabilities };
    } catch (_err) {
      return { configured: false, user: null, capabilities: serverCapabilities };
    }
  }

  function getUser() {
    return currentUser;
  }

  function getCapabilities() {
    return serverCapabilities;
  }

  function isReady() {
    return Boolean(client);
  }

  async function signInPassword(email, password) {
    if (!client) throw new Error("Supabase client unavailable.");
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    currentUser = data.user;
    return data;
  }

  async function signUpPassword(email, password) {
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

  async function sendMagicLink(email) {
    if (!client) throw new Error("Supabase client unavailable.");
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) throw error;
  }

  async function signOut() {
    if (!client) return;
    await client.auth.signOut();
    currentUser = null;
  }

  async function loadUserPlan() {
    if (!client || !currentUser) return null;
    const uid = currentUser.id;

    const [profRes, incRes, debtRes] = await Promise.all([
      client.from("financial_profiles").select("*").eq("user_id", uid).maybeSingle(),
      client.from("income_sources").select("*").eq("user_id", uid).order("sort_order", { ascending: true }),
      client.from("debts").select("*").eq("user_id", uid).order("sort_order", { ascending: true }),
    ]);

    if (profRes.error) throw profRes.error;
    if (!profRes.data) return null;

    return {
      profile: profRes.data,
      incomes: incRes.data || [],
      debts: debtRes.data || [],
    };
  }

  async function saveUserPlan(payload) {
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

  async function recordPaystubScan(file, parsed, archiveFile) {
    if (!client || !currentUser) return null;
    const uid = currentUser.id;
    let storagePath = null;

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
      detected_net_pay: parsed.net_pay,
      detected_gross_pay: parsed.gross_pay,
      detected_frequency: parsed.frequency,
      storage_path: storagePath,
    });
    if (error) throw error;
    return storagePath;
  }

  return {
    init,
    getUser,
    getCapabilities,
    getRedirectAuthError,
    isReady,
    signInPassword,
    signUpPassword,
    sendMagicLink,
    signOut,
    loadUserPlan,
    saveUserPlan,
    recordPaystubScan,
  };
})();
