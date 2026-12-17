/* =====================================================================
   Campus Canteen Ordering System — application logic (plain JavaScript)

   DATA LAYER
   - Demo mode (default): data is kept in the browser's Local Storage, so the
     whole app works immediately with no setup.
   - Firebase mode: paste your Firebase web config below. Authentication and
     Cloud Firestore are then used for users, food items and orders.
   ===================================================================== */

/* ---------- Step 6: Firebase configuration (leave empty for demo mode) ---------- */
const FIREBASE_CONFIG = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};
const USE_FIREBASE = Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);

const CATEGORIES = ["Breakfast", "Meals", "Snacks", "Beverages", "Desserts"];
const STATUS_FLOW = ["Pending", "Preparing", "Ready", "Completed"];

const SEED_FOODS = [
  { name: "Masala Dosa",      price: 50, category: "Breakfast", emoji: "🥞", veg: true },
  { name: "Idli Sambar (3)",  price: 35, category: "Breakfast", emoji: "🍚", veg: true },
  { name: "Poha",             price: 25, category: "Breakfast", emoji: "🍛", veg: true },
  { name: "Veg Thali",        price: 80, category: "Meals",     emoji: "🍱", veg: true },
  { name: "Rajma Chawal",     price: 70, category: "Meals",     emoji: "🍲", veg: true },
  { name: "Chicken Biryani",  price: 110, category: "Meals",    emoji: "🍗", veg: false },
  { name: "Egg Fried Rice",   price: 75, category: "Meals",     emoji: "🍳", veg: false },
  { name: "Samosa (2)",       price: 20, category: "Snacks",    emoji: "🥟", veg: true },
  { name: "Veg Sandwich",     price: 40, category: "Snacks",    emoji: "🥪", veg: true },
  { name: "Veg Burger",       price: 55, category: "Snacks",    emoji: "🍔", veg: true },
  { name: "French Fries",     price: 45, category: "Snacks",    emoji: "🍟", veg: true },
  { name: "Masala Chai",      price: 12, category: "Beverages", emoji: "☕", veg: true },
  { name: "Cold Coffee",      price: 40, category: "Beverages", emoji: "🥤", veg: true },
  { name: "Fresh Lime Soda",  price: 30, category: "Beverages", emoji: "🍋", veg: true },
  { name: "Gulab Jamun (2)",  price: 30, category: "Desserts",  emoji: "🍮", veg: true },
  { name: "Ice Cream Cup",    price: 35, category: "Desserts",  emoji: "🍨", veg: true }
];

/* ---------- small helpers ---------- */
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const money = n => "₹" + Number(n).toLocaleString("en-IN");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const readLS = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn("Storage failed", e); } };
const timeAgo = ts => {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return m + " min ago";
  const h = Math.round(m / 60);
  if (h < 24) return h + " hr ago";
  return new Date(ts).toLocaleDateString("en-IN");
};
const makeToken = () => "T" + Date.now().toString(36).slice(-4).toUpperCase();

/* Demo-mode login session: per tab (so a student tab and an admin tab can run side by side),
   with the last login remembered so reopening the app keeps you signed in. */
const Session = {
  get() {
    try {
      let v = sessionStorage.getItem("cc_session");
      if (v === null) {
        v = localStorage.getItem("cc_session_last");
        if (v !== null) sessionStorage.setItem("cc_session", v);
      }
      return v ? JSON.parse(v) : null;
    } catch { return null; }
  },
  set(id) {
    const v = JSON.stringify(id);
    try { sessionStorage.setItem("cc_session", v); localStorage.setItem("cc_session_last", v); } catch (e) { console.warn(e); }
  },
  clear() {
    try { sessionStorage.removeItem("cc_session"); localStorage.removeItem("cc_session_last"); } catch (e) { console.warn(e); }
  }
};

