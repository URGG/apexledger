/**
 * Supabase Auth, Postgres RLS sync, and private Paystub Vault helper.
 * Falls back gracefully to local-only mode if offline or unconfigured.
 */
window.ApexCloud = (() => {
  let client = null;
  let currentUser = null;

  async function init(onAuthChange) {
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      return { configured: false, user: null };
    }
    try {
      const res = await fetch("/api/config");
      if (!res.ok) return { configured: false, user: null };
      const cfg = await res.json();
      if (!cfg.supabaseUrl || !cfg.supabasePublishableKey) {
        return { configured: false, user: null };
      }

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

      return { configured: true, user: currentUser };
    } catch (_err) {
      return { configured: false, user: null };
    }
  }

  function getUser() {
    return currentUser;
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
    const uid = currentUser.id;

    const profileRow = {
      user_id: uid,
      credit_tier: payload.credit_tier,
      strategy: payload.strategy,
      extra_debt_pct: payload.extra_debt_pct,
      extra_income: payload.extra_income,
      emergency_fund_current: payload.emergency_fund_current,
      emergency_fund_target: payload.emergency_fund_target,
      expenses: payload.expenses,
      investing: payload.investing,
    };

    const { error: profErr } = await client
      .from("financial_profiles")
      .upsert(profileRow, { onConflict: "user_id" });
    if (profErr) throw profErr;

    const { error: delIncErr } = await client.from("income_sources").delete().eq("user_id", uid);
    if (delIncErr) throw delIncErr;

    if (payload.incomes.length) {
      const incRows = payload.incomes.map((inc, idx) => ({
        user_id: uid,
        label: inc.label || "Paystub",
        paystub_net: Number(inc.paystub_net || 0),
        frequency: inc.frequency || "biweekly",
        sort_order: idx,
      }));
      const { error: insIncErr } = await client.from("income_sources").insert(incRows);
      if (insIncErr) throw insIncErr;
    }

    const { error: delDebtErr } = await client.from("debts").delete().eq("user_id", uid);
    if (delDebtErr) throw delDebtErr;

    if (payload.debts.length) {
      const debtRows = payload.debts.map((d, idx) => ({
        user_id: uid,
        category: d.category || "other",
        name: d.name || "Debt",
        balance: Number(d.balance || 0),
        apr: Number(d.apr || 0),
        min_payment: Number(d.min_payment || 0),
        credit_limit: Number(d.credit_limit || 0),
        sort_order: idx,
      }));
      const { error: insDebtErr } = await client.from("debts").insert(debtRows);
      if (insDebtErr) throw insDebtErr;
    }

    return true;
  }

  async function recordPaystubScan(file, parsed, archiveFile) {
    if (!client || !currentUser) return null;
    const uid = currentUser.id;
    let storagePath = null;

    if (archiveFile && file) {
      const safeName = (file.name || "paystub.pdf").replace(/[^a-zA-Z0-9._-]/g, "_");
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
      file_name: file?.name || "paystub",
      employer_label: parsed.employer || null,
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
