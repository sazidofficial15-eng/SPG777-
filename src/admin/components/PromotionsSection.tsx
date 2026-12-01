import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { t } from '../i18n';
import { AdminConfig, AdminLang, VipTierConfig } from '../types';

interface PromotionsSectionProps {
  lang: AdminLang;
  config: AdminConfig;
  onSaveConfig: (next: AdminConfig) => Promise<void>;
}

export function PromotionsSection({ lang, config, onSaveConfig }: PromotionsSectionProps) {
  const [promoCodes, setPromoCodes] = useState<string[]>(config.promoCodes);
  const [newCode, setNewCode] = useState('');
  const [promoRate, setPromoRate] = useState(String(config.promoRatePer100));

  const [bannerTag, setBannerTag] = useState(config.banner.tag);
  const [bannerTitle, setBannerTitle] = useState(config.banner.title);
  const [bannerDesc, setBannerDesc] = useState(config.banner.desc);

  const [vipTiers, setVipTiers] = useState<VipTierConfig[]>(config.vipTiers);

  useEffect(() => {
    setPromoCodes(config.promoCodes);
    setPromoRate(String(config.promoRatePer100));
    setBannerTag(config.banner.tag);
    setBannerTitle(config.banner.title);
    setBannerDesc(config.banner.desc);
    setVipTiers(config.vipTiers);
  }, [config]);

  const addPromoCode = () => {
    const clean = newCode.trim().toUpperCase();
    if (!clean || promoCodes.includes(clean)) return;
    const next = [...promoCodes, clean];
    setPromoCodes(next);
    setNewCode('');
    void onSaveConfig({ ...config, promoCodes: next });
  };

  const removePromoCode = (code: string) => {
    const next = promoCodes.filter((c) => c !== code);
    setPromoCodes(next);
    void onSaveConfig({ ...config, promoCodes: next });
  };

  const updateVip = (level: number, patch: Partial<VipTierConfig>) => {
    setVipTiers((prev) => prev.map((v) => (v.level === level ? { ...v, ...patch } : v)));
  };

  const handleSaveAll = () => {
    void onSaveConfig({
      ...config,
      promoCodes,
      promoRatePer100: Math.max(1, parseInt(promoRate, 10) || 5),
      banner: {
        tag: bannerTag.trim() || config.banner.tag,
        title: bannerTitle.trim() || config.banner.title,
        desc: bannerDesc.trim() || config.banner.desc,
      },
      vipTiers,
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Promo Codes */}
        <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="font-heading text-base font-semibold text-[#F5F7FA]">
              {t(lang, 'Active Promo Codes', 'সক্রিয় প্রোমো কোড')}
            </h3>
            <p className="text-xs text-[#7F889B] mt-0.5">
              {t(
                lang,
                'Players can redeem these codes in the Member → Promo screen.',
                'সদস্যরা এই কোডগুলো ব্যবহার করে ডিপোজিট অনুযায়ী বোনাস নিতে পারবেন।'
              )}
            </p>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="SPG2026"
              className="flex-1 bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white font-mono uppercase outline-none focus:border-pureGold"
            />
            <button
              type="button"
              onClick={addPromoCode}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-pureGold text-[#090B0F] text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t(lang, 'Add Code', 'যোগ করুন')}</span>
            </button>
          </div>

          <div className="divide-y divide-[#1A1F2B] border border-[#1E2330] rounded-lg bg-[#0B0D12]">
            {promoCodes.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#737C8E]">
                {t(lang, 'No active promo codes.', 'কোনো প্রোমো কোড নেই।')}
              </div>
            ) : (
              promoCodes.map((code) => (
                <div key={code} className="px-3.5 py-2.5 flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold text-pureGold">{code}</span>
                  <button
                    type="button"
                    onClick={() => removePromoCode(code)}
                    className="text-xs text-[#8D96A8] hover:text-rose-400 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{t(lang, 'Remove', 'মুছুন')}</span>
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-[#9AA3B5]">
              {t(lang, 'Bonus per ৳100 deposit (৳)', 'প্রতি ৳১০০ ডিপোজিটে বোনাস (৳)')}
            </span>
            <input
              type="number"
              min="1"
              value={promoRate}
              onChange={(e) => setPromoRate(e.target.value)}
              className="w-24 bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-1.5 text-sm font-mono text-pureGold outline-none"
            />
          </div>
        </div>

        {/* Home Welcome Banner */}
        <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="font-heading text-base font-semibold text-[#F5F7FA]">
              {t(lang, 'Home Hero Welcome Banner', 'হোম পেজ ওয়েলকাম ব্যানার')}
            </h3>
            <p className="text-xs text-[#7F889B] mt-0.5">
              {t(
                lang,
                'Updates the promotional banner displayed on the SPG777 Home screen.',
                'প্লেয়ার ওয়েবের হোম স্ক্রিনে প্রদর্শিত অফার ব্যানার পরিবর্তন করুন।'
              )}
            </p>
          </div>

          <div>
            <label className="block text-xs text-[#9AA3B5] mb-1">
              {t(lang, 'Kicker Label', 'ট্যাগ লেবেল')}
            </label>
            <input
              type="text"
              value={bannerTag}
              onChange={(e) => setBannerTag(e.target.value)}
              className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-pureGold"
            />
          </div>

          <div>
            <label className="block text-xs text-[#9AA3B5] mb-1">
              {t(lang, 'Headline', 'ব্যানার শিরোনাম')}
            </label>
            <input
              type="text"
              value={bannerTitle}
              onChange={(e) => setBannerTitle(e.target.value)}
              className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-pureGold"
            />
          </div>

          <div>
            <label className="block text-xs text-[#9AA3B5] mb-1">
              {t(lang, 'Description', 'বিবরণ')}
            </label>
            <textarea
              rows={2}
              value={bannerDesc}
              onChange={(e) => setBannerDesc(e.target.value)}
              className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-pureGold resize-none"
            />
          </div>
        </div>
      </div>

      {/* VIP Tier Thresholds */}
      <div className="bg-[#11141B] border border-[#1E2330] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1E2330] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-heading text-base font-semibold text-[#F5F7FA]">
              {t(lang, 'VIP Tier Progression Matrix (VIP 1 — VIP 10)', 'VIP লেভেল শর্ত ও বোনাস')}
            </h3>
            <p className="text-xs text-[#7F889B] mt-0.5">
              {t(
                lang,
                'Customize deposit threshold, wagering requirement, and level-up reward.',
                'প্রতিটি VIP লেভেলের জন্য ডিপোজিট, বাজি এবং রিওয়ার্ড বোনাস নির্ধারণ করুন।'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveAll}
            className="px-4 py-2 rounded-lg bg-pureGold hover:bg-shimmerGold text-[#090B0F] text-xs font-semibold transition whitespace-nowrap"
          >
            {t(lang, 'Save Promotions & VIP', 'সকল পরিবর্তন সেভ করুন')}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2330] text-[11px] font-semibold text-[#7F889B] bg-[#0D1016]">
                <th className="py-2.5 px-4">Tier</th>
                <th className="py-2.5 px-4">{t(lang, 'Deposit Required (৳)', 'ডিপোজিট শর্ত (৳)')}</th>
                <th className="py-2.5 px-4">{t(lang, 'Betting Required (৳)', 'বাজির শর্ত (৳)')}</th>
                <th className="py-2.5 px-4">{t(lang, 'Level-Up Bonus (৳)', 'লেভেল আপ বোনাস (৳)')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1F2B] text-sm">
              {vipTiers.map((vt) => (
                <tr key={vt.level} className="hover:bg-[#161B25]">
                  <td className="py-2.5 px-4 font-mono font-semibold text-pureGold">{vt.name}</td>
                  <td className="py-2.5 px-4">
                    <input
                      type="number"
                      value={vt.depositReq}
                      onChange={(e) =>
                        updateVip(vt.level, { depositReq: parseInt(e.target.value, 10) || 0 })
                      }
                      className="w-32 bg-[#0B0D12] border border-[#242B3A] rounded-md px-2.5 py-1 text-xs font-mono text-white outline-none focus:border-pureGold tabular-nums"
                    />
                  </td>
                  <td className="py-2.5 px-4">
                    <input
                      type="number"
                      value={vt.betReq}
                      onChange={(e) =>
                        updateVip(vt.level, { betReq: parseInt(e.target.value, 10) || 0 })
                      }
                      className="w-32 bg-[#0B0D12] border border-[#242B3A] rounded-md px-2.5 py-1 text-xs font-mono text-white outline-none focus:border-pureGold tabular-nums"
                    />
                  </td>
                  <td className="py-2.5 px-4">
                    <input
                      type="number"
                      value={vt.bonus}
                      onChange={(e) =>
                        updateVip(vt.level, { bonus: parseInt(e.target.value, 10) || 0 })
                      }
                      className="w-28 bg-[#0B0D12] border border-[#242B3A] rounded-md px-2.5 py-1 text-xs font-mono text-emerald-400 outline-none focus:border-pureGold tabular-nums"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
