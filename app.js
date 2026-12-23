"use strict";
/* ==========================================================================
   UCABOOK Mobile — Social & Messenger App
   ========================================================================== */

const DEFAULT_FIREBASE_CONFIG = {
  apiKey: "AIzaSyC1kOrTSnHz9m1YzmfE4Zu1KFwGCyQ5kRg",
  authDomain: "rikuu-9fc12.firebaseapp.com",
  databaseURL: "https://rikuu-9fc12-default-rtdb.firebaseio.com",
  projectId: "rikuu-9fc12",
  storageBucket: "rikuu-9fc12.firebasestorage.app",
  messagingSenderId: "501319584733",
  appId: "1:501319584733:web:a15d1dcb53f19a66e50434"
};

const envFb = window.__FIREBASE_CONFIG__ || {};
const firebaseConfig = { ...DEFAULT_FIREBASE_CONFIG };
for (const [k, v] of Object.entries(envFb)) {
  if (typeof v === "string" && v.trim()) firebaseConfig[k] = v.trim();
}
const hasFirebaseConfig = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.databaseURL &&
  typeof firebase !== "undefined"
);

function createMockDb() {
  const STORE_KEY = "rikuu_mock_rtdb_v2";
  const SV_TOKEN = "__SV_TIMESTAMP__";
  const readStore = () => {
    try {
      return JSON.parse(localStorage.getItem(STORE_KEY) || "{}") || {};
    } catch (_) {
      return {};
    }
  };
  let root = readStore();
  const listeners = new Set();

  const save = () => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(root));
    } catch (err) {
      if (err && err.name === "QuotaExceededError") {
        toast("ফোন স্টোরেজ পূর্ণ! কিছু পুরনো ছবি বা পোস্ট মুছে ফেলুন।");
      }
    }
  };
  const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const partsOf = p => String(p || "").split("/").filter(Boolean);
  const resolveTimestamps = v => {
    if (v === SV_TOKEN) return Date.now();
    if (Array.isArray(v)) return v.map(resolveTimestamps);
    if (v && typeof v === "object") {
      const out = {};
      for (const [k, val] of Object.entries(v)) {
        if (val !== undefined) out[k] = resolveTimestamps(val);
      }
      return out;
    }
    return v;
  };

  const getAt = path => {
    let cur = root;
    for (const seg of partsOf(path)) {
      if (cur == null || typeof cur !== "object") return null;
      cur = cur[seg];
    }
    return cur === undefined ? null : clone(cur);
  };

  const setAt = (path, val) => {
    const segs = partsOf(path);
    const resolved = resolveTimestamps(val);
    if (!segs.length) {
      root = resolved && typeof resolved === "object" ? resolved : {};
      save();
      notify();
      return;
    }
    let cur = root;
    for (let i = 0; i < segs.length - 1; i++) {
      if (!cur[segs[i]] || typeof cur[segs[i]] !== "object") cur[segs[i]] = {};
      cur = cur[segs[i]];
    }
    const last = segs[segs.length - 1];
    if (resolved === null || resolved === undefined) delete cur[last];
    else cur[last] = resolved;
    save();
    notify();
  };

  const updateAt = (path, obj) => {
    if (!obj || typeof obj !== "object") return;
    for (const [k, v] of Object.entries(obj)) {
      const subPath = path ? `${path}/${k}` : k;
      const segs = partsOf(subPath);
      const resolved = resolveTimestamps(v);
      let cur = root;
      for (let i = 0; i < segs.length - 1; i++) {
        if (!cur[segs[i]] || typeof cur[segs[i]] !== "object") cur[segs[i]] = {};
        cur = cur[segs[i]];
      }
      const last = segs[segs.length - 1];
      if (resolved === null || resolved === undefined) delete cur[last];
      else cur[last] = resolved;
    }
    save();
    notify();
  };

  const makeSnap = (key, val) => ({
    key,
    val: () => clone(val),
    forEach(cb) {
      if (val && typeof val === "object" && !Array.isArray(val)) {
        for (const [k, v] of Object.entries(val)) {
          if (cb(makeSnap(k, v)) === true) break;
        }
      }
    }
  });

  const filterVal = (val, opts) => {
    if (!val || typeof val !== "object" || Array.isArray(val)) return val;
    let entries = Object.entries(val);
    if (opts.orderByChild && opts.equalTo !== undefined) {
      entries = entries.filter(([, v]) => v && typeof v === "object" && v[opts.orderByChild] === opts.equalTo);
    }
    if (opts.limitToLast && entries.length > opts.limitToLast) {
      entries = entries.slice(-opts.limitToLast);
    }
    return Object.fromEntries(entries);
  };

  const notify = () => {
    for (const l of [...listeners]) l.sync();
  };

  window.addEventListener("storage", e => {
    if (e.key === STORE_KEY) {
      root = readStore();
      notify();
    }
  });

  const makeQuery = (path, opts = {}) => {
    const segs = partsOf(path);
    const key = segs.length ? segs[segs.length - 1] : null;
    const readFiltered = () => filterVal(getAt(path), opts);

    return {
      key,
      child: sub => makeQuery(path ? `${path}/${sub}` : sub, {}),
      orderByChild: field => makeQuery(path, { ...opts, orderByChild: field }),
      equalTo: val => makeQuery(path, { ...opts, equalTo: val }),
      limitToLast: n => makeQuery(path, { ...opts, limitToLast: n }),
      once: async () => makeSnap(key, readFiltered()),
      on(ev, cb) {
        let prevChildren = null;
        const entry = {
          path,
          ev,
          cb,
          sync() {
            const cur = readFiltered();
            if (ev === "value") {
              cb(makeSnap(key, cur));
              return;
            }
            const curObj = (cur && typeof cur === "object" && !Array.isArray(cur)) ? cur : {};
            if (prevChildren === null) {
              prevChildren = {};
              for (const [k, v] of Object.entries(curObj)) {
                prevChildren[k] = JSON.stringify(v);
                if (ev === "child_added") cb(makeSnap(k, v));
              }
              return;
            }
            if (ev === "child_added") {
              for (const [k, v] of Object.entries(curObj)) {
                if (!(k in prevChildren)) {
                  prevChildren[k] = JSON.stringify(v);
                  cb(makeSnap(k, v));
                }
              }
            } else if (ev === "child_changed") {
              for (const [k, v] of Object.entries(curObj)) {
                const s = JSON.stringify(v);
                if (k in prevChildren && prevChildren[k] !== s) {
                  prevChildren[k] = s;
                  cb(makeSnap(k, v));
                }
              }
            } else if (ev === "child_removed") {
              for (const k of Object.keys(prevChildren)) {
                if (!(k in curObj)) {
                  const oldVal = JSON.parse(prevChildren[k]);
                  delete prevChildren[k];
                  cb(makeSnap(k, oldVal));
                }
              }
            }
            for (const [k, v] of Object.entries(curObj)) prevChildren[k] = JSON.stringify(v);
            for (const k of Object.keys(prevChildren)) {
              if (!(k in curObj)) delete prevChildren[k];
            }
          }
        };
        listeners.add(entry);
        queueMicrotask(() => { if (listeners.has(entry)) entry.sync(); });
        return cb;
      },
      off(ev, cb) {
        for (const l of [...listeners]) {
          if (l.path === path && (!ev || l.ev === ev) && (!cb || l.cb === cb)) listeners.delete(l);
        }
      },
      set: async val => { setAt(path, val); },
      update: async obj => { updateAt(path, obj); },
      remove: async () => { setAt(path, null); },
      push(val) {
        const pushKey = "k_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
        const childRef = makeQuery(path ? `${path}/${pushKey}` : pushKey, {});
        if (val !== undefined) setAt(path ? `${path}/${pushKey}` : pushKey, val);
        return childRef;
      },
      transaction: async updater => {
        const cur = getAt(path);
        const next = updater(cur);
        if (next === undefined) return { committed: false, snapshot: makeSnap(key, cur) };
        setAt(path, next);
        return { committed: true, snapshot: makeSnap(key, getAt(path)) };
      },
      onDisconnect: () => ({ set: async () => {}, remove: async () => {} })
    };
  };

  return { ref: (path = "") => makeQuery(path, {}), _SV: SV_TOKEN };
}

let db, SV, auth = null;
if (hasFirebaseConfig) {
  if (!firebase.apps || !firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }
  db = firebase.database();
  SV = firebase.database.ServerValue.TIMESTAMP;
  if (typeof firebase.auth === "function") {
    auth = firebase.auth();
  }
} else {
  const mockDb = createMockDb();
  db = mockDb;
  SV = mockDb._SV;
}

function dbErrorMsg(err, fallbackBn, fallbackEn) {
  const msg = String(err?.message || err || "");
  if (/permission_denied|permission denied/i.test(msg)) {
    return t("ফায়ারবেস পারমিশন ব্লক করেছে — রুলস চেক করুন", "Firebase permission denied — check database rules");
  }
  if (/network|offline|disconnected|timeout/i.test(msg)) {
    return t("ইন্টারনেট সংযোগ সমস্যা, আবার চেষ্টা করুন", "Network error, please try again");
  }
  return t(fallbackBn || "কাজটি সম্পন্ন হয়নি", fallbackEn || msg || "Action failed");
}

const SESSION = "rikuu_session_v3";
const THEME_KEY = "rikuu_theme_v3";
const DEF_PRIVACY_KEY = "rikuu_def_privacy_v1";
const LANG_KEY = "rikuu_lang_v1";
const ADMIN_PHONE = "01771306867";
const NOTE_TTL_MS = 86400000;

/* ---------- Constants ---------- */
const THEMES = [
  { id: "classic", name: "ফেসবুক ক্লাসিক" },
  { id: "dark", name: "মিডনাইট ডার্ক" },
  { id: "amoled", name: "পিওর অ্যামোলেড" },
  { id: "ocean", name: "ওশান স্কাই" },
  { id: "royal", name: "রয়্যাল ভায়োলেট" },
  { id: "rose", name: "রোজ গোল্ড" }
];

const CHAT_THEMES = [
  { id: "default", name: "ডিফল্ট", color: "#1877f2" },
  { id: "ocean", name: "ওশান", color: "#0284c7" },
  { id: "berry", name: "বেরি", color: "#c026d3" },
  { id: "sunset", name: "সানসেট", color: "#ea580c" },
  { id: "emerald", name: "এমেরাল্ড", color: "#059669" },
  { id: "mono", name: "স্ল্যাট", color: "#334155" }
];

const POST_REACTIONS = [
  { id: "like", emoji: "👍", label: "লাইক" },
  { id: "love", emoji: "❤️", label: "লাভ" },
  { id: "care", emoji: "🥰", label: "কেয়ার" },
  { id: "haha", emoji: "😆", label: "হাহা" },
  { id: "wow", emoji: "😮", label: "ওয়াও" },
  { id: "sad", emoji: "😢", label: "স্যাড" }
];

const FEELINGS = [
  "😊 খুশি", "🥳 উদযাপন করছি", "☕ কফি টাইম", "✈️ ভ্রমণ করছি", "💡 অনুপ্রাণিত", "🎧 গান শুনছি", "🙏 কৃতজ্ঞ"
];

const POST_BGS = [
  "",
  "linear-gradient(135deg, #1877f2, #7c3aed)",
  "linear-gradient(135deg, #e11d48, #f97316)",
  "linear-gradient(135deg, #059669, #0d9488)",
  "linear-gradient(135deg, #4f46e5, #06b6d4)",
  "linear-gradient(135deg, #be185d, #7e22ce)",
  "linear-gradient(135deg, #111827, #334155)"
];

const NOTE_PRESETS = [
  "☕ কফি টাইম", "🎧 গান শুনছি", "🌧️ বৃষ্টি দেখছি", "💻 কাজ করছি", "😴 ঘুম পাচ্ছে", "🍔 ক্ষুধা লেগেছে", "✨ দারুণ মুড"
];

const STORY_BGS = [
  "linear-gradient(135deg, #1877f2, #7c3aed)",
  "linear-gradient(135deg, #059669, #0284c7)",
  "linear-gradient(135deg, #e11d48, #f97316)",
  "linear-gradient(135deg, #0f172a, #4338ca)",
  "linear-gradient(135deg, #be185d, #6d28d9)"
];

const EMOJIS = "😀 😂 🥹 😍 😎 🤔 😢 😡 👍 👏 🙏 🔥 ❤️ 🎉 ✨ 😊 🙌 💯 👀 😅 🥳 🤝 🌙 ☕ 😴 🤩 💪 🫶".split(" ");
const COLORS = ["#1877f2", "#e11d48", "#059669", "#d97706", "#0284c7", "#7c3aed", "#0d9488", "#db2777"];

/* ---------- Helpers ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[m]));
const cid = (a, b) => [a, b].sort().join("_");
const colorOf = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
const isAdmin = (u = me) => normalizePhone(u?.phone) === ADMIN_PHONE;
const isVerified = u => Boolean(u?.verified) || normalizePhone(u?.phone) === ADMIN_PHONE;
const t = (bn, en) => (appLang === "en" ? en : bn);

function userBadgesHtml(u) {
  if (!u) return "";
  return `${isVerified(u) ? `<span class="verified-mark" title="${t("ভেরিফায়েড", "Verified")}">✓</span>` : ""}${isAdmin(u) ? `<span class="role-badge" title="${t("অ্যাডমিন", "Admin")}">👑</span>` : ""}`;
}

function avatar(name, seed, sizeClass = "", photo = "", online = false) {
  const cls = sizeClass ? `avatar ${sizeClass}` : "avatar";
  const ch = ((name || "").trim()[0]) || "R";
  const inner = photo
    ? `<img class="${cls}" src="${esc(photo)}" alt="${esc(name || "")}" referrerpolicy="no-referrer" decoding="async">`
    : `<div class="${cls}" style="background:${colorOf(seed || name)}">${esc(ch.toUpperCase())}</div>`;
  return `<span class="avatar-wrap">${inner}${online ? '<span class="online-dot"></span>' : ""}</span>`;
}

const timeOf = t => new Date(Number(t) || Date.now()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const fmtDur = s => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

function timeAgo(t) {
  const diff = Math.max(0, Math.floor((Date.now() - (Number(t) || Date.now())) / 1000));
  if (diff < 60) return "এইমাত্র";
  if (diff < 3600) return `${Math.floor(diff / 60)} মি.`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ঘ.`;
  return new Date(Number(t)).toLocaleDateString([], { day: "numeric", month: "short" });
}

function dayLabel(t) {
  const d = new Date(Number(t) || Date.now()), now = new Date(), y = new Date();
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return "আজ";
  if (d.toDateString() === y.toDateString()) return "গতকাল";
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}

function toast(t, ms = 2600) {
  const el = $("toast");
  el.textContent = t;
  el.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove("show"), ms);
}

function setErr(id, msg) {
  const el = $(id);
  el.textContent = msg || "";
  el.hidden = !msg;
}

function askConfirm(opts = {}) {
  const modal = $("confirmModal");
  if (!modal) return Promise.resolve(true);
  $("confirmIcon").textContent = opts.icon || "⚠️";
  $("confirmTitle").textContent = opts.title || t("আপনি কি নিশ্চিত?", "Are you sure?");
  $("confirmMessage").textContent = opts.message || "";
  const yesBtn = $("confirmYesBtn");
  const noBtn = $("confirmNoBtn");
  yesBtn.textContent = opts.yesText || t("হ্যাঁ, নিশ্চিত", "Yes, Confirm");
  noBtn.textContent = opts.noText || t("না, বাতিল", "No, Cancel");
  yesBtn.className = opts.danger === false ? "primary" : "danger-btn";
  modal.hidden = false;

  return new Promise(resolve => {
    const cleanup = ans => {
      modal.hidden = true;
      yesBtn.onclick = null;
      noBtn.onclick = null;
      modal.onclick = null;
      document.removeEventListener("keydown", onKey);
      resolve(ans);
    };
    const onKey = e => {
      if (e.key === "Escape") cleanup(false);
    };
    yesBtn.onclick = () => cleanup(true);
    noBtn.onclick = () => cleanup(false);
    modal.onclick = e => { if (e.target === modal) cleanup(false); };
    document.addEventListener("keydown", onKey);
  });
}

async function pinHash(p) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(p)));
  return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, "0")).join("");
}

const makeUid = () => (crypto.randomUUID ? crypto.randomUUID() : "u_" + Date.now().toString(36) + Math.random().toString(36).slice(2));
const randomId = () => String(Math.floor(100000 + Math.random() * 900000));

function normalizePhone(raw) {
  let d = String(raw || "").replace(/[^\d+]/g, "");
  if (d.startsWith("+8801")) d = "0" + d.slice(4);
  else if (d.startsWith("8801")) d = "0" + d.slice(3);
  return d;
}

function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

function maskPhone(raw) {
  const p = normalizePhone(raw);
  if (!p) return "";
  return p.slice(0, 2) + "******";
}

function maskEmail(raw) {
  const e = normalizeEmail(raw);
  if (!e || !e.includes("@")) return "";
  const [user, domain] = e.split("@");
  return `${user.slice(0, 2)}****@${domain}`;
}

function maskContact(u) {
  if (u?.phone) return maskPhone(u.phone);
  if (u?.email) return maskEmail(u.email);
  return "#" + (u?.chatId || "");
}

function contactToKey(type, normalized) {
  const safe = String(normalized).replace(/[^a-zA-Z0-9_-]/g, ch => "_" + ch.charCodeAt(0).toString(16) + "_");
  return `${type}_${safe}`;
}

function phoneAuthEmail(phone) {
  const digits = String(normalizePhone(phone) || "").replace(/[^\d]/g, "");
  return digits ? `${digits}@phone.rikuu.app` : "";
}

function resolveAuthEmail(u) {
  if (u?.authEmail) return normalizeEmail(u.authEmail);
  if (u?.email) return normalizeEmail(u.email);
  if (u?.phone) return phoneAuthEmail(u.phone);
  return "";
}

async function syncFirebaseAuthOnSignup(authEmail, pin, displayName) {
  if (!auth || !authEmail || !pin) return { ok: false, uid: null };
  try {
    let cred;
    try {
      cred = await auth.createUserWithEmailAndPassword(authEmail, pin);
      if (displayName && cred.user) await cred.user.updateProfile({ displayName }).catch(() => {});
    } catch (err) {
      if (err?.code === "auth/email-already-in-use") {
        cred = await auth.signInWithEmailAndPassword(authEmail, pin);
        if (displayName && cred.user && !cred.user.displayName) {
          await cred.user.updateProfile({ displayName }).catch(() => {});
        }
      } else {
        throw err;
      }
    }
    return { ok: true, uid: cred?.user?.uid || null, authEmail };
  } catch (err) {
    return { ok: false, uid: null, code: err?.code || "", error: err };
  }
}

async function syncFirebaseAuthOnLogin(u, pin) {
  const authEmail = resolveAuthEmail(u);
  if (!auth || !authEmail || !pin) return { ok: false, uid: null };
  try {
    let cred;
    try {
      cred = await auth.signInWithEmailAndPassword(authEmail, pin);
    } catch (err) {
      const code = err?.code || "";
      if (code === "auth/user-not-found" || code === "auth/invalid-credential" || code === "auth/invalid-login-credentials") {
        try {
          cred = await auth.createUserWithEmailAndPassword(authEmail, pin);
          if (u?.name && cred.user) await cred.user.updateProfile({ displayName: u.name }).catch(() => {});
        } catch (createErr) {
          if (createErr?.code === "auth/email-already-in-use") {
            return { ok: false, uid: null, code: "auth/wrong-password" };
          }
          throw createErr;
        }
      } else {
        throw err;
      }
    }
    if (cred?.user?.uid && u?.uid && (u.authUid !== cred.user.uid || u.authEmail !== authEmail)) {
      await db.ref("users/" + u.uid).update({ authUid: cred.user.uid, authEmail }).catch(() => {});
    }
    return { ok: true, uid: cred?.user?.uid || null, authEmail };
  } catch (err) {
    return { ok: false, uid: null, code: err?.code || "", error: err };
  }
}

async function updateFirebaseAuthPassword(oldPin, newPin) {
  if (!auth?.currentUser || !newPin) return;
  try {
    await auth.currentUser.updatePassword(newPin);
  } catch (err) {
    if (err?.code === "auth/requires-recent-login" && auth.currentUser.email && oldPin && typeof firebase.auth.EmailAuthProvider !== "undefined") {
      const cred = firebase.auth.EmailAuthProvider.credential(auth.currentUser.email, oldPin);
      await auth.currentUser.reauthenticateWithCredential(cred);
      await auth.currentUser.updatePassword(newPin);
    }
  }
}

function blobToDataURL(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
}

function compressImage(file, max = 760, q = 0.74) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL("image/jpeg", q));
    };
    img.onerror = err => {
      URL.revokeObjectURL(url);
      rej(err);
    };
    img.src = url;
  });
}

/* ---------- App State ---------- */
let me = null;
let appLang = localStorage.getItem(LANG_KEY) || "bn";
let currentView = "feed";
let contactMode = "phone";
let feedFilter = "all";
let active = null;
let presRef = null, recentRef = null, callWatchRef = null;
let allUsersMap = {}, presenceMap = {}, friendsMap = {}, reqInMap = {}, reqOutMap = {}, blockedMap = {};
let postsMap = {}, storiesMap = {}, notesMap = {}, notificationsMap = {}, savedPostsMap = {}, reportsMap = {};
let adminFilter = "all";
let deferredInstallPrompt = null;
let recentList = [], cache = {}, chatSubs = [], appSubs = [];
let replyTo = null, forceScroll = false, currentPinnedMsg = null;
let typingOn = false, lastTypingSet = 0, typingTimer = null;
let pc = null, localStream = null, currentCall = null, incomingCall = null;
let incomingSeen = new Set(), callTimerId = null, callStart = 0, facing = "user", micMuted = false, camMuted = false;
let searchTimer = null, pmPhoto = null;
let postImageData = null, postFeeling = "", postBg = "";
let activeCommentPostId = null, editingPostId = null, commentDrafts = {};
let viewedProfileUid = null, viewedProfileFriends = {};
let storyImageData = null, storyBg = STORY_BGS[0], storyViewerTimer = null, activeStoryIndex = 0, orderedStories = [];
let shareTargetPostId = null;
let recorder = null, recChunks = [], recStart = 0, recTimer = null;
let longPressTimer = null, longPressFired = false;
let lastTapMsgKey = "", lastTapTime = 0;

function listenChat(ref, ev, fn) { ref.on(ev, fn); chatSubs.push(() => ref.off(ev, fn)); }
function clearChatSubs() { chatSubs.forEach(f => f()); chatSubs = []; }
function listenApp(ref, ev, fn) { ref.on(ev, fn); appSubs.push(() => ref.off(ev, fn)); }
function clearAppSubs() { appSubs.forEach(f => f()); appSubs = []; }

/* ---------- Theme Engine ---------- */
function applyTheme(themeId) {
  const valid = THEMES.some(t => t.id === themeId) ? themeId : "classic";
  document.body.setAttribute("data-theme", valid);
  try { localStorage.setItem(THEME_KEY, valid); } catch (_) {}
}

function cycleTheme() {
  const cur = localStorage.getItem(THEME_KEY) || "classic";
  const idx = THEMES.findIndex(t => t.id === cur);
  const next = THEMES[(idx + 1) % THEMES.length];
  applyTheme(next.id);
  toast(`থিম: ${next.name}`);
}

