import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  DEFAULT_ADMIN_CONFIG,
  docToAdminConfig,
  formatBdClock,
  formatBdTime,
  googleProvider,
  handleFirestoreError,
  OperationType,
  timestampToMillis,
} from './firebase';
import type {
  AdminConfig,
  ChatMessage,
  GameForceMode,
  InboxNotification,
  TransactionRecord,
  WalletRecord,
} from '../admin/types';

export interface PlayerCloudSnapshot {
  uid: string;
  username: string;
  email: string;
  isAdmin: boolean;
  isBanned: boolean;
  gameForceMode: GameForceMode;
  balance: number;
  turnover: number;
  vip: {
    level: number;
    totalDeposit: number;
    totalBet: number;
  };
  promo: {
    usedCodes: string[];
    lastUsedAt: number | null;
    needsDepositAfterThree: boolean;
    depositConfirmedSinceThree: boolean;
  };
  hasDepositedOnce: boolean;
  wallets: WalletRecord[];
  security: {
    personalInfo: {
      fullName: string;
      city: string;
      nickname: string;
      google: string;
      email: string;
      phone: string;
    };
    walletBound: boolean;
    loginPassChanged: boolean;
    hasWithdrawPassword: boolean;
  };
  transactions: TransactionRecord[];
  inbox: InboxNotification[];
  chat: ChatMessage[];
  bonus: {
    claimedIds: string[];
    endTimestamps: Record<string, number>;
  };
  cashback: {
    settledBet: number;
    totalClaimed: number;
    eligibleBet: number;
    claimableAmount: number;
  };
}

interface CloudActionResult {
  ok: boolean;
  error?: string;
  rejected?: boolean;
  bonus?: number;
  state?: PlayerCloudSnapshot | null;
}

const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
const SYNTHETIC_AUTH_DOMAIN = 'spg777.app';

let initialized = false;
let suppressingAuthHook = false;
let currentUser: User | null = null;
let currentConfig: AdminConfig = DEFAULT_ADMIN_CONFIG;
let currentIsAdmin = false;
let currentProfileData: Record<string, unknown> | null = null;
let currentPrivateData: Record<string, unknown> | null = null;
let currentTransactions: TransactionRecord[] = [];
let currentNotifications: InboxNotification[] = [];
let currentChatMessages: ChatMessage[] = [];
let bonusEndTimestamps: Record<string, number> = {};

let userUnsubs: Unsubscribe[] = [];
let configUnsub: Unsubscribe | null = null;
let pendingLedgerOps = 0;
let ledgerQueue: Promise<void> = Promise.resolve();
let lastCommittedLedgerSeq = 0;

function apiEndpoint(routePath: string): string {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/SPG777-')) {
    return `/SPG777-${routePath}`;
  }
  return routePath;
}

function enqueueLedgerOp<T>(fn: () => Promise<T>): Promise<T> {
  pendingLedgerOps += 1;
  const next = ledgerQueue.then(fn, fn).finally(() => {
    pendingLedgerOps = Math.max(0, pendingLedgerOps - 1);
    if (pendingLedgerOps === 0) {
      lastCommittedLedgerSeq += 1;
      emitState();
    }
  });
  ledgerQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function runLedgerTransactionWithRetry<T>(
  op: () => Promise<T>,
  attempts = 3
): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await op();
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) {
        await new Promise((r) => setTimeout(r, 160 * (i + 1)));
      }
    }
  }
  throw lastErr;
}

function isSyntheticAuthEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase().endsWith(`@${SYNTHETIC_AUTH_DOMAIN}`));
}

function normalizeUsernameInput(raw: string): { display: string; key: string } | null {
  const display = String(raw || '').trim();
  const key = display.toLowerCase();
  if (!/^[a-z0-9_-]{3,24}$/.test(key)) {
    return null;
  }
  return { display, key };
}

function toSyntheticPlayerEmail(usernameKey: string): string {
  return `${usernameKey}@${SYNTHETIC_AUTH_DOMAIN}`;
}

