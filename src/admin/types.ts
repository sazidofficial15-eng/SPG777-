export type AdminSection =
  | 'overview'
  | 'players'
  | 'transactions'
  | 'payments'
  | 'games'
  | 'promotions'
  | 'support';

export type AdminLang = 'en' | 'bn';

export type GameForceMode = 'auto' | 'force_win' | 'force_loss';

export type GlobalGameBias = 'auto' | 'win' | 'loss';

export type GameOutcomeMode = 'cycle' | 'win' | 'loss';

export interface WalletRecord {
  id?: string | number;
  group: string;
  name: string;
  number: string;
  addedAt: string;
}

export interface TransactionRecord {
  id: string | number;
  userId?: string;
  type: 'deposit' | 'withdraw' | 'bonus' | 'promo' | string;
  title: string;
  amount: number;
  meta: string;
  method?: string;
  trxId?: string;
  status?: 'pending' | 'success' | 'reject' | string;
  time: string;
  createdAt?: number;
  baseTitle?: string;
  baseMeta?: string;
}

export interface FlatTransaction extends TransactionRecord {
  docId?: string;
  userId?: string;
  username: string;
}

export interface ChatMessage {
  id?: string | number;
  userId?: string;
  sender: 'user' | 'support';
  text: string;
  time: string;
}

export interface InboxNotification {
  id?: string | number;
  userId?: string;
  title: string;
  detail: string;
  time: string;
}

export interface SecurityState {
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
}

export interface VipState {
  level: number;
  totalDeposit: number;
  totalBet: number;
}

export interface PromoState {
  usedCodes: string[];
  lastUsedAt: number | null;
  needsDepositAfterThree: boolean;
  depositConfirmedSinceThree: boolean;
}

import type { GameId } from '../types/games';

export interface GameHistoryEntry {
  id: string;
  userId?: string;
  gameId: string;
  gameTitle: string;
  mode: 'real' | 'demo' | string;
  eventType: 'bet' | 'win' | 'refund' | string;
  amount: number;
  detail: string;
  createdAtMs: number;
}

export interface PlayerRecord {
  uid?: string;
  username: string;
  contact?: string;
  balance: number;
  turnover: number;
  vip: VipState;
  promo: PromoState;
  transactions: TransactionRecord[];
  gameHistory?: GameHistoryEntry[];
  wallets: WalletRecord[];
  security: SecurityState;
  inbox: InboxNotification[];
  chat: ChatMessage[];
  hasDepositedOnce: boolean;
  isBanned: boolean;
  gameForceMode?: GameForceMode;
}

export interface PaymentChannelConfig {
  min: number;
  max: number;
  phone: string;
  presets: number[];
  enabled: boolean;
}

export interface GameConfigItem {
  id: string;
  title: string;
  category: string;
  rtp: number;
  minBet: number;
  maxBet: number;
  demoEnabled: boolean;
  gameIdForLauncher?: GameId;
  outcomeMode?: GameOutcomeMode;
  winMultiplier?: number;
  winRate?: number;
}

export interface VipTierConfig {
  level: number;
  name: string;
  depositReq: number;
  betReq: number;
  bonus: number;
}

export interface AdminConfig {
  channels: {
    1: PaymentChannelConfig;
    2: PaymentChannelConfig;
  };
  enabledMethods: {
    bkash: boolean;
    nagad: boolean;
    rocket: boolean;
    upay: boolean;
  };
  withdrawLimits: {
    min: number;
    max: number;
  };
  disabledGames: string[];
  games: GameConfigItem[];
  promoCodes: string[];
  promoRatePer100: number;
  vipTiers: VipTierConfig[];
  banner: {
    tag: string;
    title: string;
    desc: string;
  };
  supportAutoReply: string;
  officialFbUrl: string;
  globalGameBias?: GlobalGameBias;
  cycleWinMinutes?: number;
  cycleLossMinutes?: number;
}