/* ---------- Community Seed & Demo Login Cleanup ---------- */
async function seedCommunityIfNeeded() {
  const now = Date.now();
  const seeded = (await db.ref("meta/seeded_community_v4").once("value")).val();

  if (!seeded) {
    const botPinHash = await pinHash("bot_internal_pass_99");
    const communityUsers = [
      {
        uid: "demo_sadia", chatId: "419283", name: "সাদিয়া ইসলাম",
        phone: "01811223344", email: "sadia@gmail.com",
        bio: "ভ্রমণ, কফি ও সানসেট ফটোগ্রাফি",
        city: "চট্টগ্রাম", work: "কন্টেন্ট ক্রিয়েটর",
        cover: "/src/assets/images/sunset_river_boat_1795959142073.jpg",
        pinHash: botPinHash, isBot: true, verified: true, createdAt: now - 86400000 * 10
      },
      {
        uid: "demo_tanvir", chatId: "739104", name: "তানভীর আহমেদ",
        phone: "01911223344", email: "tanvir@gmail.com",
        bio: "কোডিং + মর্নিং কফি",
        city: "সিলেট", work: "সফটওয়্যার ইঞ্জিনিয়ার",
        cover: "/src/assets/images/coffee_workspace_desk_1795959141713.jpg",
        pinHash: botPinHash, isBot: true, createdAt: now - 86400000 * 8
      },
      {
        uid: "demo_nusrat", chatId: "662019", name: "নুসরাত জাহান",
        phone: "01611223344", email: "nusrat@gmail.com",
        bio: "বই পড়া ও বৃষ্টির সন্ধ্যা",
        city: "রাজশাহী", work: "আর্কিটেক্ট",
        cover: "/src/assets/images/street_rain_evening_1795959142033.jpg",
        pinHash: botPinHash, isBot: true, createdAt: now - 86400000 * 6
      },
      {
        uid: "demo_farhan", chatId: "845320", name: "ফারহান সাদিক",
        phone: "01511223344", email: "farhan@gmail.com",
        bio: "মিউজিক ও টেকনোলজি",
        city: "খুলনা", work: "অডিও প্রডিউসার",
        cover: "/src/assets/images/dhaka_skyline_cover_1795959141027.jpg",
        pinHash: botPinHash, isBot: true, createdAt: now - 86400000 * 4
      }
    ];

    for (const u of communityUsers) {
      const ex = (await db.ref("users/" + u.uid).once("value")).val();
      if (!ex) {
        await db.ref("users/" + u.uid).set(u);
        await db.ref("chatIds/" + u.chatId).set(u.uid);
        if (u.phone) await db.ref("contactKeys/" + contactToKey("phone", u.phone)).set(u.uid);
        if (u.email) await db.ref("contactKeys/" + contactToKey("email", u.email)).set(u.uid);
        await db.ref("presence/" + u.uid).set({ online: u.uid !== "demo_farhan", lastSeen: now - 1800000 });
      }
    }

    await db.ref("friends/demo_sadia/demo_tanvir").set(true);
    await db.ref("friends/demo_tanvir/demo_sadia").set(true);
    await db.ref("friends/demo_sadia/demo_nusrat").set(true);
    await db.ref("friends/demo_nusrat/demo_sadia").set(true);

    if (!(await db.ref("stories/story_1").once("value")).val()) {
      await db.ref("stories/story_1").set({
        id: "story_1", uid: "demo_sadia",
        image: "/src/assets/images/street_rain_evening_1795959142033.jpg",
        text: "বৃষ্টির পর সন্ধ্যার শহর ✨",
        bg: STORY_BGS[0], createdAt: now - 5400000
      });
    }
    if (!(await db.ref("stories/story_2").once("value")).val()) {
      await db.ref("stories/story_2").set({
        id: "story_2", uid: "demo_tanvir",
        image: "/src/assets/images/coffee_workspace_desk_1795959141713.jpg",
        text: "সকালের কফি আর নতুন প্রজেক্ট ☕",
        bg: STORY_BGS[1], createdAt: now - 3200000
      });
    }

    if (!(await db.ref("posts/post_1").once("value")).val()) {
      await db.ref("posts/post_1").set({
        id: "post_1", uid: "demo_sadia",
        text: "নদীর পাড়ে সূর্যাস্তের এই শান্ত মুহূর্তটা সবার সাথে শেয়ার করলাম।",
        image: "/src/assets/images/sunset_river_boat_1795959142073.jpg",
        feeling: "🙏 কৃতজ্ঞ", privacy: "public", createdAt: now - 7200000,
        reactions: { demo_tanvir: "love", demo_nusrat: "like" },
        comments: {
          c_1: { id: "c_1", uid: "demo_tanvir", text: "অসাধারণ ছবি তুলেছেন!", createdAt: now - 6100000 }
        }
      });
    }
    if (!(await db.ref("posts/post_2").once("value")).val()) {
      await db.ref("posts/post_2").set({
        id: "post_2", uid: "demo_tanvir",
        text: "সকালের রোদ আর গরম কফি নিয়ে দিনের শুরু ✨ সবার দিনটা ভালো কাটুক!",
        bg: POST_BGS[1],
        feeling: "☕ কফি টাইম", privacy: "public", createdAt: now - 14400000,
        reactions: { demo_sadia: "like", demo_nusrat: "care" },
        comments: {}
      });
    }
    if (!(await db.ref("posts/post_poll_1").once("value")).val()) {
      await db.ref("posts/post_poll_1").set({
        id: "post_poll_1", uid: "demo_nusrat",
        text: "আজ বিকেলে কোন জায়গাটা ঘুরে দেখতে সবচেয়ে ভালো লাগে?",
        privacy: "public", createdAt: now - 19000000,
        poll: {
          options: [
            { text: "নদীর পাড় ও নৌকা ভ্রমণ", votes: { demo_sadia: true } },
            { text: "কফিশপে আড্ডা ও বই পড়া", votes: { demo_tanvir: true } },
            { text: "বৃষ্টির সন্ধ্যায় রাস্তায় হাঁটা", votes: {} }
          ]
        },
        reactions: { demo_sadia: "like" },
        comments: {}
      });
    }

    await db.ref("notes/demo_sadia").set({ uid: "demo_sadia", text: "☕ বিকেলের কফি", createdAt: now - 1800000 });
    await db.ref("notes/demo_tanvir").set({ uid: "demo_tanvir", text: "🎧 কোডিং + গান", createdAt: now - 1200000 });
    await db.ref("meta/seeded_community_v4").set(true);
  }

  // Remove legacy hardcoded demo_rakib account completely
  const cleanedDemo = (await db.ref("meta/cleaned_demo_rakib_v1").once("value")).val();
  if (!cleanedDemo) {
    await db.ref("users/demo_rakib").remove();
    await db.ref("chatIds/582914").remove();
    await db.ref("contactKeys/" + contactToKey("phone", "01711223344")).remove();
    await db.ref("contactKeys/" + contactToKey("email", "rakib@gmail.com")).remove();
    await db.ref("presence/demo_rakib").remove();
    await db.ref("friends/demo_rakib").remove();
    await db.ref("friends/demo_sadia/demo_rakib").remove();
    await db.ref("friends/demo_tanvir/demo_rakib").remove();
    await db.ref("friendRequests/demo_rakib").remove();
    await db.ref("userChats/demo_rakib").remove();
    await db.ref("userChats/demo_sadia/demo_rakib").remove();
    await db.ref("notifications/demo_rakib").remove();
    await db.ref("posts/post_3").remove();
    try {
      localStorage.removeItem("rikuu_saved_accounts_v3");
      if (localStorage.getItem(SESSION) === "demo_rakib") localStorage.removeItem(SESSION);
    } catch (_) {}
    await db.ref("meta/cleaned_demo_rakib_v1").set(true);
  }
}

async function setupNewUserStarterConnections(uid, name, chatId) {
  try {
    const now = Date.now();
    const [sadiaSnap, tanvirSnap, nusratSnap] = await Promise.all([
      db.ref("users/demo_sadia").once("value"),
      db.ref("users/demo_tanvir").once("value"),
      db.ref("users/demo_nusrat").once("value")
    ]);
    const sadia = sadiaSnap.val();
    const tanvir = tanvirSnap.val();
    const nusrat = nusratSnap.val();

    if (sadia && !sadia.banned) {
      await db.ref(`friends/${uid}/demo_sadia`).set(true);
      await db.ref(`friends/demo_sadia/${uid}`).set(true);
      const key = cid(uid, "demo_sadia");
      const greet = `স্বাগতম ${name}! UCABOOK-এ আপনার অ্যাকাউন্ট তৈরি হয়েছে। এখানেই ফেসবুক ফিড ও মেসেঞ্জার একসাথে ব্যবহার করতে পারবেন।`;
      await db.ref(`messages/${key}`).push().set({
        senderId: "demo_sadia", receiverId: uid, text: greet, type: "text", createdAt: now
      });
      await db.ref(`userChats/${uid}/demo_sadia`).set({
        uid: "demo_sadia", name: sadia.name || "সাদিয়া ইসলাম", chatId: sadia.chatId || "419283",
        photo: sadia.photo || null, lastMessage: greet, updatedAt: now, unread: 1
      });
      await db.ref(`userChats/demo_sadia/${uid}`).set({
        uid, name, chatId, lastMessage: greet, updatedAt: now, unread: 0
      });
    }

    if (tanvir && !tanvir.banned) {
      await db.ref(`friends/${uid}/demo_tanvir`).set(true);
      await db.ref(`friends/demo_tanvir/${uid}`).set(true);
    }

    if (nusrat && !nusrat.banned) {
      await db.ref(`friendRequests/${uid}/demo_nusrat`).set({ from: "demo_nusrat", createdAt: now });
      await db.ref(`notifications/${uid}`).push().set({
        fromUid: "demo_nusrat", type: "friend_request",
        text: `${nusrat.name || "নুসরাত জাহান"} আপনাকে ফ্রেন্ড রিকোয়েস্ট পাঠিয়েছেন`,
        read: false, createdAt: now
      });
    }
  } catch (_) {}
}

/* ================= AUTHENTICATION (ENGLISH) ================= */
async function uniqueId(uid) {
  for (let i = 0; i < 40; i++) {
    const id = randomId();
    const tx = await db.ref("chatIds/" + id).transaction(v => (v === null ? uid : v));
    if (tx.committed && tx.snapshot.val() === uid) return id;
  }
  throw Error("Could not generate a unique Chat ID. Please try again.");
}

async function signup(e) {
  if (e) e.preventDefault();
  setErr("sErr");
  const name = $("sName").value.trim();
  const rawContact = $("sContact").value.trim();
  const pin = $("sPin").value.trim();

  if (name.length < 2) return setErr("sErr", "Please enter your full name (min 2 characters).");

  let phone = "", email = "", contactKey = "";
  if (contactMode === "phone") {
    phone = normalizePhone(rawContact);
    if (!/^\+?\d{8,15}$/.test(phone)) return setErr("sErr", "Please enter a valid phone number (e.g. 01712345678).");
    contactKey = contactToKey("phone", phone);
  } else {
    email = normalizeEmail(rawContact);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErr("sErr", "Please enter a valid Gmail or email address.");
    contactKey = contactToKey("email", email);
  }

  if (pin.length < 6) return setErr("sErr", "Password / PIN must be at least 6 characters.");

  $("signBtn").disabled = true;
  try {
    let existing = (await db.ref("contactKeys/" + contactKey).once("value")).val();
    if (!existing && contactMode === "phone" && /^\d{8,15}$/.test(phone)) {
      existing = (await db.ref("phones/" + phone).once("value")).val();
    }
    if (existing) {
      throw Error(contactMode === "phone"
        ? "An account with this phone number already exists."
        : "An account with this email address already exists.");
    }

    const adminMatch = (contactMode === "phone" && phone === ADMIN_PHONE);
    const authEmail = contactMode === "email" ? email : phoneAuthEmail(phone);
    const fbAuthRes = await syncFirebaseAuthOnSignup(authEmail, pin, name);
    if (!fbAuthRes.ok && fbAuthRes.code && fbAuthRes.code !== "auth/operation-not-allowed") {
      throw fbAuthRes.error || Error("Could not register account in Firebase Authentication.");
    }

    const uid = fbAuthRes.uid || makeUid();
    const chatId = await uniqueId(uid);
    const userObj = {
      uid, chatId, name, phone, email,
      authEmail,
      authUid: fbAuthRes.uid || "",
      bio: "Using UCABOOK",
      city: "", work: "", education: "", relation: "", gender: "", birthday: "", website: "",
      role: adminMatch ? "admin" : "user",
      verified: adminMatch,
      cover: "/src/assets/images/dhaka_skyline_cover_1795959141027.jpg",
      pinHash: await pinHash(pin),
      createdAt: SV
    };

    await db.ref("users/" + uid).set(userObj);
    await db.ref("contactKeys/" + contactKey).set(uid);
    await setupNewUserStarterConnections(uid, name, chatId);

    me = userObj;
    localStorage.setItem(SESSION, uid);
    await launch();
    if (fbAuthRes.code === "auth/operation-not-allowed") {
      toast("Enable Email/Password in Firebase Authentication Console so users appear there.", 4600);
    } else {
      toast(`Welcome, ${name}! Your Chat ID: #${chatId}`, 3800);
    }
  } catch (err) {
    setErr("sErr", err.message);
  } finally {
    $("signBtn").disabled = false;
  }
}

async function login(e) {
  if (e) e.preventDefault();
  setErr("lErr");
  const raw = $("lIdentifier").value.trim();
  const pin = $("lPin").value.trim();

  if (!raw) return setErr("lErr", "Enter your phone number, Gmail or 6-digit ID.");
  if (pin.length < 6) return setErr("lErr", "Password / PIN must be at least 6 characters.");

  $("loginBtn").disabled = true;
  try {
    let uid = null;
    if (/^\d{6}$/.test(raw)) {
      uid = (await db.ref("chatIds/" + raw).once("value")).val();
    } else if (raw.includes("@")) {
      uid = (await db.ref("contactKeys/" + contactToKey("email", normalizeEmail(raw))).once("value")).val();
    } else {
      const normPhone = normalizePhone(raw);
      const pKey = contactToKey("phone", normPhone);
      uid = (await db.ref("contactKeys/" + pKey).once("value")).val();
      if (!uid && /^\d{8,15}$/.test(normPhone)) {
        uid = (await db.ref("phones/" + normPhone).once("value")).val();
        if (uid) db.ref("contactKeys/" + pKey).set(uid).catch(() => {});
      }
    }

    if (!uid) throw Error("No account found for this phone number, Gmail or ID.");
    const u = (await db.ref("users/" + uid).once("value")).val();
    if (!u) throw Error("Account profile not found.");
    if (u.banned) throw Error("This account has been suspended by Admin.");
    if ((await pinHash(pin)) !== u.pinHash) throw Error("Incorrect password or PIN.");

    const fbAuthRes = await syncFirebaseAuthOnLogin(u, pin);
    me = fbAuthRes.uid ? { ...u, authUid: fbAuthRes.uid, authEmail: fbAuthRes.authEmail } : u;
    localStorage.setItem(SESSION, uid);
    await launch();
    if (fbAuthRes.code === "auth/operation-not-allowed" && isAdmin(me)) {
      toast("Enable Email/Password in Firebase Auth Console to sync users there.", 4600);
    } else {
      toast(`Welcome back, ${u.name}!`);
    }
  } catch (err) {
    setErr("lErr", err.message);
  } finally {
    $("loginBtn").disabled = false;
  }
}

/* ================= LAUNCH & GLOBAL LISTENERS ================= */
async function launch() {
  $("auth").hidden = true;
  $("app").hidden = false;
  clearAppSubs();

  const snap = (await db.ref("users/" + me.uid).once("value")).val();
  if (snap) me = snap;

  // Hard lockout for banned users BEFORE setting presence online
  if (me.banned && !isAdmin(me)) {
    showBannedScreen();
    return;
  }

  // Enforce exclusive always-verified Admin for 01771306867
  if (isAdmin(me)) {
    if (me.role !== "admin" || !me.verified) {
      me = { ...me, role: "admin", verified: true };
      await db.ref("users/" + me.uid).update({ role: "admin", verified: true });
    }
  } else if (me.role === "admin") {
    me = { ...me, role: "user" };
    await db.ref("users/" + me.uid).update({ role: "user" });
  }

  applyTheme(localStorage.getItem(THEME_KEY) || "classic");
  applyLanguage(localStorage.getItem(LANG_KEY) || "bn", false);
  presRef = db.ref("presence/" + me.uid);
  await presRef.set({ online: !me.hideOnline, lastSeen: SV });
  presRef.onDisconnect().set({ online: false, lastSeen: SV });

  listenApp(db.ref("users"), "value", s => {
    allUsersMap = s.val() || {};
    if (allUsersMap[me.uid]) {
      me = allUsersMap[me.uid];
      if (isAdmin(me) && (!me.verified || me.role !== "admin")) {
        me.verified = true;
        me.role = "admin";
        db.ref("users/" + me.uid).update({ role: "admin", verified: true }).catch(() => {});
      }
      if (me.banned && !isAdmin(me)) {
        showBannedScreen();
        return;
      }
    }
    if (isAdmin(me)) {
      for (const u of Object.values(allUsersMap)) {
        if (u && u.uid !== me.uid && u.role === "admin") {
          db.ref(`users/${u.uid}/role`).set("user").catch(() => {});
        }
      }
    }
    renderProfileHeaderUI();
    if (!$("settingsDrawer").hidden) renderSettingsDrawer();
    if (currentView === "feed") renderFeed();
    else if (currentView === "friends") renderFriendsView();
    else if (currentView === "messenger") renderStoryStrip();
    else if (currentView === "userProfile") renderViewedUserProfile();
  });

  listenApp(db.ref("presence"), "value", s => {
    presenceMap = s.val() || {};
    if (currentView === "messenger") renderStoryStrip();
  });

  listenApp(db.ref("friends/" + me.uid), "value", s => {
    friendsMap = s.val() || {};
    if (currentView === "feed") renderFeed();
    else if (currentView === "friends") renderFriendsView();
    else if (currentView === "profile") renderProfileHeaderUI();
    else if (currentView === "messenger") renderStoryStrip();
    else if (currentView === "userProfile") renderViewedUserProfile();
  });

  listenApp(db.ref("friendRequests/" + me.uid), "value", s => {
    reqInMap = s.val() || {};
    updateBadges();
    if (currentView === "friends") renderFriendsView();
    else if (currentView === "userProfile") renderViewedUserProfile();
  });

  listenApp(db.ref("sentRequests/" + me.uid), "value", s => {
    reqOutMap = s.val() || {};
    if (currentView === "friends") renderFriendsView();
    else if (currentView === "userProfile") renderViewedUserProfile();
  });

  listenApp(db.ref("posts"), "value", s => {
    postsMap = s.val() || {};
    if (currentView === "feed") renderFeed();
    else if (currentView === "profile") renderMyTimeline();
    else if (currentView === "userProfile") renderViewedUserProfile();
    if (!$("commentsModal").hidden && activeCommentPostId) renderCommentsModal();
    if (!$("settingsDrawer").hidden && isAdmin()) renderAdminPanel();
  });

  listenApp(db.ref("stories"), "value", s => {
    storiesMap = s.val() || {};
    if (currentView === "feed") renderFeedStories();
    if (!$("settingsDrawer").hidden && isAdmin()) renderAdminPanel();
  });

  listenApp(db.ref("notes"), "value", s => {
    notesMap = s.val() || {};
    if (currentView === "messenger") renderStoryStrip();
    if (currentView === "userProfile") renderViewedUserProfile();
  });

  listenApp(db.ref("savedPosts/" + me.uid), "value", s => {
    savedPostsMap = s.val() || {};
    if (currentView === "feed") renderFeed();
  });

  listenApp(db.ref("notifications/" + me.uid), "value", s => {
    notificationsMap = s.val() || {};
    updateBadges();
    if (currentView === "notifications") renderNotifications();
  });

  listenApp(db.ref("blockedUsers/" + me.uid), "value", s => {
    blockedMap = s.val() || {};
    if (!$("settingsDrawer").hidden) renderSettingsDrawer();
    if (currentView === "feed") renderFeed();
    else if (currentView === "friends") renderFriendsView();
    else if (currentView === "userProfile") renderViewedUserProfile();
  });

  if (isAdmin(me)) {
    listenApp(db.ref("reports"), "value", s => {
      reportsMap = s.val() || {};
      updateToggleAdminReportsBtn(Object.keys(reportsMap).length);
      if (!$("settingsDrawer").hidden) renderAdminPanel();
    });
  }

  watchIncomingCalls();
  loadRecent();
  switchView("feed");
}

function showBannedScreen(customMsg) {
  if (presRef) presRef.set({ online: false, lastSeen: SV }).catch(() => {});
  clearChatSubs();
  clearAppSubs();
  if (auth) auth.signOut().catch(() => {});
  localStorage.removeItem(SESSION);
  me = null;
  if ($("settingsDrawer")) $("settingsDrawer").hidden = true;
  if ($("app")) $("app").hidden = true;
  if ($("auth")) $("auth").hidden = true;
  if ($("bannedMessage") && customMsg) $("bannedMessage").textContent = customMsg;
  if ($("bannedOverlay")) $("bannedOverlay").hidden = false;
}

function logout() {
  if (presRef) presRef.set({ online: false, lastSeen: SV }).catch(() => {});
  clearChatSubs();
  clearAppSubs();
  if (auth) auth.signOut().catch(() => {});
  localStorage.removeItem(SESSION);
  location.reload();
}

async function confirmAndLogout() {
  const ok = await askConfirm({
    icon: "🚪",
    title: t("লগআউট করবেন?", "Log out?"),
    message: t("আপনি কি আপনার অ্যাকাউন্ট থেকে লগআউট করতে চান?", "Are you sure you want to log out of your account?"),
    yesText: t("হ্যাঁ, লগআউট", "Yes, Log out"),
    noText: t("না", "Cancel"),
    danger: true
  });
  if (ok) logout();
}

