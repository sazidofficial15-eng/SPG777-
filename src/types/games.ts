export type GameId =
  | 'skyward'
  | 'flyx'
  | 'towerrush'
  | 'sevenup7down'
  | 'liveroulette'
  | 'goldenwheel'
  | 'plinko'
  | 'wildbounty'
  | 'ballooncrash'
  | 'galaxyroyale'
  | 'pengusport'
  | 'chickenroad'
  | 'royalstudio'
  | 'superace'
  | 'ridgeflight'
  | 'sunlitcatch'
  | 'demonictemple'
  | 'rocketcrash';

export type GameMode = 'real' | 'demo';

export interface GameMeta {
  id: GameId;
  title: string;
  subtitle: string;
  categoryLabel: string;
  iframePath: string;
  directPlayOnly?: boolean;
}

export const GAMES_META: Record<GameId, GameMeta> = {
  skyward: {
    id: 'skyward',
    title: 'SKYWARD AVIATOR',
    subtitle: 'CRUSH GAME',
    categoryLabel: 'Aviator Crash',
    iframePath: '/assets/aistudio/Skyward_Mayday___Aviator_Crash_Game_a6900403.html',
  },
  flyx: {
    id: 'flyx',
    title: 'FLYX',
    subtitle: 'CRUSH GAME',
    categoryLabel: 'Hero Flight',
    iframePath: '/assets/aistudio/FlyX_Hero_Flight_Crash_Game_3085e369.html',
  },
  towerrush: {
    id: 'towerrush',
    title: 'SPG TOWER RUSH',
    subtitle: 'SLOT GAME',
    categoryLabel: 'Moon Tower',
    iframePath: '/assets/aistudio/SPG_Tower_Rush_30bf77c7.html',
  },
  sevenup7down: {
    id: 'sevenup7down',
    title: '7UP 7DOWN',
    subtitle: 'LIVE CASINO',
    categoryLabel: 'Extra Pay Dice',
    iframePath: '/assets/aistudio/7up_7down_Extra_Pay_2dd8e33f.html',
    directPlayOnly: true,
  },
  liveroulette: {
    id: 'liveroulette',
    title: 'LIVE ROULETTE',
    subtitle: 'LIVE CASINO',
    categoryLabel: 'Auto-Spin Roulette',
    iframePath: '/assets/aistudio/LIVE_ROULETTE___Always-On_Auto-Spin_Without_SPIN_NOW_Button_123bd990.html',
  },
  goldenwheel: {
    id: 'goldenwheel',
    title: 'GOLDEN LIVE WHEEL',
    subtitle: 'LIVE CASINO',
    categoryLabel: '15-Board Wheel',
    iframePath: '/assets/aistudio/Larger_Wheel_Stage___Compact_Boards_f174f75a.html',
  },
  plinko: {
    id: 'plinko',
    title: 'PLINKO',
    subtitle: 'SLOT GAME',
    categoryLabel: '777 Plinko Drop',
    iframePath: '/assets/aistudio/Complete_Plinko_Mobile_Web_App_c1558f49.html',
  },
  wildbounty: {
    id: 'wildbounty',
    title: 'WILD BOUNTY SHOWDOWN',
    subtitle: 'SLOT GAME',
    categoryLabel: '3600 Ways Slot',
    iframePath: '/assets/aistudio/Wild_Bounty_Showdown_1c64abdf.html',
  },
  ballooncrash: {
    id: 'ballooncrash',
    title: 'BALLOON CRASH',
    subtitle: 'CRUSH GAME',
    categoryLabel: 'Sky Balloon Crash',
    iframePath: '/assets/aistudio/Balloon_Crash_Aviator_Game_6aeec631.html',
  },
  rocketcrash: {
    id: 'rocketcrash',
    title: 'SPACE ROCKET CRASH',
    subtitle: 'CRUSH GAME',
    categoryLabel: 'Space Rocket',
    iframePath: '/assets/aistudio/Space_Rocket_Crash_1095c241.html',
  },
  galaxyroyale: {
    id: 'galaxyroyale',
    title: 'GALAXY ROYALE: SPG',
    subtitle: 'SLOT GAME',
    categoryLabel: 'Galaxy Cascade Slot',
    iframePath: '/assets/aistudio/GALAXY_ROYALE__SPG_2fd57237.html',
  },
  pengusport: {
    id: 'pengusport',
    title: 'PENGU SPORT',
    subtitle: 'SLOT GAME',
    categoryLabel: 'Ice Arcade Slot',
    iframePath: '/assets/aistudio/Remove_Lobby_Button___Restore_Complete_Game_Engine_4c0adf09.html',
  },
  chickenroad: {
    id: 'chickenroad',
    title: 'CHICKEN ROAD',
    subtitle: 'SLOT GAME',
    categoryLabel: 'চিকেন রোড',
    iframePath: '/assets/aistudio/___________Chicken_Road__3dc99099.html',
  },
  royalstudio: {
    id: 'royalstudio',
    title: 'ROYAL STUDIO',
    subtitle: 'LIVE CASINO',
    categoryLabel: 'Card Showdown',
    iframePath: '/assets/aistudio/ROYAL_STUDIO___CARD_SHOWDOWN_21ae3ba0.html',
  },
  superace: {
    id: 'superace',
    title: 'SUPER ACE',
    subtitle: 'SLOT GAME',
    categoryLabel: 'Card Slot',
    iframePath: '/assets/aistudio/Super_Ace_Slot_Machine_239513e6.html',
  },
  ridgeflight: {
    id: 'ridgeflight',
    title: 'RIDGEFLIGHT',
    subtitle: 'SLOT GAME',
    categoryLabel: 'Jungle Archery',
    iframePath: '/assets/aistudio/Ridgeflight___Mountain_Jungle_Archery_964a6683.html',
  },
  sunlitcatch: {
    id: 'sunlitcatch',
    title: 'SUNLIT CATCH',
    subtitle: 'SLOT GAME',
    categoryLabel: 'Ocean Fishing',
    iframePath: '/assets/aistudio/Sunlit_Catch_Ocean_Fishing_7198885c.html',
  },
  demonictemple: {
    id: 'demonictemple',
    title: 'DEMONIC TEMPLE',
    subtitle: 'SLOT GAME',
    categoryLabel: 'Temple Slot',
    iframePath: '/assets/aistudio/Demonic_Wooden_Temple_Slot_37d85112.html',
  },
};

