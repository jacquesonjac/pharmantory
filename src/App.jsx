import React, { useState, useEffect, useMemo } from "react";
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

const MULTI_DB_KEY = "pharmantory_vite_db_v1";
const SYNC_QUEUE_KEY = "pharmantory_vite_sync_queue_v1";

function relDate(daysOffset) {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().split("T")[0];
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

function buildStarterCatalog() {
  return [
    {
      id: "b-1",
      barcode: "8901100001011",
      brand: "Coartem (ALU)",
      generic: "Artemether / Lumefantrine",
      dosage: "20/120mg Tabs (24s)",
      category: "Antimalarials",
      batch: "ALU-2601A",
      expiry: relDate(52),
      qty: 34,
      reorder: 15,
      cost: 3500,
      minPrice: 4000,
      maxDiscountPct: 15,
      price: 5500,
      storage: "Room Temp",
      supplier: "MSD (Medical Stores Dept)",
      recalled: false,
      recallReason: "",
    },
    {
      id: "b-2",
      barcode: "8901100001028",
      brand: "Amoxil",
      generic: "Amoxicillin",
      dosage: "500mg Caps (10s)",
      category: "Antibiotics",
      batch: "AMX-8821B",
      expiry: relDate(48),
      qty: 22,
      reorder: 20,
      cost: 2200,
      minPrice: 2600,
      maxDiscountPct: 12,
      price: 4000,
      storage: "Room Temp",
      supplier: "Shelys Pharmaceuticals",
      recalled: false,
      recallReason: "",
    },
    {
      id: "b-4",
      barcode: "8901100001042",
      brand: "Panadol",
      generic: "Paracetamol",
      dosage: "500mg Tabs (10s)",
      category: "Analgesics",
      batch: "PAN-4410D",
      expiry: relDate(420),
      qty: 120,
      reorder: 30,
      cost: 800,
      minPrice: 1000,
      maxDiscountPct: 15,
      price: 1500,
      storage: "Room Temp",
      supplier: "Shelys Pharmaceuticals",
      recalled: false,
      recallReason: "",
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
  adminName,
  adminUsername,
  adminPassword,
}) {
  const today = new Date().toISOString().split("T")[0];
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
    users: [
      {
        id: "u-admin-" + id,
        name: adminName,
        username: adminUsername,
        password: adminPassword,
        role: "Admin",
        active: true,
      },
    ],
    inventory: buildStarterCatalog(),
    salesHistory: [
      {
        id: "RCP-2026-1001",
        date: today,
        customer: "Walk-in Patient",
        payment: "M-Pesa / Mobile Money",
        cashier: adminName,
        subtotal: 19500,
        discount: 1000,
        total: 18500,
        cogs: 11200,
        items: [],
      },
    ],
    receiveHistory: [],
    stockTakeHistory: [],
    expenses: [],
    transferHistory: [],
  };
}

function createInitialMultiDb() {
  const p1 = createPharmacyWorkspace({
    id: "ph-kijichi",
    name: "Kijichi Care Pharmacy",
    code: "KIJICHI",
    branch: "Dar es Salaam — Kijichi",
    tin: "134-882-910",
    tmda: "TMDA-DSM-2026-0491",
    address: "Kijichi Main Road, Temeke District, Dar es Salaam",
    adminName: "Dr. Amina Mushi",
    adminUsername: "amina.kijichi",
    adminPassword: "Password123",
  });

  const p2 = createPharmacyWorkspace({
    id: "ph-mbezi",
    name: "Mbezi Health Dispensary",
    code: "MBEZI",
    branch: "Dar es Salaam — Mbezi Beach",
    tin: "149-510-224",
    tmda: "TMDA-DSM-2026-0812",
    address: "Bagamoyo Road, Kawe / Mbezi, Dar es Salaam",
    adminName: "Dr. Josephat Massawe",
    adminUsername: "josephat.mbezi",
    adminPassword: "Password123",
  });

  return {
    activePharmacyId: p1.pharmacyId,
    pharmacies: {
      [p1.pharmacyId]: p1,
      [p2.pharmacyId]: p2,
    },
  };
}

export default function App() {
  const [db, setDb] = useState(() => {
    try {
      const raw = localStorage.getItem(MULTI_DB_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    const initial = createInitialMultiDb();
    try {
      localStorage.setItem(MULTI_DB_KEY, JSON.stringify(initial));
    } catch (_) {}
    return initial;
  });

  const [session, setSession] = useState(null);
  const [authMode, setAuthMode] = useState("SIGNIN");
  const [loginUsername, setLoginUsername] = useState("amina.kijichi");
  const [loginPassword, setLoginPassword] = useState("Password123");
  const [authMessage, setAuthMessage] = useState(null);

  const [suPharmacyName, setSuPharmacyName] = useState("");
  const [suBranch, setSuBranch] = useState("Dar es Salaam — Kijichi");
  const [suTin, setSuTin] = useState("");
  const [suTmda, setSuTmda] = useState("");
  const [suAdminName, setSuAdminName] = useState("");
  const [suUsername, setSuUsername] = useState("");
  const [suPassword, setSuPassword] = useState("");

  const [fpUsername, setFpUsername] = useState("");
  const [fpNewPassword, setFpNewPassword] = useState("");
  const [fpConfirmPassword, setFpConfirmPassword] = useState("");

  const [activePage, setActivePage] = useState("dashboard");
  const [toast, setToast] = useState(null);
  const [posSearch, setPosSearch] = useState("");
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Cash (TZS)");
  const [discountInput, setDiscountInput] = useState(0);

  const notify = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3200);
  };

  useEffect(() => {
    try {
      localStorage.setItem(MULTI_DB_KEY, JSON.stringify(db));
    } catch (_) {}
  }, [db]);

  const activeWorkspace = useMemo(() => {
    if (!session) return null;
    return db.pharmacies[session.pharmacyId] || null;
  }, [db, session]);

  const currentUser = useMemo(() => {
    if (!activeWorkspace || !session) return null;
    return activeWorkspace.users.find((u) => u.id === session.userId) || null;
  }, [activeWorkspace, session]);

  const mutateWorkspace = (updater, syncEventType) => {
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
    if (syncEventType) {
      try {
        const q = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) || "[]");
        q.push({ id: "evt-" + Date.now(), type: syncEventType, at: new Date().toISOString() });
        localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(q));
      } catch (_) {}
    }
  };

  const handleSignIn = (e) => {
    e.preventDefault();
    const uClean = loginUsername.trim().toLowerCase();
    for (const ph of Object.values(db.pharmacies)) {
      const found = ph.users.find(
        (u) => u.active && u.username.toLowerCase() === uClean && u.password === loginPassword
      );
      if (found) {
        setSession({ pharmacyId: ph.pharmacyId, userId: found.id });
        setAuthMessage(null);
        setActivePage("dashboard");
        notify(`Welcome, ${found.name} (${ph.settings.name})`);
        return;
      }
    }
    setAuthMessage({ type: "error", text: "Invalid username or password." });
  };

  const handleSignUp = (e) => {
    e.preventDefault();
    const uClean = suUsername.trim().toLowerCase();
    const exists = Object.values(db.pharmacies).some((ph) =>
      ph.users.some((u) => u.username.toLowerCase() === uClean)
    );
    if (exists) {
      setAuthMessage({ type: "error", text: "Username already exists." });
      return;
    }
    const id = "ph-" + Date.now();
    const code = (suPharmacyName.trim().slice(0, 6) || "PHARM").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const ws = createPharmacyWorkspace({
      id,
      name: suPharmacyName.trim(),
      code,
      branch: suBranch.trim() || "Dar es Salaam",
      tin: suTin.trim() || "Pending TIN",
      tmda: suTmda.trim() || "Pending TMDA",
      address: suBranch.trim() || "Dar es Salaam",
      adminName: suAdminName.trim(),
      adminUsername: uClean,
      adminPassword: suPassword,
    });
    setDb((prev) => ({
      ...prev,
      activePharmacyId: id,
      pharmacies: { ...prev.pharmacies, [id]: ws },
    }));
    setSession({ pharmacyId: id, userId: ws.users[0].id });
    setActivePage("dashboard");
    notify(`${ws.settings.name} created!`);
  };

  const handleResetPassword = (e) => {
    e.preventDefault();
    if (fpNewPassword !== fpConfirmPassword) {
      setAuthMessage({ type: "error", text: "Passwords do not match." });
      return;
    }
    const uClean = fpUsername.trim().toLowerCase();
    let ok = false;
    setDb((prev) => {
      const next = { ...prev.pharmacies };
      for (const [k, ph] of Object.entries(next)) {
        const idx = ph.users.findIndex((u) => u.username.toLowerCase() === uClean);
        if (idx >= 0) {
          const users = [...ph.users];
          users[idx] = { ...users[idx], password: fpNewPassword };
          next[k] = { ...ph, users };
          ok = true;
        }
      }
      return { ...prev, pharmacies: next };
    });
    if (ok) {
      setLoginUsername(fpUsername.trim());
      setLoginPassword(fpNewPassword);
      setAuthMode("SIGNIN");
      setAuthMessage({ type: "success", text: "Password reset. Please sign in." });
    } else {
      setAuthMessage({ type: "error", text: "Username not found." });
    }
  };

  const dispensableProducts = useMemo(() => {
    if (!activeWorkspace) return [];
    const map = {};
    activeWorkspace.inventory.forEach((b) => {
      if (!b.recalled && b.qty > 0 && daysUntil(b.expiry) >= 0) {
        const key = `${b.brand}|${b.dosage}`;
        if (!map[key]) {
          map[key] = {
            key,
            barcode: b.barcode || "",
            brand: b.brand,
            dosage: b.dosage,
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

  if (!session || !activeWorkspace || !currentUser) {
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
                  {m === "SIGNIN" ? "Sign In" : m === "SIGNUP" ? "Sign Up" : "Forgot Pass"}
                </button>
              ))}
            </div>
          </div>

          <div className="p-6 space-y-4">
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
                  type="text"
                  required
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  placeholder="Username"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
                <input
                  type="password"
                  required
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
                    type="text"
                    required
                    value={suUsername}
                    onChange={(e) => setSuUsername(e.target.value)}
                    placeholder="Username *"
                    className="border border-slate-300 rounded-xl px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={suPassword}
                    onChange={(e) => setSuPassword(e.target.value)}
                    placeholder="Password *"
                    className="border border-slate-300 rounded-xl px-3 py-2 text-sm"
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
              <form onSubmit={handleResetPassword} className="space-y-2.5">
                <input
                  type="text"
                  required
                  value={fpUsername}
                  onChange={(e) => setFpUsername(e.target.value)}
                  placeholder="Username *"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  value={fpNewPassword}
                  onChange={(e) => setFpNewPassword(e.target.value)}
                  placeholder="New Password *"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  value={fpConfirmPassword}
                  onChange={(e) => setFpConfirmPassword(e.target.value)}
                  placeholder="Confirm New Password *"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-sm cursor-pointer"
                >
                  Reset Password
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
    { id: "history", label: "History", icon: History },
    { id: "reports", label: "Reports", icon: BarChart3 },
    { id: "settings", label: "Settings", icon: Settings },
  ];

  const subtotal = cart.reduce((s, i) => s + i.unitPrice * i.qty, 0);
  const discount = Math.min(Number(discountInput) || 0, subtotal);
  const grandTotal = Math.max(0, subtotal - discount);

  const checkout = () => {
    if (!cart.length) return;
    const rec = {
      id: "RCP-" + Math.floor(1000 + Math.random() * 9000),
      date: new Date().toISOString().split("T")[0],
      customer: customerName.trim() || "Walk-in Patient",
      payment: paymentMethod,
      cashier: currentUser.name,
      subtotal,
      discount,
      total: grandTotal,
      cogs: Math.round(subtotal * 0.6),
    };
    mutateWorkspace((ws) => {
      const nextInv = ws.inventory.map((b) => {
        const match = cart.find((c) => c.key === `${b.brand}|${b.dosage}`);
        return match ? { ...b, qty: Math.max(0, b.qty - match.qty) } : b;
      });
      return {
        ...ws,
        inventory: nextInv,
        salesHistory: [rec, ...ws.salesHistory],
      };
    }, "SALE_COMPLETED");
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
          <span>{currentUser.name}</span>
          <button
            type="button"
            onClick={() => setSession(null)}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-rose-700 cursor-pointer inline-flex items-center gap-1"
          >
            <LogOut className="w-3.5 h-3.5" /> Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-5 space-y-5">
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
                {dispensableProducts
                  .filter(
                    (p) =>
                      !posSearch.trim() ||
                      p.brand.toLowerCase().includes(posSearch.toLowerCase()) ||
                      p.barcode.includes(posSearch)
                  )
                  .map((p) => (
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
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="py-2 px-3">Drug</th>
                  <th className="py-2 px-3">Batch</th>
                  <th className="py-2 px-3">Expiry</th>
                  <th className="py-2 px-3 text-right">Qty</th>
                  <th className="py-2 px-3 text-right">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {activeWorkspace.inventory.map((b) => (
                  <tr key={b.id}>
                    <td className="py-2.5 px-3 font-bold">{b.brand}</td>
                    <td className="py-2.5 px-3 font-mono">{b.batch}</td>
                    <td className="py-2.5 px-3">{b.expiry}</td>
                    <td className="py-2.5 px-3 text-right font-bold">{b.qty}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-teal-700">{formatTZS(b.price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {activePage === "history" && (
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="font-bold text-sm">Sales History</div>
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([JSON.stringify(activeWorkspace, null, 2)], { type: "application/json" });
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
            </div>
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