/* ================= VIEW SWITCHING & BADGES ================= */
function switchView(view) {
  currentView = view;
  const views = {
    feed: "viewFeed",
    friends: "viewFriends",
    messenger: "viewMessenger",
    notifications: "viewNotifications",
    profile: "viewProfile",
    userProfile: "viewUserProfile"
  };
  Object.entries(views).forEach(([k, id]) => {
    $(id).hidden = k !== view;
  });
  document.querySelectorAll(".m-nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });

  $("mobileSearchBar").hidden = true;
  if (view === "messenger" && active) {
    $("mainTopbar").hidden = true;
    $("mobileBottomNav").hidden = true;
  } else {
    $("mainTopbar").hidden = false;
    $("mobileBottomNav").hidden = false;
  }

  if (view === "feed") { renderFeedStories(); renderFeed(); }
  else if (view === "friends") renderFriendsView();
  else if (view === "messenger") { renderStoryStrip(); renderRecent(); }
  else if (view === "notifications") renderNotifications();
  else if (view === "profile") { renderProfileHeaderUI(); renderMyTimeline(); }
  else if (view === "userProfile") renderViewedUserProfile();

  window.scrollTo({ top: 0, behavior: "instant" });
}

function updateBadges() {
  const reqCount = Object.keys(reqInMap).length;
  const msgCount = recentList.reduce((sum, c) => sum + (Number(c.unread) || 0), 0);
  const notifCount = Object.values(notificationsMap).filter(n => !n.read).length;

  const setB = (id, count) => {
    const el = $(id);
    if (!el) return;
    el.hidden = count <= 0;
    el.textContent = count > 99 ? "99+" : String(count);
  };
  setB("reqBadgeMob", reqCount);
  setB("msgBadgeMob", msgCount);
  setB("notifBadgeMob", notifCount);
}

/* ================= MY PROFILE HEADER & MINI-GRID ================= */
function renderProfileHeaderUI() {
  if (!me) return;
  const adminActive = isAdmin(me);
  if ($("topAdminBtn")) $("topAdminBtn").hidden = !adminActive;
  if ($("profAdminBtn")) $("profAdminBtn").hidden = !adminActive;
  if (adminActive) updateToggleAdminReportsBtn(Object.keys(reportsMap || {}).length);
  $("topAvatar").innerHTML = avatar(me.name, me.uid, "sm", me.photo);
  $("composerAvatar").innerHTML = avatar(me.name, me.uid, "", me.photo);
  $("myCoverImg").src = me.cover || "/src/assets/images/dhaka_skyline_cover_1795959141027.jpg";
  $("myProfileAvatar").innerHTML = avatar(me.name, me.uid, "big", me.photo);
  $("myProfileName").innerHTML = `${esc(me.name)}${userBadgesHtml(me)}`;
  $("myProfileBio").textContent = me.bio || t("এখনো বায়ো যোগ করা হয়নি", "No bio added yet");

  const friendUids = Object.keys(friendsMap).filter(uid => allUsersMap[uid]);
  const myPostsCount = Object.values(postsMap).filter(p => p.uid === me.uid).length;
  if ($("myProfileStatsRow")) {
    $("myProfileStatsRow").innerHTML = `
      <span><b>${friendUids.length}</b> ${t("বন্ধু", "Friends")}</span>
      <span>·</span>
      <span><b>${myPostsCount}</b> ${t("পোস্ট", "Posts")}</span>
      ${me.profileLocked ? `<span>·</span><span>🔒 ${t("প্রোফাইল লকড", "Locked")}</span>` : ""}
    `;
  }

  const details = [];
  if (isAdmin()) details.push(`👑 <span>${t("ভূমিকা", "Role")}: <b>${t("ভেরিফায়েড অ্যাডমিন", "Verified Admin")}</b></span>`);
  if (me.work) details.push(`💼 <span>${t("কাজ", "Work")}: <b>${esc(me.work)}</b></span>`);
  if (me.education) details.push(`🎓 <span>${t("শিক্ষা", "Education")}: <b>${esc(me.education)}</b></span>`);
  if (me.city) details.push(`📍 <span>${t("শহর", "City")}: <b>${esc(me.city)}</b></span>`);
  if (me.relation) details.push(`❤️ <span>${t("সম্পর্ক", "Relationship")}: <b>${esc(me.relation)}</b></span>`);
  if (me.gender) details.push(`👤 <span>${t("লিঙ্গ", "Gender")}: <b>${esc(me.gender)}</b></span>`);
  if (me.birthday) details.push(`🎂 <span>${t("জন্মদিন", "Birthday")}: <b>${esc(me.birthday)}</b></span>`);
  if (me.website) details.push(`🔗 <span>${t("লিংক", "Website")}: <b>${esc(me.website)}</b></span>`);
  if (me.phone) details.push(`📞 <span>${t("মোবাইল", "Phone")}: <b>${esc(isAdmin() ? me.phone : maskPhone(me.phone))}</b></span>`);
  if (me.email) details.push(`✉️ <span>${t("জিমেইল", "Email")}: <b>${esc(isAdmin() ? me.email : maskEmail(me.email))}</b></span>`);
  details.push(`🆔 <span>${t("চ্যাট আইডি", "Chat ID")}: <b>#${esc(me.chatId)}</b></span>`);

  $("myProfileDetails").innerHTML = details
    .map(d => `<div class="fb-detail-item">${d}</div>`)
    .join("");

  $("profFriendCount").textContent = `(${friendUids.length})`;
  const previewFriends = friendUids.slice(0, 6).map(uid => allUsersMap[uid]);
  $("profFriendsPreview").innerHTML = previewFriends.length
    ? previewFriends.map(u => {
        const ch = ((u.name || "").trim()[0]) || "R";
        return `
          <button type="button" class="fb-friend-mini-tile" data-open-user="${esc(u.uid)}">
            <div class="mini-avatar-box" style="background:${colorOf(u.uid || u.name)}">
              ${u.photo ? `<img src="${esc(u.photo)}" alt="${esc(u.name)}" referrerpolicy="no-referrer">` : esc(ch.toUpperCase())}
            </div>
            <span>${esc(u.name)}</span>
          </button>`;
      }).join("")
    : `<div class="muted-sub" style="grid-column:1/-1;">এখনো কোনো বন্ধু যুক্ত হয়নি।</div>`;
}

/* ================= FULL VIEW USER PROFILE (FACEBOOK MOBILE) ================= */
async function openUserPublicProfile(uid) {
  if (!uid) return;
  if (uid === me.uid) { switchView("profile"); return; }
  if (!allUsersMap[uid]) return toast("প্রোফাইল পাওয়া যায়নি");

  viewedProfileUid = uid;
  viewedProfileFriends = (await db.ref("friends/" + uid).once("value")).val() || {};
  switchView("userProfile");
}

function renderViewedUserProfile() {
  if (!viewedProfileUid || !me) return;
  const u = allUsersMap[viewedProfileUid];
  if (!u) {
    switchView("feed");
    return;
  }

  const isFriend = Boolean(friendsMap[u.uid]);
  const isSent = Boolean(reqOutMap[u.uid]);
  const isIncoming = Boolean(reqInMap[u.uid]);
  const isBlocked = Boolean(blockedMap[u.uid]);
  const isLocked = Boolean(u.profileLocked && !isFriend && !isAdmin());
  const online = Boolean(presenceMap[u.uid]?.online) && !u.hideOnline;

  $("upHeaderName").innerHTML = `${esc(u.name)}${userBadgesHtml(u)}`;
  $("upHeaderMsgBtn").onclick = () => openChat(u.uid);
  $("upCoverImg").src = u.cover || "/src/assets/images/dhaka_skyline_cover_1795959141027.jpg";
  $("upAvatar").innerHTML = avatar(u.name, u.uid, "big", u.photo, online);
  $("upName").innerHTML = `${esc(u.name)}${userBadgesHtml(u)}`;
  $("upBio").textContent = u.bio || t("UCABOOK ব্যবহারকারী", "UCABOOK User");

  const uFriendUids = Object.keys(viewedProfileFriends).filter(fid => allUsersMap[fid]);
  const userPostsAll = Object.values(postsMap).filter(p => {
    if (p.uid !== u.uid) return false;
    if (isAdmin()) return true;
    if (p.privacy === "onlyme") return false;
    if (p.privacy === "friends" && !isFriend) return false;
    return true;
  }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  if ($("upProfileStatsRow")) {
    $("upProfileStatsRow").innerHTML = `
      <span><b>${uFriendUids.length}</b> ${t("বন্ধু", "Friends")}</span>
      <span>·</span>
      <span><b>${userPostsAll.length}</b> ${t("পোস্ট", "Posts")}</span>
    `;
  }

  const friendActionBtn = isFriend
    ? `<button type="button" class="secondary-btn" style="flex:1" data-unfriend="${esc(u.uid)}">✓ ${t("বন্ধু", "Friends")}</button>`
    : isIncoming
      ? `<button type="button" class="primary" style="flex:1" data-accept-req="${esc(u.uid)}">${t("রিকোয়েস্ট গ্রহণ", "Accept")}</button>`
      : isSent
        ? `<button type="button" class="secondary-btn" style="flex:1" data-cancel-req="${esc(u.uid)}">${t("পাঠানো হয়েছে", "Sent")}</button>`
        : `<button type="button" class="primary" style="flex:1" data-send-req="${esc(u.uid)}">+ ${t("বন্ধু যোগ", "Add Friend")}</button>`;

  $("upActionRow").innerHTML = `
    ${friendActionBtn}
    <button type="button" class="secondary-btn" style="flex:1" data-open-chat="${esc(u.uid)}">💬 ${t("মেসেজ", "Message")}</button>
    <button type="button" class="secondary-btn" data-block-user="${esc(u.uid)}" title="${isBlocked ? t("আনব্লক", "Unblock") : t("ব্লক", "Block")}">${isBlocked ? "🔓" : "🚫"}</button>
    ${!isAdmin(u) ? `<button type="button" class="secondary-btn" data-report-user="${esc(u.uid)}" title="${t("রিপোর্ট", "Report")}">🚩</button>` : ""}
  `;

  if ($("upLockBanner")) {
    if (isLocked) {
      $("upLockBanner").hidden = false;
      $("upLockBanner").innerHTML = `🔒 <span>${t(`${u.name} তাঁর প্রোফাইল লক করেছেন। বিস্তারিত দেখতে বন্ধু হন।`, `${u.name} locked their profile. Add as friend to see details.`)}</span>`;
    } else {
      $("upLockBanner").hidden = true;
    }
  }

  if (isAdmin()) {
    $("upAdminBar").hidden = false;
    $("upAdminBar").innerHTML = `
      <button type="button" data-adm-verify="${esc(u.uid)}">${isVerified(u) ? t("✓ ভেরিফাই সরান", "✓ Unverify") : t("✓ ভেরিফাই দিন", "✓ Verify")}</button>
      <button type="button" data-adm-ban="${esc(u.uid)}">${u.banned ? t("আনব্লক করুন", "Unblock") : t("🚫 সাসপেন্ড", "🚫 Suspend")}</button>
      <button type="button" style="color:var(--danger)" data-adm-del="${esc(u.uid)}">🗑️ ${t("মুছুন", "Delete")}</button>
    `;
  } else {
    $("upAdminBar").hidden = true;
  }

  const activeNote = getActiveNote(u.uid);
  const details = [];
  if (!isLocked) {
    if (activeNote) details.push(`💭 <span>${t("বর্তমান নোট", "Current Note")}: <b>${esc(activeNote.text)}</b></span>`);
    if (u.work) details.push(`💼 <span>${t("কাজ", "Work")}: <b>${esc(u.work)}</b></span>`);
    if (u.education) details.push(`🎓 <span>${t("শিক্ষা", "Education")}: <b>${esc(u.education)}</b></span>`);
    if (u.city) details.push(`📍 <span>${t("থাকেন", "Lives in")}: <b>${esc(u.city)}</b></span>`);
    if (u.relation) details.push(`❤️ <span>${t("সম্পর্ক", "Relationship")}: <b>${esc(u.relation)}</b></span>`);
    if (u.gender) details.push(`👤 <span>${t("লিঙ্গ", "Gender")}: <b>${esc(u.gender)}</b></span>`);
    if (u.birthday) details.push(`🎂 <span>${t("জন্মদিন", "Birthday")}: <b>${esc(u.birthday)}</b></span>`);
    if (u.website) details.push(`🔗 <span>${t("লিংক", "Website")}: <b>${esc(u.website)}</b></span>`);
  }
  if (isAdmin() && u.phone) details.push(`📞 <span>${t("মোবাইল", "Phone")}: <b>${esc(u.phone)}</b></span>`);
  if (isAdmin() && u.email) details.push(`✉️ <span>${t("জিমেইল", "Email")}: <b>${esc(u.email)}</b></span>`);
  details.push(`🆔 <span>${t("চ্যাট আইডি", "Chat ID")}: <b>#${esc(u.chatId)}</b></span>`);
  details.push(`🗓️ <span>${t("যুক্ত হয়েছেন", "Joined")}: <b>${dayLabel(u.createdAt)}</b></span>`);

  $("upDetails").innerHTML = details.map(d => `<div class="fb-detail-item">${d}</div>`).join("");

  if (isLocked) {
    $("upFriendCount").textContent = "";
    $("upFriendsPreview").innerHTML = `<div class="muted-sub" style="grid-column:1/-1;">🔒 ${t("প্রোফাইল লক করা আছে", "Profile is locked")}</div>`;
    renderPostsInto($("upTimelinePosts"), [], t("প্রোফাইল লক থাকায় পোস্টগুলো লুকানো আছে।", "Posts are hidden because this profile is locked."));
    return;
  }

  $("upFriendCount").textContent = `(${uFriendUids.length})`;
  $("upFriendsPreview").innerHTML = uFriendUids.length
    ? uFriendUids.slice(0, 6).map(fid => {
        const fu = allUsersMap[fid];
        const ch = ((fu.name || "").trim()[0]) || "R";
        return `
          <button type="button" class="fb-friend-mini-tile" data-open-user="${esc(fu.uid)}">
            <div class="mini-avatar-box" style="background:${colorOf(fu.uid || fu.name)}">
              ${fu.photo ? `<img src="${esc(fu.photo)}" alt="${esc(fu.name)}" referrerpolicy="no-referrer">` : esc(ch.toUpperCase())}
            </div>
            <span>${esc(fu.name)}</span>
          </button>`;
      }).join("")
    : `<div class="muted-sub" style="grid-column:1/-1;">${t("এখনো কোনো বন্ধু নেই।", "No friends yet.")}</div>`;

  renderPostsInto($("upTimelinePosts"), userPostsAll, t("এই ইউজার এখনো কোনো পোস্ট করেননি।", "No posts from this user yet."));
}

/* ================= RIGHT-SIDE SETTINGS & ADMIN MENU ================= */
function openSettingsDrawer(opts = {}) {
  const hasReports = isAdmin() && Object.keys(reportsMap || {}).length > 0;
  if ($("adminMembersBody")) $("adminMembersBody").hidden = !opts.openMembers;
  if ($("adminReportsBox")) $("adminReportsBox").hidden = !(opts.openReports || hasReports);
  renderSettingsDrawer();
  $("settingsDrawer").hidden = false;
}

function updateToggleAdminMembersBtn() {
  const btn = $("toggleAdminMembersBtn");
  const body = $("adminMembersBody");
  if (!btn || !body) return;
  btn.textContent = body.hidden
    ? t("👥 সকল মেম্বারদের বিস্তারিত দেখুন", "👥 View All Members Details")
    : t("🔼 মেম্বার তালিকা লুকান", "🔼 Hide Members Details");
}

function updateToggleAdminReportsBtn(count = 0) {
  const topBadge = $("topAdminBadge");
  if (topBadge) {
    topBadge.hidden = !isAdmin() || count <= 0;
    topBadge.textContent = String(count);
  }
  const btn = $("toggleAdminReportsBtn");
  const lbl = $("toggleAdminReportsLabel");
  const badge = $("adminReportsCountBadge");
  const box = $("adminReportsBox");
  if (!btn || !lbl || !badge) return;
  btn.classList.toggle("has-reports", count > 0);
  lbl.textContent = box && !box.hidden
    ? t("🔼 রিপোর্ট বক্স লুকান", "🔼 Hide Reports Box")
    : t("🚩 অ্যাডমিন রিপোর্ট বক্স", "🚩 Admin Reports Box");
  badge.hidden = count <= 0;
  badge.textContent = String(count);
}

function renderSettingsDrawer() {
  if (!me) return;
  $("stProfileAvatar").innerHTML = avatar(me.name, me.uid, "", me.photo);
  $("stProfileName").innerHTML = `${esc(me.name)}${userBadgesHtml(me)}`;
  $("stProfileSub").textContent = `#${me.chatId} · ${maskContact(me)} · ${t("প্রোফাইল দেখুন", "View Profile")}`;
  $("stLanguageSelect").value = appLang;
  if ($("stThemeSelect")) $("stThemeSelect").value = localStorage.getItem(THEME_KEY) || "classic";
  if ($("stProfileLockToggle")) $("stProfileLockToggle").checked = Boolean(me.profileLocked);
  $("stOnlineToggle").checked = !me.hideOnline;
  $("stDefaultPrivacy").value = localStorage.getItem(DEF_PRIVACY_KEY) || "public";
  if ($("stMsgPrivacySelect")) $("stMsgPrivacySelect").value = me.msgPrivacy || "everyone";
  if ($("stReqPrivacySelect")) $("stReqPrivacySelect").value = me.reqPrivacy || "everyone";

  const blockedIds = Object.keys(blockedMap).filter(uid => allUsersMap[uid]);
  if ($("stBlockedList")) {
    $("stBlockedList").innerHTML = blockedIds.length
      ? blockedIds.map(uid => {
          const bu = allUsersMap[uid];
          return `
            <div class="st-blocked-row">
              <span>${esc(bu.name)}</span>
              <button type="button" class="secondary-btn sm-btn" data-unblock-user="${esc(uid)}">${t("আনব্লক", "Unblock")}</button>
            </div>`;
        }).join("")
      : `<div class="muted-sub">${t("কাউকে ব্লক করা হয়নি।", "No blocked users.")}</div>`;
  }
  renderAdminPanel();
}

function renderAdminPanel() {
  const sec = $("adminPanelSection");
  if (!sec) return;
  if (!isAdmin()) {
    sec.hidden = true;
    return;
  }
  sec.hidden = false;
  updateToggleAdminMembersBtn();

  const allUsers = Object.values(allUsersMap).filter(Boolean);
  const otherUsers = allUsers.filter(u => u.uid !== me.uid);
  const userCount = allUsers.length;
  const onlineCount = allUsers.filter(u => Boolean(presenceMap[u.uid]?.online) && !u.hideOnline).length;
  const postCount = Object.keys(postsMap).length;
  const reportEntries = Object.entries(reportsMap || {}).filter(([, r]) => r);
  const reportsCount = reportEntries.length;

  const onlineOthersCount = otherUsers.filter(u => Boolean(presenceMap[u.uid]?.online) && !u.hideOnline).length;
  const verifiedOthersCount = otherUsers.filter(u => isVerified(u)).length;
  const bannedOthersCount = otherUsers.filter(u => Boolean(u.banned)).length;

  updateToggleAdminReportsBtn(reportsCount);

  $("adminStatsGrid").innerHTML = `
    <button type="button" class="admin-stat-cell" data-adm-stat="all"><b>${userCount}</b><span>${t("ইউজার", "Users")}</span></button>
    <button type="button" class="admin-stat-cell" data-adm-stat="online"><b>${onlineCount}</b><span>${t("অ্যাক্টিভ", "Active")}</span></button>
    <button type="button" class="admin-stat-cell" data-adm-stat="posts"><b>${postCount}</b><span>${t("পোস্ট", "Posts")}</span></button>
    <button type="button" class="admin-stat-cell${reportsCount > 0 ? " stat-alert" : ""}" data-adm-stat="reports"><b>${reportsCount}</b><span>${t("রিপোর্ট", "Reports")}</span></button>
  `;

  const reportsBox = $("adminReportsBox");
  if (reportsBox) {
    if (reportEntries.length) {
      const sortedReports = reportEntries.sort((a, b) => (Number(b[1].createdAt) || 0) - (Number(a[1].createdAt) || 0));
      reportsBox.innerHTML = `
        <div class="admin-reports-head">
          <div class="admin-mini-label">🚩 ${t("পেন্ডিং রিপোর্ট", "Pending Reports")} (${sortedReports.length})</div>
          <button type="button" class="danger-outline-btn sm-btn" data-adm-clear-reports="1">${t("সব পরিষ্কার", "Clear All")}</button>
        </div>
        ${sortedReports.slice(0, 20).map(([rid, r]) => {
          const reporter = allUsersMap[r.byUid]?.name || t("অজানা ইউজার", "Unknown User");
          const targetUser = allUsersMap[r.targetUid];
          const targetName = targetUser?.name || t("ইউজার", "User");
          const isPost = r.type === "post";
          const reportedPost = isPost && r.targetPostId ? postsMap[r.targetPostId] : null;
          const postSnippet = isPost
            ? (reportedPost
                ? (reportedPost.text ? reportedPost.text.slice(0, 90) : t("📷 ছবির পোস্ট", "📷 Photo post"))
                : t("পোস্টটি আগেই মুছে ফেলা হয়েছে", "Post was already deleted"))
            : "";
          const canSuspend = targetUser && targetUser.uid !== me.uid && !isAdmin(targetUser);
          return `
            <div class="admin-report-item">
              <div class="admin-report-top">
                <div style="min-width:0;flex:1;">
                  <b>${esc(targetName)}</b>
                  <span style="color:var(--text-muted);">${esc(t("রিপোর্টার:", "By:"))} ${esc(reporter)} · ${esc(timeAgo(r.createdAt))}</span>
                </div>
                <span class="admin-report-badge${isPost ? "" : " user-type"}">${isPost ? t("পোস্ট", "Post") : t("প্রোফাইল", "Profile")}</span>
              </div>
              ${isPost ? `<div class="admin-report-snippet">${esc(postSnippet)}</div>` : ""}
              <div class="admin-report-actions">
                ${r.targetUid ? `<button type="button" data-open-user="${esc(r.targetUid)}" data-close-st="1">👁️ ${t("দেখুন", "View")}</button>` : ""}
                ${isPost && reportedPost ? `<button type="button" class="rep-btn-danger" data-adm-del-rep-post="${esc(r.targetPostId)}" data-adm-rep-id="${esc(rid)}">🗑️ ${t("পোস্ট মুছুন", "Del Post")}</button>` : ""}
                ${canSuspend ? `<button type="button" class="rep-btn-warn" data-adm-ban="${esc(targetUser.uid)}">${targetUser.banned ? `🔓 ${t("আনব্লক", "Unblock")}` : `🚫 ${t("স্থগিত", "Suspend")}`}</button>` : ""}
                <button type="button" data-adm-dismiss-report="${esc(rid)}">✓ ${t("বাতিল", "Dismiss")}</button>
              </div>
            </div>`;
        }).join("")}
      `;
    } else {
      reportsBox.innerHTML = `
        <div class="admin-reports-head">
          <div class="admin-mini-label">🚩 ${t("অ্যাডমিন রিপোর্ট বক্স", "Admin Reports Box")}</div>
        </div>
        <div class="admin-reports-empty">
          <b>✓ ${t("কোনো পেন্ডিং রিপোর্ট নেই", "No Pending Reports")}</b>
          <span>${t("কেউ পোস্ট বা প্রোফাইল রিপোর্ট করলে তা সরাসরি এখানে দেখা যাবে।", "Any reported post or profile will appear directly here.")}</span>
        </div>
      `;
    }
  }

  const filterCounts = {
    all: otherUsers.length,
    online: onlineOthersCount,
    verified: verifiedOthersCount,
    banned: bannedOthersCount
  };
  const admFilterLabels = {
    all: ["সব", "All"],
    online: ["অ্যাক্টিভ", "Active"],
    verified: ["ভেরিফায়েড", "Verified"],
    banned: ["স্থগিত", "Banned"]
  };
  document.querySelectorAll(".admin-filter-tab").forEach(tab => {
    const f = tab.dataset.admFilter;
    tab.classList.toggle("active", f === adminFilter);
    const pair = admFilterLabels[f];
    if (pair) tab.textContent = `${t(pair[0], pair[1])} (${filterCounts[f] ?? 0})`;
  });

  const q = ($("adminUserSearch")?.value || "").trim().toLowerCase();
  const members = otherUsers
    .filter(u => {
      const isOnline = Boolean(presenceMap[u.uid]?.online) && !u.hideOnline;
      if (adminFilter === "online" && !isOnline) return false;
      if (adminFilter === "verified" && !isVerified(u)) return false;
      if (adminFilter === "banned" && !u.banned) return false;
      if (!q) return true;
      return (u.name || "").toLowerCase().includes(q)
        || (u.phone || "").includes(q)
        || (u.email || "").toLowerCase().includes(q)
        || String(u.chatId || "").includes(q);
    })
    .sort((a, b) => {
      const aOn = Boolean(presenceMap[a.uid]?.online) && !a.hideOnline ? 1 : 0;
      const bOn = Boolean(presenceMap[b.uid]?.online) && !b.hideOnline ? 1 : 0;
      if (aOn !== bOn) return bOn - aOn;
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });

  $("adminUsersList").innerHTML = members.length ? members.map(u => {
    const postCnt = Object.values(postsMap).filter(p => p.uid === u.uid).length;
    const pres = presenceMap[u.uid];
    const isOnline = Boolean(pres?.online) && !u.hideOnline;
    const statusCls = u.banned ? "banned" : (isOnline ? "online" : "");
    const statusTxt = u.banned
      ? t("স্থগিত", "Suspended")
      : (isOnline ? t("অ্যাক্টিভ", "Active") : (pres?.lastSeen ? timeAgo(pres.lastSeen) : t("অফলাইন", "Offline")));
    const joinedTxt = u.createdAt ? dayLabel(u.createdAt) : t("অজানা", "N/A");
    const authBadge = u.authUid ? `✓ Auth` : `DB`;
    return `
    <div class="admin-user-row${u.banned ? " is-banned" : ""}">
      <div class="admin-user-top" data-open-user="${esc(u.uid)}" data-close-st="1" style="cursor:pointer;">
        ${avatar(u.name, u.uid, "sm", u.photo, isOnline)}
        <div class="admin-user-head-meta">
          <b>${esc(u.name)}${userBadgesHtml(u)}</b>
          <small>${u.bio ? esc(u.bio) : t("UCABOOK মেম্বার", "UCABOOK Member")}</small>
        </div>
        <span class="admin-status-tag ${statusCls}">${esc(statusTxt)}</span>
      </div>
      <div class="admin-member-details">
        <div>📞 <b>${esc(u.phone || t("নেই", "None"))}</b>${u.phone ? `<button type="button" class="admin-copy-chip" data-copy-val="${esc(u.phone)}" title="${t("নম্বর কপি", "Copy phone")}">📋</button>` : ""}</div>
        <div>🆔 <b>#${esc(u.chatId || "-")}</b>${u.chatId ? `<button type="button" class="admin-copy-chip" data-copy-val="${esc(String(u.chatId))}" title="${t("আইডি কপি", "Copy ID")}">📋</button>` : ""}</div>
        <div>✉️ <b>${esc(u.email || t("নেই", "None"))}</b></div>
        <div>🔐 <b>${authBadge}</b></div>
        <div>📝 <b>${postCnt} ${t("পোস্ট", "posts")}</b></div>
        <div>📅 <b>${esc(joinedTxt)}</b></div>
        <div>📍 <b>${esc(u.city || t("অজানা", "N/A"))}</b></div>
        <div>💼 <b>${esc(u.work || t("অজানা", "N/A"))}</b></div>
        <div style="grid-column:1 / -1;">🎓 <b>${esc(u.education || t("অজানা", "N/A"))}</b></div>
      </div>
      <div class="admin-user-btns">
        <button type="button" data-open-user="${esc(u.uid)}" data-close-st="1">👁️ ${t("অ্যাকাউন্ট", "Account")}</button>
        <button type="button" class="adm-btn-verify" data-adm-verify="${esc(u.uid)}">${isVerified(u) ? t("আনভেরিফাই", "Unverify") : t("✓ ভেরিফাই", "✓ Verify")}</button>
        <button type="button" class="adm-btn-ban" data-adm-ban="${esc(u.uid)}">${u.banned ? `🔓 ${t("আনব্যান", "Unban")}` : `🚫 ${t("ব্যান", "Ban")}`}</button>
        <button type="button" class="adm-btn-del" data-adm-del="${esc(u.uid)}">🗑️ ${t("মুছুন", "Delete")}</button>
      </div>
    </div>`;
  }).join("")
    : `<div class="muted-sub">${t("এই ফিল্টারে কোনো মেম্বার পাওয়া যায়নি।", "No members found in this filter.")}</div>`;
}

async function handleAdminAction(action, uid) {
  if (!isAdmin()) return toast(t("শুধুমাত্র অ্যাডমিন এই কাজ করতে পারবেন", "Only Admin can perform this action"));
  const target = allUsersMap[uid];
  if (!target || uid === me.uid) return;

  if (action === "verify") {
    if (isAdmin(target)) return toast(t("অ্যাডমিন প্রোফাইল সবসময় ভেরিফায়েড থাকবে", "Admin profile is always verified"));
    const next = !target.verified;
    await db.ref(`users/${uid}/verified`).set(next);
    toast(next ? t(`${target.name}-কে ভেরিফায়েড ব্যাজ দেওয়া হয়েছে`, `Verified badge granted to ${target.name}`) : t("ভেরিফায়েড ব্যাজ সরানো হয়েছে", "Verified badge removed"));
  } else if (action === "ban") {
    const next = !target.banned;
    const ok = await askConfirm({
      icon: next ? "🚫" : "🔓",
      title: next ? t("ইউজার ব্যান করবেন?", "Ban user?") : t("ইউজার আনব্যান করবেন?", "Unban user?"),
      message: next
        ? t(`আপনি কি ${target.name}-কে ব্যান করতে চান? ব্যান করলে সে আর UCABOOK অ্যাপ ব্যবহার করতে পারবে না।`, `Ban ${target.name}? They will be locked out and unable to use UCABOOK.`)
        : t(`আপনি কি ${target.name}-এর ব্যান তুলে নিতে চান?`, `Lift the ban and restore ${target.name}'s access?`),
      yesText: next ? t("হ্যাঁ, ব্যান করুন", "Yes, Ban") : t("হ্যাঁ, আনব্যান", "Yes, Unban"),
      danger: next
    });
    if (!ok) return;
    await db.ref(`users/${uid}/banned`).set(next);
    if (next) {
      await db.ref(`presence/${uid}`).set({ online: false, lastSeen: SV }).catch(() => {});
    }
    toast(next ? t(`${target.name}-কে ব্যান করা হয়েছে`, `${target.name} has been banned`) : t(`${target.name}-কে আনব্যান করা হয়েছে`, `${target.name} has been unbanned`));
  } else if (action === "delete") {
    const ok = await askConfirm({
      icon: "🗑️",
      title: t("অ্যাকাউন্ট মুছে ফেলবেন?", "Delete account?"),
      message: t(`সতর্কতা: আপনি কি ${target.name}-এর অ্যাকাউন্ট ও সকল পোস্ট স্থায়ীভাবে মুছে ফেলতে চান?`, `Warning: Permanently delete ${target.name}'s account and all posts?`),
      yesText: t("হ্যাঁ, মুছুন", "Yes, Delete"),
      danger: true
    });
    if (!ok) return;
    await db.ref(`users/${uid}`).remove();
    if (target.chatId) await db.ref(`chatIds/${target.chatId}`).remove();
    if (target.phone) await db.ref("contactKeys/" + contactToKey("phone", target.phone)).remove();
    if (target.email) await db.ref("contactKeys/" + contactToKey("email", target.email)).remove();
    await db.ref(`presence/${uid}`).remove();
    await db.ref(`notes/${uid}`).remove();
    for (const p of Object.values(postsMap)) {
      if (p.uid === uid) await db.ref(`posts/${p.id}`).remove();
    }
    if (viewedProfileUid === uid) switchView("feed");
    toast(t(`${target.name}-এর অ্যাকাউন্ট মুছে ফেলা হয়েছে`, `${target.name}'s account deleted`));
  }
}

/* ================= STORIES (FEED) ================= */
function renderFeedStories() {
  const row = $("feedStories");
  if (!row || !me) return;
  orderedStories = Object.values(storiesMap).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const createTile = `
    <button type="button" id="openCreateStoryBtn" class="story-tile story-create-tile">
      <span class="story-plus">+</span>
      <span class="story-create-label">স্টোরি যোগ</span>
    </button>`;

  const tiles = orderedStories.map(st => {
    const u = allUsersMap[st.uid] || { name: "ইউজার", uid: st.uid };
    const bgStyle = st.image ? "" : `style="background:${st.bg || STORY_BGS[0]}"`;
    return `
      <button type="button" class="story-tile" data-story-id="${esc(st.id)}" ${bgStyle}>
        ${st.image ? `<img class="story-bg-img" src="${esc(st.image)}" alt="" referrerpolicy="no-referrer" decoding="async" loading="lazy">` : ""}
        <div class="story-scrim"></div>
        <div class="story-tile-avatar">${avatar(u.name, u.uid, "sm", u.photo)}</div>
        <div class="story-tile-label">${esc(u.name)}</div>
      </button>`;
  }).join("");

  row.innerHTML = createTile + tiles;
}

function openCreateStoryModal() {
  storyImageData = null;
  storyBg = STORY_BGS[0];
  $("storyTextInput").value = "";
  $("storyPreviewText").textContent = "আপনার স্টোরি এখানে দেখাবে…";
  $("storyPreviewImg").hidden = true;
  $("storyPreviewCanvas").style.background = storyBg;
  $("storyBgSwatches").innerHTML = STORY_BGS.map((g, i) =>
    `<button type="button" class="story-bg-dot ${i === 0 ? "active" : ""}" data-story-bg="${i}" style="background:${g}"></button>`
  ).join("");
  $("storyModal").hidden = false;
}

async function publishStory() {
  const text = $("storyTextInput").value.trim();
  if (!text && !storyImageData) return toast("স্টোরিতে কিছু লিখুন অথবা ছবি দিন");
  $("publishStoryBtn").disabled = true;
  try {
    const ref = db.ref("stories").push();
    await ref.set({
      id: ref.key, uid: me.uid, text, image: storyImageData || null, bg: storyBg, createdAt: SV
    });
    $("storyModal").hidden = true;
    toast("স্টোরি শেয়ার হয়েছে");
  } catch (err) {
    toast(dbErrorMsg(err, "স্টোরি শেয়ার করা যায়নি", "Failed to publish story"));
  } finally {
    $("publishStoryBtn").disabled = false;
  }
}

function showStoryAtIndex(idx) {
  if (!orderedStories.length || idx < 0 || idx >= orderedStories.length) {
    clearInterval(storyViewerTimer);
    $("storyViewerModal").hidden = true;
    return;
  }
  activeStoryIndex = idx;
  const st = orderedStories[idx];
  const u = allUsersMap[st.uid] || { name: "ইউজার", uid: st.uid };
  $("svAuthor").innerHTML = `
    ${avatar(u.name, u.uid, "sm", u.photo)}
    <div>
      <strong style="display:block;font-size:0.9rem">${esc(u.name)}${userBadgesHtml(u)}</strong>
      <small style="opacity:0.8;font-size:0.75rem">${timeAgo(st.createdAt)}</small>
    </div>`;
  $("svDeleteBtn").hidden = !(st.uid === me.uid || isAdmin());

  const area = $("svMediaArea");
  area.style.background = st.image ? "#000" : (st.bg || STORY_BGS[0]);
  area.querySelectorAll("img, .sv-caption").forEach(el => el.remove());
  if (st.image) {
    const img = document.createElement("img");
    img.src = st.image;
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    area.appendChild(img);
  }
  if (st.text) {
    const cap = document.createElement("div");
    cap.className = "sv-caption";
    cap.textContent = st.text;
    area.appendChild(cap);
  }
  $("svReplyInput").value = "";
  $("storyViewerModal").hidden = false;

  clearInterval(storyViewerTimer);
  let pct = 0;
  $("storyProgressFill").style.width = "0%";
  storyViewerTimer = setInterval(() => {
    pct += 2;
    $("storyProgressFill").style.width = `${pct}%`;
    if (pct >= 100) showStoryAtIndex(activeStoryIndex + 1);
  }, 110);
}

function openStoryViewer(storyId) {
  const idx = orderedStories.findIndex(s => s.id === storyId);
  showStoryAtIndex(idx >= 0 ? idx : 0);
}

/* ================= CREATE POST SHEET (COLORED STATUS + PHOTO + POLL) ================= */
function syncCreatePostCanvas() {
  const box = $("cpCanvasBox");
  const hasPoll = !$("pollBuilderBox").hidden;
  const useColored = Boolean(postBg && !postImageData && !hasPoll);
  box.classList.toggle("colored", useColored);
  box.style.background = useColored ? postBg : "";
  $("postBgSwatches").innerHTML = POST_BGS.map((g, i) => `
    <button type="button" class="post-bg-dot ${postBg === g ? "active" : ""}" data-post-bg="${i}"
      style="background:${g || "var(--panel-alt)"}" aria-label="${g ? "রঙিন ব্যাকগ্রাউন্ড" : "সাধারণ"}"></button>
  `).join("");
}

function clearPollBuilder() {
  $("pollBuilderBox").hidden = true;
  ["pollOpt1", "pollOpt2", "pollOpt3", "pollOpt4"].forEach(id => { $(id).value = ""; });
  syncCreatePostCanvas();
}

function openCreatePostModal(keepMedia = false) {
  if (!me) return;
  if (!keepMedia) {
    postImageData = null;
    $("postImgPreviewWrap").hidden = true;
  }
  $("postPrivacy").value = localStorage.getItem(DEF_PRIVACY_KEY) || "public";
  $("cpAvatar").innerHTML = avatar(me.name, me.uid, "", me.photo);
  $("cpName").innerHTML = `${esc(me.name)}${userBadgesHtml(me)}`;
  syncCreatePostCanvas();
  $("createPostModal").hidden = false;
  if (!keepMedia) setTimeout(() => $("postText").focus(), 60);
}

async function publishPost() {
  const text = $("postText").value.trim();
  const pollOpts = $("pollBuilderBox").hidden
    ? []
    : ["pollOpt1", "pollOpt2", "pollOpt3", "pollOpt4"].map(id => $(id).value.trim()).filter(Boolean);

  if (!$("pollBuilderBox").hidden && pollOpts.length < 2) {
    return toast("পোল তৈরি করতে কমপক্ষে ২টি অপশন দিন");
  }
  if (!text && !postImageData && !pollOpts.length) {
    return toast("পোস্টে কিছু লিখুন অথবা ছবি যোগ করুন");
  }

  $("publishPostBtn").disabled = true;
  try {
    const ref = db.ref("posts").push();
    const payload = {
      id: ref.key,
      uid: me.uid,
      text,
      image: postImageData || null,
      bg: (!postImageData && !pollOpts.length && postBg) ? postBg : "",
      feeling: postFeeling || "",
      privacy: $("postPrivacy").value || "public",
      createdAt: SV,
      reactions: {},
      comments: {}
    };
    if (pollOpts.length >= 2) {
      payload.poll = { options: pollOpts.map(o => ({ text: o, votes: {} })) };
    }
    await ref.set(payload);

    $("postText").value = "";
    postImageData = null;
    postFeeling = "";
    postBg = "";
    clearPollBuilder();
    $("postImgPreviewWrap").hidden = true;
    $("postExtrasBar").hidden = true;
    $("feelingPicker").hidden = true;
    $("createPostModal").hidden = true;
    toast("আপনার পোস্ট প্রকাশিত হয়েছে");
  } catch (err) {
    toast(dbErrorMsg(err, "পোস্ট প্রকাশ করা যায়নি", "Failed to publish post"));
  } finally {
    $("publishPostBtn").disabled = false;
  }
}

/* ================= COMPACT FACEBOOK FEED & COMMENTS SHEET ================= */
function renderPollHtml(p) {
  const opts = p.poll?.options;
  if (!Array.isArray(opts) || !opts.length) return "";
  const totalVotes = opts.reduce((s, o) => s + Object.keys(o.votes || {}).length, 0);
  return `
    <div class="fb-poll-box">
      ${opts.map((o, idx) => {
        const count = Object.keys(o.votes || {}).length;
        const pct = totalVotes ? Math.round((count / totalVotes) * 100) : 0;
        const voted = Boolean(o.votes && o.votes[me.uid]);
        return `
          <button type="button" class="fb-poll-opt ${voted ? "voted" : ""}" data-vote-post="${esc(p.id)}" data-vote-idx="${idx}">
            <span class="fb-poll-fill" style="width:${pct}%"></span>
            <span class="fb-poll-label">${voted ? "✓ " : ""}${esc(o.text)}</span>
            <span class="fb-poll-pct">${totalVotes ? `${pct}%` : "ভোট দিন"}</span>
          </button>`;
      }).join("")}
      <div class="fb-poll-total">মোট ভোট: ${totalVotes}</div>
    </div>`;
}

function renderPostCard(p) {
  const u = allUsersMap[p.uid] || { name: t("ইউজার", "User"), uid: p.uid };
  const reacts = p.reactions || {};
  const myReact = reacts[me.uid];
  const myReactObj = POST_REACTIONS.find(r => r.id === myReact);
  const reactValues = Object.values(reacts);
  const totalReacts = reactValues.length;
  const topEmojis = [...new Set(reactValues.map(id => POST_REACTIONS.find(r => r.id === id)?.emoji).filter(Boolean))].slice(0, 3).join("");
  const commentsCount = Object.keys(p.comments || {}).length;
  const isSaved = Boolean(savedPostsMap[p.id]);
  const privLabel = p.privacy === "friends" ? t("বন্ধু", "Friends") : p.privacy === "onlyme" ? t("শুধু আমি", "Only me") : t("পাবলিক", "Public");
  const canDelete = p.uid === me.uid || isAdmin();
  const canEdit = p.uid === me.uid && !p.sharedPost;

  const sharedHtml = p.sharedPost ? `
    <div class="shared-embed-card">
      <div class="shared-embed-body">
        <div class="shared-embed-author">${esc(p.sharedPost.authorName)}</div>
        <p class="shared-embed-text">${esc(p.sharedPost.text || "")}</p>
      </div>
      ${p.sharedPost.image ? `<img class="fb-post-photo" src="${esc(p.sharedPost.image)}" alt="" referrerpolicy="no-referrer" decoding="async" loading="lazy">` : ""}
    </div>` : "";

  const isColoredStatus = Boolean(p.bg && !p.image && !p.poll && p.text);
  const bodyHtml = isColoredStatus
    ? `<div class="fb-colored-post" style="background:${esc(p.bg)}">${esc(p.text)}</div>`
    : `${p.text ? `<p class="fb-post-text">${esc(p.text)}</p>` : ""}`;

  return `
    <article class="fb-post-card" data-post-id="${esc(p.id)}">
      <header class="fb-post-head">
        <div class="post-author-row" data-open-user="${esc(u.uid)}">
          ${avatar(u.name, u.uid, "", u.photo, Boolean(presenceMap[u.uid]?.online) && !u.hideOnline)}
          <div class="post-author-meta">
            <div class="post-author-line">
              ${esc(u.name)}${userBadgesHtml(u)}
              ${p.feeling ? `<span class="post-feeling-inline">— ${esc(p.feeling)}</span>` : ""}
            </div>
            <div class="post-sub-meta">
              <span>${timeAgo(p.createdAt)}</span>
              ${p.editedAt ? `<span aria-hidden="true">·</span><span>${t("(এডিটেড)", "(edited)")}</span>` : ""}
              <span aria-hidden="true">·</span>
              <span>${privLabel}</span>
            </div>
          </div>
        </div>
        <div class="post-head-actions">
          ${canEdit ? `<button type="button" class="icon-btn" data-edit-post="${esc(p.id)}" title="${t("এডিট", "Edit")}">✏️</button>` : ""}
          <button type="button" class="icon-btn" data-save-post="${esc(p.id)}" title="${isSaved ? t("সংরক্ষিত", "Saved") : t("সেভ করুন", "Save")}">${isSaved ? "🔖" : "🏷️"}</button>
          ${p.uid !== me.uid ? `<button type="button" class="icon-btn" data-report-post="${esc(p.id)}" title="${t("রিপোর্ট", "Report")}">🚩</button>` : ""}
          ${canDelete ? `<button type="button" class="icon-btn" data-delete-post="${esc(p.id)}" title="${t("মুছুন", "Delete")}">🗑️</button>` : ""}
        </div>
      </header>

      ${bodyHtml}
      ${p.image ? `<img class="fb-post-photo" src="${esc(p.image)}" alt="Post media" data-lightbox="${esc(p.image)}" referrerpolicy="no-referrer" decoding="async" loading="lazy">` : ""}
      ${renderPollHtml(p)}
      ${sharedHtml}

      <div class="fb-post-stats">
        <span>${totalReacts ? `${topEmojis} ${totalReacts}` : t("কোনো রিয়্যাক্ট নেই", "No reactions yet")}</span>
        <button type="button" class="fb-stats-link" data-open-comments="${esc(p.id)}">${commentsCount} ${t("টি কমেন্ট", "comments")}</button>
      </div>

      <div class="fb-post-actions">
        <div class="react-dock-wrap">
          <div class="react-picker-popover" id="rpop-${esc(p.id)}" hidden>
            ${POST_REACTIONS.map(r => `<button type="button" class="react-choice" data-react-post="${esc(p.id)}" data-react-id="${r.id}" title="${r.label}">${r.emoji}</button>`).join("")}
          </div>
          <button type="button" class="post-act-btn ${myReact ? "reacted" : ""}" data-like-toggle="${esc(p.id)}">
            <span>${myReactObj ? myReactObj.emoji : "👍"}</span>
            <span>${myReactObj ? myReactObj.label : t("লাইক", "Like")}</span>
          </button>
        </div>
        <button type="button" class="post-act-btn" data-open-comments="${esc(p.id)}">💬 ${t("কমেন্ট", "Comment")}</button>
        <button type="button" class="post-act-btn" data-open-share="${esc(p.id)}">↗️ ${t("শেয়ার", "Share")}</button>
      </div>
    </article>`;
}

function renderPostsInto(box, list, emptyMsg) {
  if (!box) return;
  box.innerHTML = list.length
    ? list.map(renderPostCard).join("")
    : `<div class="panel-block" style="margin:10px 12px;text-align:center;color:var(--text-muted)">${emptyMsg}</div>`;
}

function renderFeed() {
  const box = $("postsList");
  if (!box || !me) return;
  const list = Object.values(postsMap)
    .filter(p => {
      if (blockedMap[p.uid]) return false;
      if (!isAdmin()) {
        if (p.privacy === "onlyme" && p.uid !== me.uid) return false;
        if (p.privacy === "friends" && p.uid !== me.uid && !friendsMap[p.uid]) return false;
      }
      if (feedFilter === "friends") return p.uid === me.uid || Boolean(friendsMap[p.uid]);
      if (feedFilter === "photos") return Boolean(p.image);
      if (feedFilter === "saved") return Boolean(savedPostsMap[p.id]);
      return true;
    })
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  renderPostsInto(box, list, t("এই ফিল্টারে এখনো কোনো পোস্ট নেই। প্রথম পোস্টটি আপনিই করুন!", "No posts in this filter yet. Create the first post!"));
}

function renderMyTimeline() {
  const box = $("myTimelinePosts");
  if (!box || !me) return;
  const mine = Object.values(postsMap)
    .filter(p => p.uid === me.uid)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  renderPostsInto(box, mine, "আপনার কোনো পোস্ট নেই। ফিড থেকে একটি পোস্ট করুন।");
}

function renderCommentsModal() {
  const p = postsMap[activeCommentPostId];
  const listEl = $("cmList");
  if (!p || !listEl) return;
  const commentsArr = Object.entries(p.comments || {})
    .map(([key, val]) => ({ ...val, id: val.id || key }))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

  listEl.innerHTML = commentsArr.length
    ? commentsArr.map(c => {
        const cu = allUsersMap[c.uid] || { name: "ইউজার", uid: c.uid };
        const canDel = c.uid === me.uid || p.uid === me.uid || isAdmin();
        return `
          <div class="comment-item">
            ${avatar(cu.name, cu.uid, "sm", cu.photo)}
            <div class="comment-bubble">
              <b>${esc(cu.name)}${userBadgesHtml(cu)}</b>
              <p>${esc(c.text)}</p>
              <span class="comment-time">
                ${timeAgo(c.createdAt)}
                ${canDel ? `<button type="button" class="comment-del-btn" data-del-comment="${esc(c.id)}">মুছুন</button>` : ""}
              </span>
            </div>
          </div>`;
      }).join("")
    : `<div class="muted-sub" style="text-align:center;padding:28px 10px;">এখনো কোনো কমেন্ট নেই। প্রথম কমেন্টটি আপনি করুন!</div>`;
}

function openCommentsModal(pid) {
  if (!postsMap[pid]) return;
  activeCommentPostId = pid;
  $("cmMyAvatar").innerHTML = avatar(me.name, me.uid, "sm", me.photo);
  $("cmInput").value = commentDrafts[pid] || "";
  renderCommentsModal();
  $("commentsModal").hidden = false;
  setTimeout(() => $("cmInput").focus(), 60);
}

async function createNotification(toUid, type, text, targetId = "") {
  if (!toUid || toUid === me.uid) return;
  await db.ref("notifications/" + toUid).push().set({
    fromUid: me.uid, type, text, targetId, read: false, createdAt: SV
  });
}

/* ================= FRIENDS & DISCOVERY ================= */
function renderFriendsView() {
  if (!me) return;
  const q = ($("friendSearchInput")?.value || "").trim().toLowerCase();

  const reqUids = Object.keys(reqInMap);
  $("friendRequestsSection").hidden = reqUids.length === 0;
  $("reqCountText").textContent = reqUids.length ? `(${reqUids.length})` : "";
  $("friendRequestsGrid").innerHTML = reqUids.map(uid => {
    const u = allUsersMap[uid];
    if (!u) return "";
    return `
      <div class="person-card">
        <div class="person-top" data-open-user="${esc(u.uid)}">
          ${avatar(u.name, u.uid, "", u.photo)}
          <div><b>${esc(u.name)}${userBadgesHtml(u)}</b><span>${esc(u.city || "#" + u.chatId)}</span></div>
        </div>
        <div class="person-actions">
          <button type="button" class="primary" data-accept-req="${esc(u.uid)}">${t("গ্রহণ করুন", "Accept")}</button>
          <button type="button" class="secondary-btn" data-decline-req="${esc(u.uid)}">${t("বাতিল", "Decline")}</button>
        </div>
      </div>`;
  }).join("");

  const others = Object.values(allUsersMap).filter(u => {
    if (u.uid === me.uid || blockedMap[u.uid]) return false;
    if (!q) return true;
    return (u.name || "").toLowerCase().includes(q)
      || String(u.chatId || "").includes(q)
      || (isAdmin() && ((u.phone || "").includes(q) || (u.email || "").toLowerCase().includes(q)));
  });

  const friends = others.filter(u => friendsMap[u.uid]);
  const discover = others.filter(u => !friendsMap[u.uid] && !reqInMap[u.uid]);

  $("friendsCountText").textContent = `(${friends.length})`;
  $("allFriendsGrid").innerHTML = friends.length ? friends.map(u => `
    <div class="person-card">
      <div class="person-top" data-open-user="${esc(u.uid)}">
        ${avatar(u.name, u.uid, "", u.photo, Boolean(presenceMap[u.uid]?.online) && !u.hideOnline)}
        <div><b>${esc(u.name)}${userBadgesHtml(u)}</b><span>${esc(u.work || u.city || "#" + u.chatId)}</span></div>
      </div>
      <div class="person-actions">
        <button type="button" class="primary" data-open-chat="${esc(u.uid)}">${t("মেসেজ", "Message")}</button>
        <button type="button" class="secondary-btn" data-open-user="${esc(u.uid)}">${t("প্রোফাইল", "Profile")}</button>
      </div>
    </div>`).join("")
    : `<div style="color:var(--text-muted)">${t("কোনো বন্ধু পাওয়া যায়নি।", "No friends found.")}</div>`;

  $("peopleDiscoverGrid").innerHTML = discover.length ? discover.map(u => {
    const sent = Boolean(reqOutMap[u.uid]);
    return `
      <div class="person-card">
        <div class="person-top" data-open-user="${esc(u.uid)}">
          ${avatar(u.name, u.uid, "", u.photo)}
          <div><b>${esc(u.name)}${userBadgesHtml(u)}</b><span>${esc(u.work || u.city || "#" + u.chatId)}</span></div>
        </div>
        <div class="person-actions">
          ${sent
            ? `<button type="button" class="secondary-btn" data-cancel-req="${esc(u.uid)}">${t("রিকোয়েস্ট বাতিল", "Cancel Request")}</button>`
            : `<button type="button" class="primary" data-send-req="${esc(u.uid)}">${t("বন্ধু যোগ করুন", "Add Friend")}</button>`}
          <button type="button" class="secondary-btn" data-open-chat="${esc(u.uid)}">${t("মেসেজ", "Message")}</button>
        </div>
      </div>`;
  }).join("")
    : `<div style="color:var(--text-muted)">${t("নতুন কোনো সাজেশন নেই।", "No new suggestions.")}</div>`;
}

async function sendFriendRequest(toUid) {
  const target = allUsersMap[toUid];
  if (target?.reqPrivacy === "none" && !isAdmin()) {
    return toast(t("এই ইউজার ফ্রেন্ড রিকোয়েস্ট গ্রহণ করছেন না", "This user is not accepting friend requests"));
  }
  await db.ref(`friendRequests/${toUid}/${me.uid}`).set({ from: me.uid, createdAt: SV });
  await db.ref(`sentRequests/${me.uid}/${toUid}`).set(true);
  await createNotification(toUid, "friend_request", `${me.name} আপনাকে ফ্রেন্ড রিকোয়েস্ট পাঠিয়েছেন`);
  toast(t("ফ্রেন্ড রিকোয়েস্ট পাঠানো হয়েছে", "Friend request sent"));
}

async function acceptFriendRequest(fromUid) {
  await db.ref(`friends/${me.uid}/${fromUid}`).set(true);
  await db.ref(`friends/${fromUid}/${me.uid}`).set(true);
  await db.ref(`friendRequests/${me.uid}/${fromUid}`).remove();
  await db.ref(`sentRequests/${fromUid}/${me.uid}`).remove();
  await createNotification(fromUid, "friend_accept", `${me.name} আপনার ফ্রেন্ড রিকোয়েস্ট গ্রহণ করেছেন`);
  toast("এখন আপনারা বন্ধু");
}

async function declineFriendRequest(fromUid) {
  await db.ref(`friendRequests/${me.uid}/${fromUid}`).remove();
  await db.ref(`sentRequests/${fromUid}/${me.uid}`).remove();
  toast("রিকোয়েস্ট বাতিল করা হয়েছে");
}

/* ================= NOTIFICATIONS ================= */
function renderNotifications() {
  const box = $("notificationsList");
  if (!box) return;
  const list = Object.entries(notificationsMap)
    .map(([id, n]) => ({ ...n, id }))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  if (!list.length) {
    box.innerHTML = `<div class="panel-block" style="text-align:center;color:var(--text-muted)">${t("এখনো কোনো নোটিফিকেশন নেই।", "No notifications yet.")}</div>`;
    return;
  }

  box.innerHTML = list.map(n => {
    const u = allUsersMap[n.fromUid] || { name: "UCABOOK", uid: n.fromUid || "sys" };
    return `
      <button type="button" class="notif-row ${n.read ? "" : "unread"}" data-notif-id="${esc(n.id)}" data-notif-type="${esc(n.type || "")}">
        ${avatar(u.name, u.uid, "", u.photo)}
        <div class="notif-body">
          <p>${esc(n.text)}</p>
          <time>${timeAgo(n.createdAt)}</time>
        </div>
      </button>`;
  }).join("");
}

/* ================= MESSENGER & NOTES ================= */
function getActiveNote(uid) {
  const n = notesMap[uid];
  if (!n || !n.text) return null;
  if (Date.now() - (Number(n.createdAt) || 0) > NOTE_TTL_MS) return null;
  return n;
}

function openNoteModal() {
  if (!me) return;
  const myNote = getActiveNote(me.uid);
  $("nmInput").value = myNote ? myNote.text : "";
  $("nmBubblePreview").textContent = myNote ? myNote.text : "কী ভাবছেন এখন?";
  $("nmDeleteBtn").hidden = !myNote;
  $("nmPresets").innerHTML = NOTE_PRESETS.map(p =>
    `<button type="button" class="feeling-btn" data-note-preset="${esc(p)}">${esc(p)}</button>`
  ).join("");
  $("noteModal").hidden = false;
  setTimeout(() => $("nmInput").focus(), 60);
}

function loadRecent() {
  if (recentRef) recentRef.off();
  recentRef = db.ref("userChats/" + me.uid);
  recentRef.on("value", s => {
    const arr = [];
    s.forEach(x => { arr.push({ ...x.val() }); });
    arr.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    recentList = arr;
    updateBadges();
    if (currentView === "messenger") {
      renderRecent();
      renderStoryStrip();
    }
  });
}

function renderStoryStrip() {
  const strip = $("storyStrip");
  if (!strip || !me) return;

  const myNote = getActiveNote(me.uid);
  const myTile = `
    <div class="note-user-item" data-open-note-modal="1">
      <div class="note-thought-bubble ${myNote ? "" : "empty-note"}">${esc(myNote ? myNote.text : t("+ নোট...", "+ Note..."))}</div>
      ${avatar(me.name, me.uid, "", me.photo, !me.hideOnline)}
      <span class="story-name">${t("আপনার নোট", "Your Note")}</span>
    </div>`;

  const seen = new Set([me.uid]);
  const peers = [];
  for (const c of recentList) {
    if (!seen.has(c.uid)) {
      seen.add(c.uid);
      peers.push(allUsersMap[c.uid] || c);
    }
  }
  for (const u of Object.values(allUsersMap)) {
    if (!seen.has(u.uid) && (friendsMap[u.uid] || getActiveNote(u.uid))) {
      seen.add(u.uid);
      peers.push(u);
    }
  }
  peers.sort((a, b) => (getActiveNote(b.uid) ? 1 : 0) - (getActiveNote(a.uid) ? 1 : 0));

  const peerTiles = peers.map(u => {
    const note = getActiveNote(u.uid);
    return `
      <div class="note-user-item" data-open-chat="${esc(u.uid)}" ${note ? `data-note-reply="${esc(note.text)}"` : ""}>
        ${note ? `<div class="note-thought-bubble">${esc(note.text)}</div>` : ""}
        ${avatar(u.name, u.uid, "", u.photo, Boolean(presenceMap[u.uid]?.online) && !u.hideOnline)}
        <span class="story-name">${esc((u.name || "").split(" ")[0])}</span>
      </div>`;
  }).join("");

  strip.hidden = false;
  strip.innerHTML = myTile + peerTiles;
}

function renderRecent() {
  const box = $("recent");
  if (!box) return;
  if (!recentList.length) {
    box.innerHTML = `<div style="text-align:center; padding:30px; color:var(--text-muted); font-size:0.86rem">এখনো কোনো চ্যাট নেই।<br>বন্ধু খুঁজুন বা আইডি দিয়ে সার্চ করুন।</div>`;
    return;
  }
  box.innerHTML = recentList.map(c => {
    const unread = c.unread && active?.uid !== c.uid ? `<span class="badge-unread">${c.unread}</span>` : "";
    const u = allUsersMap[c.uid] || c;
    return `
      <div class="chat-card ${active?.uid === c.uid ? "active" : ""}" data-open-chat="${esc(c.uid)}">
        ${avatar(u.name || c.name, c.uid, "", u.photo || c.photo, Boolean(presenceMap[c.uid]?.online) && !u.hideOnline)}
        <div class="chat-card-info">
          <div class="chat-top-row">
            <b>${esc(u.name || c.name || "ইউজার")}${userBadgesHtml(u)}</b>
            <time>${c.updatedAt ? timeOf(c.updatedAt) : ""}</time>
          </div>
          <span class="chat-last-msg">${esc(c.lastMessage || "কথা শুরু করুন…")}</span>
        </div>
        ${unread}
      </div>`;
  }).join("");
}

async function searchMessengerUsers() {
  const q = $("search").value.trim().toLowerCase(), box = $("searchResults");
  box.innerHTML = "";
  if (!q) return;

  const matched = Object.values(allUsersMap).filter(u => {
    if (u.uid === me.uid || blockedMap[u.uid]) return false;
    return (u.name || "").toLowerCase().includes(q)
      || String(u.chatId || "").includes(q)
      || (isAdmin() && ((u.phone || "").includes(q) || (u.email || "").toLowerCase().includes(q)));
  }).slice(0, 8);

  if (!matched.length) {
    box.innerHTML = `<div style="padding:8px;font-size:0.82rem;color:var(--text-muted)">${t("কোনো ইউজার পাওয়া যায়নি", "No user found")}</div>`;
    return;
  }
  box.innerHTML = matched.map(u => `
    <div class="chat-card" data-open-chat="${esc(u.uid)}">
      ${avatar(u.name, u.uid, "", u.photo)}
      <div class="chat-card-info">
        <b>${esc(u.name)}${userBadgesHtml(u)}</b>
        <span class="chat-last-msg">${esc(isAdmin() ? (u.phone || u.email || ("#" + u.chatId)) : (u.work || u.city || ("#" + u.chatId)))}</span>
      </div>
    </div>`).join("");
}

async function openChat(uid, noteReplyText = "") {
  try {
    const u = allUsersMap[uid] || (await db.ref("users/" + uid).once("value")).val();
    if (!u) return toast(t("প্রোফাইল লোড হয়নি", "Profile failed to load"));
    if (blockedMap[uid]) return toast(t("আপনি এই ইউজারকে ব্লক করেছেন", "You blocked this user"));
    const peerBlockedMe = (await db.ref(`blockedUsers/${uid}/${me.uid}`).once("value")).val();
    if (peerBlockedMe && !isAdmin()) return toast(t("এই ইউজারকে মেসেজ পাঠানো যাবে না", "Cannot message this user"));
    if (u.msgPrivacy === "friends" && !friendsMap[uid] && !isAdmin()) {
      return toast(t("শুধুমাত্র বন্ধুরা এই ইউজারকে মেসেজ পাঠাতে পারবেন", "Only friends can message this user"));
    }

    active = u;
    switchView("messenger");
    clearChatSubs();

    $("convo").hidden = false;
    $("viewMessenger").classList.add("chat-open");
    $("mainTopbar").hidden = true;
    $("mobileBottomNav").hidden = true;
    $("chatThemeDrawer").hidden = true;
    $("emojiPanel").hidden = true;
    $("pinnedMsgBar").hidden = true;
    currentPinnedMsg = null;

    if (noteReplyText) {
      replyTo = { name: `${u.name.split(" ")[0]}-এর নোট`, text: noteReplyText };
      $("replyName").textContent = replyTo.name;
      $("replyText").textContent = replyTo.text;
      $("replyBar").hidden = false;
    } else {
      hideReply();
    }

    $("headName").innerHTML = `${esc(u.name)}${userBadgesHtml(u)}`;
    $("headAvatar").innerHTML = avatar(u.name, u.uid, "", u.photo, Boolean(presenceMap[u.uid]?.online) && !u.hideOnline);
    $("headStatus").textContent = t("সংযুক্ত হচ্ছে…", "Connecting…");

    const savedChatTheme = localStorage.getItem(`rikuu_ct_${cid(me.uid, u.uid)}`) || "default";
    $("convo").setAttribute("data-chat-theme", savedChatTheme);

    watchStatus();
    watchTyping();
    watchPinnedMessage();
    listenMessages();
    clearUnread(uid);
    renderRecent();
    updateSendBtnIcon();
    $("msg").focus();
  } catch (e) {
    toast(e.message);
  }
}

function clearUnread(uid) {
  if (!me) return;
  db.ref(`userChats/${me.uid}/${uid}/unread`).set(0).catch(() => {});
}

function watchStatus() {
  listenChat(db.ref("presence/" + active.uid), "value", s => {
    const p = s.val() || {};
    $("headStatus").innerHTML = (p.online && !active.hideOnline)
      ? '<span class="status-dot-on">এখন অ্যাক্টিভ</span>'
      : "শেষ দেখা: " + (p.lastSeen ? timeOf(p.lastSeen) : "কিছুক্ষণ আগে");
  });
}

function watchTyping() {
  listenChat(db.ref(`typing/${cid(me.uid, active.uid)}/${active.uid}`), "value", s => {
    $("typing").hidden = !s.val();
  });
}

function watchPinnedMessage() {
  const key = cid(me.uid, active.uid);
  listenChat(db.ref("pinnedMsgs/" + key), "value", s => {
    currentPinnedMsg = s.val();
    if (!currentPinnedMsg || !currentPinnedMsg.text) {
      $("pinnedMsgBar").hidden = true;
      return;
    }
    $("pinnedMsgText").textContent = currentPinnedMsg.text;
    $("pinnedMsgBar").hidden = false;
  });
}

function sendTyping() {
  if (!active || !me) return;
  const ref = db.ref(`typing/${cid(me.uid, active.uid)}/${me.uid}`);
  if (!typingOn || Date.now() - lastTypingSet > 2500) {
    typingOn = true;
    lastTypingSet = Date.now();
    ref.set(Date.now()).catch(() => {});
    ref.onDisconnect().remove();
  }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    ref.remove().catch(() => {});
    typingOn = false;
  }, 2500);
}

