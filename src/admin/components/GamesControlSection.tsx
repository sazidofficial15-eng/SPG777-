import { useEffect, useState } from 'react';
import { GAMES_META, GameId } from '../../types/games';
import { t } from '../i18n';
import { AdminConfig, AdminLang, GameConfigItem } from '../types';

interface GamesControlSectionProps {
  lang: AdminLang;
  config: AdminConfig;
  onSaveConfig: (next: AdminConfig) => Promise<void>;
}

export function GamesControlSection({
  lang,
  config,
  onSaveConfig,
}: GamesControlSectionProps) {
  const [games, setGames] = useState<GameConfigItem[]>(config.games);
  const [disabledGames, setDisabledGames] = useState<string[]>(config.disabledGames);
  const [previewGame, setPreviewGame] = useState<GameId | null>(null);

  useEffect(() => {
    setGames(config.games);
    setDisabledGames(config.disabledGames);
  }, [config]);

  const toggleMaintenance = (id: string) => {
    const next = disabledGames.includes(id)
      ? disabledGames.filter((g) => g !== id)
      : [...disabledGames, id];
    setDisabledGames(next);
    void onSaveConfig({
      ...config,
      games,
      disabledGames: next,
      globalGameBias: 'auto',
    });
  };

  const updateGameField = (id: string, patch: Partial<GameConfigItem>) => {
    setGames((prev) => prev.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  };

  const handleSaveAll = () => {
    void onSaveConfig({
      ...config,
      games,
      disabledGames,
      globalGameBias: 'auto',
    });
  };

  return (
    <div className="space-y-5">
      <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-4 sm:p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-heading text-sm font-bold text-[#F5F7FA]">
              {t(lang, 'Automated Aviator Showcase & All-Game House Edge', 'স্বয়ংক্রিয় এভিয়েটর শোকেস ও সব গেম অটো-ব্যালেন্স')}
            </h3>
            <p className="text-xs text-[#8D96A8] mt-1">
              {t(
                lang,
                'Opening Crash shows mostly 2x+ history (only 3–4 sub-2x) with varied giant multipliers; after first bet, all games follow natural house-edge outcomes.',
                'ক্রাশ গেম খুললে প্রথম বেটের আগ পর্যন্ত হাতেগোনা ৩–৪টি ২x-এর নিচে ও বাকি সব বড় মাল্টিপ্লায়ার দেখায়; বেটের পর থেকে সব গেমে নরমাল হাউস-এজ অনুযায়ী চলে।'
              )}
            </p>
          </div>
          <span className="px-3 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-bold whitespace-nowrap">
            {t(lang, 'AUTO ACTIVE', 'অটো সক্রিয়')}
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#8D96A8]">
          {t(
            lang,
            'Manage Bet Limits, Demo Mode, Maintenance Status, and Live Preview for each game.',
            'প্রতিটি গেমের সর্বনিম্ন/সর্বোচ্চ বেট সীমা, ডেমো মোড, চালু/বন্ধ অবস্থা এবং টেস্ট প্রিভিউ নিয়ন্ত্রণ করুন।'
          )}
        </p>
        <button
          type="button"
          onClick={handleSaveAll}
          className="px-4 py-2 rounded-lg bg-pureGold hover:bg-shimmerGold text-[#090B0F] text-xs font-semibold transition whitespace-nowrap"
        >
          {t(lang, 'Save All Game Settings', 'সব গেম সেটিংস সেভ করুন')}
        </button>
      </div>

      <div className="bg-[#11141B] border border-[#1E2330] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2330] text-[11px] font-semibold text-[#7F889B] bg-[#0D1016]">
                <th className="py-3 px-4">{t(lang, 'Game Title', 'গেমের নাম')}</th>
                <th className="py-3 px-3">{t(lang, 'Min Bet (৳)', 'সর্বনিম্ন বেট')}</th>
                <th className="py-3 px-3">{t(lang, 'Max Bet (৳)', 'সর্বোচ্চ বেট')}</th>
                <th className="py-3 px-3">{t(lang, 'Demo', 'ডেমো')}</th>
                <th className="py-3 px-3">{t(lang, 'Status', 'অবস্থা')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'Controls', 'নিয়ন্ত্রণ')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1F2B] text-sm">
              {games.map((g) => {
                const isMaint = disabledGames.includes(g.id);
                return (
                  <tr key={g.id} className="hover:bg-[#161B25] transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#F5F7FA]">{g.title}</div>
                      <div className="text-xs text-[#737C8E]">{g.category}</div>
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="number"
                        min="1"
                        value={g.minBet}
                        onChange={(e) =>
                          updateGameField(g.id, { minBet: parseInt(e.target.value, 10) || 1 })
                        }
                        className="w-24 bg-[#0B0D12] border border-[#242B3A] rounded-md px-2 py-1.5 text-xs font-mono text-white outline-none focus:border-pureGold tabular-nums"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <input
                        type="number"
                        min="10"
                        value={g.maxBet}
                        onChange={(e) =>
                          updateGameField(g.id, { maxBet: parseInt(e.target.value, 10) || 1000 })
                        }
                        className="w-24 bg-[#0B0D12] border border-[#242B3A] rounded-md px-2 py-1.5 text-xs font-mono text-white outline-none focus:border-pureGold tabular-nums"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <label className="inline-flex items-center gap-1.5 text-xs text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={g.demoEnabled}
                          onChange={(e) =>
                            updateGameField(g.id, { demoEnabled: e.target.checked })
                          }
                          className="accent-[#E6C687] w-4 h-4"
                        />
                        <span>{g.demoEnabled ? t(lang, 'On', 'চালু') : t(lang, 'Off', 'বন্ধ')}</span>
                      </label>
                    </td>
                    <td className="py-3 px-3 text-xs font-medium">
                      <span className={isMaint ? 'text-amber-400' : 'text-emerald-400'}>
                        {isMaint ? t(lang, 'Maint', 'বন্ধ') : t(lang, 'Live', 'সক্রিয়')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleSaveAll}
                          className="px-2.5 py-1.5 rounded-md bg-pureGold hover:bg-shimmerGold text-[#090B0F] text-xs font-bold transition whitespace-nowrap"
                        >
                          {t(lang, 'Save', 'সেভ')}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleMaintenance(g.id)}
                          className={`px-2.5 py-1.5 rounded-md border text-xs font-medium transition whitespace-nowrap ${
                            isMaint
                              ? 'border-emerald-500/40 text-emerald-300 bg-emerald-600/15'
                              : 'border-amber-500/40 text-amber-300 bg-amber-600/15'
                          }`}
                        >
                          {isMaint ? t(lang, 'On', 'চালু') : t(lang, 'Off', 'বন্ধ')}
                        </button>
                        {g.gameIdForLauncher && (
                          <button
                            type="button"
                            onClick={() => setPreviewGame(g.gameIdForLauncher!)}
                            className="px-2.5 py-1.5 rounded-md border border-[#283042] hover:border-pureGold text-xs font-medium text-[#E2E8F0] whitespace-nowrap"
                          >
                            {t(lang, 'Test', 'টেস্ট')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {previewGame && GAMES_META[previewGame] && (
        <div
          className="fixed inset-0 z-[260] bg-black/85 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewGame(null);
          }}
        >
          <div className="bg-[#0D1016] border border-[#242B3A] rounded-xl w-full max-w-2xl h-[75vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-[#1E2330] flex items-center justify-between">
              <div className="text-sm font-semibold text-[#F5F7FA]">
                {GAMES_META[previewGame].title} · Demo Preview
              </div>
              <button
                type="button"
                onClick={() => setPreviewGame(null)}
                className="px-3 py-1 rounded-md border border-[#283042] text-xs text-[#CBD5E1] hover:text-white"
              >
                {t(lang, 'Close', 'বন্ধ করুন')}
              </button>
            </div>
            <iframe
              src={`${GAMES_META[previewGame].iframePath}?mode=demo&v=${Date.now()}`}
              title={GAMES_META[previewGame].title}
              className="w-full flex-1 border-0 bg-[#050505]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
