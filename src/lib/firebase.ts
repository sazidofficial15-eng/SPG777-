import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { AdminConfig } from '../admin/types';
import {
  computeCyclePhaseState,
  DEFAULT_ADMIN_CONFIG,
  docToAdminConfig,
  formatBdClock,
  formatBdTime,
} from './platformConfig';

export { computeCyclePhaseState, DEFAULT_ADMIN_CONFIG, docToAdminConfig, formatBdClock, formatBdTime };

export const FIREBASE_CONFIG = firebaseConfig;
export const BOOTSTRAP_ADMIN_EMAIL = 'blocal764@gmail.com';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function adminConfigToFirestoreDoc(
  cfg: AdminConfig,
  updatedAtValue: unknown
): Record<string, unknown> {
  return {
    ch1Phone: String(cfg.channels[1].phone || '').slice(0, 32),
    ch1Min: Math.max(0, Number(cfg.channels[1].min) || 0),
    ch1Max: Math.max(Number(cfg.channels[1].min) || 0, Number(cfg.channels[1].max) || 0),
    ch1Presets: (cfg.channels[1].presets || []).slice(0, 20).map((n) => Number(n) || 0),
    ch1Enabled: Boolean(cfg.channels[1].enabled),
    ch2Phone: String(cfg.channels[2].phone || '').slice(0, 32),
    ch2Min: Math.max(0, Number(cfg.channels[2].min) || 0),
    ch2Max: Math.max(Number(cfg.channels[2].min) || 0, Number(cfg.channels[2].max) || 0),
    ch2Presets: (cfg.channels[2].presets || []).slice(0, 20).map((n) => Number(n) || 0),
    ch2Enabled: Boolean(cfg.channels[2].enabled),
    methodBkash: Boolean(cfg.enabledMethods.bkash),
    methodNagad: Boolean(cfg.enabledMethods.nagad),
    methodRocket: Boolean(cfg.enabledMethods.rocket),
    methodUpay: Boolean(cfg.enabledMethods.upay),
    withdrawMin: Math.max(0, Number(cfg.withdrawLimits.min) || 0),
    withdrawMax: Math.max(Number(cfg.withdrawLimits.min) || 0, Number(cfg.withdrawLimits.max) || 0),
    disabledGames: (cfg.disabledGames || []).slice(0, 30).map(String),
    games: (cfg.games || []).slice(0, 30),
    promoCodes: (cfg.promoCodes || []).slice(0, 30).map((c) => String(c).toUpperCase()),
    promoRatePer100: Math.max(0, Number(cfg.promoRatePer100) || 0),
    vipTiers: (cfg.vipTiers || []).slice(0, 20),
    bannerTag: String(cfg.banner.tag || '').slice(0, 120),
    bannerTitle: String(cfg.banner.title || '').slice(0, 160),
    bannerDesc: String(cfg.banner.desc || '').slice(0, 400),
    supportAutoReply: String(cfg.supportAutoReply || '').slice(0, 600),
    officialFbUrl: String(cfg.officialFbUrl || '').slice(0, 300),
    globalGameBias:
      cfg.globalGameBias === 'win' || cfg.globalGameBias === 'loss'
        ? cfg.globalGameBias
        : 'auto',
    cycleWinMinutes: Math.max(1, Math.min(60, Number(cfg.cycleWinMinutes ?? 2) || 2)),
    cycleLossMinutes: Math.max(1, Math.min(60, Number(cfg.cycleLossMinutes ?? 3) || 3)),
    updatedAt: updatedAtValue,
  };
}

export function timestampToMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number') return ts;
  if (ts && typeof ts === 'object' && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}