function listenMessages() {
  const key = cid(me.uid, active.uid);
  cache = {};
  forceScroll = true;
  $("messages").innerHTML = '<div style="margin:auto;color:var(--text-muted)">মেসেজ লোড হচ্ছে…</div>';
  const ref = db.ref("messages/" + key).limitToLast(150);

  listenChat(ref, "child_added", s => {
    const m = { key: s.key, ...(s.val() || {}) };
    cache[s.key] = m;
    if (m.senderId !== me.uid && !m.seenAt) {
      db.ref(`messages/${key}/${s.key}/seenAt`).set(SV).catch(() => {});
    }
    renderMessages();
  });
  listenChat(ref, "child_changed", s => { cache[s.key] = { key: s.key, ...(s.val() || {}) }; renderMessages(); });
  listenChat(ref, "child_removed", s => { delete cache[s.key]; renderMessages(); });
}

function renderMessages() {
  const box = $("messages");
  const nearBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 120;
  const list = Object.values(cache).sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  if (!list.length) {
    box.innerHTML = '<div style="margin:auto;text-align:center;color:var(--text-muted);font-size:0.9rem">👋 কোনো মেসেজ নেই!<br>হ্যালো লিখে কথা বলা শুরু করুন।</div>';
    return;
  }

  let html = "", lastDay = "";
  for (const m of list) {
    const day = dayLabel(m.createdAt);
    if (day !== lastDay) { html += `<div class="day-divider">${day}</div>`; lastDay = day; }

    const mine = m.senderId === me.uid;
    const media = m.image ? `<img class="msg-media" src="${esc(m.image)}" alt="ছবি" data-lightbox="${esc(m.image)}" referrerpolicy="no-referrer" decoding="async">` : "";
    const voice = m.type === "voice" ? `<div class="audio-capsule"><audio controls src="${esc(m.audio)}"></audio></div>` : "";
    const text = m.text ? `<p>${esc(m.text)}</p>` : "";
    const quote = m.replyTo ? `<div class="quote-box"><b>${esc(m.replyTo.name)}</b>: ${esc(m.replyTo.text)}</div>` : "";
    const reacts = m.reactions ? `<div class="react-pill">${Object.values(m.reactions).join(" ")}</div>` : "";
    const tick = mine ? `<span class="tick ${m.seenAt ? "seen" : ""}">${m.seenAt ? "✓✓" : "✓"}</span>` : "";

    html += `
      <div class="msg-row ${mine ? "mine" : "theirs"}" data-msg-key="${esc(m.key)}">
        <div class="msg-bubble" data-dbl-react="${esc(m.key)}">
          ${quote}${media}${voice}${text}
          <div class="msg-meta">
            <time>${timeOf(m.createdAt)}</time>
            ${tick}
          </div>
        </div>
        ${reacts}
        <div class="msg-hover-tools">
          <button type="button" class="msg-tool-mini" data-reply-msg="${esc(m.key)}">${t("রিপ্লাই", "Reply")}</button>
          <button type="button" class="msg-tool-mini" data-heart-msg="${esc(m.key)}">❤️</button>
          ${m.text ? `<button type="button" class="msg-tool-mini" data-copy-msg="${esc(m.key)}">${t("কপি", "Copy")}</button>` : ""}
          <button type="button" class="msg-tool-mini" data-pin-msg="${esc(m.key)}">📌 ${t("পিন", "Pin")}</button>
          ${mine || isAdmin() ? `<button type="button" class="msg-tool-mini" data-del-msg="${esc(m.key)}">${t("মুছুন", "Delete")}</button>` : ""}
        </div>
      </div>`;
  }

  box.innerHTML = html;
  if (forceScroll || nearBottom) {
    box.scrollTop = box.scrollHeight;
    forceScroll = false;
  }
}

