import type { AdminConfig } from '../admin/types.ts';

export function formatBdTime(date: Date = new Date()): string {
  try {
    return date.toLocaleString('bn-BD', { timeZone: 'Asia/Dhaka' });
  } catch {
    return date.toLocaleString();
  }
}

export function formatBdClock(date: Date = new Date()): string {
  try {
    return date.toLocaleTimeString('bn-BD', { timeZone: 'Asia/Dhaka' });
  } catch {
    return date.toLocaleTimeString();
  }
}

export const DEFAULT_ADMIN_CONFIG: AdminConfig = {
  channels: {
    1: {
      min: 200,
      max: 10000,
      phone: '01577036770',
      presets: [200, 300, 500, 1000, 1500, 2000, 3000, 5000, 10000],
      enabled: true,
    },
    2: {
      min: 200,
      max: 25000,
      phone: '01931-434020',
      presets: [200, 500, 1000, 3000, 5000, 10000, 25000],
      enabled: true,
    },
  },
  enabledMethods: {
    bkash: true,
    nagad: true,
    rocket: true,
    upay: true,
  },
  withdrawLimits: {
    min: 500,
    max: 25000,
  },
  disabledGames: [],
  games: [
    {
      id: 'mines',
      title: 'SPG Mines',
      category: '5x5 Instant Mines',
      rtp: 97.0,
      minBet: 1,
      maxBet: 5000,
      demoEnabled: true,
    },
    {
      id: 'skyward',
      title: 'Skyward Aviator',
      category: 'Aviator Crash',
      rtp: 97.2,
      minBet: 10,
      maxBet: 10000,
      demoEnabled: true,
      gameIdForLauncher: 'skyward',
    },
    {
      id: 'flyx',
      title: 'FlyX',
      category: 'Hero Flight Crash',
      rtp: 96.8,
      minBet: 10,
      maxBet: 10000,
      demoEnabled: true,
      gameIdForLauncher: 'flyx',
    },
    {
      id: 'towerrush',
      title: 'SPG Tower Rush',
      category: 'Moon Tower Slot',
      rtp: 96.5,
      minBet: 5,
      maxBet: 5000,
      demoEnabled: true,
      gameIdForLauncher: 'towerrush',
    },
    {
      id: 'sevenup7down',
      title: '7up 7down',
      category: 'Live Extra Pay Dice',
      rtp: 96.2,
      minBet: 10,
      maxBet: 20000,
      demoEnabled: false,
      gameIdForLauncher: 'sevenup7down',
    },
    {
      id: 'liveroulette',
      title: 'Live Roulette',
      category: 'Live Casino Auto-Spin',
      rtp: 97.3,
      minBet: 5,
      maxBet: 20000,
      demoEnabled: true,
      gameIdForLauncher: 'liveroulette',
    },
    {
      id: 'goldenwheel',
      title: 'Golden Live Wheel',
      category: 'Live Casino Wheel',
      rtp: 96.6,
      minBet: 10,
      maxBet: 20000,
      demoEnabled: true,
      gameIdForLauncher: 'goldenwheel',
    },
    {
      id: 'plinko',
      title: 'Plinko',
      category: '777 Plinko Slot',
      rtp: 97.0,
      minBet: 1,
      maxBet: 5000,
      demoEnabled: true,
      gameIdForLauncher: 'plinko',
    },
    {
      id: 'wildbounty',
      title: 'Wild Bounty Showdown',
      category: '3600 Ways Slot',
      rtp: 96.75,
      minBet: 1.2,
      maxBet: 5000,
      demoEnabled: true,
      gameIdForLauncher: 'wildbounty',
    },
    {
      id: 'ballooncrash',
      title: 'Balloon Crash',
      category: 'Sky Balloon Crash',
      rtp: 96.8,
      minBet: 10,
      maxBet: 10000,
      demoEnabled: true,
      gameIdForLauncher: 'ballooncrash',
    },
    {
      id: 'rocketcrash',
      title: 'Space Rocket Crash',
      category: 'Space Rocket Crash',
      rtp: 97.1,
      minBet: 10,
      maxBet: 10000,
      demoEnabled: true,
      gameIdForLauncher: 'rocketcrash',
    },
    {
      id: 'galaxyroyale',
      title: 'Galaxy Royale: SPG',
      category: 'Galaxy Cascade Slot',
      rtp: 96.8,
      minBet: 5,
      maxBet: 5000,
      demoEnabled: true,
      gameIdForLauncher: 'galaxyroyale',
    },
    {
      id: 'pengusport',
      title: 'Pengu Sport',
      category: 'Ice Arcade Slot',
      rtp: 96.7,
      minBet: 5,
      maxBet: 5000,
      demoEnabled: true,
      gameIdForLauncher: 'pengusport',
    },
    {
      id: 'chickenroad',
      title: 'Chicken Road',
      category: 'চিকেন রোড Slot',
      rtp: 96.9,
      minBet: 5,
      maxBet: 5000,
      demoEnabled: true,
      gameIdForLauncher: 'chickenroad',
    },
    {
      id: 'royalstudio',
      title: 'Royal Studio',
      category: 'Live Card Showdown',
      rtp: 97.1,
      minBet: 10,
      maxBet: 20000,
      demoEnabled: true,
      gameIdForLauncher: 'royalstudio',
    },
    {
      id: 'superace',
      title: 'Super Ace',
      category: 'Card Cascade Slot',
      rtp: 96.8,
      minBet: 2,
      maxBet: 5000,
      demoEnabled: true,
      gameIdForLauncher: 'superace',
    },
    {
      id: 'ridgeflight',
      title: 'Ridgeflight',
      category: 'Jungle Archery Slot',
      rtp: 96.6,
      minBet: 5,
      maxBet: 5000,
      demoEnabled: true,
      gameIdForLauncher: 'ridgeflight',
    },
    {
      id: 'sunlitcatch',
      title: 'Sunlit Catch',
      category: 'Ocean Fishing Slot',
      rtp: 96.7,
      minBet: 5,
      maxBet: 5000,
      demoEnabled: true,
      gameIdForLauncher: 'sunlitcatch',
    },
    {
      id: 'demonictemple',
      title: 'Demonic Temple',
      category: 'Temple Horror Slot',
      rtp: 96.5,
      minBet: 2,
      maxBet: 5000,
      demoEnabled: true,
      gameIdForLauncher: 'demonictemple',
    },
  ],
  promoCodes: ['SPG77', 'SPG777', 'SPG7'],
  promoRatePer100: 5,
  vipTiers: [
    { level: 1, name: 'VIP 1', depositReq: 100, betReq: 1000, bonus: 20 },
    { level: 2, name: 'VIP 2', depositReq: 200, betReq: 2000, bonus: 50 },
    { level: 3, name: 'VIP 3', depositReq: 300, betReq: 3000, bonus: 100 },
    { level: 4, name: 'VIP 4', depositReq: 400, betReq: 4000, bonus: 150 },
    { level: 5, name: 'VIP 5', depositReq: 500, betReq: 5000, bonus: 250 },
    { level: 6, name: 'VIP 6', depositReq: 1000, betReq: 10000, bonus: 500 },
    { level: 7, name: 'VIP 7', depositReq: 2000, betReq: 20000, bonus: 1000 },
    { level: 8, name: 'VIP 8', depositReq: 4000, betReq: 40000, bonus: 2000 },
    { level: 9, name: 'VIP 9', depositReq: 7000, betReq: 70000, bonus: 3500 },
    { level: 10, name: 'VIP 10', depositReq: 10000, betReq: 100000, bonus: 5000 },
  ],
  banner: {
    tag: 'এক্সক্লুসিভ অফার',
    title: 'ওয়েলকাম বোনাস ১০০%',
    desc: 'এখনই ডিপোজিট করুন এবং গোল্ড টিয়ার মাল্টিপ্লায়ার ক্লেইম করুন।',
  },
  supportAutoReply:
    'আমাদের সকল কাস্টমার প্রতিনিধি এই মুহূর্তে ব্যস্ত আছে, দয়া করে আমাদের অফিসিয়াল ফেসবুক পেজে মেসেজ করুন।',
  officialFbUrl: 'https://www.facebook.com/share/1FYJQyx4pb/',
  globalGameBias: 'auto',
  cycleWinMinutes: 2,
  cycleLossMinutes: 3,
};

