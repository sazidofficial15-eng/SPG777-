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
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#8D96A8]">
          {t(
            lang,
            'Control game availability, target RTP percentages, bet limits, and demo mode across SPG777.',
            'সব গেমের চালু/বন্ধ অবস্থা, RTP %, বেট সীমা এবং ডেমো মোড এখান থেকে নিয়ন্ত্রণ করুন।'
          )}
        </p>
        <button
          type="button"
          onClick={handleSaveAll}
          className="px-4 py-2 rounded-lg bg-pureGold hover:bg-shimmerGold text-[#090B0F] text-xs font-semibold transition whitespace-nowrap"
        >
          {t(lang, 'Save Game Settings', 'গেম সেটিংস সেভ করুন')}
        </button>
      </div>

      <div className="bg-[#11141B] border border-[#1E2330] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2330] text-[11px] font-semibold text-[#7F889B] bg-[#0D1016]">
                <th className="py-3 px-4">{t(lang, 'Game Title', 'গেমের নাম')}</th>
                <th className="py-3 px-4">{t(lang, 'Target RTP (%)', 'RTP (%)')}</th>
                <th className="py-3 px-4">{t(lang, 'Min Bet (৳)', 'সর্বনিম্ন বেট')}</th>
                <th className="py-3 px-4">{t(lang, 'Max Bet (৳)', 'সর্বোচ্চ বেট')}</th>
                <th className="py-3 px-4">{t(lang, 'Demo Mode', 'ডেমো মোড')}</th>
                <th className="py-3 px-4">{t(lang, 'Status', 'অবস্থা')}</th>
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
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        step="0.1"
                        min="85"
                        max="99.5"
                        value={g.rtp}
                        onChange={(e) =>
                          updateGameField(g.id, { rtp: parseFloat(e.target.value) || 96 })
                        }
                        className="w-20 bg-[#0B0D12] border border-[#242B3A] rounded-md px-2.5 py-1.5 text-xs font-mono text-pureGold outline-none focus:border-pureGold tabular-nums"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min="1"
                        value={g.minBet}
                        onChange={(e) =>
                          updateGameField(g.id, { minBet: parseInt(e.target.value, 10) || 1 })
                        }
                        className="w-24 bg-[#0B0D12] border border-[#242B3A] rounded-md px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-pureGold tabular-nums"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min="10"
                        value={g.maxBet}
                        onChange={(e) =>
                          updateGameField(g.id, { maxBet: parseInt(e.target.value, 10) || 1000 })
                        }
                        className="w-24 bg-[#0B0D12] border border-[#242B3A] rounded-md px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-pureGold tabular-nums"
                      />
                    </td>
                    <td className="py-3 px-4">
                      <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={g.demoEnabled}
                          onChange={(e) =>
                            updateGameField(g.id, { demoEnabled: e.target.checked })
                          }
                          className="accent-[#E6C687] w-4 h-4"
                        />
                        <span>{g.demoEnabled ? 'Enabled' : 'Disabled'}</span>
                      </label>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      <span className={isMaint ? 'text-amber-400' : 'text-emerald-400'}>
                        {isMaint ? t(lang, 'Maintenance', 'মেইনটেন্যান্স') : t(lang, 'Live', 'সক্রিয়')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleMaintenance(g.id)}
                          className={`px-3 py-1.5 rounded-md border text-xs font-medium transition whitespace-nowrap ${
                            isMaint
                              ? 'border-emerald-500/40 text-emerald-300 bg-emerald-600/15'
                              : 'border-amber-500/40 text-amber-300 bg-amber-600/15'
                          }`}
                        >
                          {isMaint
                            ? t(lang, 'Set Live', 'চালু করুন')
                            : t(lang, 'Set Maintenance', 'বন্ধ রাখুন')}
                        </button>
                        {g.gameIdForLauncher && (
                          <button
                            type="button"
                            onClick={() => setPreviewGame(g.gameIdForLauncher!)}
                            className="px-3 py-1.5 rounded-md border border-[#283042] hover:border-pureGold text-xs font-medium text-[#E2E8F0] whitespace-nowrap"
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