function updateSendBtnIcon() {
  const sendBtn = $("send");
  const msgInput = $("msg");
  if (!sendBtn || !msgInput) return;
  const hasText = Boolean(msgInput.value.trim());
  if (hasText) {
    sendBtn.title = t("পাঠান", "Send");
    sendBtn.innerHTML = `<svg class="icon" viewBox="0 0 24 24"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>`;
  } else {
    sendBtn.title = "👍";
    sendBtn.innerHTML = `<span style="font-size:1.15rem;line-height:1;">👍</span>`;
  }
}

function hideReply() {
  replyTo = null;
  $("replyBar").hidden = true;
}

async function quickHeartReact(key) {
  if (!active || !key) return;
  const ref = db.ref(`messages/${cid(me.uid, active.uid)}/${key}/reactions/${me.uid}`);
  const snap = (await ref.once("value")).val();
  if (snap === "❤️") ref.remove();
  else ref.set("❤️");
}

async function sendMessage(customText) {
  const input = $("msg");
  const text = (customText !== undefined ? customText : input.value).trim();
  if (!text || !active) return;
  if (customText === undefined) {
    input.value = "";
    input.style.height = "auto";
    updateSendBtnIcon();
  }

  const peer = active;
  const key = cid(me.uid, peer.uid);
  const data = { senderId: me.uid, receiverId: peer.uid, text, type: "text", createdAt: SV };
  if (replyTo) { data.replyTo = replyTo; hideReply(); }

  forceScroll = true;
  try {
    const pushed = db.ref("messages/" + key).push();
    await pushed.set(data);
    await Promise.all([
      db.ref(`userChats/${me.uid}/${peer.uid}`).update({ uid: peer.uid, name: peer.name, chatId: peer.chatId, photo: peer.photo || null, lastMessage: text, updatedAt: SV }),
      db.ref(`userChats/${peer.uid}/${me.uid}`).update({ uid: me.uid, name: me.name, chatId: me.chatId, photo: me.photo || null, lastMessage: text, updatedAt: SV })
    ]);
    db.ref(`userChats/${peer.uid}/${me.uid}/unread`).transaction(v => (v || 0) + 1);

    if (peer.isBot) {
      simulateDemoReply(peer, text, pushed.key);
    }
  } catch (err) {
    toast(dbErrorMsg(err, "মেসেজ পাঠানো যায়নি", "Failed to send message"));
  }
}

function simulateDemoReply(peer, userText, sentMsgKey) {
  const key = cid(me.uid, peer.uid);
  setTimeout(() => {
    db.ref(`messages/${key}/${sentMsgKey}/seenAt`).set(Date.now()).catch(() => {});
    db.ref(`typing/${key}/${peer.uid}`).set(Date.now()).catch(() => {});
  }, 450);

  setTimeout(async () => {
    db.ref(`typing/${key}/${peer.uid}`).remove().catch(() => {});
    const replies = [
      "দারুণ বলেছেন! আমি একটু পরেই কথা বলছি 😊",
      "একদম ঠিক! ফোনে চালাতে এখন অনেক স্মুথ লাগছে।",
      "অবশ্যই, আমি দেখছি বিষয়টা 👍",
      "হুম বুঝতে পেরেছি! কেমন চলছে সবকিছু?"
    ];
    let replyText = replies[Math.floor(Math.random() * replies.length)];
    if (/হ্যালো|সালাম|কেমন|hi|hello/i.test(userText)) {
      replyText = `হ্যালো ${me.name.split(" ")[0]}! ভালো আছি, আপনি কেমন আছেন? 😊`;
    }
    forceScroll = true;
    await db.ref("messages/" + key).push().set({
      senderId: peer.uid, receiverId: me.uid, text: replyText, type: "text", createdAt: Date.now()
    });
    await db.ref(`userChats/${me.uid}/${peer.uid}`).update({
      uid: peer.uid, name: peer.name, chatId: peer.chatId, photo: peer.photo || null, lastMessage: replyText, updatedAt: Date.now()
    });
  }, 1400);
}

/* ================= VOICE RECORDING ================= */
async function startRecording() {
  if (!active || !navigator.mediaDevices?.getUserMedia) return toast("এই ফোনে মাইক্রোফোন সমর্থিত নয়");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorder = new MediaRecorder(stream);
    recChunks = [];
    recorder.ondataavailable = e => recChunks.push(e.data);
    recorder.start();
    recStart = Date.now();
    $("recBar").hidden = false;
    recTimer = setInterval(() => {
      $("recTime").textContent = fmtDur(Math.floor((Date.now() - recStart) / 1000));
    }, 500);
  } catch (_) {
    toast("ভয়েস রেকর্ড করতে মাইক্রোফোনের অনুমতি দিন");
  }
}

function stopRecording(send) {
  if (!recorder) return;
  const rec = recorder; recorder = null;
  clearInterval(recTimer);
  rec.onstop = async () => {
    rec.stream.getTracks().forEach(t => t.stop());
    $("recBar").hidden = true;
    if (!send || !recChunks.length || !active) return;
    const peer = active;
    try {
      const blob = new Blob(recChunks, { type: "audio/webm" });
      const data = await blobToDataURL(blob);
      const key = cid(me.uid, peer.uid);
      forceScroll = true;
      await db.ref("messages/" + key).push().set({
        senderId: me.uid, receiverId: peer.uid, audio: data, type: "voice", createdAt: SV
      });
      await Promise.all([
        db.ref(`userChats/${me.uid}/${peer.uid}`).update({
          uid: peer.uid, name: peer.name, chatId: peer.chatId, photo: peer.photo || null, lastMessage: "🎤 ভয়েস মেসেজ", updatedAt: SV
        }),
        db.ref(`userChats/${peer.uid}/${me.uid}`).update({
          uid: me.uid, name: me.name, chatId: me.chatId, photo: me.photo || null, lastMessage: "🎤 ভয়েস মেসেজ", updatedAt: SV
        })
      ]);
      db.ref(`userChats/${peer.uid}/${me.uid}/unread`).transaction(v => (v || 0) + 1);
    } catch (err) {
      toast(dbErrorMsg(err, "ভয়েস মেসেজ পাঠানো যায়নি", "Failed to send voice message"));
    }
  };
  rec.stop();
}

/* ================= EDIT PROFILE MODAL ================= */
function openEditProfile() {
  pmPhoto = null;
  $("pmAvatar").innerHTML = avatar(me.name, me.uid, "big", me.photo);
  $("pmName").value = me.name || "";
  $("pmBio").value = me.bio || "";
  $("pmCity").value = me.city || "";
  $("pmWork").value = me.work || "";
  if ($("pmEducation")) $("pmEducation").value = me.education || "";
  if ($("pmRelation")) $("pmRelation").value = me.relation || "";
  if ($("pmGender")) $("pmGender").value = me.gender || "";
  if ($("pmBirthday")) $("pmBirthday").value = me.birthday || "";
  if ($("pmWebsite")) $("pmWebsite").value = me.website || "";
  $("pmId").textContent = "Chat ID: #" + me.chatId;
  setErr("pmErr");
  $("profileModal").hidden = false;
}

async function saveProfile() {
  const name = $("pmName").value.trim();
  const bio = $("pmBio").value.trim();
  const city = $("pmCity").value.trim();
  const work = $("pmWork").value.trim();
  const education = $("pmEducation") ? $("pmEducation").value.trim() : "";
  const relation = $("pmRelation") ? $("pmRelation").value : "";
  const gender = $("pmGender") ? $("pmGender").value : "";
  const birthday = $("pmBirthday") ? $("pmBirthday").value : "";
  const website = $("pmWebsite") ? $("pmWebsite").value.trim() : "";
  if (name.length < 2) return setErr("pmErr", t("সঠিক নাম লিখুন", "Please enter a valid name"));
  try {
    const upd = { name, bio, city, work, education, relation, gender, birthday, website };
    if (pmPhoto) upd.photo = pmPhoto;
    await db.ref("users/" + me.uid).update(upd);
    me = { ...me, ...upd };
    renderProfileHeaderUI();
    $("profileModal").hidden = true;
    toast(t("প্রোফাইল আপডেট হয়েছে", "Profile updated"));
  } catch (e) {
    setErr("pmErr", e.message);
  }
}

