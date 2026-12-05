import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  adminConfigToFirestoreDoc,
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  DEFAULT_ADMIN_CONFIG,
  docToAdminConfig,
  formatBdClock,
  formatBdTime,
  handleFirestoreError,
  OperationType,
  timestampToMillis,
} from '../../lib/firebase';
import type {
  AdminConfig,
  ChatMessage,
  FlatTransaction,
  GameForceMode,
  GameHistoryEntry,
  InboxNotification,
  PlayerRecord,
  TransactionRecord,
  WalletRecord,
} from '../types';

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if ((user.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function ensurePlatformConfigSeeded(): Promise<AdminConfig> {
  const ref = doc(db, 'platformConfig', 'main');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return docToAdminConfig(snap.data() as Record<string, unknown>);
    }
    await setDoc(ref, adminConfigToFirestoreDoc(DEFAULT_ADMIN_CONFIG, serverTimestamp()));
    return DEFAULT_ADMIN_CONFIG;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platformConfig/main');
  }
}

interface DashboardCallbacks {
  onPlayers: (players: PlayerRecord[]) => void;
  onTransactions: (transactions: FlatTransaction[]) => void;
  onConfig: (config: AdminConfig) => void;
  onError?: (err: unknown) => void;
}

export function subscribeAdminDashboard(callbacks: DashboardCallbacks): () => void {
  let rawUsers: Array<{ uid: string; data: Record<string, unknown> }> = [];
  let rawTransactions: FlatTransaction[] = [];
  let rawNotifications: Record<string, InboxNotification[]> = {};
  const privateCache: Record<string, Record<string, unknown>> = {};
  const chatCache: Record<string, ChatMessage[]> = {};
  const gameHistoryCache: Record<string, GameHistoryEntry[]> = {};
  const chatThreadTimestamps: Record<string, string> = {};
  let disposed = false;

  const rebuildPlayers = () => {
    if (disposed) return;

    const txByUser: Record<string, TransactionRecord[]> = {};
    for (const tx of rawTransactions) {
      const uid = tx.userId || '';
      if (!uid) continue;
      if (!txByUser[uid]) txByUser[uid] = [];
      txByUser[uid].push(tx);
    }

    const assembled: PlayerRecord[] = rawUsers.map(({ uid, data }) => {
      const priv = privateCache[uid] || {};
      const wallets: WalletRecord[] = Array.isArray(priv.wallets)
        ? (priv.wallets as WalletRecord[])
        : [];
      const fullName = String(priv.fullName || '');
      const city = String(priv.city || '');
      const nickname = String(priv.nickname || '');
      const google = String(priv.google || '');
      const email = String(priv.email || '');
      const phone = String(priv.phone || '');

      return {
        uid,
        username: String(data.username || email.split('@')[0] || 'player'),
        contact: email || phone || '',
        balance: Number(data.balance || 0),
        turnover: Math.max(0, Number(data.turnover || 0)),
        vip: {
          level: Number(data.vipLevel || 0),
          totalDeposit: Number(data.vipTotalDeposit || 0),
          totalBet: Number(data.vipTotalBet || 0),
        },
        promo: {
          usedCodes: Array.isArray(data.usedPromoCodes)
            ? data.usedPromoCodes.map(String)
            : [],
          lastUsedAt: Number(data.lastPromoUsedAt || 0) || null,
          needsDepositAfterThree: Boolean(data.needsDepositAfterThree),
          depositConfirmedSinceThree: Boolean(data.depositConfirmedSinceThree),
        },
        transactions: txByUser[uid] || [],
        gameHistory: gameHistoryCache[uid] || [],
        wallets,
        security: {
          personalInfo: {
            fullName,
            city,
            nickname,
            google,
            email,
            phone,
          },
          walletBound: Boolean(priv.walletBound || wallets.length > 0),
          loginPassChanged: Boolean(priv.loginPassChanged),
          hasWithdrawPassword: Boolean(priv.withdrawPasswordHash || priv.withdrawPassword),
        },
        inbox: rawNotifications[uid] || [],
        chat: chatCache[uid] || [],
        hasDepositedOnce: Boolean(data.hasDepositedOnce),
        isBanned: Boolean(data.isBanned),
        gameForceMode:
          data.gameForceMode === 'force_win' || data.gameForceMode === 'force_loss'
            ? (data.gameForceMode as GameForceMode)
            : 'auto',
      };
    });

    callbacks.onPlayers(assembled);
  };

  const fetchPrivateForUid = async (uid: string) => {
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'private', 'info'));
      if (snap.exists() && !disposed) {
        privateCache[uid] = snap.data() as Record<string, unknown>;
        rebuildPlayers();
      }
    } catch {
      // Ignore single doc fetch transient failures
    }
  };

  const fetchChatForUid = async (uid: string) => {
    try {
      const q = query(
        collection(db, 'supportThreads', uid, 'messages'),
        orderBy('createdAt', 'asc'),
        limit(100)
      );
      const snap = await getDocs(q);
      if (disposed) return;
      chatCache[uid] = snap.docs.map((d) => {
        const m = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          userId: uid,
          sender: m.sender === 'support' ? 'support' : 'user',
          text: String(m.text || ''),
          time: String(m.timeLabel || ''),
        };
      });
      rebuildPlayers();
    } catch {
      // Ignore if thread has no messages yet
    }
  };

  const fetchGameHistoryForUid = async (uid: string) => {
    try {
      const q = query(
        collection(db, 'users', uid, 'gameHistory'),
        orderBy('createdAtMs', 'desc'),
        limit(25)
      );
      const snap = await getDocs(q);
      if (disposed) return;
      gameHistoryCache[uid] = snap.docs.map((d) => {
        const g = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          userId: uid,
          gameId: String(g.gameId || 'spg_game'),
          gameTitle: String(g.gameTitle || 'SPG Game'),
          mode: String(g.mode || 'real'),
          eventType: String(g.eventType || 'bet'),
          amount: Number(g.amount || 0),
          detail: String(g.detail || ''),
          createdAtMs: Number(g.createdAtMs || 0),
        };
      });
      rebuildPlayers();
    } catch {
      // Ignore if player has no game history yet
    }
  };

  const unsubConfig = onSnapshot(
    doc(db, 'platformConfig', 'main'),
    (snap) => {
      if (disposed) return;
      if (snap.exists()) {
        callbacks.onConfig(docToAdminConfig(snap.data() as Record<string, unknown>));
      } else {
        callbacks.onConfig(DEFAULT_ADMIN_CONFIG);
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, 'platformConfig/main');
      } catch (wrapped) {
        callbacks.onError?.(wrapped);
      }
    }
  );

  const unsubUsers = onSnapshot(
    collection(db, 'users'),
    (snap) => {
      if (disposed) return;
      rawUsers = snap.docs.map((d) => ({
        uid: d.id,
        data: d.data() as Record<string, unknown>,
      }));
      const activeUids = new Set(rawUsers.map((u) => u.uid));
      for (const cachedUid of Object.keys(privateCache)) {
        if (!activeUids.has(cachedUid)) delete privateCache[cachedUid];
      }
      for (const cachedUid of Object.keys(gameHistoryCache)) {
        if (!activeUids.has(cachedUid)) delete gameHistoryCache[cachedUid];
      }
      for (const u of rawUsers) {
        void fetchPrivateForUid(u.uid);
        if (!chatCache[u.uid]) {
          void fetchChatForUid(u.uid);
        }
        if (!gameHistoryCache[u.uid]) {
          void fetchGameHistoryForUid(u.uid);
        }
      }
      rebuildPlayers();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'users');
      } catch (wrapped) {
        callbacks.onError?.(wrapped);
      }
    }
  );

  const unsubTx = onSnapshot(
    query(collection(db, 'transactions'), orderBy('createdAtMs', 'desc'), limit(300)),
    (snap) => {
      if (disposed) return;
      rawTransactions = snap.docs.map((d) => {
        const row = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          docId: d.id,
          userId: String(row.userId || ''),
          username: String(row.username || 'player'),
          type: String(row.type || 'deposit'),
          title: String(row.title || ''),
          amount: Number(row.amount || 0),
          meta: String(row.meta || ''),
          method: String(row.method || ''),
          trxId: String(row.trxId || ''),
          status: String(row.status || 'pending'),
          time: String(row.timeLabel || ''),
          createdAt: Number(row.createdAtMs || 0),
          baseTitle: String(row.baseTitle || row.title || ''),
          baseMeta: String(row.baseMeta || row.meta || ''),
        };
      });
      callbacks.onTransactions(rawTransactions);
      rebuildPlayers();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'transactions');
      } catch (wrapped) {
        callbacks.onError?.(wrapped);
      }
    }
  );

  const unsubNotifs = onSnapshot(
    query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(200)),
    (snap) => {
      if (disposed) return;
      const grouped: Record<string, InboxNotification[]> = {};
      for (const d of snap.docs) {
        const n = d.data() as Record<string, unknown>;
        const uid = String(n.userId || '');
        if (!uid) continue;
        if (!grouped[uid]) grouped[uid] = [];
        grouped[uid].push({
          id: d.id,
          userId: uid,
          title: String(n.title || ''),
          detail: String(n.detail || ''),
          time: String(n.timeLabel || ''),
        });
      }
      rawNotifications = grouped;
      rebuildPlayers();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'notifications');
      } catch (wrapped) {
        callbacks.onError?.(wrapped);
      }
    }
  );

  const unsubThreads = onSnapshot(
    collection(db, 'supportThreads'),
    (snap) => {
      if (disposed) return;
      const activeThreadUids = new Set(snap.docs.map((d) => d.id));
      for (const cachedUid of Object.keys(chatThreadTimestamps)) {
        if (!activeThreadUids.has(cachedUid)) {
          delete chatThreadTimestamps[cachedUid];
          delete chatCache[cachedUid];
        }
      }
      for (const d of snap.docs) {
        const uid = d.id;
        const tData = d.data() as Record<string, unknown>;
        const updatedMs = timestampToMillis(tData.updatedAt);
        const signature = `${updatedMs}|${String(tData.lastSender || '')}|${String(tData.lastMessage || '')}`;
        if (chatThreadTimestamps[uid] !== signature || updatedMs === 0) {
          chatThreadTimestamps[uid] = signature;
          void fetchChatForUid(uid);
        }
      }
      rebuildPlayers();
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'supportThreads');
      } catch (wrapped) {
        callbacks.onError?.(wrapped);
      }
    }
  );

  return () => {
    disposed = true;
    unsubConfig();
    unsubUsers();
    unsubTx();
    unsubNotifs();
    unsubThreads();
  };
}