export interface CyclePhaseState {
  winMinutes: number;
  lossMinutes: number;
  phase: 'win' | 'loss';
  remainingMs: number;
  remainingSeconds: number;
  periodMs: number;
  bias: 'auto' | 'win' | 'loss';
}

export function computeCyclePhaseState(
  cfg?: Pick<AdminConfig, 'cycleWinMinutes' | 'cycleLossMinutes' | 'globalGameBias'> | null,
  nowMs: number = Date.now()
): CyclePhaseState {
  const winMinutes = Math.max(1, Math.min(60, Number(cfg?.cycleWinMinutes ?? 2) || 2));
  const lossMinutes = Math.max(1, Math.min(60, Number(cfg?.cycleLossMinutes ?? 3) || 3));
  const winMs = winMinutes * 60000;
  const periodMs = (winMinutes + lossMinutes) * 60000;
  const posMs = ((nowMs % periodMs) + periodMs) % periodMs;
  const isCycleWin = posMs < winMs;
  const remainingMs = isCycleWin ? winMs - posMs : periodMs - posMs;
  const bias = cfg?.globalGameBias === 'win' || cfg?.globalGameBias === 'loss' ? cfg.globalGameBias : 'auto';
  const phase = bias === 'win' ? 'win' : bias === 'loss' ? 'loss' : isCycleWin ? 'win' : 'loss';
  return {
    winMinutes,
    lossMinutes,
    phase,
    remainingMs,
    remainingSeconds: Math.max(0, Math.ceil(remainingMs / 1000)),
    periodMs,
    bias,
  };
}