/* ================= CALLS (WEBRTC) ================= */
async function startCall(video) {
  if (!active || !me) return;
  const peer = active;
  $("callPeerAvatar").innerHTML = avatar(peer.name, peer.uid, "big", peer.photo);
  $("callName").textContent = peer.name;
  $("callTitle").textContent = video ? "ভিডিও কল করা হচ্ছে…" : "অডিও কল করা হচ্ছে…";
  $("callTimer").textContent = "00:00";
  $("call").hidden = false;

  try {
    if (navigator.mediaDevices?.getUserMedia) {
      localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video });
      $("localVideo").srcObject = localStream;
    }
  } catch (_) {
    toast("ক্যামেরা/মাইক অনুমতি না থাকায় সিমুলেটেড কল মোড চালু হয়েছে");
  }

  const ref = db.ref("calls").push();
  currentCall = { id: ref.key, ref, role: "caller" };
  if (localStream && typeof RTCPeerConnection !== "undefined") {
    pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
    pc.ontrack = e => { $("remoteVideo").srcObject = e.streams[0]; };
    pc.onicecandidate = e => { if (e.candidate) ref.child("callerCandidates").push(e.candidate.toJSON()); };
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await ref.set({ caller: me.uid, callee: peer.uid, video, offer: { type: offer.type, sdp: offer.sdp }, createdAt: SV });

    ref.on("value", async s => {
      const d = s.val();
      if (d?.answer && pc && !pc.currentRemoteDescription) {
        await pc.setRemoteDescription(new RTCSessionDescription(d.answer));
        $("callTitle").textContent = "সংযুক্ত";
        startCallTimer();
      }
    });
    ref.child("calleeCandidates").on("child_added", s => { if (pc && s.val()) pc.addIceCandidate(new RTCIceCandidate(s.val())).catch(() => {}); });
  }

  if (peer.isBot) {
    setTimeout(() => {
      if (!$("call").hidden) {
        $("callTitle").textContent = "সংযুক্ত (ডেমো কল)";
        startCallTimer();
      }
    }, 1400);
  }
}

function watchIncomingCalls() {
  if (callWatchRef) callWatchRef.off();
  callWatchRef = db.ref("calls").orderByChild("callee").equalTo(me.uid);
  callWatchRef.on("child_added", async s => {
    const d = s.val();
    if (!d || d.answer || incomingSeen.has(s.key)) return;
    incomingSeen.add(s.key);
    incomingCall = { id: s.key, ref: db.ref("calls/" + s.key), data: d };
    const u = allUsersMap[d.caller] || (await db.ref("users/" + d.caller).once("value")).val();
    $("incAvatar").innerHTML = avatar(u?.name || "User", d.caller, "big", u?.photo);
    $("incomingTitle").textContent = u?.name || "কল আসছে…";
    $("incomingText").textContent = d.video ? "ভিডিও কল আসছে…" : "অডিও কল আসছে…";
    $("incoming").hidden = false;
  });
}

async function acceptIncomingCall() {
  if (!incomingCall) return;
  const callData = incomingCall.data;
  const ref = incomingCall.ref;
  $("incoming").hidden = true;
  const caller = allUsersMap[callData.caller] || { name: "ইউজার", uid: callData.caller };
  $("callPeerAvatar").innerHTML = avatar(caller.name, caller.uid, "big", caller.photo);
  $("callName").textContent = caller.name;
  $("callTitle").textContent = "সংযুক্ত";
  $("call").hidden = false;
  currentCall = { id: incomingCall.id, ref, role: "callee" };

  try {
    if (navigator.mediaDevices?.getUserMedia) {
      localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: Boolean(callData.video) });
      $("localVideo").srcObject = localStream;
      pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
      pc.ontrack = e => { $("remoteVideo").srcObject = e.streams[0]; };
      pc.onicecandidate = e => { if (e.candidate) ref.child("calleeCandidates").push(e.candidate.toJSON()); };
      await pc.setRemoteDescription(new RTCSessionDescription(callData.offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await ref.update({ answer: { type: answer.type, sdp: answer.sdp } });
      ref.child("callerCandidates").on("child_added", s => { if (pc && s.val()) pc.addIceCandidate(new RTCIceCandidate(s.val())).catch(() => {}); });
    }
  } catch (_) {}
  startCallTimer();
}

function endCall() {
  if (currentCall?.ref) currentCall.ref.remove().catch(() => {});
  currentCall = null;
  incomingCall = null;
  if (pc) { pc.close(); pc = null; }
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  $("localVideo").srcObject = null;
  $("remoteVideo").srcObject = null;
  $("call").hidden = true;
  $("incoming").hidden = true;
  micMuted = false; camMuted = false;
  $("toggleMic").classList.remove("muted");
  $("toggleCam").classList.remove("muted");
  clearInterval(callTimerId);
}

function startCallTimer() {
  clearInterval(callTimerId);
  callStart = Date.now();
  callTimerId = setInterval(() => {
    $("callTimer").textContent = fmtDur(Math.floor((Date.now() - callStart) / 1000));
  }, 1000);
}

/* ================= GLOBAL SEARCH RENDERER ================= */
function runGlobalSearch() {
  const q = $("globalSearch").value.trim().toLowerCase();
  const panel = $("globalSearchPanel");
  if (!q) { panel.hidden = true; return; }

  const userHits = Object.values(allUsersMap).filter(u =>
    u.uid !== me?.uid && !blockedMap[u.uid] && (
      (u.name || "").toLowerCase().includes(q)
      || String(u.chatId || "").includes(q)
      || (isAdmin() && ((u.phone || "").includes(q) || (u.email || "").toLowerCase().includes(q)))
    )
  ).slice(0, 5);

  const postHits = Object.values(postsMap).filter(p =>
    (p.text || "").toLowerCase().includes(q) && (p.privacy !== "onlyme" || p.uid === me.uid || isAdmin())
  ).slice(0, 3);

  panel.hidden = false;
  if (!userHits.length && !postHits.length) {
    panel.innerHTML = `<div style="padding:10px;color:var(--text-muted);font-size:0.85rem;">কোনো ফলাফল পাওয়া যায়নি</div>`;
    return;
  }

  panel.innerHTML = [
    ...userHits.map(u => `
      <div class="chat-card" data-open-user="${esc(u.uid)}">
        ${avatar(u.name, u.uid, "sm", u.photo)}
        <div class="chat-card-info">
          <b>${esc(u.name)}${userBadgesHtml(u)}</b>
          <span class="chat-last-msg">${esc(u.work || u.city || ("#" + u.chatId))}</span>
        </div>
      </div>`),
    ...postHits.map(p => {
      const au = allUsersMap[p.uid] || { name: "পোস্ট" };
      return `
        <div class="chat-card" data-jump-post="${esc(p.id)}">
          ${avatar(au.name, au.uid, "sm", au.photo)}
          <div class="chat-card-info">
            <b>${esc(au.name)}-এর পোস্ট</b>
            <span class="chat-last-msg">${esc(p.text)}</span>
          </div>
        </div>`;
    })
  ].join("");
}

/* ================= LANGUAGE SWITCHER ================= */
function applyLanguage(lang, rerender = true) {
  appLang = lang === "en" ? "en" : "bn";
  try { localStorage.setItem(LANG_KEY, appLang); } catch (_) {}
  document.documentElement.lang = appLang;

  const setText = (id, bn, en) => { const el = $(id); if (el) el.textContent = t(bn, en); };
  const setPh = (id, bn, en) => { const el = $(id); if (el) el.placeholder = t(bn, en); };

  // Bottom navigation labels
  const navLabels = {
    feed: ["ফিড", "Feed"],
    friends: ["বন্ধু", "Friends"],
    messenger: ["মেসেজ", "Chats"],
    notifications: ["অ্যালার্ট", "Alerts"],
    profile: ["প্রোফাইল", "Profile"]
  };
  document.querySelectorAll(".m-nav-btn").forEach(btn => {
    const pair = navLabels[btn.dataset.view];
    const span = btn.querySelector("span:not(.nav-badge)");
    if (pair && span) span.textContent = t(pair[0], pair[1]);
  });

  // Feed & search
  setText("openComposerBtn", "আপনার মনে কী চলছে?", "What's on your mind?");
  setPh("globalSearch", "বন্ধু, নম্বর, জিমেইল বা পোস্ট খুঁজুন…", "Search friends, phone, Gmail or posts…");
  const filterLabels = {
    all: ["সব", "All"],
    friends: ["বন্ধু", "Friends"],
    photos: ["ছবি", "Photos"],
    saved: ["সেভড", "Saved"]
  };
  document.querySelectorAll(".filter-tab").forEach(tab => {
    const pair = filterLabels[tab.dataset.filter];
    if (pair) tab.textContent = t(pair[0], pair[1]);
  });

  // Friends, Messenger, Notifications, Profile headings
  const fHead = document.querySelector("#viewFriends .mobile-section-head h2");
  if (fHead) fHead.textContent = t("বন্ধুরা", "Friends");
  setPh("friendSearchInput", "নাম, নম্বর, জিমেইল বা আইডি…", "Name, phone, Gmail or ID…");
  const mHead = document.querySelector("#msgSidebarPane .msg-side-head h2");
  if (mHead) mHead.textContent = t("মেসেঞ্জার", "Messenger");
  setText("newChatFriendBtn", "+ নতুন চ্যাট", "+ New Chat");
  setPh("search", "চ্যাটে খুঁজুন…", "Search chats…");
  setPh("msg", "মেসেজ লিখুন…", "Type a message…");
  const nHead = document.querySelector("#viewNotifications .notif-head-row h2");
  if (nHead) nHead.textContent = t("নোটিফিকেশন", "Notifications");
  setText("markAllReadBtn", "সব পড়া হয়েছে", "Mark all read");
  setText("clearNotifsBtn", "সব মুছুন", "Clear all");
  setText("profAddStoryBtn", "+ স্টোরি যোগ", "+ Add Story");
  setText("editProfileOpenBtn", "✏️ প্রোফাইল এডিট", "✏️ Edit Profile");
  setText("logoutBtn", "লগআউট", "Log Out");
  setText("copyMyIdBtn", "আইডি কপি", "Copy ID");
  setText("profSeeAllFriends", "সব দেখুন", "See all");

  // Settings drawer
  const stHead = document.querySelector(".settings-drawer-head h3");
  if (stHead) stHead.textContent = t("মেনু ও সেটিংস", "Menu & Settings");
  setText("stLblSaved", "সেভড পোস্ট", "Saved Posts");
  setText("stLblFriends", "বন্ধুরা", "Friends");
  setText("stLblStory", "নতুন স্টোরি", "Add Story");
  setText("stLblNote", "মেসেঞ্জার নোট", "Messenger Note");
  setText("stLblTheme", "থিম বদলান", "Switch Theme");
  setText("stLblNotif", "নোটিফিকেশন", "Notifications");
  setText("stLblAccHead", "⚙️ অ্যাকাউন্ট, ভাষা ও প্রাইভেসি", "⚙️ Account, Language & Privacy");
  setText("stLblLangTitle", "ভাষা / Language", "Language / ভাষা");
  setText("stLblLangSub", "অ্যাপের ভাষা পরিবর্তন করুন", "Choose app language");
  setText("stLblThemeTitle", "অ্যাপ থিম", "App Theme");
  setText("stLblThemeSub", "পছন্দের রঙ বেছে নিন", "Pick your preferred theme");
  setText("stLblLockTitle", "প্রোফাইল লক", "Lock Profile");
  setText("stLblLockSub", "অচেনা লোকজন পোস্ট ও তথ্য দেখবে না", "Hide full details & posts from non-friends");
  setText("stLblActiveTitle", "অ্যাক্টিভ স্ট্যাটাস", "Active Status");
  setText("stLblActiveSub", "সবুজ ডট দিয়ে অনলাইন দেখান", "Show green dot when online");
  setText("stLblPrivTitle", "ডিফল্ট পোস্ট প্রাইভেসি", "Default Post Privacy");
  setText("stLblPrivSub", "নতুন পোস্ট কে দেখবে", "Who sees new posts");
  setText("stLblMsgPrivTitle", "মেসেজ রিসিভ প্রাইভেসি", "Who Can Message Me");
  setText("stLblMsgPrivSub", "কে আপনাকে মেসেজ পাঠাতে পারবে", "Control incoming message senders");
  setText("stLblReqPrivTitle", "ফ্রেন্ড রিকোয়েস্ট প্রাইভেসি", "Friend Requests");
  setText("stLblReqPrivSub", "কে আপনাকে ফ্রেন্ড রিকোয়েস্ট পাঠাবে", "Control incoming friend requests");
  setText("stEditProfileBtn", "✏️ প্রোফাইল তথ্য ও ছবি এডিট", "✏️ Edit Profile Info & Photo");
  setText("stLblBlockHead", "🚫 ব্লক করা ইউজার", "🚫 Blocked Users");
  setText("stLblSecHead", "🔐 পাসওয়ার্ড পরিবর্তন (কমপক্ষে ৬)", "🔐 Change Password (min 6)");
  setPh("stOldPin", "বর্তমান পাসওয়ার্ড", "Current password");
  setPh("stNewPin", "নতুন পাসওয়ার্ড (৬+)", "New password (6+ chars)");
  setText("stChangePinBtn", "পাসওয়ার্ড আপডেট করুন", "Update Password");
  setText("stLogoutBtn", "🚪 অ্যাকাউন্ট থেকে লগআউট", "🚪 Log Out");
  setText("pmLblName", "নাম", "Name");
  setText("pmLblBio", "বায়ো", "Bio");
  setText("pmLblCity", "শহর / ঠিকানা", "City / Location");
  setText("pmLblWork", "কাজ / পেশা", "Work / Profession");
  setText("pmLblEdu", "শিক্ষা প্রতিষ্ঠান", "Education");
  setText("pmLblRel", "সম্পর্ক", "Relationship");
  setText("pmLblGender", "লিঙ্গ", "Gender");
  setText("pmLblBirth", "জন্মতারিখ", "Birthday");
  setText("pmLblWeb", "ওয়েবসাইট / লিংক", "Website / Link");
  setText("adminPanelHeading", "UCABOOK অ্যাডমিন", "UCABOOK Admin");
  setText("adminPanelSub", "কন্ট্রোল ও মেম্বার ম্যানেজমেন্ট", "Control & Member Management");
  setText("adminBroadcastLabel", "📢 সকল মেম্বারকে ঘোষণা", "📢 Broadcast to All Members");
  setPh("adminBroadcastInput", "সকল ইউজারকে ঘোষণা পাঠান…", "Broadcast notice to all users…");
  setText("adminBroadcastBtn", "পাঠান", "Send");
  setPh("adminUserSearch", "মেম্বার খুঁজুন (নাম, নম্বর, জিমেইল, আইডি)…", "Search members (name, phone, Gmail, ID)…");
  const admFilterLabels = {
    all: ["সব", "All"],
    online: ["অ্যাক্টিভ", "Active"],
    verified: ["ভেরিফায়েড", "Verified"],
    banned: ["স্থগিত", "Banned"]
  };
  document.querySelectorAll(".admin-filter-tab").forEach(tab => {
    const pair = admFilterLabels[tab.dataset.admFilter];
    if (pair) tab.textContent = t(pair[0], pair[1]);
  });
  setText("offlineBannerText", "অফলাইন মোড — সংরক্ষিত তথ্য দেখানো হচ্ছে", "Offline Mode — showing cached data");
  setText("pwaBannerTitle", "UCABOOK অ্যাপ ইনস্টল করুন", "Install UCABOOK App");
  setText("pwaBannerSub", "ফোনে দ্রুত ও ফুলস্ক্রিনে ব্যবহার করুন", "Use fast in fullscreen on your phone");
  setText("pwaBannerInstallBtn", "ইনস্টল", "Install");
  setText("pwaCardTitle", "UCABOOK মোবাইল অ্যাপ", "UCABOOK Mobile App");
  setText("pwaCardSub", "হোম স্ক্রিনে যোগ করে নেটিভ অ্যাপের মতো ব্যবহার করুন", "Add to home screen for a native app experience");
  setText("pwaInstallBtn", "ইনস্টল", "Install");
  setText("iosInstallTitle", "iPhone / iPad-এ ইনস্টল করুন", "Install on iPhone / iPad");
  const iosStepsEl = $("iosInstallSteps");
  if (iosStepsEl) {
    iosStepsEl.innerHTML = appLang === "en"
      ? `1. Tap the <b>Share (📤)</b> button at the bottom of Safari.<br>2. Select <b>Add to Home Screen</b>.`
      : `১. Safari-এর নিচে <b>Share (📤)</b> বাটনে চাপ দিন।<br>২. <b>Add to Home Screen</b> সিলেক্ট করুন।`;
  }
  setText("iosInstallCloseBtn", "বুঝেছি", "Got it");
  setText("quickAllUsersBtn", "👥 সব ইউজার দেখুন", "👥 View All Users");
  setText("quickBannedUsersBtn", "🚫 ব্যান তালিকা", "🚫 Banned List");
  setText("profAdminBtn", "👑 অ্যাডমিন কন্ট্রোল প্যানেল খুলুন", "👑 Open Admin Control Panel");
  setText("bannedTitle", "আপনার অ্যাকাউন্ট ব্যান করা হয়েছে", "Your Account Is Banned");
  setText("bannedMessage", "নীতিমালা ভঙ্গের কারণে অ্যাডমিন আপনার অ্যাকাউন্টটি বন্ধ করেছেন। আপনি এই মুহূর্তে UCABOOK ব্যবহার করতে পারবেন না।", "Your account has been banned by the Admin. You cannot use UCABOOK right now.");
  setText("bannedLogoutBtn", "লগইন পেজে ফিরে যান", "Back to Log In");
  if ($("stLanguageSelect")) $("stLanguageSelect").value = appLang;
  updateToggleAdminMembersBtn();
  updateToggleAdminReportsBtn(Object.keys(reportsMap || {}).length);
  updateSendBtnIcon();

  // Edit Post modal
  setText("epHeadTitle", "পোস্ট এডিট করুন", "Edit Post");
  setPh("epText", "পোস্টের লেখা পরিবর্তন করুন…", "Update your post text…");
  setText("epSaveBtn", "আপডেট করুন", "Save Changes");

  if (rerender && me) {
    renderProfileHeaderUI();
    if (!$("settingsDrawer").hidden) renderSettingsDrawer();
    if (currentView === "feed") { renderFeedStories(); renderFeed(); }
    else if (currentView === "friends") renderFriendsView();
    else if (currentView === "messenger") { renderStoryStrip(); renderRecent(); if (active) renderMessages(); }
    else if (currentView === "notifications") renderNotifications();
    else if (currentView === "profile") renderMyTimeline();
    else if (currentView === "userProfile") renderViewedUserProfile();
  }
}

