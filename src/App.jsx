import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  LayoutDashboard,
  ShoppingCart,
  Boxes,
  ArrowLeftRight,
  Wallet,
  History,
  BarChart3,
  Settings,
  LogOut,
  Building2,
  Plus,
  Minus,
  Trash2,
  Download,
  Cloud,
  ScanBarcode,
} from "lucide-react";
import { supabase, supabaseConfigured, supabaseConfigurationError } from "./lib/supabase.js";
import { normalizeWorkspacePayload, workspaceForStorage } from "./lib/workspace.js";
import { allocateFefoStock, localDateString, validateSaleDiscount } from "./lib/pos.js";

const MULTI_DB_KEY = "pharmantory_vite_db_v1";
const CATALOG_PAGE_SIZE = 100;
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

function authRedirectUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

function relDate(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return localDateString(d);
}

function daysUntil(dateStr) {
  if (!dateStr) return 9999;
  const target = new Date(`${dateStr}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

function formatTZS(amount) {
  const num = Number(amount || 0);
  const sign = num < 0 ? "-" : "";
  return `${sign}TZS ${Math.abs(Math.round(num)).toLocaleString("en-TZ")}`;
}

function buildMedicineCatalog() {
  return [
    {
      id: "med-coartem",
      brand: "Coartem (ALU)",
      generic: "Artemether / Lumefantrine",
      strength: "20mg / 120mg",
      dosageForm: "Tablets",
      presentation: "24 tablets",
      category: "Antimalarials",
      source: "PharmaNtory starter catalogue",
    },
    {
      id: "med-amoxil",
      brand: "Amoxil",
      generic: "Amoxicillin",
      strength: "500mg",
      dosageForm: "Capsules",
      presentation: "10 capsules",
      category: "Antibiotics",
      source: "PharmaNtory starter catalogue",
    },
    {
      id: "med-panadol",
      brand: "Panadol",
      generic: "Paracetamol",
      strength: "500mg",
      dosageForm: "Tablets",
      presentation: "10 tablets",
      category: "Analgesics",
      source: "PharmaNtory starter catalogue",
    },
  ];
}

function createPharmacyWorkspace({
  id,
  name,
  code,
  branch,
  tin,
  tmda,
  address,
}) {
  return {
    pharmacyId: id,
    settings: {
      name,
      code,
      branch,
      tin,
      tmda,
      address,
      footer: "Asante kwa kuchagua huduma yetu! Dawa zikitoka madukani hazirudishwi.",
      suppliers: [
        "MSD (Medical Stores Dept)",
        "Salama Pharmaceuticals Ltd",
        "Shelys Pharmaceuticals",
        "Phillips Pharma Tanzania",
      ],
      branches: ["Main Dispensing", "Kariakoo Branch", "Mbagala Store", "Kigamboni Outlet"],
      pricingPolicy: {
        roleMaxDiscountPct: { Cashier: 5, Pharmacist: 15, Admin: 100 },
        minCartSubtotalForDiscount: 0,
      },
    },
    users: [],
    inventory: [],
    salesHistory: [],
    receiveHistory: [],
    stockTakeHistory: [],
    expenses: [],
    transferHistory: [],
  };
}

function createInitialMultiDb() {
  return {
    activePharmacyId: null,
    medicineCatalog: buildMedicineCatalog(),
    pharmacies: {},
  };
}

export default function App() {
  const [db, setDb] = useState(createInitialMultiDb);
  const [authSession, setAuthSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [cloudReady, setCloudReady] = useState(false);
  const [profile, setProfile] = useState(null);
  const [workspaceRevision, setWorkspaceRevision] = useState(0);
  const workspaceRevisionRef = useRef(0);
  const saveTimerRef = useRef(null);
  const [saveAttempt, setSaveAttempt] = useState(0);
  const [cloudSyncError, setCloudSyncError] = useState("");
  const [cloudSaving, setCloudSaving] = useState(false);
  const [cloudDirty, setCloudDirty] = useState(false);
  const [legacyImport, setLegacyImport] = useState(null);
  const [legacySelection, setLegacySelection] = useState("");
  const [catalogConnection, setCatalogConnection] = useState(
    SUPABASE_URL && SUPABASE_ANON_KEY ? "connecting" : "local"
  );
  const [catalogError, setCatalogError] = useState("");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogPage, setCatalogPage] = useState(0);
  const [catalogTotal, setCatalogTotal] = useState(null);
  const [inventorySearch, setInventorySearch] = useState("");
  const [editingInventoryId, setEditingInventoryId] = useState(null);
  const [inventoryEditDraft, setInventoryEditDraft] = useState({});
  const [selectedCatalogMedicine, setSelectedCatalogMedicine] = useState(null);
  const [inventoryDraft, setInventoryDraft] = useState({
    batch: "",
    expiry: "",
    qty: "1",
    cost: "",
    price: "",
    storage: "Room Temp",
    supplier: "",
  });

  const [authMode, setAuthMode] = useState("SIGNIN");
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [recoveryPassword, setRecoveryPassword] = useState("");
  const [recoveryPasswordConfirm, setRecoveryPasswordConfirm] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authMessage, setAuthMessage] = useState(null);

  const [suPharmacyName, setSuPharmacyName] = useState("");
  const [suBranch, setSuBranch] = useState("Dar es Salaam — Kijichi");
  const [suTin, setSuTin] = useState("");
  const [suTmda, setSuTmda] = useState("");
  const [suAdminName, setSuAdminName] = useState("");
  const [suEmail, setSuEmail] = useState("");
  const [suPassword, setSuPassword] = useState("");

  const [activePage, setActivePage] = useState("dashboard");
  const [toast, setToast] = useState(null);
  const [posSearch, setPosSearch] = useState("");
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Cash (TZS)");
  const [discountInput, setDiscountInput] = useState(0);
  const authUserId = authSession?.user.id || null;

  const notify = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return undefined;
    }

    let active = true;
    const { data: authListener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "PASSWORD_RECOVERY") setPasswordRecovery(true);
      if (event === "SIGNED_OUT") setPasswordRecovery(false);
      setAuthSession(nextSession);
    });
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthMessage({ type: "error", text: error.message });
      setAuthSession(data?.session || null);
      setAuthLoading(false);
    }).catch((error) => {
      if (!active) return;
      setAuthMessage({ type: "error", text: error.message });
      setAuthLoading(false);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!authSession || !supabase) {
      setProfile(null);
      setCloudReady(false);
      setCloudSyncError("");
      setCloudDirty(false);
      setWorkspaceRevision(0);
      workspaceRevisionRef.current = 0;
      setDb(createInitialMultiDb());
      return undefined;
    }

    let active = true;
    setAuthLoading(true);
    setCloudReady(false);
    const loadWorkspace = async () => {
      const { data: staff, error: staffError } = await supabase
        .from("staff_profiles")
        .select("id, pharmacy_id, full_name, role, active")
        .eq("id", authSession.user.id)
        .single();
      if (staffError) throw staffError;

      const [{ data: pharmacy, error: pharmacyError }, { data: snapshot, error: snapshotError }] =
        await Promise.all([
          supabase
            .from("pharmacies")
            .select("id, name, code, branch, tin, tmda_permit, address, receipt_footer, pricing_policy")
            .eq("id", staff.pharmacy_id)
            .single(),
          supabase
            .from("workspace_snapshots")
            .select("payload, revision")
            .eq("pharmacy_id", staff.pharmacy_id)
            .single(),
        ]);
      if (pharmacyError) throw pharmacyError;
      if (snapshotError) throw snapshotError;

      const payload = workspaceForStorage(snapshot.payload, pharmacy.id);
      const workspace = {
        ...payload,
        pharmacyId: pharmacy.id,
        settings: {
          ...payload.settings,
          name: payload.settings.name || pharmacy.name,
          code: pharmacy.code,
          branch: payload.settings.branch || pharmacy.branch,
          tin: payload.settings.tin || pharmacy.tin,
          tmda: payload.settings.tmda || pharmacy.tmda_permit,
          address: payload.settings.address || pharmacy.address,
          footer: payload.settings.footer || pharmacy.receipt_footer,
          pricingPolicy: payload.settings.pricingPolicy || pharmacy.pricing_policy,
        },
        users: [{
          id: staff.id,
          name: staff.full_name,
          username: authSession.user.email,
          role: staff.role,
          active: staff.active,
        }],
      };

      if (!active) return;
      setProfile(staff);
      setDb((previous) => ({
        ...previous,
        activePharmacyId: pharmacy.id,
        pharmacies: { [pharmacy.id]: workspace },
      }));
      setWorkspaceRevision(snapshot.revision);
      workspaceRevisionRef.current = snapshot.revision;
      setAuthMessage(null);
      setCloudReady(true);
    };

    loadWorkspace()
      .catch((error) => {
        if (active) {
          setAuthMessage({
            type: "error",
            text: `Unable to load your pharmacy workspace: ${error.message}`,
          });
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authUserId]);

  useEffect(() => {
    if (!cloudReady || !authSession || !profile || !supabase) return undefined;
    const workspace = db.pharmacies[profile.pharmacy_id];
    if (!workspace) return undefined;

    setCloudDirty(true);
    saveTimerRef.current = window.setTimeout(async () => {
      setCloudSaving(true);
      try {
        const payload = normalizeWorkspacePayload(workspace);
        const { data: revision, error } = await supabase.rpc("save_workspace_snapshot", {
          target_pharmacy_id: profile.pharmacy_id,
          expected_revision: workspaceRevisionRef.current,
          new_payload: payload,
        });
        if (error) throw error;
        workspaceRevisionRef.current = revision;
        setWorkspaceRevision(revision);
        setCloudSyncError("");
        setCloudDirty(false);
      } catch (error) {
        setCloudSyncError(error.message);
      } finally {
        setCloudSaving(false);
      }
    }, 700);

    return () => window.clearTimeout(saveTimerRef.current);
  }, [db, cloudReady, authSession, profile, saveAttempt]);

  useEffect(() => {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return undefined;

    let active = true;
    const loadCatalog = async () => {
      try {
        setCatalogConnection("connecting");
        const url = new URL(`${SUPABASE_URL}/rest/v1/medicine_catalog`);
        url.searchParams.set(
          "select",
          "id,brand,generic,strength,dosage_form,presentation,category,source,product_ndc"
        );
        url.searchParams.set("order", "generic.asc,brand.asc");
        url.searchParams.set("limit", String(CATALOG_PAGE_SIZE));
        url.searchParams.set("offset", String(catalogPage * CATALOG_PAGE_SIZE));
        const query = catalogSearch.trim().replace(/[^a-zA-Z0-9\s-]/g, "");
        if (query) {
          url.searchParams.set(
            "or",
            `(brand.ilike.*${query}*,generic.ilike.*${query}*)`
          );
        }
        const response = await fetch(url, {
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            Prefer: "count=exact",
          },
        });
        if (!response.ok) {
          const details = await response.text();
          throw new Error(`Supabase returned ${response.status}: ${details || response.statusText}`);
        }

        const rows = await response.json();
        if (!Array.isArray(rows)) throw new Error("Supabase returned an invalid medicine catalogue.");

        if (active) {
          setDb((prev) => ({
            ...prev,
            medicineCatalog: rows.map((row) => ({
              id: row.id,
              brand: row.brand,
              generic: row.generic,
              strength: row.strength,
              dosageForm: row.dosage_form,
              presentation: row.presentation,
              category: row.category,
              source: row.source,
              productNdc: row.product_ndc,
            })),
          }));
          const total = response.headers.get("content-range")?.split("/")[1];
          setCatalogTotal(total && total !== "*" ? Number(total) : null);
          setCatalogConnection("connected");
          setCatalogError("");
        }
      } catch (error) {
        if (active) {
          setCatalogConnection("error");
          setCatalogError(error instanceof Error ? error.message : String(error));
        }
      }
    };

    loadCatalog();
    return () => {
      active = false;
    };
  }, [catalogPage, catalogSearch]);

  const activeWorkspace = useMemo(() => {
    if (!profile) return null;
    return db.pharmacies[profile.pharmacy_id] || null;
  }, [db, profile]);

  const currentUser = useMemo(() => {
    if (!profile || !authSession) return null;
    return {
      id: profile.id,
      name: profile.full_name,
      username: authSession.user.email,
      role: profile.role,
      active: profile.active,
    };
  }, [authSession, profile]);

  const mutateWorkspace = (updater) => {
    if (!activeWorkspace) return;
    setDb((prev) => {
      const target = prev.pharmacies[activeWorkspace.pharmacyId];
      if (!target) return prev;
      return {
        ...prev,
        pharmacies: {
          ...prev.pharmacies,
          [activeWorkspace.pharmacyId]: updater(target),
        },
      };
    });
  };

  const addCatalogMedicineToInventory = (e) => {
    e.preventDefault();
    if (!activeWorkspace || !selectedCatalogMedicine) return;

    const qty = Number(inventoryDraft.qty);
    const cost = Number(inventoryDraft.cost);
    const price = Number(inventoryDraft.price);
    if (
      !inventoryDraft.expiry ||
      !Number.isInteger(qty) ||
      qty < 1 ||
      inventoryDraft.cost === "" ||
      !Number.isFinite(cost) ||
      cost < 0 ||
      inventoryDraft.price === "" ||
      !Number.isFinite(price) ||
      price <= 0
    ) {
      notify("Enter a valid expiry, quantity, cost and selling price.", "error");
      return;
    }
    if (daysUntil(inventoryDraft.expiry) < 0) {
      notify("Expiry date must be today or later.", "error");
      return;
    }

    const newBatch = {
      id: `b-${Date.now()}`,
      medicineId: selectedCatalogMedicine.id,
      barcode: "",
      productNdc: selectedCatalogMedicine.productNdc || "",
      brand: selectedCatalogMedicine.brand,
      generic: selectedCatalogMedicine.generic,
      dosage: [
        selectedCatalogMedicine.strength,
        selectedCatalogMedicine.dosageForm,
        selectedCatalogMedicine.presentation,
      ].filter(Boolean).join(" "),
      category: selectedCatalogMedicine.category || "Other",
      batch: inventoryDraft.batch.trim(),
      expiry: inventoryDraft.expiry,
      qty,
      reorder: 10,
      cost,
      minPrice: cost,
      maxDiscountPct: 15,
      price,
      storage: inventoryDraft.storage,
      supplier: inventoryDraft.supplier.trim(),
      recalled: false,
      recallReason: "",
    };

    mutateWorkspace((workspace) => ({
      ...workspace,
      inventory: [newBatch, ...workspace.inventory],
    }));
    setSelectedCatalogMedicine(null);
    notify(`${newBatch.brand} added to inventory.`);
  };

  const beginInventoryEdit = (batch) => {
    setEditingInventoryId(batch.id);
    setInventoryEditDraft({
      brand: batch.brand || "",
      generic: batch.generic || "",
      dosage: batch.dosage || "",
      category: batch.category || "",
      barcode: batch.barcode || "",
      batch: batch.batch || "",
      expiry: batch.expiry || "",
      qty: String(batch.qty ?? 0),
      reorder: String(batch.reorder ?? 10),
      cost: String(batch.cost ?? 0),
      minPrice: String(batch.minPrice ?? batch.cost ?? 0),
      price: String(batch.price ?? 0),
      maxDiscountPct: String(batch.maxDiscountPct ?? 15),
      storage: batch.storage || "Room Temp",
      supplier: batch.supplier || "",
    });
  };

  const saveInventoryEdit = (e) => {
    e.preventDefault();
    if (!activeWorkspace || !editingInventoryId) return;

    const qty = Number(inventoryEditDraft.qty);
    const reorder = Number(inventoryEditDraft.reorder);
    const cost = Number(inventoryEditDraft.cost);
    const minPrice = Number(inventoryEditDraft.minPrice);
    const price = Number(inventoryEditDraft.price);
    const maxDiscountPct = Number(inventoryEditDraft.maxDiscountPct);
    if (
      !inventoryEditDraft.brand.trim() ||
      !inventoryEditDraft.generic.trim() ||
      !inventoryEditDraft.dosage.trim() ||
      !inventoryEditDraft.expiry ||
      !Number.isInteger(qty) ||
      qty < 0 ||
      !Number.isInteger(reorder) ||
      reorder < 0 ||
      !Number.isFinite(cost) ||
      cost < 0 ||
      !Number.isFinite(minPrice) ||
      minPrice < 0 ||
      !Number.isFinite(price) ||
      price <= 0 ||
      minPrice > price ||
      !Number.isFinite(maxDiscountPct) ||
      maxDiscountPct < 0 ||
      maxDiscountPct > 100
    ) {
      notify("Check medicine details, quantity, expiry and prices.", "error");
      return;
    }
    if (daysUntil(inventoryEditDraft.expiry) < 0) {
      notify("Expiry date must be today or later.", "error");
      return;
    }

    mutateWorkspace((workspace) => ({
      ...workspace,
      inventory: workspace.inventory.map((batch) =>
        batch.id === editingInventoryId
          ? {
              ...batch,
              medicineId: batch.medicineId || `${batch.brand}|${batch.dosage}`,
              brand: inventoryEditDraft.brand.trim(),
              generic: inventoryEditDraft.generic.trim(),
              dosage: inventoryEditDraft.dosage.trim(),
              category: inventoryEditDraft.category.trim() || "Other",
              barcode: inventoryEditDraft.barcode.trim(),
              batch: inventoryEditDraft.batch.trim(),
              expiry: inventoryEditDraft.expiry,
              qty,
              reorder,
              cost,
              minPrice,
              price,
              maxDiscountPct,
              storage: inventoryEditDraft.storage,
              supplier: inventoryEditDraft.supplier.trim(),
            }
          : batch
      ),
    }));
    setEditingInventoryId(null);
    notify("Inventory item updated.");
  };

  const handleSignIn = async (e) => {
    e.preventDefault();
    if (!supabase) {
      setAuthMessage({
        type: "error",
        text: supabaseConfigurationError || "Configure Supabase to sign in.",
      });
      return;
    }
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (error) setAuthMessage({ type: "error", text: error.message });
      else setAuthMessage(null);
    } catch (error) {
      setAuthMessage({ type: "error", text: error.message });
    }
  };

  const handleSignUp = async (e) => {
    e.preventDefault();
    if (!supabase) {
      setAuthMessage({
        type: "error",
        text: supabaseConfigurationError || "Configure Supabase to create an account.",
      });
      return;
    }
    if (suPassword.length < 10) {
      setAuthMessage({ type: "error", text: "Use a password with at least 10 characters." });
      return;
    }
    const workspace = createPharmacyWorkspace({
      id: "pending",
      name: suPharmacyName.trim(),
      code: "",
      branch: suBranch.trim() || "Dar es Salaam",
      tin: suTin.trim(),
      tmda: suTmda.trim(),
      address: suBranch.trim() || "Dar es Salaam",
    });
    try {
      const { data, error } = await supabase.auth.signUp({
        email: suEmail.trim(),
        password: suPassword,
        options: {
          emailRedirectTo: authRedirectUrl(),
          data: {
            pharmacy_name: suPharmacyName.trim(),
            branch: suBranch.trim(),
            tin: suTin.trim(),
            tmda_permit: suTmda.trim(),
            admin_name: suAdminName.trim(),
            initial_workspace: normalizeWorkspacePayload(workspace),
          },
        },
      });
      if (error) {
        setAuthMessage({ type: "error", text: error.message });
        return;
      }
      if (data.session) {
        setAuthMessage({ type: "success", text: "Account created. Loading your pharmacy..." });
      } else {
        setAuthMessage({
          type: "success",
          text: "Check your email to confirm your account before signing in.",
        });
        setAuthMode("SIGNIN");
      }
    } catch (error) {
      setAuthMessage({ type: "error", text: error.message });
    }
  };

  const handlePasswordReset = async (e) => {
    e.preventDefault();
    if (!supabase) {
      setAuthMessage({
        type: "error",
        text: supabaseConfigurationError || "Configure Supabase to reset your password.",
      });
      return;
    }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(loginEmail.trim(), {
        redirectTo: authRedirectUrl(),
      });
      setAuthMessage(error
        ? { type: "error", text: error.message }
        : { type: "success", text: "If that account exists, a password reset email has been sent." });
    } catch (error) {
      setAuthMessage({ type: "error", text: error.message });
    }
  };

  const handlePasswordUpdate = async (e) => {
    e.preventDefault();
    if (recoveryPassword.length < 10) {
      setAuthMessage({ type: "error", text: "Use a password with at least 10 characters." });
      return;
    }
    if (recoveryPassword !== recoveryPasswordConfirm) {
      setAuthMessage({ type: "error", text: "Passwords do not match." });
      return;
    }
    try {
      const { error } = await supabase.auth.updateUser({ password: recoveryPassword });
      if (error) {
        setAuthMessage({ type: "error", text: error.message });
        return;
      }
      setPasswordRecovery(false);
      setRecoveryPassword("");
      setRecoveryPasswordConfirm("");
      setAuthMessage(null);
    } catch (error) {
      setAuthMessage({ type: "error", text: error.message });
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    if (cloudSaving) return;
    if (saveTimerRef.current && activeWorkspace && profile) {
      window.clearTimeout(saveTimerRef.current);
      setCloudSaving(true);
      try {
        const { data: revision, error: saveError } = await supabase.rpc("save_workspace_snapshot", {
          target_pharmacy_id: profile.pharmacy_id,
          expected_revision: workspaceRevisionRef.current,
          new_payload: normalizeWorkspacePayload(activeWorkspace),
        });
        if (saveError) throw saveError;
        workspaceRevisionRef.current = revision;
        setWorkspaceRevision(revision);
        setCloudSyncError("");
        setCloudDirty(false);
      } catch (error) {
        setCloudSyncError(error.message);
        notify(`Could not save before sign out: ${error.message}`, "error");
        return;
      } finally {
        setCloudSaving(false);
      }
    }
    const { error } = await supabase.auth.signOut();
    if (error) notify(`Sign out failed: ${error.message}`, "error");
  };

  const importWorkspaceBackup = async (value) => {
    if (!supabase || !activeWorkspace || !profile) {
      throw new Error("Sign in to a pharmacy before importing a backup.");
    }
    if (!window.confirm("This replaces the signed-in pharmacy workspace. Export a backup first. Continue?")) {
      return false;
    }
    const payload = workspaceForStorage(value, profile.pharmacy_id);
    const { data: revision, error } = await supabase.rpc("save_workspace_snapshot", {
      target_pharmacy_id: profile.pharmacy_id,
      expected_revision: workspaceRevisionRef.current,
      new_payload: payload,
    });
    if (error) throw error;

    workspaceRevisionRef.current = revision;
    setWorkspaceRevision(revision);
    setCloudSyncError("");
    setCloudDirty(false);
    setDb((previous) => ({
      ...previous,
      pharmacies: {
        ...previous.pharmacies,
        [profile.pharmacy_id]: {
          ...payload,
          users: activeWorkspace.users,
        },
      },
    }));
    notify("Workspace backup imported and saved.");
    return true;
  };

  const importLegacyBrowserData = async () => {
    try {
      const raw = localStorage.getItem(MULTI_DB_KEY);
      if (!raw) throw new Error("No legacy pharmacy data was found in this browser.");
      const legacy = JSON.parse(raw);
      const choices = Object.entries(legacy.pharmacies || {});
      if (!choices.length) throw new Error("No pharmacy workspaces were found in the legacy browser data.");
      const selected = choices.some(([id]) => id === legacy.activePharmacyId)
        ? legacy.activePharmacyId
        : choices[0][0];
      setLegacyImport(legacy);
      setLegacySelection(selected);
    } catch (error) {
      notify(`Import failed: ${error.message}`, "error");
    }
  };

  const importSelectedLegacyWorkspace = async () => {
    if (!legacyImport) return;
    try {
      const workspace = legacyImport.pharmacies?.[legacySelection];
      if (!workspace) throw new Error("Choose a valid legacy pharmacy workspace.");
      const imported = await importWorkspaceBackup(workspace);
      if (!imported) return;
      try {
        for (const legacyWorkspace of Object.values(legacyImport.pharmacies)) {
          if (legacyWorkspace && typeof legacyWorkspace === "object") {
            delete legacyWorkspace.users;
          }
        }
        localStorage.setItem(MULTI_DB_KEY, JSON.stringify(legacyImport));
      } catch (error) {
        notify(`Cloud import succeeded, but legacy local credentials could not be removed: ${error.message}`, "error");
      }
      setLegacyImport(null);
    } catch (error) {
      notify(`Import failed: ${error.message}`, "error");
    }
  };

  const importBackupFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      notify("Backup file exceeds the 5 MB limit.", "error");
      return;
    }
    try {
      await importWorkspaceBackup(JSON.parse(await file.text()));
    } catch (error) {
      notify(`Import failed: ${error.message}`, "error");
    }
  };

  const dispensableProducts = useMemo(() => {
    if (!activeWorkspace) return [];
    const map = {};
    activeWorkspace.inventory.forEach((b) => {
      if (!b.recalled && b.qty > 0 && daysUntil(b.expiry) >= 0) {
        const key = b.medicineId || `${b.brand}|${b.dosage}`;
        if (!map[key]) {
          map[key] = {
            key,
            barcode: b.barcode || "",
            productNdc: b.productNdc || "",
            brand: b.brand,
            generic: b.generic,
            dosage: b.dosage,
            category: b.category,
            price: b.price,
            minPrice: b.minPrice ?? b.cost,
            totalQty: 0,
            batches: [],
          };
        }
        map[key].totalQty += b.qty;
        map[key].batches.push(b);
      }
    });
    return Object.values(map).map((p) => ({
      ...p,
      batches: [...p.batches].sort((a, b) => new Date(a.expiry) - new Date(b.expiry)),
    }));
  }, [activeWorkspace]);

  const visibleInventory = useMemo(() => {
    const inventory = activeWorkspace?.inventory || [];
    const query = inventorySearch.trim().toLowerCase();
    if (!query) return inventory;
    return inventory.filter((batch) =>
      [
        batch.brand,
        batch.generic,
        batch.dosage,
        batch.category,
        batch.batch,
        batch.barcode,
        batch.productNdc,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [activeWorkspace, inventorySearch]);

  const visiblePosProducts = useMemo(() => {
    const query = posSearch.trim().toLowerCase();
    if (!query) return dispensableProducts;
    return dispensableProducts.filter((product) =>
      [
        product.brand,
        product.generic,
        product.dosage,
        product.category,
        product.barcode,
        product.productNdc,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }, [dispensableProducts, posSearch]);

  const visibleCatalog = useMemo(() => {
    const medicines = db.medicineCatalog || [];
    if (SUPABASE_URL && SUPABASE_ANON_KEY) return medicines;
    const query = catalogSearch.trim().toLowerCase();
    if (!query) return medicines;
    return medicines.filter((medicine) =>
      `${medicine.brand} ${medicine.generic}`.toLowerCase().includes(query)
    );
  }, [db.medicineCatalog, catalogSearch]);

  const catalogPageCount = catalogTotal === null
    ? 1
    : Math.max(1, Math.ceil(catalogTotal / CATALOG_PAGE_SIZE));

  if (passwordRecovery) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <form onSubmit={handlePasswordUpdate} className="w-full max-w-md rounded-2xl bg-white p-6 space-y-3">
          <h1 className="font-bold text-lg">Choose a new password</h1>
          {authMessage && <div role="alert" className="text-sm text-rose-700">{authMessage.text}</div>}
          <input
            type="password"
            minLength={10}
            required
            autoComplete="new-password"
            value={recoveryPassword}
            onChange={(event) => setRecoveryPassword(event.target.value)}
            placeholder="New password"
            className="w-full rounded-xl border px-3 py-2.5 text-sm"
          />
          <input
            type="password"
            minLength={10}
            required
            autoComplete="new-password"
            value={recoveryPasswordConfirm}
            onChange={(event) => setRecoveryPasswordConfirm(event.target.value)}
            placeholder="Confirm new password"
            className="w-full rounded-xl border px-3 py-2.5 text-sm"
          />
          <button type="submit" className="w-full rounded-xl bg-teal-700 py-2.5 text-sm font-bold text-white">
            Update password
          </button>
        </form>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6 text-white">
        Loading your secure pharmacy workspace...
      </div>
    );
  }

  if (authSession && (!cloudReady || !activeWorkspace || !currentUser)) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 space-y-4">
          <div className="font-bold">Unable to open your pharmacy workspace</div>
          {authMessage && <div role="alert" className="text-sm text-rose-700">{authMessage.text}</div>}
          <button
            type="button"
            onClick={() => supabase?.auth.signOut()}
            className="rounded-lg bg-slate-800 px-4 py-2 text-sm font-bold text-white"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (!authSession || !activeWorkspace || !currentUser) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden">
          <div className="bg-teal-900 text-white p-6">
            <div className="text-lg font-extrabold flex items-center gap-2">
              <Building2 className="w-5 h-5 text-emerald-300" />
              PharmaNtory
            </div>
            <div className="text-xs text-teal-200 mt-0.5">Multi-Pharmacy POS &amp; FEFO Inventory (TZS)</div>
            <div className="grid grid-cols-3 gap-1 bg-black/25 p-1 rounded-xl text-xs font-bold mt-4">
              {["SIGNIN", "SIGNUP", "FORGOT"].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setAuthMode(m);
                    setAuthMessage(null);
                  }}
                  className={`py-2 rounded-lg cursor-pointer ${
                    authMode === m ? "bg-white text-teal-950" : "text-teal-100"
                  }`}
                >
                  {m === "SIGNIN" ? "Sign In" : m === "SIGNUP" ? "Sign Up" : "Reset"}
                </button>
              ))}
            </div>
          </div>

          <div className="p-6 space-y-4">
            {!supabaseConfigured && (
              <div role="alert" className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
                {supabaseConfigurationError || "Supabase is not configured. Set the public URL and anon key to enable secure sign-in."}
              </div>
            )}
            {authMessage && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold ${
                  authMessage.type === "error" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800"
                }`}
              >
                {authMessage.text}
              </div>
            )}

            {authMode === "SIGNIN" && (
              <form onSubmit={handleSignIn} className="space-y-3">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="Email"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm cursor-pointer"
                >
                  Sign In
                </button>
              </form>
            )}

            {authMode === "SIGNUP" && (
              <form onSubmit={handleSignUp} className="space-y-2.5">
                <input
                  type="text"
                  required
                  value={suPharmacyName}
                  onChange={(e) => setSuPharmacyName(e.target.value)}
                  placeholder="Pharmacy Name *"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={suEmail}
                  onChange={(e) => setSuEmail(e.target.value)}
                  placeholder="Admin Email *"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={suBranch}
                  onChange={(e) => setSuBranch(e.target.value)}
                  placeholder="Branch / Location"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  value={suAdminName}
                  onChange={(e) => setSuAdminName(e.target.value)}
                  placeholder="Admin Full Name *"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="password"
                    required
                    minLength={10}
                    autoComplete="new-password"
                    value={suPassword}
                    onChange={(e) => setSuPassword(e.target.value)}
                    placeholder="Password *"
                    className="col-span-2 border border-slate-300 rounded-xl px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm cursor-pointer"
                >
                  Register Pharmacy
                </button>
              </form>
            )}

            {authMode === "FORGOT" && (
              <form onSubmit={handlePasswordReset} className="space-y-3">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="Account email"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm"
                >
                  Send reset link
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  const nav = [
    { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { id: "pos", label: "POS", icon: ShoppingCart },
    { id: "inventory", label: "Inventory", icon: Boxes },
    { id: "catalog", label: "Medicine Catalog", icon: Boxes },
    { id: "history", label: "History", icon: History },
    { id: "reports", label: "Reports", icon: BarChart3 },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const subtotal = cart.reduce((s, i) => s + i.unitPrice * i.qty, 0);
  const discount = Math.min(Number(discountInput) || 0, subtotal);
  const grandTotal = Math.max(0, subtotal - discount);

  const checkout = () => {
    if (!cart.length) return;
    let allocation;
    try {
      allocation = allocateFefoStock(
        activeWorkspace.inventory,
        cart,
        localDateString()
      );
    } catch (error) {
      notify(error.message, "error");
      return;
    }

    const requestedDiscount = Number(discountInput);
    const roleDiscountLimit = Number(
      activeWorkspace.settings.pricingPolicy?.roleMaxDiscountPct?.[currentUser.role] ?? 0
    );
    let saleTotal;
    try {
      saleTotal = validateSaleDiscount(subtotal, requestedDiscount, roleDiscountLimit, allocation);
    } catch (error) {
      notify(error.message, "error");
      return;
    }
    const rec = {
      id: `RCP-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      date: localDateString(),
      customer: customerName.trim() || "Walk-in Patient",
      payment: paymentMethod,
      cashier: currentUser.name,
      subtotal,
      discount: requestedDiscount,
      total: saleTotal,
      cogs: allocation.cogs,
      items: allocation.lines,
    };
    mutateWorkspace((ws) => ({
      ...ws,
      inventory: allocation.inventory,
      salesHistory: [rec, ...ws.salesHistory],
    }));
    setCart([]);
    setCustomerName("");
    setDiscountInput(0);
    notify(`Completed ${rec.id} (${formatTZS(rec.total)})`);
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col lg:flex-row">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-teal-900 text-white text-xs font-bold shadow-xl">
          {toast.msg}
        </div>
      )}

      <aside className="w-full lg:w-60 bg-slate-900 text-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-800">
          <div className="font-extrabold text-white">PharmaNtory</div>
          <div className="text-xs text-teal-300 mt-1">{activeWorkspace.settings.name}</div>
          <div className="text-[11px] text-slate-400">{activeWorkspace.settings.branch}</div>
        </div>
        <nav className="p-2 flex lg:flex-col gap-1 overflow-x-auto">
          {nav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActivePage(item.id)}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold cursor-pointer ${
                  activePage === item.id ? "bg-teal-700 text-white" : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="mt-auto p-3 border-t border-slate-800 flex items-center justify-between text-xs">
          <div>
            <div>{currentUser.name}</div>
            <div className={cloudSyncError ? "text-rose-300" : "text-emerald-300"}>
              {cloudSyncError ? "Cloud save failed" : cloudSaving ? "Saving..." : cloudDirty ? "Save pending" : `Cloud revision ${workspaceRevision}`}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={cloudSaving}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-rose-700 cursor-pointer inline-flex items-center gap-1"
          >
            <LogOut className="w-3.5 h-3.5" /> Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-5 space-y-5">
        {cloudSyncError && (
          <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800">
            Cloud save failed: {cloudSyncError}. Your latest change may not be saved. Export a backup before reloading.
            <button
              type="button"
              onClick={() => setSaveAttempt((attempt) => attempt + 1)}
              disabled={cloudSaving}
              className="ml-3 rounded-lg border border-rose-400 px-2 py-1 font-bold disabled:opacity-50"
            >
              Retry save
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ml-2 rounded-lg border border-rose-400 px-2 py-1 font-bold"
            >
              Discard local changes and reload
            </button>
          </div>
        )}
        {activePage === "dashboard" && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Inventory Batches</div>
              <div className="text-2xl font-extrabold mt-1">{activeWorkspace.inventory.length}</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Recorded Sales</div>
              <div className="text-2xl font-extrabold text-teal-700 mt-1">{activeWorkspace.salesHistory.length}</div>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200">
              <div className="text-xs text-slate-500">Total Revenue</div>
              <div className="text-2xl font-extrabold mt-1">
                {formatTZS(activeWorkspace.salesHistory.reduce((s, x) => s + x.total, 0))}
              </div>
            </div>
          </div>
        )}

        {activePage === "pos" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
              <div className="relative">
                <ScanBarcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={posSearch}
                  onChange={(e) => setPosSearch(e.target.value)}
                  placeholder="Search medication or barcode..."
                  className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {visiblePosProducts.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() =>
                        setCart((prev) => {
                          const found = prev.find((i) => i.key === p.key);
                          if (found) {
                            return prev.map((i) =>
                              i.key === p.key ? { ...i, qty: Math.min(p.totalQty, i.qty + 1) } : i
                            );
                          }
                          return [
                            ...prev,
                            {
                              key: p.key,
                              brand: p.brand,
                              dosage: p.dosage,
                              unitPrice: p.price,
                              minPrice: p.minPrice,
                              maxQty: p.totalQty,
                              qty: 1,
                            },
                          ];
                        })
                      }
                      className="p-3 rounded-xl border border-slate-200 hover:border-teal-600 text-left cursor-pointer"
                    >
                      <div className="font-bold text-sm">{p.brand}</div>
                      <div className="text-xs text-slate-500">{p.dosage}</div>
                      <div className="mt-2 flex justify-between text-xs font-bold text-teal-700">
                        <span>{formatTZS(p.price)}</span>
                        <span>Stock: {p.totalQty}</span>
                      </div>
                    </button>
                  ))}
              </div>
              {!visiblePosProducts.length && (
                <div className="text-xs text-slate-500 py-4">No matching in-stock medicines.</div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
              <div className="font-bold text-sm">Cart ({cart.length})</div>
              {cart.map((item) => (
                <div key={item.key} className="p-2.5 rounded-xl bg-slate-50 flex items-center justify-between gap-2 text-xs">
                  <div className="font-bold">{item.brand}</div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) =>
                          prev
                            .map((i) => (i.key === item.key ? { ...i, qty: i.qty - 1 } : i))
                            .filter((i) => i.qty > 0)
                        )
                      }
                      className="p-1 bg-white border rounded cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={item.maxQty}
                      value={item.qty}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(item.maxQty, parseInt(e.target.value, 10) || 1));
                        setCart((prev) => prev.map((i) => (i.key === item.key ? { ...i, qty: v } : i)));
                      }}
                      className="w-14 text-center border rounded py-0.5 bg-white font-bold"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((i) => (i.key === item.key ? { ...i, qty: Math.min(item.maxQty, i.qty + 1) } : i))
                        )
                      }
                      className="p-1 bg-white border rounded cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="font-bold">{formatTZS(item.unitPrice * item.qty)}</div>
                </div>
              ))}
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Patient name"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="border border-slate-300 rounded-xl px-3 py-2 text-xs bg-white"
                >
                  <option>Cash (TZS)</option>
                  <option>M-Pesa / Mobile Money</option>
                  <option>NHIF / Insurance</option>
                  <option>POS Card</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  placeholder="Discount TZS"
                  className="border border-slate-300 rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div className="text-base font-extrabold flex justify-between pt-2 border-t">
                <span>Total</span>
                <span>{formatTZS(grandTotal)}</span>
              </div>
              <button
                type="button"
                disabled={!cart.length}
                onClick={checkout}
                className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white font-bold text-sm cursor-pointer"
              >
                Checkout &bull; {formatTZS(grandTotal)}
              </button>
            </div>
          </div>
        )}

        {activePage === "inventory" && (
          <div className="bg-white p-4 rounded-2xl border border-slate-200 overflow-x-auto">
            <input
              type="search"
              value={inventorySearch}
              onChange={(e) => setInventorySearch(e.target.value)}
              placeholder="Search inventory by name, generic, batch or barcode..."
              className="w-full max-w-md border border-slate-300 rounded-xl px-3 py-2 text-xs mb-4"
            />
            {editingInventoryId && (
              <form
                onSubmit={saveInventoryEdit}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 p-3 mb-4 rounded-xl border border-teal-200 bg-teal-50"
              >
                <div className="sm:col-span-2 lg:col-span-4 font-bold text-xs">Edit inventory item</div>
                <input
                  required
                  value={inventoryEditDraft.brand || ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, brand: e.target.value }))}
                  placeholder="Brand"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  value={inventoryEditDraft.generic || ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, generic: e.target.value }))}
                  placeholder="Generic name"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  value={inventoryEditDraft.dosage || ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, dosage: e.target.value }))}
                  placeholder="Strength / form"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  value={inventoryEditDraft.category || ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, category: e.target.value }))}
                  placeholder="Category"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  value={inventoryEditDraft.barcode || ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, barcode: e.target.value }))}
                  placeholder="Barcode (optional)"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  value={inventoryEditDraft.batch || ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, batch: e.target.value }))}
                  placeholder="Batch number (optional)"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  type="date"
                  value={inventoryEditDraft.expiry || ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, expiry: e.target.value }))}
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={inventoryEditDraft.qty ?? ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, qty: e.target.value }))}
                  placeholder="Quantity"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={inventoryEditDraft.reorder ?? ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, reorder: e.target.value }))}
                  placeholder="Reorder level"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={inventoryEditDraft.cost ?? ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, cost: e.target.value }))}
                  placeholder="Cost (TZS)"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={inventoryEditDraft.minPrice ?? ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, minPrice: e.target.value }))}
                  placeholder="Minimum price (TZS)"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={inventoryEditDraft.price ?? ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, price: e.target.value }))}
                  placeholder="Selling price (TZS)"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={inventoryEditDraft.maxDiscountPct ?? ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, maxDiscountPct: e.target.value }))}
                  placeholder="Max discount %"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <select
                  value={inventoryEditDraft.storage || "Room Temp"}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, storage: e.target.value }))}
                  className="border rounded-lg px-2.5 py-2 text-xs bg-white"
                >
                  <option>Room Temp</option>
                  <option>Refrigerated</option>
                  <option>Other</option>
                </select>
                <input
                  value={inventoryEditDraft.supplier || ""}
                  onChange={(e) => setInventoryEditDraft((draft) => ({ ...draft, supplier: e.target.value }))}
                  placeholder="Supplier (optional)"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <div className="flex gap-2">
                  <button type="submit" className="px-3 py-2 rounded-lg bg-teal-700 text-white text-xs font-bold">
                    Save changes
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingInventoryId(null)}
                    className="px-3 py-2 rounded-lg border text-xs font-bold"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="py-2 px-3">Drug</th>
                  <th className="py-2 px-3">Batch</th>
                  <th className="py-2 px-3">Expiry</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3 text-right">Price</th>
                  <th className="py-2 px-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visibleInventory.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 px-3 font-bold">{b.brand}</td>
                    <td className="py-2.5 px-3 font-mono">{b.batch || "—"}</td>
                    <td className="py-2.5 px-3">{b.expiry}</td>
                    <td className="py-2.5 px-3 text-right font-bold">{b.qty}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-teal-700">{formatTZS(b.price)}</td>
                    <td className="py-2.5 px-3">
                      <button type="button" onClick={() => beginInventoryEdit(b)} className="px-2.5 py-1.5 rounded-lg border text-[11px] font-bold">
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!visibleInventory.length && (
              <div className="text-xs text-slate-500 py-4">No inventory items match your search.</div>
            )}
          </div>
        )}

        {activePage === "catalog" && (
          <div className="bg-white p-4 rounded-2xl border border-slate-200 overflow-x-auto">
            <div className="font-bold text-sm mb-3">Shared Medicine Catalog</div>
            <div className={`text-[11px] mb-3 ${
              catalogConnection === "error" ? "text-rose-700" : "text-slate-500"
            }`}>
              {catalogConnection === "connected" && "Connected to the shared Supabase catalogue."}
              {catalogConnection === "connecting" && "Connecting to Supabase catalogue..."}
              {catalogConnection === "error" && `Supabase catalogue error: ${catalogError}. Showing saved local data.`}
              {catalogConnection === "local" && "Local demo data. Configure Supabase to load the public FDA NDC catalogue."}
            </div>
            {catalogConnection === "connected" && (
              <div className="text-[11px] text-amber-700 mb-3">
                OpenFDA NDC listings are US records; listing does not mean FDA approval or availability in Tanzania.
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2 justify-between mb-3">
              <input
                type="search"
                value={catalogSearch}
                onChange={(e) => {
                  setCatalogSearch(e.target.value);
                  setCatalogPage(0);
                }}
                placeholder="Search brand or generic medicine"
                className="w-full sm:max-w-sm border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
              <div className="text-[11px] text-slate-500 self-center">
                {catalogConnection === "connected"
                  ? `${catalogTotal ?? visibleCatalog.length} matching records`
                  : `${visibleCatalog.length} local records`}
              </div>
            </div>
            {selectedCatalogMedicine && (
              <form
                onSubmit={addCatalogMedicineToInventory}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 p-3 mb-4 rounded-xl border border-teal-200 bg-teal-50"
              >
                <div className="sm:col-span-2 lg:col-span-4">
                  <div className="font-bold text-xs">Add {selectedCatalogMedicine.brand} to this pharmacy’s stock</div>
                  <div className="text-[11px] text-amber-700 mt-1">
                    Confirm local registration and product details before stocking.
                  </div>
                </div>
                <input
                  value={inventoryDraft.batch}
                  onChange={(e) => setInventoryDraft((draft) => ({ ...draft, batch: e.target.value }))}
                  placeholder="Batch number (optional)"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  type="date"
                  value={inventoryDraft.expiry}
                  onChange={(e) => setInventoryDraft((draft) => ({ ...draft, expiry: e.target.value }))}
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={inventoryDraft.qty}
                  onChange={(e) => setInventoryDraft((draft) => ({ ...draft, qty: e.target.value }))}
                  placeholder="Quantity"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <select
                  value={inventoryDraft.storage}
                  onChange={(e) => setInventoryDraft((draft) => ({ ...draft, storage: e.target.value }))}
                  className="border rounded-lg px-2.5 py-2 text-xs bg-white"
                >
                  <option>Room Temp</option>
                  <option>Refrigerated</option>
                  <option>Other</option>
                </select>
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={inventoryDraft.cost}
                  onChange={(e) => setInventoryDraft((draft) => ({ ...draft, cost: e.target.value }))}
                  placeholder="Cost (TZS)"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  required
                  type="number"
                  min="1"
                  step="1"
                  value={inventoryDraft.price}
                  onChange={(e) => setInventoryDraft((draft) => ({ ...draft, price: e.target.value }))}
                  placeholder="Selling price (TZS)"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <input
                  value={inventoryDraft.supplier}
                  onChange={(e) => setInventoryDraft((draft) => ({ ...draft, supplier: e.target.value }))}
                  placeholder="Supplier (optional)"
                  className="border rounded-lg px-2.5 py-2 text-xs"
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="px-3 py-2 rounded-lg bg-teal-700 text-white text-xs font-bold"
                  >
                    Add stock
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCatalogMedicine(null)}
                    className="px-3 py-2 rounded-lg border text-xs font-bold"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="py-2 px-3">Brand</th>
                  <th className="py-2 px-3">Generic</th>
                  <th className="py-2 px-3">Strength</th>
                  <th className="py-2 px-3">Form / Pack</th>
                  <th className="py-2 px-3">Category</th>
                  {catalogConnection === "connected" && <th className="py-2 px-3">NDC</th>}
                  <th className="py-2 px-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {visibleCatalog.map((medicine) => (
                  <tr key={medicine.id}>
                    <td className="py-2.5 px-3 font-bold">{medicine.brand}</td>
                    <td className="py-2.5 px-3">{medicine.generic}</td>
                    <td className="py-2.5 px-3">{medicine.strength}</td>
                    <td className="py-2.5 px-3">{medicine.dosageForm} / {medicine.presentation}</td>
                    <td className="py-2.5 px-3">{medicine.category}</td>
                    {catalogConnection === "connected" && (
                      <td className="py-2.5 px-3 font-mono">{medicine.productNdc || "-"}</td>
                    )}
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => {
                          setInventoryDraft({
                            batch: "",
                            expiry: "",
                            qty: "1",
                            cost: "",
                            price: "",
                            storage: "Room Temp",
                            supplier: "",
                          });
                          setSelectedCatalogMedicine(medicine);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-teal-700 text-white text-[11px] font-bold"
                      >
                        Add stock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {catalogConnection === "connected" && (
              <div className="flex items-center justify-between mt-3 text-xs">
                <button
                  type="button"
                  disabled={catalogPage === 0 || catalogConnection === "connecting"}
                  onClick={() => setCatalogPage((page) => Math.max(0, page - 1))}
                  className="px-3 py-1.5 rounded-lg border disabled:opacity-50"
                >
                  Previous
                </button>
                <span>Page {catalogPage + 1} of {catalogPageCount}</span>
                <button
                  type="button"
                  disabled={catalogPage + 1 >= catalogPageCount || catalogConnection === "connecting"}
                  onClick={() => setCatalogPage((page) => page + 1)}
                  className="px-3 py-1.5 rounded-lg border disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
            <div className="text-[11px] text-slate-500 mt-3">
              Each pharmacy manages its own batches, stock and TZS prices.
            </div>
          </div>
        )}

        {activePage === "history" && (
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm">Sales History</div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                  const backup = normalizeWorkspacePayload(activeWorkspace);
                  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "pharmantory-backup.json";
                  a.click();
                  URL.revokeObjectURL(url);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-teal-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Backup JSON
                </button>
                <button
                  type="button"
                  onClick={importLegacyBrowserData}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold cursor-pointer"
                >
                  Import this browser
                </button>
                <label className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold cursor-pointer">
                  Import file
                  <input type="file" accept="application/json,.json" onChange={importBackupFile} className="sr-only" />
                </label>
              </div>
            </div>
            {legacyImport && (
              <div role="dialog" aria-modal="true" aria-labelledby="legacy-import-title" className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
                <div id="legacy-import-title" className="font-bold">Choose a local pharmacy to import</div>
                <div className="text-slate-600">
                  Import each pharmacy into its own confirmed Supabase account. This replaces the signed-in workspace.
                </div>
                <select
                  value={legacySelection}
                  onChange={(event) => setLegacySelection(event.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                >
                  {Object.entries(legacyImport.pharmacies).map(([id, workspace]) => (
                    <option key={id} value={id}>{workspace.settings?.name || id}</option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={importSelectedLegacyWorkspace}
                    className="rounded-lg bg-teal-700 px-3 py-2 font-bold text-white"
                  >
                    Import selected pharmacy
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegacyImport(null)}
                    className="rounded-lg border border-slate-300 px-3 py-2 font-bold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {activeWorkspace.salesHistory.map((s) => (
              <div key={s.id} className="p-3 rounded-xl border flex justify-between">
                <div>
                  <span className="font-mono font-bold">{s.id}</span> &bull; {s.date} &bull; {s.customer} ({s.payment})
                </div>
                <span className="font-extrabold text-teal-700">{formatTZS(s.total)}</span>
              </div>
            ))}
          </div>
        )}

        {activePage === "reports" && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-slate-50">
              <div className="text-xs text-slate-500">Revenue</div>
              <div className="text-lg font-extrabold text-teal-700 mt-1">
                {formatTZS(activeWorkspace.salesHistory.reduce((s, x) => s + x.total, 0))}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50">
              <div className="text-xs text-slate-500">COGS</div>
              <div className="text-lg font-extrabold mt-1">
                {formatTZS(activeWorkspace.salesHistory.reduce((s, x) => s + x.cogs, 0))}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50">
              <div className="text-xs text-slate-500">Expenses</div>
              <div className="text-lg font-extrabold text-rose-600 mt-1">
                {formatTZS(activeWorkspace.expenses.reduce((s, x) => s + x.amount, 0))}
              </div>
            </div>
          </div>
        )}

        {activePage === "settings" && (
          <div className="bg-white p-5 rounded-2xl border border-slate-200 max-w-lg space-y-3 text-xs">
            <div className="font-bold text-sm">Pharmacy Settings</div>
            <input
              type="text"
              value={activeWorkspace.settings.name}
              onChange={(e) =>
                mutateWorkspace((ws) => ({ ...ws, settings: { ...ws.settings, name: e.target.value } }))
              }
              className="w-full border rounded-xl px-3 py-2"
            />
            <input
              type="text"
              value={activeWorkspace.settings.branch}
              onChange={(e) =>
                mutateWorkspace((ws) => ({ ...ws, settings: { ...ws.settings, branch: e.target.value } }))
              }
              className="w-full border rounded-xl px-3 py-2"
            />
          </div>
        )}
      </main>
    </div>
  );
}