async function hashWithdrawPassword(uid: string, raw: string): Promise<string> {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  const data = new TextEncoder().encode(`SPG777_WD:${uid}:${clean}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `sha256:${hex}`;
}

async function verifyWithdrawPassword(
  uid: string,
  input: string,
  priv: Record<string, unknown>
): Promise<{ hasPin: boolean; valid: boolean; existingHash: string }> {
  const existingHash = String(priv.withdrawPasswordHash || '');
  const legacyPlain = String(priv.withdrawPassword || '');
  const cleanInput = String(input || '').trim();

  if (existingHash) {
    const candidateHash = await hashWithdrawPassword(uid, cleanInput);
    return {
      hasPin: true,
      valid: candidateHash === existingHash,
      existingHash,
    };
  }
  if (legacyPlain) {
    const valid = legacyPlain === cleanInput;
    const migratedHash = await hashWithdrawPassword(uid, legacyPlain);
    return {
      hasPin: true,
      valid,
      existingHash: migratedHash,
    };
  }
  return { hasPin: false, valid: false, existingHash: '' };
}

function resolveActiveGameMeta(
  gameId?: string,
  gameTitle?: string
): { gameId: string; gameTitle: string; mode: 'real' | 'demo' } {
  const active = (
    window as unknown as {
      __SPG_ACTIVE_GAME?: { id?: string; title?: string; mode?: string };
    }
  ).__SPG_ACTIVE_GAME;
  const resolvedId =
    String(gameId || active?.id || 'spg_game')
      .trim()
      .slice(0, 64) || 'spg_game';
  const resolvedTitle =
    String(gameTitle || active?.title || 'SPG Game')
      .trim()
      .slice(0, 120) || 'SPG Game';
  const resolvedMode = active?.mode === 'demo' ? 'demo' : 'real';
  return { gameId: resolvedId, gameTitle: resolvedTitle, mode: resolvedMode };
}

function clearUserListeners() {
  for (const unsub of userUnsubs) {
    try {
      unsub();
    } catch {
      // Ignore cleanup errors
    }
  }
  userUnsubs = [];
}

function buildSnapshot(): PlayerCloudSnapshot | null {
  if (!currentUser || !currentProfileData) return null;
  const p = currentProfileData;
  const priv = currentPrivateData || {};
  const wallets: WalletRecord[] = Array.isArray(priv.wallets)
    ? (priv.wallets as WalletRecord[])
    : [];
  const authEmail = isSyntheticAuthEmail(currentUser.email) ? '' : (currentUser.email || '');

  return {
    uid: currentUser.uid,
    username: String(
      p.username ||
        currentUser.displayName ||
        (currentUser.email ? currentUser.email.split('@')[0] : 'player')
    ),
    email: String(priv.email || authEmail),
    isAdmin: currentIsAdmin,
    isBanned: Boolean(p.isBanned),
    gameForceMode:
      p.gameForceMode === 'force_win' || p.gameForceMode === 'force_loss'
        ? p.gameForceMode
        : 'auto',
    balance: Number(p.balance || 0),
    turnover: Math.max(0, Number(p.turnover || 0)),
    vip: {
      level: Number(p.vipLevel || 0),
      totalDeposit: Number(p.vipTotalDeposit || 0),
      totalBet: Number(p.vipTotalBet || 0),
    },
    promo: {
      usedCodes: Array.isArray(p.usedPromoCodes) ? p.usedPromoCodes.map(String) : [],
      lastUsedAt: Number(p.lastPromoUsedAt || 0) || null,
      needsDepositAfterThree: Boolean(p.needsDepositAfterThree),
      depositConfirmedSinceThree: Boolean(p.depositConfirmedSinceThree),
    },
    hasDepositedOnce: Boolean(p.hasDepositedOnce),
    wallets,
    security: {
      personalInfo: {
        fullName: String(priv.fullName || ''),
        city: String(priv.city || ''),
        nickname: String(priv.nickname || ''),
        google: String(priv.google || authEmail),
        email: String(priv.email || authEmail),
        phone: String(priv.phone || ''),
      },
      walletBound: Boolean(priv.walletBound || wallets.length > 0),
      loginPassChanged: Boolean(
        priv.loginPassChanged ?? !isSyntheticAuthEmail(currentUser.email)
      ),
      hasWithdrawPassword: Boolean(priv.withdrawPasswordHash || priv.withdrawPassword),
    },
    transactions: currentTransactions,
    inbox: currentNotifications,
    chat: currentChatMessages,
    bonus: {
      claimedIds: Array.isArray(p.claimedBonuses) ? p.claimedBonuses.map(String) : [],
      endTimestamps: bonusEndTimestamps,
    },
    cashback: (() => {
      const totalBet = Math.max(0, Number(p.vipTotalBet || 0));
      const settledBet = Math.max(0, Math.min(totalBet, Number(p.cashbackSettledBet || 0)));
      const totalClaimed = Math.max(0, Number(p.cashbackTotalClaimed || 0));
      const eligibleBet = Math.max(0, Number((totalBet - settledBet).toFixed(2)));
      const units = Math.floor((eligibleBet + 1e-6) / 10);
      const claimableAmount = Number((units * 0.01).toFixed(2));
      return {
        settledBet,
        totalClaimed,
        eligibleBet,
        claimableAmount,
      };
    })(),
  };
}

function emitConfig() {
  const w = window as unknown as {
    __SPG_PUBLIC_CONFIG?: AdminConfig;
    SPG_ON_CLOUD_CONFIG?: (cfg: AdminConfig) => void;
  };
  w.__SPG_PUBLIC_CONFIG = currentConfig;
  w.SPG_ON_CLOUD_CONFIG?.(currentConfig);
}

function emitState() {
  const w = window as unknown as {
    SPG_ON_CLOUD_STATE?: (snap: PlayerCloudSnapshot | null) => void;
  };
  w.SPG_ON_CLOUD_STATE?.(buildSnapshot());
}

async function verifyBackendSession(user: User): Promise<void> {
  try {
    const idToken = await user.getIdToken();
    const res = await fetch(apiEndpoint('/api/auth/verify'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (res.ok) {
      const data = (await res.json()) as { isAdmin?: boolean };
      if (typeof data.isAdmin === 'boolean') {
        currentIsAdmin = data.isAdmin;
        emitState();
      }
    }
  } catch {
    // Offline or backend temporarily unreachable; client Firestore rules still enforce access
  }
}

async function resolveAdminFlag(user: User): Promise<boolean> {
  if (!user.emailVerified) return false;
  if ((user.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

function deriveSafeUsername(user: User): string {
  const fallback = `spg_${user.uid.slice(0, 6)}`;
  const base =
    user.displayName?.trim() ||
    (user.email ? user.email.split('@')[0] : '') ||
    fallback;
  const cleaned = base.replace(/[^\p{L}\p{N}_\- ]/gu, '').trim().slice(0, 32);
  return cleaned.length >= 3 ? cleaned : fallback;
}

async function ensurePlayerRecords(
  user: User,
  overrideMeta?: { username?: string; email?: string; phone?: string; usernameKey?: string }
): Promise<void> {
  const userRef = doc(db, 'users', user.uid);
  const privRef = doc(db, 'users', user.uid, 'private', 'info');

  try {
    const [userSnap, privSnap] = await Promise.all([getDoc(userRef), getDoc(privRef)]);
    if (userSnap.exists() && privSnap.exists()) {
      currentProfileData = userSnap.data() as Record<string, unknown>;
      const privData = { ...(privSnap.data() as Record<string, unknown>) };
      if ('withdrawPassword' in privData || !('withdrawPasswordHash' in privData)) {
        const legacyPin = String(privData.withdrawPassword || '').trim();
        const migratedHash =
          typeof privData.withdrawPasswordHash === 'string' && privData.withdrawPasswordHash
            ? privData.withdrawPasswordHash
            : legacyPin
              ? await hashWithdrawPassword(user.uid, legacyPin)
              : '';
        try {
          await updateDoc(privRef, {
            withdrawPasswordHash: migratedHash,
            ...('withdrawPassword' in privData ? { withdrawPassword: deleteField() } : {}),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Will retry on next private info write
        }
        privData.withdrawPasswordHash = migratedHash;
        delete privData.withdrawPassword;
      }
      currentPrivateData = privData;
      return;
    }

    const batch = writeBatch(db);
    const displayUser = (overrideMeta?.username || deriveSafeUsername(user)).slice(0, 64);
    const rawAuthEmail = isSyntheticAuthEmail(user.email) ? '' : (user.email || '');
    const email = (overrideMeta?.email ?? rawAuthEmail).slice(0, 200);
    const phone = (overrideMeta?.phone ?? user.phoneNumber ?? '').slice(0, 32);
    const timeLabel = formatBdTime();

    if (!userSnap.exists()) {
      const profileDoc = {
        uid: user.uid,
        username: displayUser,
        balance: 0,
        turnover: 0,
        vipLevel: 0,
        vipTotalDeposit: 0,
        vipTotalBet: 0,
        hasDepositedOnce: false,
        isBanned: false,
        gameForceMode: 'auto',
        usedPromoCodes: [],
        lastPromoUsedAt: 0,
        needsDepositAfterThree: false,
        depositConfirmedSinceThree: false,
        claimedBonuses: [],
        cashbackSettledBet: 0,
        cashbackTotalClaimed: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch.set(userRef, profileDoc);
      currentProfileData = profileDoc;

      if (overrideMeta?.usernameKey) {
        const unameRef = doc(db, 'usernames', overrideMeta.usernameKey);
        const existingUname = await getDoc(unameRef);
        if (!existingUname.exists()) {
          batch.set(unameRef, {
            uid: user.uid,
            username: (displayUser.length >= 3 ? displayUser : `spg_${user.uid.slice(0, 6)}`).slice(0, 32),
            createdAt: serverTimestamp(),
          });
        }
      }

      const welcomeNotif = doc(collection(db, 'notifications'));
      batch.set(welcomeNotif, {
        userId: user.uid,
        title: 'স্বাগতম SPG777!',
        detail: `হ্যালো ${displayUser}, আপনার SPG777 অ্যাকাউন্ট সফলভাবে তৈরি হয়েছে।`,
        timeLabel,
        read: false,
        createdAt: serverTimestamp(),
      });
    } else {
      currentProfileData = userSnap.data() as Record<string, unknown>;
    }

    if (!privSnap.exists()) {
      const privDoc = {
        uid: user.uid,
        fullName: (user.displayName || '').slice(0, 120),
        city: '',
        nickname: displayUser.slice(0, 80),
        google: rawAuthEmail.slice(0, 120),
        email,
        phone,
        wallets: [],
        walletBound: false,
        loginPassChanged: !isSyntheticAuthEmail(user.email),
        withdrawPasswordHash: '',
        updatedAt: serverTimestamp(),
      };
      batch.set(privRef, privDoc);
      currentPrivateData = privDoc;
    } else {
      currentPrivateData = privSnap.data() as Record<string, unknown>;
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

function startUserListeners(uid: string) {
  clearUserListeners();

  let hadUserDoc = Boolean(currentProfileData);

  userUnsubs.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          hadUserDoc = true;
          const incoming = snap.data() as Record<string, unknown>;
          if (pendingLedgerOps > 0) {
            // While bet/win transactions are queued, avoid rolling back optimistic profile balance
            if (currentProfileData && incoming.isBanned === true) {
              currentProfileData = { ...currentProfileData, isBanned: true };
              emitState();
            }
            return;
          }
          currentProfileData = incoming;
          emitState();
        } else if (hadUserDoc) {
          // Account was deleted by admin — immediately terminate active session
          clearUserListeners();
          currentUser = null;
          currentIsAdmin = false;
          currentProfileData = null;
          currentPrivateData = null;
          currentTransactions = [];
          currentNotifications = [];
          currentChatMessages = [];
          void firebaseSignOut(auth).catch(() => {});
          const w = window as unknown as {
            SPG_ON_ACCOUNT_DELETED?: () => void;
          };
          w.SPG_ON_ACCOUNT_DELETED?.();
          emitState();
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    )
  );

  userUnsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'private', 'info'),
      (snap) => {
        if (snap.exists()) {
          currentPrivateData = snap.data() as Record<string, unknown>;
          emitState();
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`);
      }
    )
  );

  userUnsubs.push(
    onSnapshot(
      query(collection(db, 'transactions'), where('userId', '==', uid)),
      (snap) => {
        const rows: TransactionRecord[] = snap.docs.map((d) => {
          const row = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            userId: uid,
            type: String(row.type || 'deposit'),
            title: String(row.title || ''),
            amount: Number(row.amount || 0),
            meta: String(row.meta || ''),
            method: String(row.method || ''),
            trxId: String(row.trxId || ''),
            status: String(row.status || 'pending'),
            time: String(row.timeLabel || ''),
            createdAt: Number(row.createdAtMs || 0),
          };
        });
        rows.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
        currentTransactions = rows.slice(0, 100);
        emitState();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'transactions');
      }
    )
  );

  userUnsubs.push(
    onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', uid)),
      (snap) => {
        const items = snap.docs.map((d) => {
          const n = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            userId: uid,
            title: String(n.title || ''),
            detail: String(n.detail || ''),
            time: String(n.timeLabel || ''),
            _ts: timestampToMillis(n.createdAt),
          };
        });
        items.sort((a, b) => b._ts - a._ts);
        currentNotifications = items.slice(0, 50).map(({ _ts: _ignored, ...rest }) => rest);
        emitState();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'notifications');
      }
    )
  );

  userUnsubs.push(
    onSnapshot(
      query(collection(db, 'supportThreads', uid, 'messages'), where('userId', '==', uid)),
      (snap) => {
        const items = snap.docs.map((d) => {
          const m = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            userId: uid,
            sender: (m.sender === 'support' ? 'support' : 'user') as 'user' | 'support',
            text: String(m.text || ''),
            time: String(m.timeLabel || ''),
            _ts: timestampToMillis(m.createdAt),
          };
        });
        items.sort((a, b) => {
          const ta = a._ts > 0 ? a._ts : Number.MAX_SAFE_INTEGER;
          const tb = b._ts > 0 ? b._ts : Number.MAX_SAFE_INTEGER;
          return ta - tb;
        });
        currentChatMessages = items.slice(-100).map(({ _ts: _ignored, ...rest }) => rest);
        emitState();
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `supportThreads/${uid}/messages`);
      }
    )
  );
}