/* ================= EVENT WIRING ================= */
function initEventListeners() {
  $("tabLogin").onclick = () => {
    $("tabLogin").classList.add("active"); $("tabSign").classList.remove("active");
    $("loginBox").hidden = false; $("signBox").hidden = true;
  };
  $("tabSign").onclick = () => {
    $("tabSign").classList.add("active"); $("tabLogin").classList.remove("active");
    $("signBox").hidden = false; $("loginBox").hidden = true;
  };
  $("modePhone").onclick = () => {
    contactMode = "phone";
    $("modePhone").classList.add("active"); $("modeEmail").classList.remove("active");
    $("sContactLabel").textContent = "Phone Number";
    $("sContact").type = "tel"; $("sContact").placeholder = "Enter phone number";
  };
  $("modeEmail").onclick = () => {
    contactMode = "email";
    $("modeEmail").classList.add("active"); $("modePhone").classList.remove("active");
    $("sContactLabel").textContent = "Gmail / Email";
    $("sContact").type = "email"; $("sContact").placeholder = "e.g. name@gmail.com";
  };
  document.querySelectorAll(".pw-toggle").forEach(btn => {
    btn.onclick = () => {
      const inp = $(btn.dataset.target);
      inp.type = inp.type === "password" ? "text" : "password";
    };
  });
  $("loginBox").onsubmit = login;
  $("signBox").onsubmit = signup;

  $("brandHomeBtn").onclick = () => switchView("feed");
  $("topProfileBtn").onclick = () => switchView("profile");
  const openAdminShortcut = () => {
    if (!isAdmin()) return toast(t("শুধুমাত্র অ্যাডমিন (01771306867) এটি ব্যবহার করতে পারবেন", "Only Admin (01771306867) can access this"));
    openSettingsDrawer({ openReports: Object.keys(reportsMap || {}).length > 0 });
    const sec = $("adminPanelSection");
    if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  if ($("topAdminBtn")) $("topAdminBtn").onclick = openAdminShortcut;
  if ($("profAdminBtn")) $("profAdminBtn").onclick = openAdminShortcut;
  $("themeCycleBtn").onclick = cycleTheme;
  $("settingsMenuBtn").onclick = openSettingsDrawer;
  $("upBackBtn").onclick = () => switchView("feed");
  document.querySelectorAll(".m-nav-btn").forEach(btn => {
    btn.onclick = () => switchView(btn.dataset.view);
  });

  // Right-side Settings & Collapsible Admin Drawer
  $("stCloseBtn").onclick = () => { $("settingsDrawer").hidden = true; };
  $("settingsDrawer").addEventListener("click", e => {
    if (e.target === $("settingsDrawer")) $("settingsDrawer").hidden = true;
  });
  $("stProfileCard").onclick = () => {
    $("settingsDrawer").hidden = true;
    switchView("profile");
  };
  $("stEditProfileBtn").onclick = () => {
    $("settingsDrawer").hidden = true;
    openEditProfile();
  };
  const quickAllBtn = $("quickAllUsersBtn");
  if (quickAllBtn) {
    quickAllBtn.onclick = () => {
      if (!isAdmin()) return;
      adminFilter = "all";
      const body = $("adminMembersBody");
      if (body) body.hidden = false;
      updateToggleAdminMembersBtn();
      renderAdminPanel();
      body?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
  }
  const quickBannedBtn = $("quickBannedUsersBtn");
  if (quickBannedBtn) {
    quickBannedBtn.onclick = () => {
      if (!isAdmin()) return;
      adminFilter = "banned";
      const body = $("adminMembersBody");
      if (body) body.hidden = false;
      updateToggleAdminMembersBtn();
      renderAdminPanel();
      body?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
  }
  const bannedLogoutBtn = $("bannedLogoutBtn");
  if (bannedLogoutBtn) {
    bannedLogoutBtn.onclick = () => {
      if ($("bannedOverlay")) $("bannedOverlay").hidden = true;
      localStorage.removeItem(SESSION);
      location.reload();
    };
  }
  const toggleReportsBtn = $("toggleAdminReportsBtn");
  if (toggleReportsBtn) {
    toggleReportsBtn.onclick = () => {
      if (!isAdmin()) return;
      const box = $("adminReportsBox");
      if (!box) return;
      box.hidden = !box.hidden;
      updateToggleAdminReportsBtn(Object.keys(reportsMap || {}).length);
      if (!box.hidden) renderAdminPanel();
    };
  }
  $("toggleAdminMembersBtn").onclick = () => {
    const body = $("adminMembersBody");
    body.hidden = !body.hidden;
    updateToggleAdminMembersBtn();
    if (!body.hidden) renderAdminPanel();
  };
  const adminFilterTabs = $("adminFilterTabs");
  if (adminFilterTabs) {
    adminFilterTabs.addEventListener("click", e => {
      const btn = e.target.closest(".admin-filter-tab");
      if (!btn || !btn.dataset.admFilter) return;
      adminFilter = btn.dataset.admFilter;
      renderAdminPanel();
    });
  }
  $("stLanguageSelect").onchange = () => {
    applyLanguage($("stLanguageSelect").value, true);
    toast(appLang === "en" ? "Language changed to English" : "ভাষা বাংলা করা হয়েছে");
  };
  if ($("stThemeSelect")) {
    $("stThemeSelect").onchange = () => {
      const id = $("stThemeSelect").value;
      applyTheme(id);
      const found = THEMES.find(x => x.id === id);
      toast(`${t("থিম", "Theme")}: ${found ? found.name : id}`);
    };
  }
  if ($("stProfileLockToggle")) {
    $("stProfileLockToggle").onchange = async () => {
      const locked = $("stProfileLockToggle").checked;
      await db.ref(`users/${me.uid}/profileLocked`).set(locked);
      me.profileLocked = locked;
      renderProfileHeaderUI();
      toast(locked ? t("প্রোফাইল লক চালু হয়েছে", "Profile locked") : t("প্রোফাইল আনলক হয়েছে", "Profile unlocked"));
    };
  }
  $("stOnlineToggle").onchange = async () => {
    const hideOnline = !$("stOnlineToggle").checked;
    await db.ref(`users/${me.uid}/hideOnline`).set(hideOnline);
    me.hideOnline = hideOnline;
    if (presRef) await presRef.set({ online: !hideOnline, lastSeen: SV });
    toast(hideOnline ? t("অনলাইন স্ট্যাটাস লুকানো হয়েছে", "Active status hidden") : t("অনলাইন স্ট্যাটাস চালু হয়েছে", "Active status enabled"));
  };
  $("stDefaultPrivacy").onchange = () => {
    try { localStorage.setItem(DEF_PRIVACY_KEY, $("stDefaultPrivacy").value); } catch (_) {}
    toast(t("ডিফল্ট প্রাইভেসি সংরক্ষিত হয়েছে", "Default privacy saved"));
  };
  if ($("stMsgPrivacySelect")) {
    $("stMsgPrivacySelect").onchange = async () => {
      const val = $("stMsgPrivacySelect").value;
      await db.ref(`users/${me.uid}/msgPrivacy`).set(val);
      me.msgPrivacy = val;
      toast(t("মেসেজ প্রাইভেসি আপডেট হয়েছে", "Message privacy updated"));
    };
  }
  if ($("stReqPrivacySelect")) {
    $("stReqPrivacySelect").onchange = async () => {
      const val = $("stReqPrivacySelect").value;
      await db.ref(`users/${me.uid}/reqPrivacy`).set(val);
      me.reqPrivacy = val;
      toast(t("ফ্রেন্ড রিকোয়েস্ট প্রাইভেসি আপডেট হয়েছে", "Friend request privacy updated"));
    };
  }
  $("stChangePinBtn").onclick = async () => {
    const oldP = $("stOldPin").value.trim();
    const newP = $("stNewPin").value.trim();
    if (!oldP || newP.length < 6) return toast(t("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে", "New password / PIN must be at least 6 characters"));
    if ((await pinHash(oldP)) !== me.pinHash) return toast(t("বর্তমান পাসওয়ার্ড মেলেনি", "Current password did not match"));
    const nh = await pinHash(newP);
    await db.ref(`users/${me.uid}/pinHash`).set(nh);
    await updateFirebaseAuthPassword(oldP, newP).catch(() => {});
    me.pinHash = nh;
    $("stOldPin").value = "";
    $("stNewPin").value = "";
    toast(t("পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে", "Password updated successfully"));
  };
  $("stLogoutBtn").onclick = confirmAndLogout;
  $("adminUserSearch").oninput = renderAdminPanel;
  $("adminBroadcastBtn").onclick = async () => {
    if (!isAdmin()) return;
    const msg = $("adminBroadcastInput").value.trim();
    if (!msg) return toast(t("ঘোষণার লেখা দিন", "Enter announcement text"));
    $("adminBroadcastInput").value = "";
    for (const u of Object.values(allUsersMap)) {
      if (u.uid !== me.uid) {
        await db.ref("notifications/" + u.uid).push().set({
          fromUid: me.uid, type: "admin_notice", text: `📢 অ্যাডমিন ঘোষণা: ${msg}`, read: false, createdAt: SV
        });
      }
    }
    toast(t("সকল ইউজারকে ঘোষণা পাঠানো হয়েছে", "Announcement sent to all users"));
  };
  document.querySelectorAll("[data-st-action]").forEach(btn => {
    btn.onclick = () => {
      const act = btn.dataset.stAction;
      if (act === "theme") { cycleTheme(); return; }
      $("settingsDrawer").hidden = true;
      if (act === "saved") {
        feedFilter = "saved";
        document.querySelectorAll(".filter-tab").forEach(t => t.classList.toggle("active", t.dataset.filter === "saved"));
        switchView("feed");
      } else if (act === "friends") switchView("friends");
      else if (act === "story") openCreateStoryModal();
      else if (act === "note") { switchView("messenger"); openNoteModal(); }
      else if (act === "notifications") switchView("notifications");
    };
  });

  // Edit Post Sheet
  $("epClose").onclick = () => { $("editPostModal").hidden = true; editingPostId = null; };
  $("epSaveBtn").onclick = async () => {
    if (!editingPostId) return;
    const p = postsMap[editingPostId];
    if (!p || p.uid !== me.uid) return;
    const text = $("epText").value.trim();
    if (!text && !p.image && !p.poll) return toast(t("পোস্ট খালি রাখা যাবে না", "Post cannot be empty"));
    await db.ref("posts/" + editingPostId).update({ text, editedAt: SV });
    $("editPostModal").hidden = true;
    editingPostId = null;
    toast(t("পোস্ট আপডেট হয়েছে", "Post updated"));
  };

  // Mobile search toggle
  $("mobileSearchToggle").onclick = () => {
    const bar = $("mobileSearchBar");
    bar.hidden = !bar.hidden;
    if (!bar.hidden) $("globalSearch").focus();
  };
  $("mobileSearchClose").onclick = () => {
    $("mobileSearchBar").hidden = true;
    $("globalSearch").value = "";
    $("globalSearchPanel").hidden = true;
  };
  $("globalSearch").oninput = runGlobalSearch;

  // Facebook Feed Composer Strip + Create Post Sheet
  $("openComposerBtn").onclick = () => openCreatePostModal(false);
  $("quickPhotoPostBtn").onclick = () => $("postPhotoInput").click();
  $("cpClose").onclick = () => { $("createPostModal").hidden = true; };

  $("postBgSwatches").onclick = e => {
    const dot = e.target.closest("[data-post-bg]");
    if (!dot) return;
    postBg = POST_BGS[Number(dot.dataset.postBg)] || "";
    if (postBg && postImageData) {
      postImageData = null;
      $("postImgPreviewWrap").hidden = true;
    }
    if (postBg && !$("pollBuilderBox").hidden) clearPollBuilder();
    syncCreatePostCanvas();
  };

  $("postPollBtn").onclick = () => {
    const box = $("pollBuilderBox");
    box.hidden = !box.hidden;
    if (!box.hidden) {
      postBg = "";
      $("pollOpt1").focus();
    }
    syncCreatePostCanvas();
  };
  $("pollClearBtn").onclick = clearPollBuilder;

  $("postPhotoBtn").onclick = () => $("postPhotoInput").click();
  $("postPhotoInput").onchange = async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    postImageData = await compressImage(file, 760, 0.74);
    postBg = "";
    $("postImgPreview").src = postImageData;
    $("postImgPreviewWrap").hidden = false;
    if ($("createPostModal").hidden) openCreatePostModal(true);
    else syncCreatePostCanvas();
  };
  $("postImgRemove").onclick = () => {
    postImageData = null;
    $("postImgPreviewWrap").hidden = true;
    syncCreatePostCanvas();
  };
  $("feelingPicker").innerHTML = FEELINGS.map(f => `<button type="button" class="feeling-btn" data-feeling="${esc(f)}">${esc(f)}</button>`).join("");
  $("postFeelingBtn").onclick = () => { $("feelingPicker").hidden = !$("feelingPicker").hidden; };
  $("feelingPicker").onclick = e => {
    const btn = e.target.closest("[data-feeling]");
    if (!btn) return;
    postFeeling = btn.dataset.feeling;
    $("postFeelingDisplay").textContent = `অনুভূতি: ${postFeeling}`;
    $("postExtrasBar").hidden = false;
    $("feelingPicker").hidden = true;
  };
  $("publishPostBtn").onclick = publishPost;

  document.querySelectorAll(".filter-tab").forEach(tab => {
    tab.onclick = () => {
      feedFilter = tab.dataset.filter;
      document.querySelectorAll(".filter-tab").forEach(t => t.classList.toggle("active", t === tab));
      renderFeed();
    };
  });

  // Comments Bottom Sheet
  $("cmClose").onclick = () => {
    $("commentsModal").hidden = true;
    activeCommentPostId = null;
  };
  $("cmInput").oninput = () => {
    if (activeCommentPostId) commentDrafts[activeCommentPostId] = $("cmInput").value;
  };
  $("cmForm").onsubmit = async e => {
    e.preventDefault();
    const pid = activeCommentPostId;
    const text = $("cmInput").value.trim();
    if (!pid || !text) return;
    $("cmInput").value = "";
    delete commentDrafts[pid];
    const cRef = db.ref(`posts/${pid}/comments`).push();
    await cRef.set({ id: cRef.key, uid: me.uid, text, createdAt: SV });
    const p = postsMap[pid];
    if (p) await createNotification(p.uid, "post_comment", `${me.name} আপনার পোস্টে কমেন্ট করেছেন: "${text.slice(0, 40)}"`, pid);
    renderCommentsModal();
  };

  // Messenger Notes Modal
  $("nmClose").onclick = () => { $("noteModal").hidden = true; };
  $("nmInput").oninput = () => {
    $("nmBubblePreview").textContent = $("nmInput").value.trim() || "কী ভাবছেন এখন?";
  };
  $("nmPresets").onclick = e => {
    const btn = e.target.closest("[data-note-preset]");
    if (!btn) return;
    $("nmInput").value = btn.dataset.notePreset;
    $("nmBubblePreview").textContent = $("nmInput").value;
  };
  $("nmSaveBtn").onclick = async () => {
    const text = $("nmInput").value.trim();
    if (!text) return toast("একটি নোট লিখুন");
    await db.ref("notes/" + me.uid).set({ uid: me.uid, text, createdAt: SV });
    $("noteModal").hidden = true;
    toast("আপনার নোট শেয়ার হয়েছে");
  };
  $("nmDeleteBtn").onclick = async () => {
    const ok = await askConfirm({
      icon: "💭",
      title: t("নোট মুছবেন?", "Delete note?"),
      message: t("আপনি কি আপনার বর্তমান মেসেঞ্জার নোটটি মুছে ফেলতে চান?", "Are you sure you want to delete your current note?"),
      yesText: t("হ্যাঁ, মুছুন", "Yes, Delete"),
      danger: true
    });
    if (!ok) return;
    await db.ref("notes/" + me.uid).remove();
    $("noteModal").hidden = true;
    toast(t("নোট মুছে ফেলা হয়েছে", "Note deleted"));
  };

  // Stories
  $("storyTextInput").oninput = () => {
    $("storyPreviewText").textContent = $("storyTextInput").value.trim() || "আপনার স্টোরি এখানে দেখাবে…";
  };
  $("storyBgSwatches").onclick = e => {
    const dot = e.target.closest("[data-story-bg]");
    if (!dot) return;
    storyBg = STORY_BGS[Number(dot.dataset.storyBg)];
    $("storyPreviewCanvas").style.background = storyBg;
    document.querySelectorAll(".story-bg-dot").forEach(d => d.classList.toggle("active", d === dot));
  };
  $("storyPhotoBtn").onclick = () => $("storyPhotoInput").click();
  $("storyPhotoInput").onchange = async e => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    storyImageData = await compressImage(f, 760, 0.75);
    $("storyPreviewImg").src = storyImageData;
    $("storyPreviewImg").hidden = false;
  };
  $("publishStoryBtn").onclick = publishStory;
  $("smClose").onclick = () => { $("storyModal").hidden = true; };
  $("svClose").onclick = () => { clearInterval(storyViewerTimer); $("storyViewerModal").hidden = true; };
  $("svDeleteBtn").onclick = async () => {
    const st = orderedStories[activeStoryIndex];
    if (!st || (st.uid !== me.uid && !isAdmin())) return;
    clearInterval(storyViewerTimer);
    const ok = await askConfirm({
      icon: "🗑️",
      title: t("স্টোরি মুছবেন?", "Delete story?"),
      message: t("আপনি কি নিশ্চিতভাবে এই স্টোরিটি মুছে ফেলতে চান?", "Are you sure you want to permanently delete this story?"),
      yesText: t("হ্যাঁ, মুছুন", "Yes, Delete"),
      danger: true
    });
    if (!ok) {
      showStoryAtIndex(activeStoryIndex);
      return;
    }
    await db.ref(`stories/${st.id}`).remove();
    $("storyViewerModal").hidden = true;
    toast(t("স্টোরি মুছে ফেলা হয়েছে", "Story deleted"));
  };
  $("svPrevZone").onclick = () => showStoryAtIndex(activeStoryIndex - 1);
  $("svNextZone").onclick = () => showStoryAtIndex(activeStoryIndex + 1);
  $("svReplySend").onclick = async () => {
    const txt = $("svReplyInput").value.trim();
    const st = orderedStories[activeStoryIndex];
    if (!txt || !st) return;
    $("storyViewerModal").hidden = true;
    clearInterval(storyViewerTimer);
    await openChat(st.uid);
    await sendMessage(`স্টোরি রিপ্লাই: ${txt}`);
  };

  $("friendSearchInput").oninput = renderFriendsView;

  $("markAllReadBtn").onclick = async () => {
    const updates = {};
    for (const id of Object.keys(notificationsMap)) updates[`${id}/read`] = true;
    if (Object.keys(updates).length) await db.ref("notifications/" + me.uid).update(updates);
    toast(t("সব নোটিফিকেশন পড়া হয়েছে", "All notifications marked read"));
  };
  $("clearNotifsBtn").onclick = async () => {
    if (!Object.keys(notificationsMap).length) return toast(t("মুছে ফেলার মতো কোনো নোটিফিকেশন নেই", "No notifications to clear"));
    const ok = await askConfirm({
      icon: "🔔",
      title: t("সব নোটিফিকেশন মুছবেন?", "Clear all notifications?"),
      message: t("আপনি কি সব নোটিফিকেশন স্থায়ীভাবে মুছে ফেলতে চান?", "Are you sure you want to clear all notifications?"),
      yesText: t("হ্যাঁ, সব মুছুন", "Yes, Clear all"),
      danger: true
    });
    if (!ok) return;
    await db.ref("notifications/" + me.uid).remove();
    toast(t("সব নোটিফিকেশন মুছে ফেলা হয়েছে", "Notifications cleared"));
  };

  // Messenger
  $("newChatFriendBtn").onclick = () => switchView("friends");
  $("search").oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(searchMessengerUsers, 180); };
  $("send").onclick = () => {
    if ($("msg").value.trim()) sendMessage();
    else sendMessage("👍");
  };
  $("msg").onkeydown = e => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if ($("msg").value.trim()) sendMessage();
    }
  };
  $("msg").oninput = () => {
    const el = $("msg");
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 108) + "px";
    updateSendBtnIcon();
    sendTyping();
  };
  $("msg").onfocus = () => {
    setTimeout(() => { $("messages").scrollTop = $("messages").scrollHeight; }, 160);
  };
  $("replyClose").onclick = hideReply;
  $("pinnedMsgJump").onclick = () => {
    if (!currentPinnedMsg?.key) return;
    const el = $("messages").querySelector(`[data-msg-key="${currentPinnedMsg.key}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  $("unpinMsgBtn").onclick = () => {
    if (active) db.ref("pinnedMsgs/" + cid(me.uid, active.uid)).remove();
  };
  $("micBtn").onclick = () => (recorder ? stopRecording(true) : startRecording());
  $("recCancel").onclick = () => stopRecording(false);
  $("attach").onclick = () => $("imgInput").click();
  $("imgInput").onchange = async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file || !active) return;
    const peer = active;
    try {
      const compressed = await compressImage(file, 760, 0.74);
      const key = cid(me.uid, peer.uid);
      forceScroll = true;
      await db.ref("messages/" + key).push().set({
        senderId: me.uid, receiverId: peer.uid, image: compressed, type: "image", createdAt: SV
      });
      await Promise.all([
        db.ref(`userChats/${me.uid}/${peer.uid}`).update({
          uid: peer.uid, name: peer.name, chatId: peer.chatId, photo: peer.photo || null, lastMessage: "📷 ছবি পাঠিয়েছেন", updatedAt: SV
        }),
        db.ref(`userChats/${peer.uid}/${me.uid}`).update({
          uid: me.uid, name: me.name, chatId: me.chatId, photo: me.photo || null, lastMessage: "📷 ছবি পাঠিয়েছেন", updatedAt: SV
        })
      ]);
      db.ref(`userChats/${peer.uid}/${me.uid}/unread`).transaction(v => (v || 0) + 1);
    } catch (err) {
      toast(dbErrorMsg(err, "ছবি পাঠানো যায়নি", "Failed to send image"));
    }
  };
  $("back").onclick = () => {
    $("convo").hidden = true;
    $("viewMessenger").classList.remove("chat-open");
    $("mainTopbar").hidden = false;
    $("mobileBottomNav").hidden = false;
    active = null;
    clearChatSubs();
  };
  $("headAvatar").onclick = () => active && openUserPublicProfile(active.uid);
  document.querySelector(".chat-user-detail").onclick = () => active && openUserPublicProfile(active.uid);

  $("chatThemeDrawer").innerHTML = CHAT_THEMES.map(ct => `
    <button type="button" class="chat-theme-chip" data-chat-theme-pick="${ct.id}">
      <span class="swatch-dot" style="background:${ct.color}"></span>
      <span>${ct.name}</span>
    </button>`).join("");
  $("chatThemeBtn").onclick = () => { $("chatThemeDrawer").hidden = !$("chatThemeDrawer").hidden; };
  $("clearChatBtn").onclick = async () => {
    if (!active) return;
    const peer = active;
    const ok = await askConfirm({
      icon: "🧹",
      title: t("চ্যাট হিস্ট্রি মুছবেন?", "Clear chat history?"),
      message: t(`আপনি কি ${peer.name}-এর সাথে সব মেসেজ মুছে ফেলতে চান?`, `Are you sure you want to delete all messages with ${peer.name}?`),
      yesText: t("হ্যাঁ, মুছুন", "Yes, Clear"),
      danger: true
    });
    if (!ok) return;
    const key = cid(me.uid, peer.uid);
    await db.ref("messages/" + key).remove();
    await db.ref("pinnedMsgs/" + key).remove();
    await db.ref(`userChats/${me.uid}/${peer.uid}`).update({ lastMessage: "", updatedAt: SV, unread: 0 });
    toast(t("চ্যাট হিস্ট্রি মুছে ফেলা হয়েছে", "Chat history cleared"));
  };
  $("chatThemeDrawer").onclick = e => {
    const btn = e.target.closest("[data-chat-theme-pick]");
    if (!btn || !active) return;
    const ctId = btn.dataset.chatThemePick;
    $("convo").setAttribute("data-chat-theme", ctId);
    localStorage.setItem(`rikuu_ct_${cid(me.uid, active.uid)}`, ctId);
    $("chatThemeDrawer").hidden = true;
    toast("চ্যাট থিম পরিবর্তন হয়েছে");
  };

  $("emojiBtn").onclick = () => { $("emojiPanel").hidden = !$("emojiPanel").hidden; };
  $("emojiPanel").innerHTML = EMOJIS.map(e => `<button type="button" data-emoji="${e}">${e}</button>`).join("");
  $("emojiPanel").onclick = e => {
    const btn = e.target.closest("[data-emoji]");
    if (btn) { $("msg").value += btn.dataset.emoji; updateSendBtnIcon(); $("msg").focus(); }
  };

  // Profile & Cover
  $("profAddStoryBtn").onclick = openCreateStoryModal;
  $("profSeeAllFriends").onclick = () => switchView("friends");
  $("editProfileOpenBtn").onclick = openEditProfile;
  $("pmClose").onclick = () => { $("profileModal").hidden = true; };
  $("pmPhotoBtn").onclick = () => $("pmPhotoInput").click();
  $("changeAvatarBtn").onclick = () => $("pmPhotoInput").click();
  $("pmPhotoInput").onchange = async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const photo = await compressImage(file, 256, 0.82);
    pmPhoto = photo;
    $("pmAvatar").innerHTML = avatar(me.name, me.uid, "big", photo);
    if ($("profileModal").hidden) {
      await db.ref("users/" + me.uid).update({ photo });
      me.photo = photo;
      renderProfileHeaderUI();
      toast("প্রোফাইল ছবি আপডেট হয়েছে");
    }
  };
  $("changeCoverBtn").onclick = () => $("coverPhotoInput").click();
  $("coverPhotoInput").onchange = async e => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const cover = await compressImage(file, 900, 0.78);
    await db.ref("users/" + me.uid).update({ cover });
    me.cover = cover;
    renderProfileHeaderUI();
    toast("কভার ফটো আপডেট হয়েছে");
  };
  $("pmSave").onclick = saveProfile;
  $("pmCopy").onclick = () => { navigator.clipboard?.writeText(me.chatId); toast("আইডি কপি হয়েছে"); };
  $("copyMyIdBtn").onclick = () => { navigator.clipboard?.writeText(me.chatId); toast(`আইডি #${me.chatId} কপি হয়েছে`); };
  $("logoutBtn").onclick = confirmAndLogout;
  $("lbClose").onclick = () => { $("lightbox").hidden = true; };
  $("shClose").onclick = () => { $("shareModal").hidden = true; };

  // Backdrop tap-to-close on bottom sheets & lightbox
  document.querySelectorAll(".sheet-backdrop").forEach(sheet => {
    sheet.addEventListener("click", e => {
      if (e.target === sheet && sheet.id !== "incoming") {
        sheet.hidden = true;
        if (sheet.id === "commentsModal") activeCommentPostId = null;
      }
    });
  });
  $("lightbox").addEventListener("click", e => {
    if (e.target === $("lightbox")) $("lightbox").hidden = true;
  });

  $("shareToFeedBtn").onclick = async () => {
    const orig = postsMap[shareTargetPostId];
    if (!orig) return;
    const origAuthor = allUsersMap[orig.uid] || { name: "ইউজার" };
    const ref = db.ref("posts").push();
    await ref.set({
      id: ref.key, uid: me.uid, text: "", privacy: "public", createdAt: SV, reactions: {}, comments: {},
      sharedPost: { authorName: origAuthor.name, text: orig.text || "", image: orig.image || null }
    });
    $("shareModal").hidden = true;
    toast("আপনার টাইমলাইনে শেয়ার হয়েছে");
  };

  // Calls
  $("audioBtn").onclick = () => startCall(false);
  $("videoBtn").onclick = () => startCall(true);
  $("hangup").onclick = endCall;
  $("decline").onclick = endCall;
  $("accept").onclick = acceptIncomingCall;
  $("toggleMic").onclick = () => {
    micMuted = !micMuted;
    localStream?.getAudioTracks().forEach(t => { t.enabled = !micMuted; });
    $("toggleMic").classList.toggle("muted", micMuted);
    toast(micMuted ? "মাইক মিউট করা হয়েছে" : "মাইক চালু হয়েছে");
  };
  $("toggleCam").onclick = () => {
    camMuted = !camMuted;
    localStream?.getVideoTracks().forEach(t => { t.enabled = !camMuted; });
    $("toggleCam").classList.toggle("muted", camMuted);
    toast(camMuted ? "ক্যামেরা বন্ধ করা হয়েছে" : "ক্যামেরা চালু হয়েছে");
  };
  $("flipCam").onclick = async () => {
    facing = facing === "user" ? "environment" : "user";
    if (!localStream || !navigator.mediaDevices?.getUserMedia) return toast("ক্যামেরা ফ্লিপ করা হয়েছে");
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: facing } });
      const newTrack = nextStream.getVideoTracks()[0];
      const sender = pc?.getSenders().find(s => s.track?.kind === "video");
      if (sender && newTrack) sender.replaceTrack(newTrack);
      localStream.getVideoTracks().forEach(t => t.stop());
      localStream = nextStream;
      $("localVideo").srcObject = localStream;
    } catch (_) {}
  };

  // Long-press on Like button opens reaction picker cleanly on mobile phones
  document.addEventListener("pointerdown", e => {
    const likeBtn = e.target.closest("[data-like-toggle]");
    if (!likeBtn) return;
    longPressFired = false;
    clearTimeout(longPressTimer);
    const pid = likeBtn.dataset.likeToggle;
    longPressTimer = setTimeout(() => {
      longPressFired = true;
      const pop = $(`rpop-${pid}`);
      if (pop) pop.hidden = false;
    }, 360);
  });
  document.addEventListener("pointerup", () => clearTimeout(longPressTimer));
  document.addEventListener("pointercancel", () => clearTimeout(longPressTimer));

  // Mobile double-tap on chat message bubble
  document.addEventListener("touchend", e => {
    const bubble = e.target.closest("[data-dbl-react]");
    if (!bubble) return;
    const key = bubble.dataset.dblReact;
    const now = Date.now();
    if (lastTapMsgKey === key && (now - lastTapTime) < 320) {
      e.preventDefault();
      quickHeartReact(key);
      lastTapMsgKey = "";
      lastTapTime = 0;
    } else {
      lastTapMsgKey = key;
      lastTapTime = now;
    }
  }, { passive: false });

  document.addEventListener("dblclick", e => {
    const bubble = e.target.closest("[data-dbl-react]");
    if (bubble) quickHeartReact(bubble.dataset.dblReact);
  });

  // Delegated click handlers
  document.addEventListener("click", async e => {
    const target = e.target;

    if (!target.closest(".react-dock-wrap")) {
      document.querySelectorAll(".react-picker-popover").forEach(p => { p.hidden = true; });
    }

    if (target.closest("[data-open-note-modal]")) { openNoteModal(); return; }
    if (target.closest("#openCreateStoryBtn")) { openCreateStoryModal(); return; }

    const storyTile = target.closest("[data-story-id]");
    if (storyTile) { openStoryViewer(storyTile.dataset.storyId); return; }

    const lbImg = target.closest("[data-lightbox]");
    if (lbImg) { $("lbImg").src = lbImg.dataset.lightbox; $("lightbox").hidden = false; return; }

    const jumpPost = target.closest("[data-jump-post]");
    if (jumpPost) {
      $("mobileSearchBar").hidden = true;
      switchView("feed");
      const el = document.querySelector(`[data-post-id="${jumpPost.dataset.jumpPost}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const openChatBtn = target.closest("[data-open-chat]");
    if (openChatBtn) {
      openChat(openChatBtn.dataset.openChat, openChatBtn.dataset.noteReply || "");
      return;
    }

    const openUserBtn = target.closest("[data-open-user]");
    if (openUserBtn) {
      $("mobileSearchBar").hidden = true;
      if (openUserBtn.dataset.closeSt) $("settingsDrawer").hidden = true;
      openUserPublicProfile(openUserBtn.dataset.openUser);
      return;
    }

    // Admin actions (Exclusive Admin 01771306867 — no role promotion)
    const copyChip = target.closest("[data-copy-val]");
    if (copyChip) {
      e.stopPropagation();
      const val = copyChip.dataset.copyVal || "";
      if (val) {
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(val).catch(() => {});
        }
        toast(t(`কপি হয়েছে: ${val}`, `Copied: ${val}`));
      }
      return;
    }
    const admStatBtn = target.closest("[data-adm-stat]");
    if (admStatBtn && isAdmin()) {
      const st = admStatBtn.dataset.admStat;
      if (st === "reports") {
        const box = $("adminReportsBox");
        if (box) box.hidden = false;
        updateToggleAdminReportsBtn(Object.keys(reportsMap || {}).length);
        renderAdminPanel();
      } else if (st === "all" || st === "online") {
        adminFilter = st;
        const body = $("adminMembersBody");
        if (body) body.hidden = false;
        updateToggleAdminMembersBtn();
        renderAdminPanel();
      } else if (st === "posts") {
        $("settingsDrawer").hidden = true;
        switchView("feed");
      }
      return;
    }
    const delRepPost = target.closest("[data-adm-del-rep-post]");
    if (delRepPost && isAdmin()) {
      const pid = delRepPost.dataset.admDelRepPost;
      const rid = delRepPost.dataset.admRepId;
      const ok = await askConfirm({
        icon: "🗑️",
        title: t("রিপোর্ট করা পোস্ট মুছবেন?", "Delete reported post?"),
        message: t("পোস্টটি স্থায়ীভাবে মুছে ফেলা হবে এবং রিপোর্টটিও সমাধান হিসেবে সরানো হবে।", "The post will be permanently deleted and this report will be resolved."),
        yesText: t("হ্যাঁ, মুছুন", "Yes, Delete"),
        danger: true
      });
      if (!ok) return;
      if (pid) await db.ref(`posts/${pid}`).remove();
      if (rid) await db.ref(`reports/${rid}`).remove();
      toast(t("পোস্ট মুছে রিপোর্ট সমাধান করা হয়েছে", "Post deleted and report resolved"));
      return;
    }
    const clearAllReps = target.closest("[data-adm-clear-reports]");
    if (clearAllReps && isAdmin()) {
      const ok = await askConfirm({
        icon: "🧹",
        title: t("সব রিপোর্ট পরিষ্কার করবেন?", "Clear all reports?"),
        message: t("রিপোর্ট বক্সের সকল পেন্ডিং রিপোর্ট মুছে ফেলা হবে।", "Remove all pending reports from the Admin Reports Box?"),
        yesText: t("হ্যাঁ, সব সরান", "Yes, Clear All"),
        danger: true
      });
      if (!ok) return;
      await db.ref("reports").remove();
      toast(t("সব রিপোর্ট পরিষ্কার করা হয়েছে", "All reports cleared"));
      return;
    }
    const dismissRep = target.closest("[data-adm-dismiss-report]");
    if (dismissRep && isAdmin()) {
      const rid = dismissRep.dataset.admDismissReport;
      const ok = await askConfirm({
        icon: "🧹",
        title: t("রিপোর্ট বাতিল করবেন?", "Dismiss report?"),
        message: t("এই রিপোর্টটি তালিকা থেকে সরিয়ে ফেলা হবে।", "Remove this report from the pending queue?"),
        yesText: t("হ্যাঁ, সরান", "Yes, Dismiss"),
        danger: true
      });
      if (!ok) return;
      await db.ref(`reports/${rid}`).remove();
      toast(t("রিপোর্ট সরানো হয়েছে", "Report dismissed"));
      return;
    }
    const admVerify = target.closest("[data-adm-verify]");
    if (admVerify) { await handleAdminAction("verify", admVerify.dataset.admVerify); return; }
    const admBan = target.closest("[data-adm-ban]");
    if (admBan) { await handleAdminAction("ban", admBan.dataset.admBan); return; }
    const admDel = target.closest("[data-adm-del]");
    if (admDel) { await handleAdminAction("delete", admDel.dataset.admDel); return; }

    const sendReqBtn = target.closest("[data-send-req]");
    if (sendReqBtn) { await sendFriendRequest(sendReqBtn.dataset.sendReq); return; }

    const accReqBtn = target.closest("[data-accept-req]");
    if (accReqBtn) { await acceptFriendRequest(accReqBtn.dataset.acceptReq); return; }

    const decReqBtn = target.closest("[data-decline-req]");
    if (decReqBtn) { await declineFriendRequest(decReqBtn.dataset.declineReq); return; }

    const canReqBtn = target.closest("[data-cancel-req]");
    if (canReqBtn) {
      const toUid = canReqBtn.dataset.cancelReq;
      const uName = allUsersMap[toUid]?.name || t("এই ইউজার", "this user");
      const ok = await askConfirm({
        icon: "↩️",
        title: t("রিকোয়েস্ট বাতিল করবেন?", "Cancel request?"),
        message: t(`আপনি কি ${uName}-কে পাঠানো ফ্রেন্ড রিকোয়েস্টটি বাতিল করতে চান?`, `Cancel your friend request to ${uName}?`),
        yesText: t("হ্যাঁ, বাতিল করুন", "Yes, Cancel"),
        danger: true
      });
      if (!ok) return;
      await db.ref(`friendRequests/${toUid}/${me.uid}`).remove();
      await db.ref(`sentRequests/${me.uid}/${toUid}`).remove();
      toast(t("ফ্রেন্ড রিকোয়েস্ট বাতিল হয়েছে", "Friend request canceled"));
      return;
    }

    const unfriendBtn = target.closest("[data-unfriend]");
    if (unfriendBtn) {
      const uid = unfriendBtn.dataset.unfriend;
      const uName = allUsersMap[uid]?.name || t("এই ইউজার", "this user");
      const ok = await askConfirm({
        icon: "👥",
        title: t("আনফ্রেন্ড করবেন?", "Unfriend?"),
        message: t(`আপনি কি ${uName}-কে আপনার ফ্রেন্ডলিস্ট থেকে সরাতে (Unfriend) চান?`, `Are you sure you want to unfriend ${uName}?`),
        yesText: t("হ্যাঁ, আনফ্রেন্ড", "Yes, Unfriend"),
        danger: true
      });
      if (!ok) return;
      await db.ref(`friends/${me.uid}/${uid}`).remove();
      await db.ref(`friends/${uid}/${me.uid}`).remove();
      toast(t("ফ্রেন্ডলিস্ট থেকে সরানো হয়েছে", "Removed from friends"));
      return;
    }

    const blockUserBtn = target.closest("[data-block-user]");
    if (blockUserBtn) {
      const uid = blockUserBtn.dataset.blockUser;
      if (uid === me.uid) return;
      const uName = allUsersMap[uid]?.name || t("এই ইউজার", "this user");
      if (blockedMap[uid]) {
        const ok = await askConfirm({
          icon: "🔓",
          title: t("আনব্লক করবেন?", "Unblock user?"),
          message: t(`আপনি কি ${uName}-কে আনব্লক করতে চান?`, `Are you sure you want to unblock ${uName}?`),
          yesText: t("হ্যাঁ, আনব্লক", "Yes, Unblock"),
          danger: false
        });
        if (!ok) return;
        await db.ref(`blockedUsers/${me.uid}/${uid}`).remove();
        toast(t("ইউজারকে আনব্লক করা হয়েছে", "User unblocked"));
      } else {
        const ok = await askConfirm({
          icon: "🚫",
          title: t("ব্লক করবেন?", "Block user?"),
          message: t(`আপনি কি ${uName}-কে ব্লক করতে চান? ব্লক করলে সে আপনাকে মেসেজ বা পোস্ট দেখতে পারবে না।`, `Block ${uName}? They won't be able to message you or see your posts.`),
          yesText: t("হ্যাঁ, ব্লক করুন", "Yes, Block"),
          danger: true
        });
        if (!ok) return;
        await db.ref(`blockedUsers/${me.uid}/${uid}`).set(true);
        await db.ref(`friends/${me.uid}/${uid}`).remove();
        await db.ref(`friends/${uid}/${me.uid}`).remove();
        toast(t("ইউজারকে ব্লক করা হয়েছে", "User blocked"));
      }
      return;
    }

    const reportUserBtn = target.closest("[data-report-user]");
    if (reportUserBtn) {
      const uid = reportUserBtn.dataset.reportUser;
      const targetUser = allUsersMap[uid];
      if (!targetUser || uid === me.uid) return;
      const ok = await askConfirm({
        icon: "🚩",
        title: t("প্রোফাইল রিপোর্ট করবেন?", "Report profile?"),
        message: t(`আপনি কি ${targetUser.name}-এর প্রোফাইলটি অ্যাডমিনের কাছে রিপোর্ট করতে চান?`, `Report ${targetUser.name}'s profile to Admin?`),
        yesText: t("হ্যাঁ, রিপোর্ট করুন", "Yes, Report"),
        danger: true
      });
      if (!ok) return;
      await db.ref("reports").push().set({
        type: "user", targetUid: uid, byUid: me.uid, createdAt: SV
      });
      const adminUser = Object.values(allUsersMap).find(u => isAdmin(u));
      if (adminUser && adminUser.uid !== me.uid) {
        await createNotification(adminUser.uid, "report", `🚩 ${me.name} প্রোফাইল রিপোর্ট করেছেন: ${targetUser.name}`, uid);
      }
      toast(t("রিপোর্ট অ্যাডমিনের কাছে পাঠানো হয়েছে", "Report sent to Admin"));
      return;
    }

    const unblockBtn = target.closest("[data-unblock-user]");
    if (unblockBtn) {
      const uid = unblockBtn.dataset.unblockUser;
      const uName = allUsersMap[uid]?.name || t("এই ইউজার", "this user");
      const ok = await askConfirm({
        icon: "🔓",
        title: t("আনব্লক করবেন?", "Unblock user?"),
        message: t(`আপনি কি ${uName}-কে আনব্লক করতে চান?`, `Are you sure you want to unblock ${uName}?`),
        yesText: t("হ্যাঁ, আনব্লক", "Yes, Unblock"),
        danger: false
      });
      if (!ok) return;
      await db.ref(`blockedUsers/${me.uid}/${uid}`).remove();
      toast(t("ইউজারকে আনব্লক করা হয়েছে", "User unblocked"));
      return;
    }

    const voteBtn = target.closest("[data-vote-post]");
    if (voteBtn) {
      const pid = voteBtn.dataset.votePost;
      const idx = Number(voteBtn.dataset.voteIdx);
      const p = postsMap[pid];
      if (!p || !p.poll?.options) return;
      const nextOpts = p.poll.options.map((o, i) => {
        const votes = { ...(o.votes || {}) };
        const wasVoted = Boolean(votes[me.uid]);
        delete votes[me.uid];
        if (i === idx && !wasVoted) votes[me.uid] = true;
        return { ...o, votes };
      });
      await db.ref(`posts/${pid}/poll/options`).set(nextOpts);
      return;
    }

    const likeToggle = target.closest("[data-like-toggle]");
    if (likeToggle) {
      if (longPressFired) { longPressFired = false; return; }
      const pid = likeToggle.dataset.likeToggle;
      const p = postsMap[pid];
      if (!p) return;
      const ref = db.ref(`posts/${pid}/reactions/${me.uid}`);
      if (p.reactions?.[me.uid]) {
        await ref.remove();
      } else {
        await ref.set("like");
        await createNotification(p.uid, "post_react", `${me.name} আপনার পোস্টে 👍 লাইক দিয়েছেন`, pid);
      }
      return;
    }

    const reactChoice = target.closest("[data-react-post]");
    if (reactChoice) {
      const pid = reactChoice.dataset.reactPost;
      const rid = reactChoice.dataset.reactId;
      await db.ref(`posts/${pid}/reactions/${me.uid}`).set(rid);
      const pop = $(`rpop-${pid}`);
      if (pop) pop.hidden = true;
      const p = postsMap[pid];
      if (p) await createNotification(p.uid, "post_react", `${me.name} আপনার পোস্টে রিয়্যাক্ট দিয়েছেন`, pid);
      return;
    }

    const openCommentsBtn = target.closest("[data-open-comments]");
    if (openCommentsBtn) {
      openCommentsModal(openCommentsBtn.dataset.openComments);
      return;
    }

    const delCommentBtn = target.closest("[data-del-comment]");
    if (delCommentBtn && activeCommentPostId) {
      const cidKey = delCommentBtn.dataset.delComment;
      const ok = await askConfirm({
        icon: "💬",
        title: t("কমেন্ট মুছবেন?", "Delete comment?"),
        message: t("আপনি কি এই কমেন্টটি মুছে ফেলতে চান?", "Are you sure you want to delete this comment?"),
        yesText: t("হ্যাঁ, মুছুন", "Yes, Delete"),
        danger: true
      });
      if (!ok) return;
      await db.ref(`posts/${activeCommentPostId}/comments/${cidKey}`).remove();
      toast(t("কমেন্ট মুছে ফেলা হয়েছে", "Comment deleted"));
      return;
    }

    const savePostBtn = target.closest("[data-save-post]");
    if (savePostBtn) {
      const pid = savePostBtn.dataset.savePost;
      const ref = db.ref(`savedPosts/${me.uid}/${pid}`);
      if (savedPostsMap[pid]) { await ref.remove(); toast("সংরক্ষিত তালিকা থেকে সরানো হয়েছে"); }
      else { await ref.set(true); toast("পোস্টটি সংরক্ষণ করা হয়েছে"); }
      return;
    }

    const reportPostBtn = target.closest("[data-report-post]");
    if (reportPostBtn) {
      const pid = reportPostBtn.dataset.reportPost;
      const p = postsMap[pid];
      if (!p) return;
      const ok = await askConfirm({
        icon: "🚩",
        title: t("পোস্ট রিপোর্ট করবেন?", "Report post?"),
        message: t("আপনি কি এই পোস্টটি অ্যাডমিনের কাছে রিপোর্ট করতে চান?", "Are you sure you want to report this post to Admin?"),
        yesText: t("হ্যাঁ, রিপোর্ট করুন", "Yes, Report"),
        danger: true
      });
      if (!ok) return;
      await db.ref("reports").push().set({
        type: "post", targetPostId: pid, targetUid: p.uid, byUid: me.uid, createdAt: SV
      });
      const adminUser = Object.values(allUsersMap).find(u => isAdmin(u));
      if (adminUser && adminUser.uid !== me.uid) {
        const authorName = allUsersMap[p.uid]?.name || "User";
        await createNotification(adminUser.uid, "report", `🚩 ${me.name} একটি পোস্ট রিপোর্ট করেছেন (${authorName})`, pid);
      }
      toast(t("পোস্টটি অ্যাডমিনের কাছে রিপোর্ট করা হয়েছে", "Post reported to Admin"));
      return;
    }

    const editPostBtn = target.closest("[data-edit-post]");
    if (editPostBtn) {
      const p = postsMap[editPostBtn.dataset.editPost];
      if (p && p.uid === me.uid) {
        editingPostId = p.id;
        $("epText").value = p.text || "";
        $("editPostModal").hidden = false;
        setTimeout(() => $("epText").focus(), 60);
      }
      return;
    }

    const delPostBtn = target.closest("[data-delete-post]");
    if (delPostBtn) {
      const p = postsMap[delPostBtn.dataset.deletePost];
      if (p && (p.uid === me.uid || isAdmin())) {
        const ok = await askConfirm({
          icon: "🗑️",
          title: t("পোস্ট মুছবেন?", "Delete post?"),
          message: t("আপনি কি নিশ্চিতভাবে এই পোস্টটি স্থায়ীভাবে মুছে ফেলতে চান?", "Are you sure you want to permanently delete this post?"),
          yesText: t("হ্যাঁ, মুছুন", "Yes, Delete"),
          danger: true
        });
        if (!ok) return;
        await db.ref("posts/" + p.id).remove();
        toast(t("পোস্ট মুছে ফেলা হয়েছে", "Post deleted"));
      }
      return;
    }

    const openShareBtn = target.closest("[data-open-share]");
    if (openShareBtn) {
      shareTargetPostId = openShareBtn.dataset.openShare;
      const friends = Object.values(allUsersMap).filter(u => u.uid !== me.uid && (friendsMap[u.uid] || u.isBot));
      $("shareFriendsList").innerHTML = friends.map(u => `
        <div class="share-friend-row">
          <div class="share-friend-left">
            ${avatar(u.name, u.uid, "sm", u.photo)}
            <b>${esc(u.name)}</b>
          </div>
          <button type="button" class="primary sm-btn" data-share-to-friend="${esc(u.uid)}">পাঠান</button>
        </div>`).join("") || `<div class="muted-sub">শেয়ার করার জন্য কোনো বন্ধু নেই</div>`;
      $("shareModal").hidden = false;
      return;
    }

    const shareToFriend = target.closest("[data-share-to-friend]");
    if (shareToFriend) {
      const uid = shareToFriend.dataset.shareToFriend;
      const post = postsMap[shareTargetPostId];
      if (post) {
        const author = allUsersMap[post.uid]?.name || "UCABOOK";
        $("shareModal").hidden = true;
        await openChat(uid);
        await sendMessage(`শেয়ার করা পোস্ট (${author}): ${post.text || "ছবি দেখুন"}`);
        toast("মেসেঞ্জারে শেয়ার হয়েছে");
      }
      return;
    }

    const notifRow = target.closest("[data-notif-id]");
    if (notifRow) {
      await db.ref(`notifications/${me.uid}/${notifRow.dataset.notifId}/read`).set(true);
      const nType = notifRow.dataset.notifType;
      if (nType === "report" && isAdmin()) openSettingsDrawer({ openReports: true });
      else if (nType === "friend_request" || nType === "friend_accept") switchView("friends");
      else switchView("feed");
      return;
    }

    const replyBtn = target.closest("[data-reply-msg]");
    if (replyBtn) {
      const m = cache[replyBtn.dataset.replyMsg];
      if (m) {
        const sender = m.senderId === me.uid ? me.name : (active?.name || "ইউজার");
        replyTo = { name: sender, text: m.text || (m.image ? "📷 ছবি" : "🎤 ভয়েস নোট") };
        $("replyName").textContent = replyTo.name;
        $("replyText").textContent = replyTo.text;
        $("replyBar").hidden = false;
        $("msg").focus();
      }
      return;
    }

    const pinBtn = target.closest("[data-pin-msg]");
    if (pinBtn && active) {
      const m = cache[pinBtn.dataset.pinMsg];
      if (m) {
        const txt = m.text || (m.image ? "📷 ছবি" : "🎤 ভয়েস নোট");
        await db.ref("pinnedMsgs/" + cid(me.uid, active.uid)).set({ key: m.key, text: txt, by: me.uid });
        toast("মেসেজ পিন করা হয়েছে");
      }
      return;
    }

    const heartBtn = target.closest("[data-heart-msg]");
    if (heartBtn) { quickHeartReact(heartBtn.dataset.heartMsg); return; }

    const copyMsgBtn = target.closest("[data-copy-msg]");
    if (copyMsgBtn) {
      const m = cache[copyMsgBtn.dataset.copyMsg];
      if (m?.text) {
        navigator.clipboard?.writeText(m.text);
        toast(t("মেসেজ কপি হয়েছে", "Message copied"));
      }
      return;
    }

    const delMsgBtn = target.closest("[data-del-msg]");
    if (delMsgBtn && active) {
      const ok = await askConfirm({
        icon: "🗑️",
        title: t("মেসেজ মুছবেন?", "Delete message?"),
        message: t("আপনি কি নিশ্চিতভাবে এই মেসেজটি মুছে ফেলতে চান?", "Are you sure you want to delete this message?"),
        yesText: t("হ্যাঁ, মুছুন", "Yes, Delete"),
        danger: true
      });
      if (!ok) return;
      await db.ref(`messages/${cid(me.uid, active.uid)}/${delMsgBtn.dataset.delMsg}`).remove();
      toast(t("মেসেজ মুছে ফেলা হয়েছে", "Message deleted"));
      return;
    }
  });
}