export async function refreshPlayerSubcollections(uid: string): Promise<void> {
  if (!auth.currentUser) return;
  try {
    await getDoc(doc(db, 'users', uid, 'private', 'info'));
  } catch {
    // No-op
  }
}

export async function adminApproveTransaction(
  tx: FlatTransaction,
  config: AdminConfig
): Promise<void> {
  const txId = String(tx.docId || tx.id);
  const uid = tx.userId;
  if (!uid) throw new Error('Transaction missing player userId.');

  const txRef = doc(db, 'transactions', txId);
  const userRef = doc(db, 'users', uid);

  try {
    const [txSnap, userSnap] = await Promise.all([getDoc(txRef), getDoc(userRef)]);
    if (!txSnap.exists()) throw new Error('Transaction not found.');
    const txData = txSnap.data() as Record<string, unknown>;
    if (txData.status !== 'pending') {
      throw new Error('Transaction is already processed.');
    }
    if (!userSnap.exists()) throw new Error('Player account not found.');
    const userData = userSnap.data() as Record<string, unknown>;

    const amount = Number(txData.amount || 0);
    const timeLabel = formatBdTime();
    const baseTitle = String(txData.baseTitle || txData.title || '');
    const baseMeta = String(txData.baseMeta || txData.meta || '');
    const batch = writeBatch(db);

    if (txData.type === 'deposit') {
      const nextBalance = Number((Number(userData.balance || 0) + amount).toFixed(2));
      const nextTurnover = Number((Number(userData.turnover || 0) + amount).toFixed(2));
      const nextVipDep = Number((Number(userData.vipTotalDeposit || 0) + amount).toFixed(2));
      const vipTotalBet = Number(userData.vipTotalBet || 0);
      const curVip = Number(userData.vipLevel || 0);

      let highestVip = curVip;
      for (const tier of config.vipTiers) {
        if (nextVipDep >= tier.depositReq && vipTotalBet >= tier.betReq) {
          highestVip = Math.max(highestVip, tier.level);
        }
      }

      let vipBonusAmt = 0;
      if (highestVip > curVip) {
        const tier = config.vipTiers.find((t) => t.level === highestVip);
        vipBonusAmt = tier ? Number(tier.bonus) || 0 : 0;
      }

      const finalBalance = Number((nextBalance + vipBonusAmt).toFixed(2));
      const finalTurnover = Number((nextTurnover + vipBonusAmt * 5).toFixed(2));

      batch.update(txRef, {
        status: 'success',
        title: baseTitle || `${String(txData.method || '').toUpperCase()} ডিপোজিট`,
        meta: baseMeta,
        updatedAt: serverTimestamp(),
      });

      batch.update(userRef, {
        balance: finalBalance,
        turnover: finalTurnover,
        vipLevel: highestVip,
        vipTotalDeposit: nextVipDep,
        hasDepositedOnce: true,
        depositConfirmedSinceThree: userData.needsDepositAfterThree
          ? true
          : Boolean(userData.depositConfirmedSinceThree),
        updatedAt: serverTimestamp(),
      });

      const depNotifRef = doc(collection(db, 'notifications'));
      batch.set(depNotifRef, {
        userId: uid,
        title: 'ডিপোজিট অনুমোদিত',
        detail: `আপনার ৳${amount.toLocaleString()} ডিপোজিট অনুমোদিত হয়েছে এবং ব্যালেন্সে যোগ করা হয়েছে।`,
        timeLabel,
        read: false,
        createdAt: serverTimestamp(),
      });

      if (highestVip > curVip && vipBonusAmt > 0) {
        const nowMs = Date.now();
        const vipTxRef = doc(collection(db, 'transactions'));
        batch.set(vipTxRef, {
          userId: uid,
          username: String(userData.username || tx.username),
          type: 'bonus',
          title: `VIP ${highestVip} লেভেল আপ বোনাস`,
          amount: vipBonusAmt,
          meta: `VIP ${curVip} → VIP ${highestVip}`,
          method: '',
          trxId: '',
          status: 'success',
          timeLabel,
          baseTitle: `VIP ${highestVip} লেভেল আপ বোনাস`,
          baseMeta: `VIP ${curVip} → VIP ${highestVip}`,
          createdAtMs: nowMs,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const vipNotifRef = doc(collection(db, 'notifications'));
        batch.set(vipNotifRef, {
          userId: uid,
          title: 'VIP লেভেল আপ',
          detail: `অভিনন্দন! আপনি VIP ${highestVip} এ পৌঁছেছেন এবং ৳${vipBonusAmt} বোনাস পেয়েছেন।`,
          timeLabel,
          read: false,
          createdAt: serverTimestamp(),
        });
      }
    } else if (txData.type === 'withdraw') {
      batch.update(txRef, {
        status: 'success',
        title: baseTitle || 'উত্তোলন সফল',
        meta: `${baseMeta} · অনুমোদিত`,
        updatedAt: serverTimestamp(),
      });

      const wdNotifRef = doc(collection(db, 'notifications'));
      batch.set(wdNotifRef, {
        userId: uid,
        title: 'উত্তোলন সম্পন্ন',
        detail: `আপনার ৳${amount.toLocaleString()} উত্তোলন অনুমোদিত ও প্রেরণ করা হয়েছে।`,
        timeLabel,
        read: false,
        createdAt: serverTimestamp(),
      });
    } else {
      throw new Error('Only pending deposits and withdrawals can be approved.');
    }

    await batch.commit();
  } catch (error) {
    if (error instanceof Error && (error.message.includes('already processed') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `transactions/${txId}`);
  }
}

export async function adminRejectTransaction(tx: FlatTransaction): Promise<void> {
  const txId = String(tx.docId || tx.id);
  const uid = tx.userId;
  if (!uid) throw new Error('Transaction missing player userId.');

  const txRef = doc(db, 'transactions', txId);
  const userRef = doc(db, 'users', uid);

  try {
    const [txSnap, userSnap] = await Promise.all([getDoc(txRef), getDoc(userRef)]);
    if (!txSnap.exists()) throw new Error('Transaction not found.');
    const txData = txSnap.data() as Record<string, unknown>;
    if (txData.status !== 'pending') {
      throw new Error('Transaction is already processed.');
    }

    const amount = Number(txData.amount || 0);
    const timeLabel = formatBdTime();
    const baseTitle = String(txData.baseTitle || txData.title || '');
    const baseMeta = String(txData.baseMeta || txData.meta || '');
    const batch = writeBatch(db);

    if (txData.type === 'deposit') {
      batch.update(txRef, {
        status: 'reject',
        title: `${baseTitle} — Reject`,
        meta: `${baseMeta} · অ্যাডমিন কর্তৃক বাতিল`,
        updatedAt: serverTimestamp(),
      });

      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        userId: uid,
        title: 'ডিপোজিট বাতিল',
        detail: `আপনার ৳${amount.toLocaleString()} ডিপোজিট রিকোয়েস্ট বাতিল (Reject) করা হয়েছে।`,
        timeLabel,
        read: false,
        createdAt: serverTimestamp(),
      });
    } else if (txData.type === 'withdraw') {
      batch.update(txRef, {
        status: 'reject',
        title: `${baseTitle} — Reject`,
        meta: `${baseMeta} · বাতিল ও রিফান্ড`,
        updatedAt: serverTimestamp(),
      });

      if (userSnap.exists()) {
        const userData = userSnap.data() as Record<string, unknown>;
        const refunded = Number((Number(userData.balance || 0) + amount).toFixed(2));
        batch.update(userRef, {
          balance: refunded,
          updatedAt: serverTimestamp(),
        });
      }

      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        userId: uid,
        title: 'উত্তোলন বাতিল ও রিফান্ড',
        detail: `আপনার ৳${amount.toLocaleString()} উত্তোলন বাতিল হয়েছে এবং টাকা মূল ব্যালেন্সে ফেরত দেওয়া হয়েছে।`,
        timeLabel,
        read: false,
        createdAt: serverTimestamp(),
      });
    } else {
      throw new Error('Only pending deposits and withdrawals can be rejected.');
    }

    await batch.commit();
  } catch (error) {
    if (error instanceof Error && (error.message.includes('already processed') || error.message.includes('not found'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `transactions/${txId}`);
  }
}

export async function adminAdjustPlayerBalance(
  player: PlayerRecord,
  delta: number,
  reason: string
): Promise<void> {
  const uid = player.uid;
  if (!uid) throw new Error('Player UID missing.');
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) throw new Error('Player not found.');
    const u = snap.data() as Record<string, unknown>;
    const nextBal = Math.max(0, Number((Number(u.balance || 0) + delta).toFixed(2)));
    const nextTurn =
      delta > 0
        ? Number((Number(u.turnover || 0) + delta).toFixed(2))
        : Number(u.turnover || 0);

    const timeLabel = formatBdTime();
    const cleanReason = reason.trim() || 'Manual Admin Adjustment';
    const batch = writeBatch(db);

    batch.update(userRef, {
      balance: nextBal,
      turnover: nextTurn,
      updatedAt: serverTimestamp(),
    });

    if (delta > 0) {
      const txRef = doc(collection(db, 'transactions'));
      batch.set(txRef, {
        userId: uid,
        username: player.username,
        type: 'bonus',
        title: cleanReason,
        amount: delta,
        meta: 'অ্যাডমিন ক্রেডিট',
        method: 'admin',
        trxId: '',
        status: 'success',
        timeLabel,
        baseTitle: cleanReason,
        baseMeta: 'অ্যাডমিন ক্রেডিট',
        createdAtMs: Date.now(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const notifRef = doc(collection(db, 'notifications'));
    batch.set(notifRef, {
      userId: uid,
      title: delta >= 0 ? 'ব্যালেন্স যোগ হয়েছে' : 'ব্যালেন্স সমন্বয়',
      detail: `${cleanReason}: ${delta >= 0 ? '+' : ''}৳${Math.abs(delta).toLocaleString()}`,
      timeLabel,
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function adminSetPlayerTurnover(uid: string, turnover: number): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      turnover: Math.max(0, Number(turnover) || 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetPlayerVipLevel(uid: string, level: number): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      vipLevel: Math.max(0, Math.min(10, Math.floor(level))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminToggleBanPlayer(uid: string, currentlyBanned: boolean): Promise<boolean> {
  const path = `users/${uid}`;
  const nextBanned = !currentlyBanned;
  try {
    await updateDoc(doc(db, 'users', uid), {
      isBanned: nextBanned,
      updatedAt: serverTimestamp(),
    });
    return nextBanned;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetPlayerGameForceMode(
  uid: string,
  mode: GameForceMode
): Promise<GameForceMode> {
  const path = `users/${uid}`;
  const normalized: GameForceMode =
    mode === 'force_win' || mode === 'force_loss' ? mode : 'auto';
  try {
    await updateDoc(doc(db, 'users', uid), {
      gameForceMode: normalized,
      updatedAt: serverTimestamp(),
    });
    return normalized;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminDeletePlayer(player: PlayerRecord): Promise<void> {
  const uid = player.uid;
  if (!uid) throw new Error('Player UID missing.');
  const path = `users/${uid}`;

  try {
    const refsToDelete: Array<ReturnType<typeof doc>> = [];

    for (const w of player.wallets || []) {
      const num = String(w.number || '').trim();
      if (num) {
        refsToDelete.push(doc(db, 'walletLocks', num));
      }
    }

    const unameKey = String(player.username || '').trim().toLowerCase();
    if (unameKey) {
      refsToDelete.push(doc(db, 'usernames', unameKey));
    }

    try {
      const unameSnap = await getDocs(
        query(collection(db, 'usernames'), where('uid', '==', uid))
      );
      for (const d of unameSnap.docs) {
        refsToDelete.push(d.ref);
      }
    } catch {
      // Optional query fallback
    }

    const [histSnap, msgSnap, txSnap, notifSnap] = await Promise.all([
      getDocs(collection(db, 'users', uid, 'gameHistory')),
      getDocs(collection(db, 'supportThreads', uid, 'messages')),
      getDocs(query(collection(db, 'transactions'), where('userId', '==', uid))),
      getDocs(query(collection(db, 'notifications'), where('userId', '==', uid))),
    ]);

    for (const d of histSnap.docs) refsToDelete.push(d.ref);
    for (const d of msgSnap.docs) refsToDelete.push(d.ref);
    for (const d of txSnap.docs) refsToDelete.push(d.ref);
    for (const d of notifSnap.docs) refsToDelete.push(d.ref);

    refsToDelete.push(doc(db, 'supportThreads', uid));
    refsToDelete.push(doc(db, 'users', uid, 'private', 'info'));
    refsToDelete.push(doc(db, 'users', uid));

    const seenPaths = new Set<string>();
    const uniqueRefs = refsToDelete.filter((ref) => {
      if (seenPaths.has(ref.path)) return false;
      seenPaths.add(ref.path);
      return true;
    });

    const CHUNK_SIZE = 400;
    for (let i = 0; i < uniqueRefs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = uniqueRefs.slice(i, i + CHUNK_SIZE);
      for (const ref of chunk) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adminResetAllUsersData(): Promise<{
  deletedUsers: number;
  deletedDocs: number;
}> {
  try {
    const [usersSnap, txSnap, notifSnap, threadSnap, unameSnap, lockSnap] = await Promise.all([
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'transactions')),
      getDocs(collection(db, 'notifications')),
      getDocs(collection(db, 'supportThreads')),
      getDocs(collection(db, 'usernames')),
      getDocs(collection(db, 'walletLocks')),
    ]);

    const refsToDelete: Array<ReturnType<typeof doc>> = [];
    const uidSet = new Set<string>();

    for (const d of usersSnap.docs) {
      uidSet.add(d.id);
      refsToDelete.push(d.ref);
      refsToDelete.push(doc(db, 'users', d.id, 'private', 'info'));
    }
    for (const d of threadSnap.docs) {
      uidSet.add(d.id);
      refsToDelete.push(d.ref);
    }
    for (const d of txSnap.docs) {
      const row = d.data() as Record<string, unknown>;
      if (row.userId) uidSet.add(String(row.userId));
      refsToDelete.push(d.ref);
    }
    for (const d of notifSnap.docs) {
      const row = d.data() as Record<string, unknown>;
      if (row.userId) uidSet.add(String(row.userId));
      refsToDelete.push(d.ref);
    }
    for (const d of unameSnap.docs) refsToDelete.push(d.ref);
    for (const d of lockSnap.docs) refsToDelete.push(d.ref);

    const uids = Array.from(uidSet).filter(Boolean);
    await Promise.all(
      uids.map(async (uid) => {
        refsToDelete.push(doc(db, 'users', uid, 'private', 'info'));
        refsToDelete.push(doc(db, 'supportThreads', uid));
        const [histSnap, msgSnap] = await Promise.all([
          getDocs(collection(db, 'users', uid, 'gameHistory')).catch(() => null),
          getDocs(collection(db, 'supportThreads', uid, 'messages')).catch(() => null),
        ]);
        if (histSnap) {
          for (const d of histSnap.docs) refsToDelete.push(d.ref);
        }
        if (msgSnap) {
          for (const d of msgSnap.docs) refsToDelete.push(d.ref);
        }
      })
    );

    const seenPaths = new Set<string>();
    const uniqueRefs = refsToDelete.filter((ref) => {
      if (seenPaths.has(ref.path)) return false;
      seenPaths.add(ref.path);
      return true;
    });

    const CHUNK_SIZE = 400;
    let committedDocs = 0;
    let lastDeleteError: unknown = null;

    for (let i = 0; i < uniqueRefs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = uniqueRefs.slice(i, i + CHUNK_SIZE);
      for (const ref of chunk) {
        batch.delete(ref);
      }
      try {
        await batch.commit();
        committedDocs += chunk.length;
      } catch (batchErr) {
        lastDeleteError = batchErr;
        const results = await Promise.allSettled(chunk.map((ref) => deleteDoc(ref)));
        for (const r of results) {
          if (r.status === 'fulfilled') {
            committedDocs += 1;
          } else {
            lastDeleteError = r.reason;
          }
        }
      }
    }

    if (uniqueRefs.length > 0 && committedDocs === 0 && lastDeleteError) {
      throw lastDeleteError;
    }

    return {
      deletedUsers: usersSnap.size,
      deletedDocs: committedDocs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'users');
  }
}

export async function adminSaveConfig(next: AdminConfig): Promise<AdminConfig> {
  const ref = doc(db, 'platformConfig', 'main');
  try {
    await setDoc(ref, adminConfigToFirestoreDoc(next, serverTimestamp()));
    return next;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'platformConfig/main');
  }
}

export async function adminSendChatReply(
  uid: string,
  username: string,
  text: string
): Promise<void> {
  const cleanText = text.trim();
  if (!cleanText || !uid) return;
  const path = `supportThreads/${uid}/messages`;
  try {
    const batch = writeBatch(db);
    const threadRef = doc(db, 'supportThreads', uid);
    const msgRef = doc(collection(db, 'supportThreads', uid, 'messages'));
    const timeLabel = formatBdClock();

    batch.set(threadRef, {
      userId: uid,
      username: username.slice(0, 64) || 'player',
      lastMessage: cleanText.slice(0, 600),
      lastSender: 'support',
      updatedAt: serverTimestamp(),
    });

    batch.set(msgRef, {
      userId: uid,
      sender: 'support',
      text: cleanText.slice(0, 1000),
      timeLabel,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAdminChatThread(
  uid: string,
  onMessages: (messages: ChatMessage[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!uid) {
    onMessages([]);
    return () => {};
  }
  const path = `supportThreads/${uid}/messages`;
  const unsub = onSnapshot(
    collection(db, 'supportThreads', uid, 'messages'),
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
      onMessages(items.slice(-100).map(({ _ts: _ignored, ...rest }) => rest));
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped);
      }
    }
  );
  return unsub;
}

export async function adminBroadcastNotice(
  targetUidOrAll: string | 'ALL',
  players: PlayerRecord[],
  title: string,
  detail: string
): Promise<number> {
  const cleanTitle = title.trim();
  const cleanDetail = detail.trim();
  if (!cleanTitle || !cleanDetail) return 0;

  const targetUids =
    targetUidOrAll === 'ALL'
      ? players.map((p) => p.uid).filter((id): id is string => Boolean(id))
      : [targetUidOrAll];

  if (!targetUids.length) return 0;

  const timeLabel = formatBdTime();
  try {
    const batch = writeBatch(db);
    for (const uid of targetUids.slice(0, 450)) {
      const ref = doc(collection(db, 'notifications'));
      batch.set(ref, {
        userId: uid,
        title: cleanTitle.slice(0, 160),
        detail: cleanDetail.slice(0, 600),
        timeLabel,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return targetUids.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'notifications');
  }
}