function isValidTrxIdFormat(trx: string): boolean {
  const clean = trx.trim().toUpperCase();
  if (!clean || clean.length < 6 || clean.length > 64) return false;
  if (!/^[A-Z0-9]+$/.test(clean)) return false;
  if (
    clean.startsWith('WRONG') ||
    clean.startsWith('INVALID') ||
    clean.startsWith('FAKE') ||
    clean === '000000'
  ) {
    return false;
  }
  return true;
}

function computeVipUpgrade(
  curLevel: number,
  vipTotalDep: number,
  vipTotalBet: number
): { nextLevel: number; bonusAmt: number } {
  let nextLevel = curLevel;
  for (const tier of currentConfig.vipTiers) {
    if (vipTotalDep >= tier.depositReq && vipTotalBet >= tier.betReq) {
      nextLevel = Math.max(nextLevel, tier.level);
    }
  }
  if (nextLevel > curLevel) {
    const tier = currentConfig.vipTiers.find((t) => t.level === nextLevel);
    return { nextLevel, bonusAmt: tier ? Number(tier.bonus) || 0 : 0 };
  }
  return { nextLevel: curLevel, bonusAmt: 0 };
}

function requireActiveUser(): { ok: true; user: User; snap: PlayerCloudSnapshot } | { ok: false; res: CloudActionResult } {
  const snap = buildSnapshot();
  if (!currentUser || !snap) {
    return {
      ok: false,
      res: { ok: false, error: 'প্রথমে লগইন বা নিবন্ধন করুন।' },
    };
  }
  if (snap.isBanned) {
    return {
      ok: false,
      res: { ok: false, error: 'আপনার অ্যাকাউন্ট অ্যাডমিন দ্বারা স্থগিত করা হয়েছে।' },
    };
  }
  return { ok: true, user: currentUser, snap };
}