export interface PlannedRoundOutcome {
  shouldWin: boolean;
  isBigWin: boolean;
  targetPayout: number;
  targetNetProfit: number;
  maxAllowedTotalReturn: number;
  winChance: number;
  currentBalance: number;
  winMultiplier?: number;
  forcedMode?: string;
}

export interface SpgHostBridge {
  isLoggedIn: () => boolean;
  requireAuth: (cb: () => void) => void;
  getRealBalance: () => number;
  placeRealBet: (amount: number, gameId?: string, gameTitle?: string) => boolean;
  refundRealBet?: (amount: number, gameId?: string, gameTitle?: string) => number;
  creditRealWin: (amount: number, title: string, detail: string, gameId?: string, gameTitle?: string) => number;
  getSoundEnabled: () => boolean;
  toggleSound: () => boolean;
  showNotice: (title: string, message: string) => void;
  subscribeBalance: (fn: (bal: number) => void) => () => void;
  isAfterMidnightBD?: () => boolean;
  getForceMode?: () => string;
  getGameConfig?: (gameId?: string) => unknown;
  getCycleState?: () => unknown;
  getBdScheduleWindow?: () => {
    bdHour: number;
    bdMinute: number;
    windowType: 'guaranteed_win' | 'high_morning' | 'normal';
    label: string;
  };
  planNormalRoundOutcome?: (
    betAmount: number,
    options?: { isReal?: boolean; balance?: number; postBetDeducted?: boolean; gameId?: string }
  ) => PlannedRoundOutcome;
  generateCrashPoint?: (
    isReal?: boolean,
    options?: { hasBet?: boolean; gameId?: string; stateless?: boolean }
  ) => number;
  generateCrashHistory?: (count?: number, isReal?: boolean, gameId?: string) => number[];
  maybeExtendCrashAfterCashout?: (
    cashedMultiplier: number,
    currentTargetMultiplier: number,
    gameId?: string
  ) => number;
}

declare global {
  interface Window {
    SPG_BRIDGE?: SpgHostBridge;
    SPG_OPEN_GAME?: (gameId: GameId) => void;
    __SPG_ACTIVE_GAME?: { id: GameId; title: string; mode: GameMode } | null;
  }
}