/* ================= PWA & CONNECTIVITY ================= */
function setupPwaAndConnectivity() {
  const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  const banner = $("pwaInstallBanner");
  const card = $("pwaInstallCard");
  const offlineBanner = $("offlineBanner");
  const iosModal = $("iosInstallModal");

  const syncOfflineBanner = () => {
    if (offlineBanner) offlineBanner.hidden = navigator.onLine;
  };
  syncOfflineBanner();
  window.addEventListener("online", syncOfflineBanner);
  window.addEventListener("offline", syncOfflineBanner);

  const hideInstallUi = () => {
    if (banner) banner.hidden = true;
    if (card) card.hidden = true;
  };

  const showInstallUi = () => {
    if (isStandalone) return hideInstallUi();
    if (card) card.hidden = false;
    if (banner) {
      let dismissed = false;
      try { dismissed = sessionStorage.getItem("ucabook_pwa_banner_dismissed") === "1"; } catch (_) {}
      banner.hidden = dismissed;
    }
  };

  const triggerInstall = async () => {
    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          hideInstallUi();
          toast(t("UCABOOK অ্যাপ ইনস্টল হচ্ছে!", "Installing UCABOOK app!"));
        }
      } catch (_) {}
      deferredInstallPrompt = null;
    } else if (isIos && !isStandalone && iosModal) {
      iosModal.hidden = false;
    }
  };

  if (isStandalone) {
    hideInstallUi();
  } else if (isIos) {
    showInstallUi();
  }

  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    deferredInstallPrompt = e;
    showInstallUi();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    hideInstallUi();
    toast(t("UCABOOK সফলভাবে ইনস্টল হয়েছে!", "UCABOOK installed successfully!"));
  });

  if ($("pwaInstallBtn")) $("pwaInstallBtn").onclick = triggerInstall;
  if ($("pwaBannerInstallBtn")) $("pwaBannerInstallBtn").onclick = triggerInstall;
  if ($("pwaBannerCloseBtn")) {
    $("pwaBannerCloseBtn").onclick = () => {
      if (banner) banner.hidden = true;
      try { sessionStorage.setItem("ucabook_pwa_banner_dismissed", "1"); } catch (_) {}
    };
  }
  if ($("iosInstallCloseBtn")) {
    $("iosInstallCloseBtn").onclick = () => { if (iosModal) iosModal.hidden = true; };
  }
  if (iosModal) {
    iosModal.addEventListener("click", e => {
      if (e.target === iosModal) iosModal.hidden = true;
    });
  }
}

/* ================= BOOTSTRAP ================= */
(async () => {
  applyTheme(localStorage.getItem(THEME_KEY) || "classic");
  applyLanguage(localStorage.getItem(LANG_KEY) || "bn", false);
  initEventListeners();
  setupPwaAndConnectivity();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  }
  try {
    localStorage.removeItem("rikuu_saved_accounts_v3");
    await seedCommunityIfNeeded();
  } catch (err) {
    toast(dbErrorMsg(err, "ডাটাবেস সংযোগ করা যায়নি", "Could not connect to database"));
  }

  const uid = localStorage.getItem(SESSION);
  if (!uid || uid === "demo_rakib") {
    localStorage.removeItem(SESSION);
    return;
  }
  try {
    const u = (await db.ref("users/" + uid).once("value")).val();
    if (u && u.banned && !isAdmin(u)) {
      showBannedScreen();
    } else if (u) {
      me = u;
      await launch();
    } else {
      localStorage.removeItem(SESSION);
    }
  } catch (_) {}
})();