export function initSpgCloudSync(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  // Initial public config fetch (fast startup before Firestore listener emits)
  void fetch(apiEndpoint('/api/public/config'))
    .then((res) => (res.ok ? res.json() : null))
    .then((cfg) => {
      if (cfg && typeof cfg === 'object') {
        currentConfig = cfg as AdminConfig;
        emitConfig();
      }
    })
    .catch(() => {});

  configUnsub = onSnapshot(
    doc(db, 'platformConfig', 'main'),
    (snap) => {
      if (snap.exists()) {
        currentConfig = docToAdminConfig(snap.data() as Record<string, unknown>);
        emitConfig();
      }
    },
    () => {
      // Fall back quietly to DEFAULT_ADMIN_CONFIG / /api/public/config if offline
    }
  );

  onAuthStateChanged(auth, (user) => {
    void (async () => {
      if (suppressingAuthHook) return;
      if (!user) {
        clearUserListeners();
        currentUser = null;
        currentIsAdmin = false;
        currentProfileData = null;
        currentPrivateData = null;
        currentTransactions = [];
        currentNotifications = [];
        currentChatMessages = [];
        emitState();
        return;
      }

      currentUser = user;
      currentIsAdmin = await resolveAdminFlag(user);
      await ensurePlayerRecords(user);
      startUserListeners(user.uid);
      emitState();
      void verifyBackendSession(user);
    })();
  });

  const api = {
    isReady: () => initialized,
    isLoggedIn: () => Boolean(currentUser && currentProfileData),
    isAdmin: () => currentIsAdmin,
    getUid: () => currentUser?.uid || null,
    getEmail: () => (isSyntheticAuthEmail(currentUser?.email) ? String(currentPrivateData?.email || '') : currentUser?.email || null),
    getIdToken: async () => (currentUser ? currentUser.getIdToken() : null),
    getConfig: () => currentConfig,
    getState: () => buildSnapshot(),
    hasPendingLedgerOps: () => pendingLedgerOps > 0,

    registerWithUsername: async (params: {
      username: string;
      email: string;
      phone: string;
      password: string;
    }): Promise<CloudActionResult> => {
      const norm = normalizeUsernameInput(params.username);
      if (!norm) {
        return {
          ok: false,
          error: 'ইউজারনেম ৩ থেকে ২৪ অক্ষরের মধ্যে হতে হবে (শুধু ইংরেজি অক্ষর, সংখ্যা, _ অথবা -)।',
        };
      }
      const cleanEmail = String(params.email || '').trim().slice(0, 200);
      const cleanPhone = String(params.phone || '').trim().slice(0, 32);
      const password = String(params.password || '');

      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return { ok: false, error: 'সঠিক ইমেইল ঠিকানা লিখুন।' };
      }
      if (!cleanPhone || !/^\+?\d{8,15}$/.test(cleanPhone.replace(/[\s-]/g, ''))) {
        return { ok: false, error: 'সঠিক মোবাইল নম্বর লিখুন (যেমন: 017XXXXXXXX)।' };
      }
      if (password.length < 6 || password.length > 64) {
        return { ok: false, error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' };
      }

      let usernameDocExists = false;
      try {
        const existingName = await getDoc(doc(db, 'usernames', norm.key));
        if (existingName.exists()) {
          usernameDocExists = true;
          return {
            ok: false,
            error: 'এই ইউজারনেমটি ইতিমধ্যে ব্যবহৃত হয়েছে! অনুগ্রহ করে অন্য একটি ইউজারনেম দিন।',
          };
        }
      } catch {
        // Proceed to Firebase Auth uniqueness check
      }

      suppressingAuthHook = true;
      try {
        const authEmail = toSyntheticPlayerEmail(norm.key);
        const cred = await createUserWithEmailAndPassword(auth, authEmail, password);
        try {
          await updateProfile(cred.user, { displayName: norm.display });
        } catch {
          // Non-fatal profile displayName update
        }

        currentUser = cred.user;
        currentIsAdmin = false;
        await ensurePlayerRecords(cred.user, {
          username: norm.display,
          email: cleanEmail,
          phone: cleanPhone,
          usernameKey: norm.key,
        });
        startUserListeners(cred.user.uid);
        emitState();
        void verifyBackendSession(cred.user);
        return { ok: true, state: buildSnapshot() };
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/email-already-in-use' && !usernameDocExists) {
          try {
            const authEmail = toSyntheticPlayerEmail(norm.key);
            const cred = await signInWithEmailAndPassword(auth, authEmail, password);
            const existingProfile = await getDoc(doc(db, 'users', cred.user.uid));
            if (!existingProfile.exists()) {
              currentUser = cred.user;
              currentIsAdmin = false;
              await ensurePlayerRecords(cred.user, {
                username: norm.display,
                email: cleanEmail,
                phone: cleanPhone,
                usernameKey: norm.key,
              });
              startUserListeners(cred.user.uid);
              emitState();
              void verifyBackendSession(cred.user);
              return { ok: true, state: buildSnapshot() };
            }
            await firebaseSignOut(auth).catch(() => {});
          } catch {
            // Fall through to standard duplicate username message
          }
        }
        if (code === 'auth/email-already-in-use') {
          return {
            ok: false,
            error: 'এই ইউজারনেমটি ইতিমধ্যে নিবন্ধিত হয়েছে! অনুগ্রহ করে অন্য ইউজারনেম দিন অথবা লগইন করুন।',
          };
        }
        if (code === 'auth/weak-password') {
          return { ok: false, error: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।' };
        }
        if (code === 'auth/operation-not-allowed') {
          return {
            ok: false,
            error: 'Firebase Console-এ Email/Password Sign-In সক্রিয় করা নেই। দয়া করে Firebase Console > Authentication > Sign-in method থেকে Email/Password চালু করুন, অথবা Google দিয়ে সাইন ইন করুন।',
          };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'নিবন্ধন সম্পন্ন করা যায়নি।',
        };
      } finally {
        suppressingAuthHook = false;
      }
    },

    loginWithUsername: async (params: {
      username: string;
      password: string;
    }): Promise<CloudActionResult> => {
      const norm = normalizeUsernameInput(params.username);
      if (!norm) {
        return { ok: false, error: 'সঠিক ইউজারনেম লিখুন।' };
      }
      const password = String(params.password || '');
      if (!password) {
        return { ok: false, error: 'পাসওয়ার্ড লিখুন।' };
      }

      suppressingAuthHook = true;
      try {
        const cred = await signInWithEmailAndPassword(
          auth,
          toSyntheticPlayerEmail(norm.key),
          password
        );
        currentUser = cred.user;
        currentIsAdmin = await resolveAdminFlag(cred.user);
        await ensurePlayerRecords(cred.user, { username: norm.display });
        startUserListeners(cred.user.uid);
        emitState();
        void verifyBackendSession(cred.user);
        const snap = buildSnapshot();
        if (snap?.isBanned) {
          return {
            ok: false,
            error: 'আপনার অ্যাকাউন্ট অ্যাডমিন দ্বারা স্থগিত করা হয়েছে।',
            state: snap,
          };
        }
        return { ok: true, state: snap };
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
        ) {
          return { ok: false, error: 'ইউজারনেম অথবা পাসওয়ার্ড সঠিক নয়!' };
        }
        if (code === 'auth/operation-not-allowed') {
          return {
            ok: false,
            error: 'Firebase Console-এ Email/Password Sign-In সক্রিয় করা নেই।',
          };
        }
        if (code === 'auth/too-many-requests') {
          return { ok: false, error: 'অনেকবার ভুল চেষ্টা হয়েছে। কিছুক্ষণ পর আবার চেষ্টা করুন।' };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'লগইন করা যায়নি।',
        };
      } finally {
        suppressingAuthHook = false;
      }
    },

    changeLoginPassword: async (params: {
      oldPassword: string;
      newPassword: string;
    }): Promise<CloudActionResult> => {
      const check = requireActiveUser();
      if (!check.ok) return check.res;
      const { user } = check;

      const isPasswordUser = user.providerData.some((p) => p.providerId === 'password');
      if (!isPasswordUser || !user.email) {
        return {
          ok: false,
          error: 'আপনি Google দিয়ে সাইন ইন করেছেন; পাসওয়ার্ড আপনার Google অ্যাকাউন্ট থেকে পরিচালিত হয়।',
        };
      }

      const oldPass = String(params.oldPassword || '');
      const newPass = String(params.newPassword || '');
      if (newPass.length < 6 || newPass.length > 64) {
        return { ok: false, error: 'নতুন পাসওয়ার্ড ৬ থেকে ৬৪ অক্ষরের মধ্যে হতে হবে।' };
      }

      try {
        const credential = EmailAuthProvider.credential(user.email, oldPass);
        await reauthenticateWithCredential(user, credential);
        await updatePassword(user, newPass);
        await updateDoc(doc(db, 'users', user.uid, 'private', 'info'), {
          loginPassChanged: true,
          updatedAt: serverTimestamp(),
        });
        return { ok: true, state: buildSnapshot() };
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
          return { ok: false, error: 'পুরনো পাসওয়ার্ড সঠিক নয়।' };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'পাসওয়ার্ড পরিবর্তন করা যায়নি।',
        };
      }
    },

    signInWithGoogle: async (): Promise<CloudActionResult> => {
      try {
        const cred = await signInWithPopup(auth, googleProvider);
        if (!cred.user.emailVerified) {
          await firebaseSignOut(auth);
          return { ok: false, error: 'ভেরিফাইড Google ইমেইল প্রয়োজন।' };
        }
        currentUser = cred.user;
        currentIsAdmin = await resolveAdminFlag(cred.user);
        await ensurePlayerRecords(cred.user);
        startUserListeners(cred.user.uid);
        emitState();
        void verifyBackendSession(cred.user);
        const snap = buildSnapshot();
        if (snap?.isBanned) {
          return {
            ok: false,
            error: 'আপনার অ্যাকাউন্ট অ্যাডমিন দ্বারা স্থগিত করা হয়েছে।',
            state: snap,
          };
        }
        return { ok: true, state: snap };
      } catch (err) {
        const msg =
          err instanceof Error && err.message.includes('popup-closed-by-user')
            ? 'সাইন ইন পপআপ বন্ধ করা হয়েছে।'
            : err instanceof Error
              ? err.message
              : 'Google সাইন ইন ব্যর্থ হয়েছে।';
        return { ok: false, error: msg };
      }
    },

    signOut: async (): Promise<void> => {
      clearUserListeners();
      currentUser = null;
      currentIsAdmin = false;
      currentProfileData = null;
      currentPrivateData = null;
      currentTransactions = [];
      currentNotifications = [];
      currentChatMessages = [];
      await firebaseSignOut(auth);
      emitState();
    },

    refresh: async (): Promise<PlayerCloudSnapshot | null> => {
      if (!currentUser) return null;
      await ensurePlayerRecords(currentUser);
      emitState();
      return buildSnapshot();
    },

    submitDeposit: async (params: {
      method: string;
      channel: number;
      amount: number;
      trxId: string;
    }): Promise<CloudActionResult> => {
      const check = requireActiveUser();
      if (!check.ok) return check.res;
      const { user, snap } = check;

      const method = String(params.method || '').toLowerCase();
      const chNum = params.channel === 2 ? 2 : 1;
      const chCfg = currentConfig.channels[chNum];
      const effectiveMin =
        chNum === 1 && method === 'nagad'
          ? 100
          : chNum === 2
            ? Math.min(200, Number(chCfg.min) || 200)
            : Number(chCfg.min) || 200;
      const amt = Number(params.amount);
      const trx = String(params.trxId || '').trim().toUpperCase();

      if (!['bkash', 'nagad', 'rocket', 'upay'].includes(method)) {
        return { ok: false, error: 'অবৈধ পেমেন্ট মেথড।' };
      }
      if (!currentConfig.enabledMethods[method as keyof AdminConfig['enabledMethods']]) {
        return { ok: false, error: 'এই পেমেন্ট মেথডটি বর্তমানে বন্ধ আছে।' };
      }
      if (!chCfg.enabled) {
        return { ok: false, error: 'নির্বাচিত চ্যানেলটি সাময়িকভাবে বন্ধ আছে।' };
      }
      if (!amt || Number.isNaN(amt) || amt < effectiveMin || amt > chCfg.max) {
        return {
          ok: false,
          error: `ডিপোজিট পরিমাণ ৳${effectiveMin.toLocaleString()} থেকে ৳${chCfg.max.toLocaleString()} এর মধ্যে হতে হবে।`,
        };
      }
      if (!isValidTrxIdFormat(trx)) {
        return {
          ok: false,
          rejected: true,
          error: 'ভুল TrxID দেওয়া হয়েছে! সঠিক ৬+ অক্ষরের TrxID দিন।',
        };
      }

      const methodLabels: Record<string, string> = {
        bkash: 'বিকাশ',
        nagad: 'নগদ',
        rocket: 'রকেট',
        upay: 'উপায়',
      };
      const baseTitle = `${methodLabels[method] || method} ডিপোজিট`;
      const baseMeta = `TrxID: ${trx} · চ্যানেল ${chNum}`;
      const timeLabel = formatBdTime();

      try {
        const batch = writeBatch(db);
        const txRef = doc(collection(db, 'transactions'));
        batch.set(txRef, {
          userId: user.uid,
          username: snap.username.slice(0, 64),
          type: 'deposit',
          title: baseTitle,
          amount: amt,
          meta: baseMeta,
          method,
          trxId: trx.slice(0, 80),
          status: 'pending',
          timeLabel,
          baseTitle,
          baseMeta,
          createdAtMs: Date.now(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          userId: user.uid,
          title: 'ডিপোজিট পেন্ডিং',
          detail: `৳${amt.toLocaleString()} ডিপোজিট রিকোয়েস্ট (${trx}) অ্যাডমিন যাচাইয়ের জন্য জমা হয়েছে।`,
          timeLabel,
          read: false,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        return { ok: true, state: buildSnapshot() };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'ডিপোজিট জমা দেওয়া যায়নি।',
        };
      }
    },

    linkWallet: async (params: {
      group: string;
      name: string;
      number: string;
      withdrawPassword: string;
    }): Promise<CloudActionResult> => {
      const check = requireActiveUser();
      if (!check.ok) return check.res;
      const { user } = check;

      const group = String(params.group || 'bKash').trim();
      const name = String(params.name || '').trim().slice(0, 80);
      const number = String(params.number || '').trim();
      const withdrawPassword = String(params.withdrawPassword || '').trim();

      if (!name) return { ok: false, error: 'অনুগ্রহ করে পূর্ণ নাম লিখুন।' };
      if (!/^01\d{9}$/.test(number)) {
        return { ok: false, error: 'সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন।' };
      }
      if (!withdrawPassword || withdrawPassword.length < 4 || withdrawPassword.length > 64) {
        return { ok: false, error: 'কমপক্ষে ৪ ডিজিটের ট্রানজেকশন পাসওয়ার্ড দিন।' };
      }

      const privRef = doc(db, 'users', user.uid, 'private', 'info');
      const lockRef = doc(db, 'walletLocks', number);
      try {
        const [privSnap, lockSnap] = await Promise.all([getDoc(privRef), getDoc(lockRef)]);
        if (lockSnap.exists()) {
          const lockData = lockSnap.data() as Record<string, unknown>;
          if (lockData.ownerUid !== user.uid) {
            return {
              ok: false,
              error: 'এই ওয়ালেট নম্বরটি ইতিমধ্যে অন্য একটি অ্যাকাউন্টে যুক্ত রয়েছে! একটি ওয়ালেট নম্বর শুধুমাত্র একটি অ্যাকাউন্টে ব্যবহার করা যাবে।',
            };
          }
          return {
            ok: false,
            error: 'এই ওয়ালেট নম্বরটি ইতিমধ্যে আপনার অ্যাকাউন্টে যুক্ত রয়েছে।',
          };
        }

        const existing = (privSnap.exists() ? privSnap.data() : currentPrivateData || {}) as Record<
          string,
          unknown
        >;
        const existingWallets = Array.isArray(existing.wallets)
          ? (existing.wallets as WalletRecord[])
          : [];
        if (existingWallets.some((w) => String(w.number || '').trim() === number)) {
          return {
            ok: false,
            error: 'এই ওয়ালেট নম্বরটি ইতিমধ্যে আপনার অ্যাকাউন্টে যুক্ত রয়েছে।',
          };
        }
        if (existingWallets.length >= 5) {
          return { ok: false, error: 'সর্বোচ্চ ৫টি ই-ওয়ালেট যুক্ত করা যায়।' };
        }
        const pinCheck = await verifyWithdrawPassword(user.uid, withdrawPassword, existing);
        if (pinCheck.hasPin && !pinCheck.valid) {
          return { ok: false, error: 'বিদ্যমান লেনদেন পাসওয়ার্ড মিলছে না।' };
        }
        const nextHash = pinCheck.existingHash || (await hashWithdrawPassword(user.uid, withdrawPassword));

        const nextWallets: WalletRecord[] = [
          ...existingWallets,
          {
            id: `w_${Date.now()}`,
            group,
            name,
            number,
            addedAt: formatBdTime(),
          },
        ];

        const allowedGroup = (['bKash', 'Nagad', 'Rocket', 'Upay'].includes(group) ? group : 'bKash') as
          | 'bKash'
          | 'Nagad'
          | 'Rocket'
          | 'Upay';

        const batch = writeBatch(db);
        batch.set(lockRef, {
          ownerUid: user.uid,
          group: allowedGroup,
          createdAt: serverTimestamp(),
        });
        batch.update(privRef, {
          wallets: nextWallets,
          walletBound: true,
          withdrawPasswordHash: nextHash,
          ...('withdrawPassword' in existing ? { withdrawPassword: deleteField() } : {}),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        return { ok: true, state: buildSnapshot() };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('already-exists')) {
          return {
            ok: false,
            error: 'এই ওয়ালেট নম্বরটি ইতিমধ্যে অন্য একটি অ্যাকাউন্টে যুক্ত রয়েছে! একটি ওয়ালেট নম্বর শুধুমাত্র একটি অ্যাকাউন্টে ব্যবহার করা যাবে।',
          };
        }
        return {
          ok: false,
          error: msg || 'ই-ওয়ালেট যুক্ত করা যায়নি।',
        };
      }
    },

    submitWithdraw: async (params: {
      amount: number;
      withdrawPassword: string;
    }): Promise<CloudActionResult> => {
      const check = requireActiveUser();
      if (!check.ok) return check.res;
      const { user, snap } = check;

      const amt = Number(params.amount);
      const pass = String(params.withdrawPassword || '').trim();
      const limits = currentConfig.withdrawLimits;

      if (snap.turnover > 0) {
        return {
          ok: false,
          error: `উত্তোলনের জন্য এখনো ৳${snap.turnover.toFixed(2)} টার্নওভার বাকি আছে।`,
        };
      }
      if (!snap.wallets.length) {
        return { ok: false, error: 'উত্তোলনের আগে অন্তত একটি ই-ওয়ালেট যুক্ত করুন।' };
      }
      if (!amt || Number.isNaN(amt) || amt < limits.min || amt > limits.max) {
        return {
          ok: false,
          error: `উত্তোলনের পরিমাণ অবশ্যই ৳${limits.min.toLocaleString()} থেকে ৳${limits.max.toLocaleString()} এর মধ্যে হতে হবে।`,
        };
      }
      if (amt > snap.balance) {
        return { ok: false, error: 'আপনার অ্যাকাউন্টে পর্যাপ্ত ব্যালেন্স নেই।' };
      }

      const privRef = doc(db, 'users', user.uid, 'private', 'info');
      const userRef = doc(db, 'users', user.uid);
      try {
        const [privSnap, userSnap] = await Promise.all([getDoc(privRef), getDoc(userRef)]);
        const priv = (privSnap.exists() ? privSnap.data() : {}) as Record<string, unknown>;
        const pinCheck = await verifyWithdrawPassword(user.uid, pass, priv);
        if (!pinCheck.hasPin || !pinCheck.valid) {
          return { ok: false, error: 'সঠিক ট্রানজেকশন পাসওয়ার্ড লিখুন।' };
        }
        const liveBal = Number((userSnap.data() as Record<string, unknown>)?.balance || 0);
        if (amt > liveBal) {
          return { ok: false, error: 'আপনার অ্যাকাউন্টে পর্যাপ্ত ব্যালেন্স নেই।' };
        }

        const primaryWallet = snap.wallets[0];
        const maskedNum = `*******${String(primaryWallet.number).slice(-4)}`;
        const baseTitle = `${primaryWallet.group} উত্তোলন`;
        const baseMeta = `${primaryWallet.group} ${maskedNum}`;
        const timeLabel = formatBdTime();
        const nextBalance = Number((liveBal - amt).toFixed(2));

        const batch = writeBatch(db);
        batch.update(userRef, {
          balance: nextBalance,
          updatedAt: serverTimestamp(),
        });

        const txRef = doc(collection(db, 'transactions'));
        batch.set(txRef, {
          userId: user.uid,
          username: snap.username.slice(0, 64),
          type: 'withdraw',
          title: baseTitle,
          amount: amt,
          meta: baseMeta,
          method: primaryWallet.group.toLowerCase(),
          trxId: '',
          status: 'pending',
          timeLabel,
          baseTitle,
          baseMeta,
          createdAtMs: Date.now(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          userId: user.uid,
          title: 'উত্তোলন রিকোয়েস্ট',
          detail: `৳${amt.toLocaleString()} উত্তোলন রিকোয়েস্ট (${baseMeta}) অ্যাডমিন যাচাইয়ের জন্য পেন্ডিং আছে।`,
          timeLabel,
          read: false,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        return { ok: true, state: buildSnapshot() };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'উত্তোলন রিকোয়েস্ট পাঠানো যায়নি।',
        };
      }
    },

    savePersonalInfo: async (params: {
      fullName: string;
      city: string;
      nickname: string;
      google: string;
      email: string;
      phone: string;
    }): Promise<CloudActionResult> => {
      const check = requireActiveUser();
      if (!check.ok) return check.res;
      const { user } = check;

      const city = String(params.city || '').trim().slice(0, 80);
      if (!city) return { ok: false, error: 'অনুগ্রহ করে শহর (*) পূরণ করুন।' };

      const nickname = String(params.nickname || '').trim().slice(0, 64);
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', user.uid, 'private', 'info'), {
          fullName: String(params.fullName || '').trim().slice(0, 120),
          city,
          nickname,
          google: String(params.google || '').trim().slice(0, 120),
          email: String(params.email || user.email || '').trim().slice(0, 200),
          phone: String(params.phone || '').trim().slice(0, 32),
          updatedAt: serverTimestamp(),
        });

        if (nickname && nickname.length >= 2) {
          batch.update(doc(db, 'users', user.uid), {
            username: nickname,
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
        return { ok: true, state: buildSnapshot() };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'ব্যক্তিগত তথ্য সংরক্ষণ করা যায়নি।',
        };
      }
    },

    saveWithdrawPassword: async (params: {
      oldPassword: string;
      newPassword: string;
    }): Promise<CloudActionResult> => {
      const check = requireActiveUser();
      if (!check.ok) return check.res;
      const { user } = check;

      const newPass = String(params.newPassword || '').trim();
      const oldPass = String(params.oldPassword || '').trim();
      if (newPass.length < 4 || newPass.length > 64) {
        return { ok: false, error: 'নতুন পাসওয়ার্ড ৪ থেকে ৬৪ অক্ষরের মধ্যে হতে হবে।' };
      }

      const privRef = doc(db, 'users', user.uid, 'private', 'info');
      try {
        const privSnap = await getDoc(privRef);
        const existing = (privSnap.exists() ? privSnap.data() : {}) as Record<string, unknown>;
        const pinCheck = await verifyWithdrawPassword(user.uid, oldPass, existing);
        if (pinCheck.hasPin && !pinCheck.valid) {
          return { ok: false, error: 'পুরনো লেনদেন পাসওয়ার্ড সঠিক নয়।' };
        }
        const nextHash = await hashWithdrawPassword(user.uid, newPass);
        await updateDoc(privRef, {
          withdrawPasswordHash: nextHash,
          ...('withdrawPassword' in existing ? { withdrawPassword: deleteField() } : {}),
          updatedAt: serverTimestamp(),
        });
        return { ok: true, state: buildSnapshot() };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'লেনদেন পাসওয়ার্ড সংরক্ষণ করা যায়নি।',
        };
      }
    },

    applyPromoCode: async (params: { code: string }): Promise<CloudActionResult> => {
      const check = requireActiveUser();
      if (!check.ok) return check.res;
      const { user, snap } = check;

      const code = String(params.code || '').trim().toUpperCase();
      if (!currentConfig.promoCodes.map((c) => c.toUpperCase()).includes(code)) {
        return { ok: false, error: 'অবৈধ প্রোমো কোড!' };
      }
      if (!snap.hasDepositedOnce) {
        return { ok: false, error: 'প্রোমো কোড ব্যবহার করতে আগে অন্তত একটি অনুমোদিত ডিপোজিট প্রয়োজন।' };
      }

      let used = [...snap.promo.usedCodes];
      let needsAfterThree = snap.promo.needsDepositAfterThree;
      let confirmedSinceThree = snap.promo.depositConfirmedSinceThree;

      if (used.length >= 3) {
        if (!confirmedSinceThree) {
          return {
            ok: false,
            error: 'আপনি ৩টি প্রোমো কোড ব্যবহার করেছেন। পুনরায় ব্যবহারের জন্য একটি ডিপোজিট নিশ্চিত করুন।',
          };
        }
        used = [];
        needsAfterThree = false;
        confirmedSinceThree = false;
      }

      if (used.includes(code)) {
        return { ok: false, error: `${code} প্রোমো কোডটি ইতিমধ্যে ব্যবহৃত হয়েছে।` };
      }

      if (snap.promo.lastUsedAt && Date.now() - snap.promo.lastUsedAt < THREE_HOURS_MS) {
        const remMin = Math.ceil((THREE_HOURS_MS - (Date.now() - snap.promo.lastUsedAt)) / 60000);
        return { ok: false, error: `পরবর্তী প্রোমো কোড ব্যবহারের জন্য আরও ${remMin} মিনিট অপেক্ষা করুন।` };
      }

      const rate = Math.max(0, Number(currentConfig.promoRatePer100) || 5);
      const units = Math.max(1, Math.floor(snap.vip.totalDeposit / 100));
      const bonus = Number((units * rate).toFixed(2));
      if (bonus <= 0) {
        return { ok: false, error: 'প্রোমো বোনাস হিসাব করা যায়নি।' };
      }

      used.push(code);
      if (used.length >= 3) {
        needsAfterThree = true;
        confirmedSinceThree = false;
      }

      const timeLabel = formatBdTime();
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', user.uid), {
          balance: Number((snap.balance + bonus).toFixed(2)),
          turnover: Number((snap.turnover + bonus * 5).toFixed(2)),
          usedPromoCodes: used,
          lastPromoUsedAt: Date.now(),
          needsDepositAfterThree: needsAfterThree,
          depositConfirmedSinceThree: confirmedSinceThree,
          updatedAt: serverTimestamp(),
        });

        const txRef = doc(collection(db, 'transactions'));
        batch.set(txRef, {
          userId: user.uid,
          username: snap.username.slice(0, 64),
          type: 'promo',
          title: `প্রোমো কোড বোনাস (${code})`,
          amount: bonus,
          meta: `${code} · 5x টার্নওভার`,
          method: 'promo',
          trxId: code,
          status: 'success',
          timeLabel,
          baseTitle: `প্রোমো কোড বোনাস (${code})`,
          baseMeta: `${code} · 5x টার্নওভার`,
          createdAtMs: Date.now(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          userId: user.uid,
          title: 'প্রোমো কোড সফল',
          detail: `${code} কোড ব্যবহার করে ৳${bonus} বোনাস পেয়েছেন!`,
          timeLabel,
          read: false,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        return { ok: true, bonus, state: buildSnapshot() };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'প্রোমো কোড ব্যবহার করা যায়নি।',
        };
      }
    },

    claimBonusOffer: async (params: {
      bonusId: string;
      title: string;
      rewardText: string;
      reqType: string;
      reqDep: number;
      bonusAmt: number;
    }): Promise<CloudActionResult> => {
      const check = requireActiveUser();
      if (!check.ok) return check.res;
      const { user, snap } = check;

      const bId = String(params.bonusId || '').trim();
      if (!bId) return { ok: false, error: 'অবৈধ বোনাস অফার।' };
      if (snap.bonus.claimedIds.includes(bId)) {
        return { ok: false, error: 'এই বোনাসটি ইতিমধ্যে দাবি করা হয়েছে।' };
      }
      if (params.reqType === 'first' && !snap.hasDepositedOnce) {
        return { ok: false, error: 'প্রথমবার অনুমোদিত ডিপোজিট সম্পন্ন করলে এই বোনাস দাবি করা যাবে।' };
      }
      if (params.reqType !== 'first' && snap.vip.totalDeposit < (Number(params.reqDep) || 0)) {
        return {
          ok: false,
          error: `এই বোনাসের জন্য মোট ডিপোজিট কমপক্ষে ৳${Number(params.reqDep).toLocaleString()} হতে হবে।`,
        };
      }

      const bonusAmt = Math.max(0, Number(params.bonusAmt) || 0);
      const timeLabel = formatBdTime();
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'users', user.uid), {
          balance: Number((snap.balance + bonusAmt).toFixed(2)),
          turnover: Number((snap.turnover + bonusAmt * 5).toFixed(2)),
          claimedBonuses: [...snap.bonus.claimedIds, bId],
          updatedAt: serverTimestamp(),
        });

        if (bonusAmt > 0) {
          const txRef = doc(collection(db, 'transactions'));
          batch.set(txRef, {
            userId: user.uid,
            username: snap.username.slice(0, 64),
            type: 'bonus',
            title: String(params.title || 'ডিপোজিট বোনাস').slice(0, 160),
            amount: bonusAmt,
            meta: `${String(params.rewardText || '')} · 5x টার্নওভার`,
            method: 'bonus',
            trxId: bId,
            status: 'success',
            timeLabel,
            baseTitle: String(params.title || 'ডিপোজিট বোনাস').slice(0, 160),
            baseMeta: `${String(params.rewardText || '')} · 5x টার্নওভার`,
            createdAtMs: Date.now(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          userId: user.uid,
          title: 'বোনাস দাবি সম্পন্ন',
          detail: `${params.title} (${params.rewardText}) আপনার অ্যাকাউন্টে যোগ হয়েছে।`,
          timeLabel,
          read: false,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        return { ok: true, state: buildSnapshot() };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'বোনাস দাবি করা যায়নি।',
        };
      }
    },

    claimCashback: async (): Promise<CloudActionResult> => {
      const check = requireActiveUser();
      if (!check.ok) return check.res;
      const { user, snap } = check;
      const uid = user.uid;
      const timeLabel = formatBdTime();

      return enqueueLedgerOp(async (): Promise<CloudActionResult> => {
        try {
          const userRef = doc(db, 'users', uid);
          const txRef = doc(collection(db, 'transactions'));
          const notifRef = doc(collection(db, 'notifications'));
          const outcome = await runTransaction(db, async (tx) => {
            const userDoc = await tx.get(userRef);
            if (!userDoc.exists()) throw new Error('USER_MISSING');
            const d = userDoc.data() as Record<string, unknown>;
            const curBal = Number(d.balance || 0);
            const curTotalBet = Math.max(0, Number(d.vipTotalBet || 0));
            const curSettled = Math.max(0, Math.min(curTotalBet, Number(d.cashbackSettledBet || 0)));
            const curClaimed = Math.max(0, Number(d.cashbackTotalClaimed || 0));
            const uname = String(d.username || snap.username || 'player').slice(0, 64);

            const eligible = Math.max(0, Number((curTotalBet - curSettled).toFixed(2)));
            const units = Math.floor((eligible + 1e-6) / 10);
            if (units <= 0) {
              throw new Error('NO_CASHBACK');
            }
            const reward = Number((units * 0.01).toFixed(2));
            const nextSettled = Math.min(curTotalBet, Number((curSettled + units * 10).toFixed(2)));
            const nextBal = Number((curBal + reward).toFixed(2));
            const nextClaimed = Number((curClaimed + reward).toFixed(2));

            tx.update(userRef, {
              balance: nextBal,
              cashbackSettledBet: nextSettled,
              cashbackTotalClaimed: nextClaimed,
              updatedAt: serverTimestamp(),
            });

            tx.set(txRef, {
              userId: uid,
              username: uname,
              type: 'bonus',
              title: 'ক্যাশব্যাক বোনাস (Cashback)',
              amount: reward,
              meta: `৳${(units * 10).toLocaleString()} বেট ক্যাশব্যাক`,
              method: 'cashback',
              trxId: `CB${Date.now().toString().slice(-6)}`,
              status: 'success',
              timeLabel,
              baseTitle: 'ক্যাশব্যাক বোনাস (Cashback)',
              baseMeta: `৳${(units * 10).toLocaleString()} বেট ক্যাশব্যাক`,
              createdAtMs: Date.now(),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            tx.set(notifRef, {
              userId: uid,
              title: 'ক্যাশব্যাক দাবি সফল',
              detail: `৳${reward.toFixed(2)} ক্যাশব্যাক আপনার মূল ব্যালেন্সে যোগ হয়েছে।`,
              timeLabel,
              read: false,
              createdAt: serverTimestamp(),
            });

            return {
              reward,
              updatedFields: {
                balance: nextBal,
                cashbackSettledBet: nextSettled,
                cashbackTotalClaimed: nextClaimed,
              },
            };
          });

          if (currentProfileData && currentUser?.uid === uid) {
            currentProfileData = { ...currentProfileData, ...outcome.updatedFields };
          }
          emitState();
          return { ok: true, bonus: outcome.reward, state: buildSnapshot() };
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          if (msg === 'NO_CASHBACK') {
            return {
              ok: false,
              error: 'দাবি করার মতো ক্যাশব্যাক নেই। প্রতি ৳১০ বেটে ৳০.০১ ক্যাশব্যাক পাবেন।',
            };
          }
          return {
            ok: false,
            error: msg || 'ক্যাশব্যাক দাবি করা যায়নি।',
          };
        }
      });
    },

    sendSupportMessage: async (text: string): Promise<CloudActionResult> => {
      const check = requireActiveUser();
      if (!check.ok) return check.res;
      const { user, snap } = check;

      const cleanText = String(text || '').trim();
      if (!cleanText) return { ok: false, error: 'মেসেজ লিখুন।' };

      const timeLabel = formatBdClock();
      try {
        const batch = writeBatch(db);
        const threadRef = doc(db, 'supportThreads', user.uid);
        const msgRef = doc(collection(db, 'supportThreads', user.uid, 'messages'));

        batch.set(threadRef, {
          userId: user.uid,
          username: snap.username.slice(0, 64),
          lastMessage: cleanText.slice(0, 600),
          lastSender: 'user',
          updatedAt: serverTimestamp(),
        });

        batch.set(msgRef, {
          userId: user.uid,
          sender: 'user',
          text: cleanText.slice(0, 1000),
          timeLabel,
          createdAt: serverTimestamp(),
        });

        await batch.commit();
        return { ok: true, state: buildSnapshot() };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'মেসেজ পাঠানো যায়নি।',
        };
      }
    },

    recordGameBet: async (amount: number, gameId?: string, gameTitle?: string): Promise<void> => {
      const check = requireActiveUser();
      if (!check.ok) return;
      const { user, snap } = check;
      const amt = Number(amount) || 0;
      if (amt <= 0) return;

      const uid = user.uid;
      const meta = resolveActiveGameMeta(gameId, gameTitle);
      if (currentProfileData && currentUser?.uid === uid) {
        const curBal = Number(currentProfileData.balance || 0);
        const curTurn = Math.max(0, Number(currentProfileData.turnover || 0));
        const curVipBet = Number(currentProfileData.vipTotalBet || 0);
        currentProfileData = {
          ...currentProfileData,
          balance: Math.max(0, Number((curBal - amt).toFixed(2))),
          turnover: Math.max(0, Number((curTurn - amt).toFixed(2))),
          vipTotalBet: Number((curVipBet + amt).toFixed(2)),
        };
      }
      await enqueueLedgerOp(async () => {
        try {
          const userRef = doc(db, 'users', uid);
          const histRef = doc(collection(db, 'users', uid, 'gameHistory'));
          const txRef = doc(collection(db, 'transactions'));
          const updatedFields = await runLedgerTransactionWithRetry(() =>
            runTransaction(db, async (tx) => {
              const userDoc = await tx.get(userRef);
              if (!userDoc.exists()) return null;
              const d = userDoc.data() as Record<string, unknown>;
              const curBal = Number(d.balance || 0);
              const curTurn = Math.max(0, Number(d.turnover || 0));
              const curVipLevel = Number(d.vipLevel || 0);
              const curVipDep = Number(d.vipTotalDeposit || 0);
              const curVipBet = Number(d.vipTotalBet || 0);
              const uname = String(d.username || snap.username || 'player').slice(0, 64);

              const nextBal = Math.max(0, Number((curBal - amt).toFixed(2)));
              const nextTurn = Math.max(0, Number((curTurn - amt).toFixed(2)));
              const nextBet = Number((curVipBet + amt).toFixed(2));
              const { nextLevel, bonusAmt } = computeVipUpgrade(curVipLevel, curVipDep, nextBet);

              const finalBal = Number((nextBal + bonusAmt).toFixed(2));
              const finalTurn = Number((nextTurn + bonusAmt * 5).toFixed(2));

              tx.update(userRef, {
                balance: finalBal,
                turnover: finalTurn,
                vipLevel: nextLevel,
                vipTotalBet: nextBet,
                updatedAt: serverTimestamp(),
              });

              tx.set(histRef, {
                userId: uid,
                gameId: meta.gameId,
                gameTitle: meta.gameTitle,
                mode: meta.mode,
                eventType: 'bet',
                amount: amt,
                detail: 'Bet placed',
                createdAtMs: Date.now(),
                createdAt: serverTimestamp(),
              });

              if (nextLevel > curVipLevel && bonusAmt > 0) {
                const timeLabel = formatBdTime();
                tx.set(txRef, {
                  userId: uid,
                  username: uname,
                  type: 'bonus',
                  title: `VIP ${nextLevel} লেভেল আপ বোনাস`,
                  amount: bonusAmt,
                  meta: `VIP ${curVipLevel} → VIP ${nextLevel}`,
                  method: 'vip',
                  trxId: '',
                  status: 'success',
                  timeLabel,
                  baseTitle: `VIP ${nextLevel} লেভেল আপ বোনাস`,
                  baseMeta: `VIP ${curVipLevel} → VIP ${nextLevel}`,
                  createdAtMs: Date.now(),
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }

              return {
                balance: finalBal,
                turnover: finalTurn,
                vipLevel: nextLevel,
                vipTotalBet: nextBet,
              };
            })
          );
          if (updatedFields && currentProfileData && currentUser?.uid === uid) {
            currentProfileData = { ...currentProfileData, ...updatedFields };
          }
        } catch (err) {
          console.warn('recordGameBet sync warning:', err);
        }
      });
    },

    refundGameBet: async (
      amount: number,
      turnoverDelta: number,
      gameId?: string,
      gameTitle?: string
    ): Promise<void> => {
      const check = requireActiveUser();
      if (!check.ok) return;
      const { user } = check;
      const amt = Number(amount) || 0;
      const tDelta = Number(turnoverDelta) || 0;
      if (amt <= 0) return;

      const uid = user.uid;
      const meta = resolveActiveGameMeta(gameId, gameTitle);
      if (currentProfileData && currentUser?.uid === uid) {
        const curBal = Number(currentProfileData.balance || 0);
        const curTurn = Math.max(0, Number(currentProfileData.turnover || 0));
        const curVipBet = Number(currentProfileData.vipTotalBet || 0);
        currentProfileData = {
          ...currentProfileData,
          balance: Number((curBal + amt).toFixed(2)),
          turnover: Math.max(0, Number((curTurn + tDelta).toFixed(2))),
          vipTotalBet: Math.max(0, Number((curVipBet - amt).toFixed(2))),
        };
      }
      await enqueueLedgerOp(async () => {
        try {
          const userRef = doc(db, 'users', uid);
          const histRef = doc(collection(db, 'users', uid, 'gameHistory'));
          const updatedFields = await runLedgerTransactionWithRetry(() =>
            runTransaction(db, async (tx) => {
              const userDoc = await tx.get(userRef);
              if (!userDoc.exists()) return null;
              const d = userDoc.data() as Record<string, unknown>;
              const curBal = Number(d.balance || 0);
              const curTurn = Math.max(0, Number(d.turnover || 0));
              const curVipBet = Number(d.vipTotalBet || 0);
              const curSettled = Math.max(0, Number(d.cashbackSettledBet || 0));

              const finalBal = Number((curBal + amt).toFixed(2));
              const finalTurn = Math.max(0, Number((curTurn + tDelta).toFixed(2)));
              const finalVipBet = Math.max(0, Number((curVipBet - amt).toFixed(2)));
              const finalSettled = Math.min(curSettled, finalVipBet);

              tx.update(userRef, {
                balance: finalBal,
                turnover: finalTurn,
                vipTotalBet: finalVipBet,
                cashbackSettledBet: finalSettled,
                updatedAt: serverTimestamp(),
              });

              tx.set(histRef, {
                userId: uid,
                gameId: meta.gameId,
                gameTitle: meta.gameTitle,
                mode: meta.mode,
                eventType: 'refund',
                amount: amt,
                detail: 'Bet refunded',
                createdAtMs: Date.now(),
                createdAt: serverTimestamp(),
              });

              return {
                balance: finalBal,
                turnover: finalTurn,
                vipTotalBet: finalVipBet,
                cashbackSettledBet: finalSettled,
              };
            })
          );
          if (updatedFields && currentProfileData && currentUser?.uid === uid) {
            currentProfileData = { ...currentProfileData, ...updatedFields };
          }
        } catch (err) {
          console.warn('refundGameBet sync warning:', err);
        }
      });
    },

    recordGameWin: async (
      amount: number,
      title: string,
      detail: string,
      gameId?: string,
      gameTitle?: string
    ): Promise<void> => {
      const check = requireActiveUser();
      if (!check.ok) return;
      const { user, snap } = check;
      const amt = Number(amount) || 0;
      if (amt <= 0) return;

      const uid = user.uid;
      const meta = resolveActiveGameMeta(gameId, gameTitle);
      const timeLabel = formatBdTime();
      if (currentProfileData && currentUser?.uid === uid) {
        const curBal = Number(currentProfileData.balance || 0);
        const curTurn = Math.max(0, Number(currentProfileData.turnover || 0));
        currentProfileData = {
          ...currentProfileData,
          balance: Number((curBal + amt).toFixed(2)),
          turnover: Math.max(0, Number((curTurn - amt).toFixed(2))),
        };
      }
      await enqueueLedgerOp(async () => {
        try {
          const userRef = doc(db, 'users', uid);
          const histRef = doc(collection(db, 'users', uid, 'gameHistory'));
          const txRef = doc(collection(db, 'transactions'));
          const notifRef = doc(collection(db, 'notifications'));
          const updatedFields = await runLedgerTransactionWithRetry(() =>
            runTransaction(db, async (tx) => {
              const userDoc = await tx.get(userRef);
              if (!userDoc.exists()) return null;
              const d = userDoc.data() as Record<string, unknown>;
              const curBal = Number(d.balance || 0);
              const curTurn = Math.max(0, Number(d.turnover || 0));
              const uname = String(d.username || snap.username || 'player').slice(0, 64);

              const finalBal = Number((curBal + amt).toFixed(2));
              const finalTurn = Math.max(0, Number((curTurn - amt).toFixed(2)));

              tx.update(userRef, {
                balance: finalBal,
                turnover: finalTurn,
                updatedAt: serverTimestamp(),
              });

              tx.set(histRef, {
                userId: uid,
                gameId: meta.gameId,
                gameTitle: meta.gameTitle,
                mode: meta.mode,
                eventType: 'win',
                amount: amt,
                detail: String(detail || title || 'Win').slice(0, 240),
                createdAtMs: Date.now(),
                createdAt: serverTimestamp(),
              });

              tx.set(txRef, {
                userId: uid,
                username: uname,
                type: 'bonus',
                title: String(title || 'গেম উইন').slice(0, 160),
                amount: amt,
                meta: String(detail || 'Play Now').slice(0, 240),
                method: 'game',
                trxId: '',
                status: 'success',
                timeLabel,
                baseTitle: String(title || 'গেম উইন').slice(0, 160),
                baseMeta: String(detail || 'Play Now').slice(0, 240),
                createdAtMs: Date.now(),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });

              tx.set(notifRef, {
                userId: uid,
                title: String(title || 'গেম উইন').slice(0, 160),
                detail: `৳${amt.toFixed(2)} ${String(detail || '')}`.slice(0, 600),
                timeLabel,
                read: false,
                createdAt: serverTimestamp(),
              });

              return {
                balance: finalBal,
                turnover: finalTurn,
              };
            })
          );
          if (updatedFields && currentProfileData && currentUser?.uid === uid) {
            currentProfileData = { ...currentProfileData, ...updatedFields };
          }
        } catch (err) {
          console.warn('recordGameWin sync warning:', err);
        }
      });
    },
  };

  (window as unknown as { SPG_CLOUD: typeof api }).SPG_CLOUD = api;
}