function normalizeGameItem(g: AdminConfig['games'][number]): AdminConfig['games'][number] {
  const rawMult = Number(g.winMultiplier);
  const rawRate = Number(g.winRate);
  return {
    ...g,
    outcomeMode: g.outcomeMode === 'win' || g.outcomeMode === 'loss' ? g.outcomeMode : 'cycle',
    winMultiplier: Number.isFinite(rawMult) && rawMult >= 1.05 ? Math.min(50, rawMult) : 2.0,
    winRate: Number.isFinite(rawRate) ? Math.max(0, Math.min(100, rawRate)) : 100,
  };
}

function mergeGamesWithDefaults(rawGames: unknown): AdminConfig['games'] {
  if (!Array.isArray(rawGames)) return DEFAULT_ADMIN_CONFIG.games.map(normalizeGameItem);
  const parsed = (rawGames as AdminConfig['games']).map(normalizeGameItem);
  const existingIds = new Set(parsed.map((g) => g.id));
  const missingDefaults = DEFAULT_ADMIN_CONFIG.games
    .filter((g) => !existingIds.has(g.id))
    .map(normalizeGameItem);
  return [...parsed, ...missingDefaults];
}

export function docToAdminConfig(raw: Record<string, unknown> | undefined | null): AdminConfig {
  if (!raw) {
    return {
      ...DEFAULT_ADMIN_CONFIG,
      games: DEFAULT_ADMIN_CONFIG.games.map(normalizeGameItem),
    };
  }
  const winMin = Math.max(1, Math.min(60, Number(raw.cycleWinMinutes ?? 2) || 2));
  const lossMin = Math.max(1, Math.min(60, Number(raw.cycleLossMinutes ?? 3) || 3));
  return {
    channels: {
      1: {
        min: Number(raw.ch1Min ?? DEFAULT_ADMIN_CONFIG.channels[1].min),
        max: Number(raw.ch1Max ?? DEFAULT_ADMIN_CONFIG.channels[1].max),
        phone: String(raw.ch1Phone ?? DEFAULT_ADMIN_CONFIG.channels[1].phone),
        presets: Array.isArray(raw.ch1Presets)
          ? raw.ch1Presets.map((n) => Number(n)).filter((n) => n > 0)
          : DEFAULT_ADMIN_CONFIG.channels[1].presets,
        enabled:
          typeof raw.ch1Enabled === 'boolean'
            ? raw.ch1Enabled
            : DEFAULT_ADMIN_CONFIG.channels[1].enabled,
      },
      2: {
        min: Math.min(200, Number(raw.ch2Min ?? DEFAULT_ADMIN_CONFIG.channels[2].min) || 200),
        max: Number(raw.ch2Max ?? DEFAULT_ADMIN_CONFIG.channels[2].max),
        phone: String(raw.ch2Phone ?? DEFAULT_ADMIN_CONFIG.channels[2].phone),
        presets: (() => {
          const base = Array.isArray(raw.ch2Presets)
            ? raw.ch2Presets.map((n) => Number(n)).filter((n) => n > 0)
            : DEFAULT_ADMIN_CONFIG.channels[2].presets;
          return base.includes(200) ? base : [200, ...base];
        })(),
        enabled:
          typeof raw.ch2Enabled === 'boolean'
            ? raw.ch2Enabled
            : DEFAULT_ADMIN_CONFIG.channels[2].enabled,
      },
    },
    enabledMethods: {
      bkash:
        typeof raw.methodBkash === 'boolean'
          ? raw.methodBkash
          : DEFAULT_ADMIN_CONFIG.enabledMethods.bkash,
      nagad:
        typeof raw.methodNagad === 'boolean'
          ? raw.methodNagad
          : DEFAULT_ADMIN_CONFIG.enabledMethods.nagad,
      rocket:
        typeof raw.methodRocket === 'boolean'
          ? raw.methodRocket
          : DEFAULT_ADMIN_CONFIG.enabledMethods.rocket,
      upay:
        typeof raw.methodUpay === 'boolean'
          ? raw.methodUpay
          : DEFAULT_ADMIN_CONFIG.enabledMethods.upay,
    },
    withdrawLimits: {
      min: Number(raw.withdrawMin ?? DEFAULT_ADMIN_CONFIG.withdrawLimits.min),
      max: Number(raw.withdrawMax ?? DEFAULT_ADMIN_CONFIG.withdrawLimits.max),
    },
    disabledGames: Array.isArray(raw.disabledGames)
      ? raw.disabledGames.map((g) => String(g))
      : DEFAULT_ADMIN_CONFIG.disabledGames,
    games: mergeGamesWithDefaults(raw.games),
    promoCodes: Array.isArray(raw.promoCodes)
      ? raw.promoCodes.map((c) => String(c).toUpperCase())
      : DEFAULT_ADMIN_CONFIG.promoCodes,
    promoRatePer100: Number(raw.promoRatePer100 ?? DEFAULT_ADMIN_CONFIG.promoRatePer100),
    vipTiers: Array.isArray(raw.vipTiers)
      ? (raw.vipTiers as AdminConfig['vipTiers'])
      : DEFAULT_ADMIN_CONFIG.vipTiers,
    banner: {
      tag: String(raw.bannerTag ?? DEFAULT_ADMIN_CONFIG.banner.tag),
      title: String(raw.bannerTitle ?? DEFAULT_ADMIN_CONFIG.banner.title),
      desc: String(raw.bannerDesc ?? DEFAULT_ADMIN_CONFIG.banner.desc),
    },
    supportAutoReply: String(raw.supportAutoReply ?? DEFAULT_ADMIN_CONFIG.supportAutoReply),
    officialFbUrl: String(raw.officialFbUrl ?? DEFAULT_ADMIN_CONFIG.officialFbUrl),
    globalGameBias:
      raw.globalGameBias === 'win' || raw.globalGameBias === 'loss'
        ? raw.globalGameBias
        : 'auto',
    cycleWinMinutes: winMin,
    cycleLossMinutes: lossMin,
  };
}
