import { useEffect, useRef, useState } from 'react';
import { GAMES_META, GameId, GameMode } from './types/games';

const GAME_ICON_EMOJI: Record<GameId, string> = {
  skyward: '✈️',
  flyx: '🦸',
  towerrush: '🏗️',
  sevenup7down: '🎲',
  liveroulette: '🎡',
  goldenwheel: '🛞',
  plinko: '⚪',
  wildbounty: '🤠',
  ballooncrash: '🎈',
  galaxyroyale: '🌌',
  pengusport: '🐧',
  chickenroad: '🐔',
  royalstudio: '🃏',
  superace: '♠️',
  ridgeflight: '🏹',
  sunlitcatch: '🎣',
  demonictemple: '👹',
  rocketcrash: '🚀',
};

const SUBTITLE_BN: Record<string, string> = {
  'CRUSH GAME': 'ক্রাশ গেম',
  'SLOT GAME': 'স্লট গেম',
  'LIVE CASINO': 'লাইভ ক্যাসিনো',
};

function resolveAssetPath(assetPath: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${assetPath.replace(/^\/+/, '')}`;
}

function readCurrentLang(): 'bn' | 'en' {
  try {
    const saved = localStorage.getItem('spg_lang');
    if (saved === 'en' || saved === 'bn') return saved;
  } catch {
    // Ignore storage read errors
  }
  return document.documentElement.lang === 'en' ? 'en' : 'bn';
}

export default function App() {
  const [launcherGame, setLauncherGame] = useState<GameId | null>(null);
  const [activeGame, setActiveGame] = useState<GameId | null>(null);
  const [mode, setMode] = useState<GameMode>('real');
  const [sessionKey, setSessionKey] = useState<number>(1);
  const [cacheBust, setCacheBust] = useState<number>(1);
  const [loadingPct, setLoadingPct] = useState(1);
  const [showSplash, setShowSplash] = useState(false);
  const [lang, setLang] = useState<'bn' | 'en'>(readCurrentLang);
  const [iframeRetryError, setIframeRetryError] = useState(false);

  const loadTimerRef = useRef<number | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const swHealCountRef = useRef<number>(0);

  const t = (bnText: string, enText: string) => (lang === 'en' ? enText : bnText);

  const clearLoader = () => {
    if (loadTimerRef.current !== null) {
      window.clearInterval(loadTimerRef.current);
      loadTimerRef.current = null;
    }
  };

  useEffect(() => {
    const onLangChange = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      if (detail === 'en' || detail === 'bn') {
        setLang(detail);
      } else {
        setLang(readCurrentLang());
      }
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === 'spg_lang') setLang(readCurrentLang());
    };
    window.addEventListener('spg-lang-change', onLangChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('spg-lang-change', onLangChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const startGame = (chosenMode: GameMode, explicitGameId?: GameId) => {
    const gameId = explicitGameId ?? launcherGame;
    if (!gameId) return;
    const meta = GAMES_META[gameId];
    window.__SPG_ACTIVE_GAME = { id: gameId, title: meta.title, mode: chosenMode };
    swHealCountRef.current = 0;
    setIframeRetryError(false);
    setLauncherGame(null);
    setMode(chosenMode);
    setSessionKey((k) => k + 1);
    setCacheBust(Date.now());
    setActiveGame(gameId);
    setShowSplash(true);
    setLoadingPct(1);

    clearLoader();
    let pct = 1;
    loadTimerRef.current = window.setInterval(() => {
      const step =
        pct < 45 ? Math.floor(Math.random() * 10) + 6 : Math.floor(Math.random() * 14) + 9;
      pct = Math.min(100, pct + step);
      setLoadingPct(pct);
      if (pct >= 100) {
        clearLoader();
        window.setTimeout(() => {
          setShowSplash(false);
        }, 160);
      }
    }, 50);
  };

  useEffect(() => {
    window.SPG_OPEN_GAME = (gameId: GameId) => {
      const meta = GAMES_META[gameId];
      if (!meta) return;

      const checkAndLaunch = async () => {
        try {
          const w = window as unknown as {
            SPG_CLOUD?: { getConfig?: () => { disabledGames?: string[] } };
            __SPG_PUBLIC_CONFIG?: { disabledGames?: string[] };
          };
          let disabled =
            w.SPG_CLOUD?.getConfig?.()?.disabledGames ?? w.__SPG_PUBLIC_CONFIG?.disabledGames;
          if (!Array.isArray(disabled)) {
            const res = await fetch(resolveAssetPath('/api/public/config'));
            const ct = res.headers.get('content-type') || '';
            if (res.ok && ct.includes('application/json')) {
              const cfg = await res.json();
              w.__SPG_PUBLIC_CONFIG = cfg;
              disabled = cfg.disabledGames;
            }
          }
          if (Array.isArray(disabled) && disabled.includes(gameId)) {
            if (window.SPG_BRIDGE) {
              const curLang = readCurrentLang();
              window.SPG_BRIDGE.showNotice(
                curLang === 'en' ? 'Maintenance' : 'মেইনটেন্যান্স চলছে',
                curLang === 'en'
                  ? `${meta.title} is temporarily disabled by admin.`
                  : `${meta.title} বর্তমানে অ্যাডমিন দ্বারা সাময়িকভাবে বন্ধ রাখা হয়েছে।`
              );
            }
            return;
          }
        } catch {
          // Proceed if config check temporarily unreachable
        }

        const openAction = () => {
          if (meta.directPlayOnly) {
            startGame('real', gameId);
          } else {
            setLauncherGame(gameId);
          }
        };
        if (window.SPG_BRIDGE) {
          window.SPG_BRIDGE.requireAuth(openAction);
        } else {
          openAction();
        }
      };

      void checkAndLaunch();
    };

    return () => {
      delete window.SPG_OPEN_GAME;
    };
  }, []);

  useEffect(() => {
    return () => clearLoader();
  }, []);

  const handleIframeLoad = async () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (!doc) return;
      const hitParentShell = Boolean(
        doc.getElementById('spgAppShell') ||
          doc.getElementById('introScreen') ||
          doc.getElementById('authModalContainer')
      );
      if (hitParentShell) {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
          await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
        }
        if ('caches' in window) {
          const keys = await window.caches.keys().catch(() => []);
          await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => {})));
        }
        if (swHealCountRef.current < 2) {
          swHealCountRef.current += 1;
          setCacheBust(Date.now() + swHealCountRef.current);
        } else {
          setIframeRetryError(true);
        }
      }
    } catch {
      // Cross-origin frame access ignored
    }
  };

  const exitGame = () => {
    clearLoader();
    setShowSplash(false);
    setIframeRetryError(false);
    setActiveGame(null);
    window.__SPG_ACTIVE_GAME = null;
  };

  const launcherMeta = launcherGame ? GAMES_META[launcherGame] : null;
  const activeMeta = activeGame ? GAMES_META[activeGame] : null;

  return (
    <>
      {launcherGame && launcherMeta && (
        <div
          className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-end justify-center z-[250]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLauncherGame(null);
          }}
        >
          <div className="bottom-sheet-panel bg-[#100e0a] border-t-2 border-pureGold/70 rounded-t-3xl p-5 max-w-md w-full text-center shadow-2xl relative overflow-hidden pb-7">
            <div className="w-10 h-1 bg-neutral-700 rounded-full mx-auto mb-3" />
            <button
              type="button"
              onClick={() => setLauncherGame(null)}
              className="absolute top-3.5 right-4 text-neutral-400 hover:text-white text-2xl font-bold leading-none"
            >
              &times;
            </button>

            <div className="relative w-full h-32 rounded-2xl overflow-hidden border border-pureGold/45 mb-4 bg-gradient-to-br from-[#241b0c] via-[#0c0a06] to-[#1d1508] flex flex-col items-center justify-center p-3 shadow-inner">
              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/85 border border-pureGold/60 text-[10px] font-extrabold tracking-widest text-pureGold uppercase">
                SPG
              </span>
              <div className="text-4xl mb-1">{GAME_ICON_EMOJI[launcherGame]}</div>
              <div className="font-display text-lg font-extrabold tracking-wider gold-title">
                {launcherMeta.title}
              </div>
              <div className="text-[10px] tracking-[0.22em] text-white/85 uppercase mt-0.5">
                {lang === 'en'
                  ? launcherMeta.subtitle
                  : SUBTITLE_BN[launcherMeta.subtitle] || launcherMeta.subtitle}
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => startGame('real')}
                className="gold-btn w-full py-3 rounded-xl font-extrabold text-black text-xs tracking-wider shadow-lg"
              >
                {t('খেলুন (Play Now)', 'Play Now')}
              </button>
              <button
                type="button"
                onClick={() => startGame('demo')}
                className="w-full py-3 rounded-xl font-extrabold text-pureGold bg-neutral-900 border border-pureGold/60 hover:bg-neutral-800 text-xs tracking-wider transition"
              >
                {t('ডেমো (Demo)', 'Demo')}
              </button>
            </div>
          </div>
        </div>
      )}

      {activeGame && activeMeta && (
        <div
          className="spg-mines-overlay open !z-[300]"
          style={{ width: '100%', height: '100dvh', minHeight: '100vh' }}
        >
          {showSplash ? (
            <div className="flex-1 flex flex-col items-center justify-center px-6 text-center relative">
              <div className="absolute top-4 left-4 px-2.5 py-1 rounded-lg bg-neutral-900/90 border border-pureGold/40 text-[11px] font-extrabold tracking-widest text-pureGold">
                SPG
              </div>
              <button
                type="button"
                onClick={exitGame}
                className="absolute top-4 right-4 px-3 py-1 rounded-lg bg-neutral-900/90 border border-neutral-700 text-xs text-neutral-300 hover:text-white"
              >
                {t('বন্ধ', 'Close')} &times;
              </button>

              <div className="mb-2">
                <div className="spg-mines-gold-anim font-display text-4xl sm:text-5xl font-black tracking-wider">
                  {activeMeta.title}
                </div>
                <div className="text-white font-sans text-xs sm:text-sm font-bold tracking-[0.35em] uppercase mt-2">
                  {lang === 'en'
                    ? activeMeta.subtitle
                    : SUBTITLE_BN[activeMeta.subtitle] || activeMeta.subtitle}
                </div>
              </div>

              <div className="w-full max-w-xs mt-8">
                <div className="w-full h-2.5 bg-neutral-900 border border-pureGold/40 rounded-full overflow-hidden p-0.5">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#9E7A33] via-[#E6C687] to-[#FFF3D1] transition-all duration-75"
                    style={{ width: `${loadingPct}%` }}
                  />
                </div>
                <div className="flex justify-between items-center text-xs mt-2 font-mono">
                  <span className="text-neutral-400">{t('লোড হচ্ছে...', 'Loading...')}</span>
                  <span className="text-pureGold font-bold tabular-nums">{loadingPct}%</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col w-full h-full bg-[#050505]">
              <div className="flex items-center justify-between px-3 py-2 bg-[#0d0b08] border-b border-pureGold/30 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-2 py-0.5 rounded bg-black border border-pureGold/60 text-[10px] font-extrabold tracking-widest text-pureGold">
                    SPG
                  </span>
                  <span className="text-xs font-extrabold text-white tracking-wider truncate">
                    {activeMeta.title}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold tracking-wider uppercase ${
                      mode === 'demo'
                        ? 'bg-sky-500/15 text-sky-300 border border-sky-400/35'
                        : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/35'
                    }`}
                  >
                    {mode === 'demo' ? t('ডেমো', 'DEMO') : t('রিয়েল', 'PLAY NOW')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={exitGame}
                  className="px-3 py-1 rounded-lg bg-neutral-900 border border-neutral-700 text-xs font-bold text-neutral-200 hover:text-white hover:border-pureGold/50 transition"
                >
                  {t('বের হন', 'Exit')} &times;
                </button>
              </div>
              {iframeRetryError ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3 bg-[#050505]">
                  <div className="text-sm font-bold text-pureGold">
                    {t(
                      'ব্রাউজার ক্যাশ আপডেট প্রয়োজন',
                      'Browser cache needs a quick refresh'
                    )}
                  </div>
                  <p className="text-xs text-neutral-400 max-w-xs">
                    {t(
                      'পুরনো ক্যাশ পরিষ্কার করে গেম চালু করতে নিচের বাটনে ট্যাপ করুন।',
                      'Tap below to clear old cache and launch the game.'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="gold-btn px-5 py-2.5 rounded-xl text-xs font-extrabold text-black"
                  >
                    {t('রিফ্রেশ করে গেম খুলুন', 'Refresh & Open Game')}
                  </button>
                </div>
              ) : (
                <iframe
                  ref={iframeRef}
                  key={`${activeGame}-${mode}-${sessionKey}-${cacheBust}`}
                  src={`${resolveAssetPath(activeMeta.iframePath)}?mode=${mode}&v=${sessionKey}&lang=${lang}&cb=${cacheBust}`}
                  title={activeMeta.title}
                  onLoad={() => {
                    void handleIframeLoad();
                  }}
                  className="w-full flex-1 min-h-0 border-0 bg-[#050505] block"
                  style={{ flex: '1 1 0%', minHeight: 0, width: '100%', height: '100%', display: 'block' }}
                  allow="autoplay; fullscreen"
                />
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