async function sha256(text) {
  if (!(window.crypto && crypto.subtle)) return text;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

/* =====================================================================
   DATA LAYER 1 — Demo backend (Local Storage)
   ===================================================================== */
const DemoBackend = {
  label: "Demo mode (data stored in this browser)",
  authListeners: [],
  foodListeners: [],
  orderListeners: [],

  async init() {
    if (!readLS("cc_foods", null)) {
      writeLS("cc_foods", SEED_FOODS.map(f => ({ ...f, id: uid(), available: true })));
    }
    const users = readLS("cc_users", []);
    if (!users.some(u => u.email === "admin@canteen.com")) {
      users.push({ id: "admin", name: "Canteen Admin", email: "admin@canteen.com", role: "admin", pass: await sha256("admin123") });
      writeLS("cc_users", users);
    }
    // keep several tabs in sync (e.g. student tab + admin tab)
    window.addEventListener("storage", e => {
      if (e.key === "cc_foods") this.emitFoods();
      if (e.key === "cc_orders") this.emitOrders();
    });
  },

  currentUser() {
    const id = Session.get();
    if (!id) return null;
    const u = readLS("cc_users", []).find(x => x.id === id);
    return u ? { id: u.id, name: u.name, email: u.email, role: u.role } : null;
  },
  emitAuth()   { const u = this.currentUser(); this.authListeners.forEach(cb => cb(u)); },
  emitFoods()  { const l = readLS("cc_foods", []); this.foodListeners.forEach(cb => cb(l)); },
  emitOrders() { this.orderListeners.forEach(fn => fn()); },

  onAuth(cb) { this.authListeners.push(cb); cb(this.currentUser()); },

  async register(name, email, password) {
    email = email.trim().toLowerCase();
    const users = readLS("cc_users", []);
    if (users.some(u => u.email === email)) throw new Error("An account with this email already exists.");
    const user = { id: uid(), name: name.trim(), email, role: "student", pass: await sha256(password) };
    users.push(user);
    writeLS("cc_users", users);
    Session.set(user.id);
    this.emitAuth();
  },
  async login(email, password) {
    email = email.trim().toLowerCase();
    const u = readLS("cc_users", []).find(x => x.email === email);
    if (!u || u.pass !== await sha256(password)) throw new Error("Incorrect email or password.");
    Session.set(u.id);
    this.emitAuth();
  },
  async logout() { Session.clear(); this.emitAuth(); },

  subscribeFoods(cb) { this.foodListeners.push(cb); cb(readLS("cc_foods", [])); },
  async addFood(food) {
    const list = readLS("cc_foods", []);
    list.push({ ...food, id: uid(), available: true });
    writeLS("cc_foods", list); this.emitFoods();
  },
  async setAvailable(id, available) {
    const list = readLS("cc_foods", []).map(f => f.id === id ? { ...f, available } : f);
    writeLS("cc_foods", list); this.emitFoods();
  },
  async deleteFood(id) {
    writeLS("cc_foods", readLS("cc_foods", []).filter(f => f.id !== id)); this.emitFoods();
  },

  /* orders: scope = {userId} for a student, {all:true} for the admin */
  subscribeOrders(scope, cb) {
    const push = () => {
      let list = readLS("cc_orders", []);
      if (!scope.all) list = list.filter(o => o.userId === scope.userId);
      cb(list.sort((a, b) => b.createdAt - a.createdAt));
    };
    const entry = push; this.orderListeners.push(entry); push();
    return () => { this.orderListeners = this.orderListeners.filter(f => f !== entry); };
  },
  async placeOrder(order) {
    const list = readLS("cc_orders", []);
    const saved = { ...order, id: uid(), status: "Pending", createdAt: Date.now() };
    list.push(saved); writeLS("cc_orders", list); this.emitOrders();
    return saved;
  },
  async updateStatus(id, status) {
    writeLS("cc_orders", readLS("cc_orders", []).map(o => o.id === id ? { ...o, status } : o));
    this.emitOrders();
  }
};

/* =====================================================================
   DATA LAYER 2 — Firebase backend (Authentication + Cloud Firestore)
   Same interface as the demo backend, so the UI does not change.
   ===================================================================== */
const FirebaseBackend = {
  label: "Firebase (cloud)",
  fb: null,
  profile: null,
  authListeners: [],

  async init() {
    const base = "https://www.gstatic.com/firebasejs/10.12.2/";
    const [app, auth, fs] = await Promise.all([
      import(base + "firebase-app.js"),
      import(base + "firebase-auth.js"),
      import(base + "firebase-firestore.js")
    ]);
    const application = app.initializeApp(FIREBASE_CONFIG);
    const firebaseAuth = auth.getAuth(application);
    let db;
    try {   // keep Firestore data available offline
      db = fs.initializeFirestore(application, { localCache: fs.persistentLocalCache() });
    } catch { db = fs.getFirestore(application); }
    this.fb = { auth, fs, firebaseAuth, db };

    auth.onAuthStateChanged(firebaseAuth, async user => {
      if (!user) { this.profile = null; return this.authListeners.forEach(cb => cb(null)); }
      let data = {};
      try {
        const snap = await fs.getDoc(fs.doc(db, "users", user.uid));
        data = snap.exists() ? snap.data() : {};
      } catch (e) { console.warn(e); }
      this.profile = { id: user.uid, name: data.name || user.email, email: user.email, role: data.role || "student" };
      this.authListeners.forEach(cb => cb(this.profile));
    });
  },

  onAuth(cb) { this.authListeners.push(cb); },

  async register(name, email, password) {
    const { auth, fs, firebaseAuth, db } = this.fb;
    const cred = await auth.createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
    await fs.setDoc(fs.doc(db, "users", cred.user.uid), { name: name.trim(), email: email.trim(), role: "student" });
    this.profile = { id: cred.user.uid, name: name.trim(), email: email.trim(), role: "student" };
    this.authListeners.forEach(cb => cb(this.profile));
  },
  async login(email, password) {
    const { auth, firebaseAuth } = this.fb;
    await auth.signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
  },
  async logout() { await this.fb.auth.signOut(this.fb.firebaseAuth); },

  subscribeFoods(cb) {
    const { fs, db } = this.fb;
    const col = fs.collection(db, "foods");
    fs.onSnapshot(col, async snap => {
      if (snap.empty && !snap.metadata.fromCache) {
        // first run: seed the menu (needs write permission — see README)
        try { await Promise.all(SEED_FOODS.map(f => fs.addDoc(col, { ...f, available: true }))); } catch (e) { console.warn("Seeding skipped:", e.message); }
      }
      cb(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
  },
  async addFood(food) { const { fs, db } = this.fb; await fs.addDoc(fs.collection(db, "foods"), { ...food, available: true }); },
  async setAvailable(id, available) { const { fs, db } = this.fb; await fs.updateDoc(fs.doc(db, "foods", id), { available }); },
  async deleteFood(id) { const { fs, db } = this.fb; await fs.deleteDoc(fs.doc(db, "foods", id)); },

  subscribeOrders(scope, cb) {
    const { fs, db } = this.fb;
    const col = fs.collection(db, "orders");
    const q = scope.all ? col : fs.query(col, fs.where("userId", "==", scope.userId));
    return fs.onSnapshot(q, snap => {
      cb(snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.createdAt - a.createdAt));
    });
  },
  async placeOrder(order) {
    const { fs, db } = this.fb;
    const data = { ...order, status: "Pending", createdAt: Date.now() };
    const ref = await fs.addDoc(fs.collection(db, "orders"), data);
    return { id: ref.id, ...data };
  },
  async updateStatus(id, status) { const { fs, db } = this.fb; await fs.updateDoc(fs.doc(db, "orders", id), { status }); }
};

const backend = USE_FIREBASE ? FirebaseBackend : DemoBackend;

/* =====================================================================
   APPLICATION STATE
   ===================================================================== */
const state = {
  user: null,
  foods: [],
  orders: [],       // orders visible to the current student
  allOrders: [],    // every order (admin only)
  cart: readLS("cc_cart", {}),            // { foodId: quantity }  — Local Storage
  category: "All",
  search: "",
  vegOnly: false,
  lastOrder: null,
  adminTab: "orders",
  unsubOrders: null,
  unsubAll: null,
  knownStatus: {}   // for notifications
};

const isAdmin = () => state.user && state.user.role === "admin";
const saveCart = () => { writeLS("cc_cart", state.cart); renderCartBadge(); };
const foodById = id => state.foods.find(f => f.id === id);
const cartItems = () => Object.entries(state.cart)
  .map(([id, qty]) => ({ food: foodById(id), qty }))
  .filter(x => x.food);
const cartCount = () => cartItems().reduce((n, x) => n + x.qty, 0);
const cartTotal = () => cartItems().reduce((n, x) => n + x.qty * x.food.price, 0);

/* ---------- toast ---------- */
function toast(msg) {
  const el = document.createElement("div");
  el.className = "toast"; el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

/* =====================================================================
   ROUTER (hash based)
   ===================================================================== */
const ROUTES = ["home", "menu", "cart", "confirm", "orders", "auth", "admin"];

function currentRoute() {
  const r = location.hash.replace(/^#\/?/, "") || "home";
  return ROUTES.includes(r) ? r : "home";
}

function render() {
  let route = currentRoute();
  if (route === "admin" && !isAdmin()) route = state.user ? "home" : "auth";
  if (route === "confirm" && !state.lastOrder) route = "orders";

  $$(".view").forEach(v => v.hidden = v.id !== "view-" + route);
  $$("#main-nav a").forEach(a => a.classList.toggle("active", a.dataset.route === route));

  ({ home: renderHome, menu: renderMenu, cart: renderCart, confirm: renderConfirm,
     orders: renderOrders, auth: renderAuth, admin: renderAdmin })[route]();
  renderCartBadge();
}
window.addEventListener("hashchange", () => { render(); window.scrollTo(0, 0); });

/* =====================================================================
   RENDER — shared pieces
   ===================================================================== */
function renderCartBadge() {
  const n = cartCount();
  const b = $("#cart-badge");
  b.textContent = n; b.hidden = n === 0;
}

function foodCard(f) {
  const qty = state.cart[f.id] || 0;
  const action = !f.available
    ? `<span class="muted">Sold out</span>`
    : qty
      ? `<span class="stepper"><button data-dec="${f.id}" aria-label="Remove one ${esc(f.name)}">−</button><span>${qty}</span><button data-inc="${f.id}" aria-label="Add one ${esc(f.name)}">+</button></span>`
      : `<button class="btn btn-primary btn-sm" data-add="${f.id}">Add</button>`;
  return `
    <article class="food-card ${f.available ? "" : "unavailable"}">
      <div class="food-emoji" aria-hidden="true">${esc(f.emoji || "🍽️")}</div>
      <div class="food-name">${esc(f.name)}</div>
      <div class="food-meta"><span class="veg-dot ${f.veg ? "" : "nonveg"}" title="${f.veg ? "Veg" : "Non-veg"}"></span>${esc(f.category)}</div>
      <div class="food-bottom"><span class="price">${money(f.price)}</span>${action}</div>
    </article>`;
}

/* ---------- HOME ---------- */
function renderHome() {
  const available = state.foods.filter(f => f.available).length;
  const active = (isAdmin() ? state.allOrders : state.orders).filter(o => o.status !== "Completed").length;
  $("#home-stats").innerHTML = `
    <div class="stat"><b>${available}</b><span>Items available</span></div>
    <div class="stat"><b>${active}</b><span>${isAdmin() ? "Active orders" : "Your active orders"}</span></div>
    <div class="stat"><b>${cartCount()}</b><span>In your cart</span></div>`;
  const popular = state.foods.filter(f => f.available).slice(0, 6);
  $("#home-popular").innerHTML = popular.map(foodCard).join("") || `<p class="empty">Menu is loading…</p>`;
}

/* ---------- MENU ---------- */
function renderMenu() {
  const cats = ["All", ...Array.from(new Set(state.foods.map(f => f.category)))];
  $("#categories").innerHTML = cats.map(c =>
    `<button class="chip ${c === state.category ? "active" : ""}" data-cat="${esc(c)}" role="tab">${esc(c)}</button>`).join("");

  const q = state.search.trim().toLowerCase();
  const list = state.foods.filter(f =>
    (state.category === "All" || f.category === state.category) &&
    (!state.vegOnly || f.veg) &&
    (!q || f.name.toLowerCase().includes(q) || f.category.toLowerCase().includes(q)));

  $("#menu-grid").innerHTML = list.map(foodCard).join("");
  $("#menu-empty").hidden = list.length > 0;
}

/* ---------- CART ---------- */
function renderCart() {
  const items = cartItems();
  const box = $("#cart-content");
  if (!items.length) {
    box.innerHTML = `<div class="card empty">Your cart is empty.<br /><br /><a class="btn btn-primary" href="#/menu">Browse menu</a></div>`;
    return;
  }
  box.innerHTML = `
    <div class="card">
      ${items.map(({ food, qty }) => `
        <div class="cart-row">
          <div class="cart-emoji">${esc(food.emoji || "🍽️")}</div>
          <div class="cart-info"><b>${esc(food.name)}</b><small>${money(food.price)} each</small></div>
          <div class="cart-right">
            <span class="stepper"><button data-dec="${food.id}" aria-label="Decrease">−</button><span>${qty}</span><button data-inc="${food.id}" aria-label="Increase">+</button></span>
            <button class="btn btn-danger btn-sm" data-remove="${food.id}">Remove</button>
          </div>
        </div>`).join("")}
      <div class="totals"><span>Total</span><span>${money(cartTotal())}</span></div>
    </div>
    <div class="card form">
      <label>Note for the canteen (optional)
        <textarea class="input" id="order-note" maxlength="140" placeholder="e.g. less spicy, extra chutney"></textarea>
      </label>
      <button class="btn btn-primary btn-block" id="place-order">Place order · ${money(cartTotal())}</button>
      <button class="btn btn-outline btn-block" id="clear-cart">Clear cart</button>
    </div>`;
}

async function placeOrder() {
  if (!state.user) { toast("Please log in to place your order."); location.hash = "#/auth"; return; }
  if (!navigator.onLine && USE_FIREBASE) { toast("You are offline. Connect to the internet to place an order."); return; }
  const items = cartItems().filter(x => x.food.available);
  if (!items.length) { toast("No available items in your cart."); return; }

  const btn = $("#place-order"); btn.disabled = true; btn.textContent = "Placing order…";
  try {
    const order = await backend.placeOrder({
      userId: state.user.id,
      userName: state.user.name,
      token: makeToken(),
      note: ($("#order-note")?.value || "").trim(),
      items: items.map(x => ({ id: x.food.id, name: x.food.name, price: x.food.price, qty: x.qty })),
      total: items.reduce((n, x) => n + x.qty * x.food.price, 0)
    });
    state.lastOrder = order;
    state.cart = {}; saveCart();
    location.hash = "#/confirm";
  } catch (e) {
    console.error(e); toast("Could not place the order. Please try again.");
    btn.disabled = false; btn.textContent = "Place order";
  }
}

/* ---------- ORDER CONFIRMATION ---------- */
function renderConfirm() {
  const o = state.lastOrder;
  $("#confirm-content").innerHTML = `
    <div class="tick">✅</div>
    <h2>Order placed!</h2>
    <p class="muted">Show this token at the counter when your order is ready.</p>
    <div class="token">${esc(o.token)}</div>
    <p><span class="status Pending">Pending</span></p>
    <ul class="order-items" style="text-align:left;max-width:320px;margin:12px auto">
      ${o.items.map(i => `<li>${i.qty} × ${esc(i.name)} — ${money(i.qty * i.price)}</li>`).join("")}
    </ul>
    <p><b>Total: ${money(o.total)}</b></p>
    <a class="btn btn-primary" href="#/orders">Track my order</a>`;
  maybeAskNotifications();
}

/* ---------- ORDER TRACKING ---------- */
function progressBar(status) {
  const idx = STATUS_FLOW.indexOf(status);
  return `<div class="progress">${STATUS_FLOW.slice(0, 3).map((s, i) =>
    `<div class="step ${i <= idx ? "done" : ""}">${s}</div>`).join("")}</div>`;
}

function orderCard(o, admin = false) {
  return `
    <article class="card">
      <div class="order-head">
        <div>
          <div class="order-token">#${esc(o.token)}${admin ? ` · ${esc(o.userName)}` : ""}</div>
          <small class="muted">${timeAgo(o.createdAt)}</small>
        </div>
        <span class="status ${esc(o.status)}">${esc(o.status)}</span>
      </div>
      ${!admin && o.status !== "Cancelled" ? progressBar(o.status) : ""}
      <ul class="order-items">${o.items.map(i => `<li>${i.qty} × ${esc(i.name)}</li>`).join("")}</ul>
      ${o.note ? `<p class="muted"><i>Note: ${esc(o.note)}</i></p>` : ""}
      <div class="order-foot"><b>${money(o.total)}</b></div>
      ${admin ? adminOrderActions(o) : ""}
    </article>`;
}

function adminOrderActions(o) {
  if (o.status === "Completed" || o.status === "Cancelled") return "";
  const next = { Pending: "Preparing", Preparing: "Ready", Ready: "Completed" }[o.status];
  return `<div class="admin-actions">
    <button class="btn btn-primary btn-sm" data-status="${o.id}|${next}">Mark ${next}</button>
    ${o.status === "Pending" ? `<button class="btn btn-danger btn-sm" data-status="${o.id}|Cancelled">Cancel</button>` : ""}
  </div>`;
}

function renderOrders() {
  const box = $("#orders-list");
  const notifyBtn = $("#notify-btn");
  notifyBtn.hidden = !("Notification" in window) || Notification.permission !== "default" || !state.user;

  if (!state.user) {
    box.innerHTML = `<div class="card empty">Log in to see your orders.<br /><br /><a class="btn btn-primary" href="#/auth">Login / Register</a></div>`;
    return;
  }
  box.innerHTML = state.orders.length
    ? state.orders.map(o => orderCard(o)).join("")
    : `<div class="card empty">You have not placed any orders yet.<br /><br /><a class="btn btn-primary" href="#/menu">Order something</a></div>`;
}

/* ---------- AUTH ---------- */
function renderAuth() {
  const loggedIn = Boolean(state.user);
  $(".auth-card").hidden = loggedIn;
  $("#account-card").hidden = !loggedIn;
  if (loggedIn) {
    $("#account-name").textContent = state.user.name + (isAdmin() ? " (Admin)" : "");
    $("#account-email").textContent = state.user.email;
  }
  const hint = $("#demo-hint");
  hint.hidden = USE_FIREBASE;
  hint.innerHTML = `<b>Demo mode.</b> Admin login: <code>admin@canteen.com</code> / <code>admin123</code>. Students can register with any email.`;
}

/* ---------- ADMIN ---------- */
function renderAdmin() {
  $$("[data-admin]").forEach(t => t.classList.toggle("active", t.dataset.admin === state.adminTab));
  $("#admin-orders").hidden = state.adminTab !== "orders";
  $("#admin-menu").hidden = state.adminTab !== "menu";

  if (state.adminTab === "orders") {
    $("#admin-orders").innerHTML = state.allOrders.length
      ? state.allOrders.map(o => orderCard(o, true)).join("")
      : `<div class="card empty">No orders yet.</div>`;
  } else {
    const sel = $("#food-category");
    if (!sel.options.length) sel.innerHTML = CATEGORIES.map(c => `<option>${c}</option>`).join("");
    $("#admin-food-list").innerHTML = `<div class="card">${state.foods.map(f => `
      <div class="admin-food">
        <span style="font-size:1.6rem">${esc(f.emoji || "🍽️")}</span>
        <div class="grow"><b>${esc(f.name)}</b><br /><small class="muted">${esc(f.category)} · ${money(f.price)}</small></div>
        <button class="btn btn-outline btn-sm" data-toggle="${f.id}">${f.available ? "In stock" : "Sold out"}</button>
        <button class="btn btn-danger btn-sm" data-delete="${f.id}" aria-label="Delete ${esc(f.name)}">🗑</button>
      </div>`).join("") || `<p class="empty">No food items.</p>`}</div>`;
  }
}

/* =====================================================================
   EVENTS
   ===================================================================== */
document.addEventListener("click", async e => {
  const t = e.target.closest("button, a");
  if (!t) return;

  const d = t.dataset;
  if (d.add || d.inc) { state.cart[d.add || d.inc] = (state.cart[d.add || d.inc] || 0) + 1; saveCart(); render(); }
  else if (d.dec) {
    const n = (state.cart[d.dec] || 0) - 1;
    if (n <= 0) delete state.cart[d.dec]; else state.cart[d.dec] = n;
    saveCart(); render();
  }
  else if (d.remove) { delete state.cart[d.remove]; saveCart(); render(); }
  else if (d.cat) { state.category = d.cat; renderMenu(); }
  else if (t.id === "clear-cart") { state.cart = {}; saveCart(); render(); }
  else if (t.id === "place-order") placeOrder();
  else if (t.id === "logout-btn") { await backend.logout(); toast("Logged out."); location.hash = "#/home"; }
  else if (t.id === "notify-btn") { await requestNotifications(); renderOrders(); }
  else if (d.auth) {
    $$("[data-auth]").forEach(x => x.classList.toggle("active", x === t));
    $("#login-form").hidden = d.auth !== "login";
    $("#register-form").hidden = d.auth !== "register";
  }
  else if (d.admin) { state.adminTab = d.admin; renderAdmin(); }
  else if (d.status) {
    const [id, status] = d.status.split("|");
    try { await backend.updateStatus(id, status); toast("Order marked " + status); } catch (err) { toast("Update failed."); console.error(err); }
  }
  else if (d.toggle) {
    const f = foodById(d.toggle);
    if (f) await backend.setAvailable(f.id, !f.available);
  }
  else if (d.delete) {
    const f = foodById(d.delete);
    if (f && confirm(`Delete "${f.name}" from the menu?`)) await backend.deleteFood(f.id);
  }
});

$("#search").addEventListener("input", e => { state.search = e.target.value; renderMenu(); });
$("#veg-only").addEventListener("change", e => { state.vegOnly = e.target.checked; renderMenu(); });

async function submitAuth(form, errorEl, action) {
  const data = Object.fromEntries(new FormData(form));
  errorEl.textContent = "";
  if (!form.checkValidity()) { errorEl.textContent = "Please fill in all fields correctly."; return; }
  const btn = form.querySelector("button[type=submit]"); btn.disabled = true;
  try {
    await action(data);
    form.reset();
    toast("Welcome!");
    location.hash = "#/menu";
  } catch (err) {
    errorEl.textContent = friendlyAuthError(err);
  } finally { btn.disabled = false; }
}
function friendlyAuthError(err) {
  const code = err.code || "";
  if (code.includes("email-already-in-use")) return "An account with this email already exists.";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) return "Incorrect email or password.";
  if (code.includes("weak-password")) return "Password must be at least 6 characters.";
  if (code.includes("network")) return "Network problem. Check your connection.";
  return err.message || "Something went wrong.";
}
$("#login-form").addEventListener("submit", e => { e.preventDefault(); submitAuth(e.target, $("#login-error"), d => backend.login(d.email, d.password)); });
$("#register-form").addEventListener("submit", e => { e.preventDefault(); submitAuth(e.target, $("#register-error"), d => backend.register(d.name, d.email, d.password)); });

$("#food-form").addEventListener("submit", async e => {
  e.preventDefault();
  const f = e.target, err = $("#food-error"); err.textContent = "";
  const d = Object.fromEntries(new FormData(f));
  const price = Number(d.price);
  if (!d.name.trim() || !(price > 0)) { err.textContent = "Enter a name and a valid price."; return; }
  try {
    await backend.addFood({ name: d.name.trim(), price, category: d.category, emoji: (d.emoji || "").trim() || "🍽️", veg: f.veg.checked });
    f.reset(); f.veg.checked = true; toast("Food item added.");
  } catch (ex) { err.textContent = "Could not add item: " + ex.message; }
});

/* =====================================================================
   DATA SUBSCRIPTIONS
   ===================================================================== */
function subscribeUserData() {
  if (state.unsubOrders) { state.unsubOrders(); state.unsubOrders = null; }
  if (state.unsubAll) { state.unsubAll(); state.unsubAll = null; }
  state.orders = []; state.allOrders = []; state.knownStatus = {};
  if (!state.user) return;

  let first = true;
  state.unsubOrders = backend.subscribeOrders({ userId: state.user.id }, list => {
    if (!first) list.forEach(o => {
      const before = state.knownStatus[o.id];
      if (before && before !== o.status) notifyStatus(o);
    });
    first = false;
    list.forEach(o => state.knownStatus[o.id] = o.status);
    state.orders = list; render();
  });
  if (isAdmin()) {
    state.unsubAll = backend.subscribeOrders({ all: true }, list => { state.allOrders = list; render(); });
  }
}

function onUserChange(user) {
  const changed = (state.user && state.user.id) !== (user && user.id);
  state.user = user;
  $("#nav-admin").hidden = !isAdmin();
  $("#nav-auth-label").textContent = user ? "Account" : "Login";
  if (changed || user) subscribeUserData();
  render();
}

/* =====================================================================
   NOTIFICATIONS
   ===================================================================== */
async function requestNotifications() {
  if (!("Notification" in window)) return toast("Notifications are not supported on this device.");
  const p = await Notification.requestPermission();
  toast(p === "granted" ? "Notifications enabled." : "Notifications blocked.");
}
function maybeAskNotifications() {
  if ("Notification" in window && Notification.permission === "default") {
    setTimeout(() => toast("Tip: enable notifications from the Orders page to get updates."), 800);
  }
}
async function notifyStatus(order) {
  const msgs = {
    Preparing: "Your order is being prepared 👨‍🍳",
    Ready: "Your order is READY for pickup! 🎉",
    Completed: "Order completed. Enjoy your meal!",
    Cancelled: "Your order was cancelled by the canteen."
  };
  const body = msgs[order.status] || "Status: " + order.status;
  toast(`#${order.token}: ${body}`);
  if ("Notification" in window && Notification.permission === "granted") {
    const opts = { body, icon: "images/icon-192.png", badge: "images/icon-192.png", tag: order.id, vibrate: [120, 60, 120] };
    try {
      const reg = await navigator.serviceWorker.ready;
      reg.showNotification(`Order #${order.token}`, opts);
    } catch { new Notification(`Order #${order.token}`, opts); }
  }
}

/* =====================================================================
   PWA: offline indicator, install prompt, service worker (Step 5)
   ===================================================================== */
function updateOnline() { $("#offline-banner").hidden = navigator.onLine; }
window.addEventListener("online", () => { updateOnline(); toast("Back online."); });
window.addEventListener("offline", updateOnline);

let deferredInstall = null;
window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault(); deferredInstall = e; $("#install-btn").hidden = false;
});
$("#install-btn").addEventListener("click", async () => {
  if (!deferredInstall) return;
  deferredInstall.prompt();
  await deferredInstall.userChoice;
  deferredInstall = null; $("#install-btn").hidden = true;
});
window.addEventListener("appinstalled", () => { $("#install-btn").hidden = true; toast("App installed!"); });

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("service-worker.js")
      .then(reg => console.log("Service worker registered:", reg.scope))
      .catch(err => console.warn("Service worker failed:", err));
  });
}

/* =====================================================================
   START
   ===================================================================== */
(async function start() {
  updateOnline();
  renderCartBadge();
  try {
    await backend.init();
  } catch (e) {
    console.error("Backend failed to start, falling back to demo mode.", e);
    toast("Cloud unavailable — using offline demo data.");
    Object.assign(backend, DemoBackend);
    await DemoBackend.init();
  }
  backend.subscribeFoods(list => { state.foods = list; render(); });
  backend.onAuth(onUserChange);
  render();
})();
