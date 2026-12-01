import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { AdminConfig, AdminLang } from '../types';

interface PaymentGatewaySectionProps {
  lang: AdminLang;
  config: AdminConfig;
  onSaveConfig: (next: AdminConfig) => Promise<void>;
}

export function PaymentGatewaySection({
  lang,
  config,
  onSaveConfig,
}: PaymentGatewaySectionProps) {
  const [ch1Phone, setCh1Phone] = useState(config.channels[1].phone);
  const [ch1Min, setCh1Min] = useState(String(config.channels[1].min));
  const [ch1Max, setCh1Max] = useState(String(config.channels[1].max));
  const [ch1Presets, setCh1Presets] = useState(config.channels[1].presets.join(', '));

  const [ch2Phone, setCh2Phone] = useState(config.channels[2].phone);
  const [ch2Min, setCh2Min] = useState(String(config.channels[2].min));
  const [ch2Max, setCh2Max] = useState(String(config.channels[2].max));
  const [ch2Presets, setCh2Presets] = useState(config.channels[2].presets.join(', '));

  const [wdMin, setWdMin] = useState(String(config.withdrawLimits.min));
  const [wdMax, setWdMax] = useState(String(config.withdrawLimits.max));
  const [methods, setMethods] = useState(config.enabledMethods);

  useEffect(() => {
    setCh1Phone(config.channels[1].phone);
    setCh1Min(String(config.channels[1].min));
    setCh1Max(String(config.channels[1].max));
    setCh1Presets(config.channels[1].presets.join(', '));
    setCh2Phone(config.channels[2].phone);
    setCh2Min(String(config.channels[2].min));
    setCh2Max(String(config.channels[2].max));
    setCh2Presets(config.channels[2].presets.join(', '));
    setWdMin(String(config.withdrawLimits.min));
    setWdMax(String(config.withdrawLimits.max));
    setMethods(config.enabledMethods);
  }, [config]);

  const parsePresets = (raw: string, fallback: number[]) => {
    const nums = raw
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n) && n > 0);
    return nums.length ? nums : fallback;
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    void onSaveConfig({
      ...config,
      channels: {
        1: {
          ...config.channels[1],
          phone: ch1Phone.trim() || '01577036770',
          min: Math.max(10, parseInt(ch1Min, 10) || 200),
          max: Math.max(100, parseInt(ch1Max, 10) || 10000),
          presets: parsePresets(ch1Presets, config.channels[1].presets),
        },
        2: {
          ...config.channels[2],
          phone: ch2Phone.trim() || '01931-434020',
          min: Math.max(10, parseInt(ch2Min, 10) || 500),
          max: Math.max(100, parseInt(ch2Max, 10) || 25000),
          presets: parsePresets(ch2Presets, config.channels[2].presets),
        },
      },
      enabledMethods: methods,
      withdrawLimits: {
        min: Math.max(100, parseInt(wdMin, 10) || 500),
        max: Math.max(500, parseInt(wdMax, 10) || 25000),
      },
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Channel 1 */}
        <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-heading text-base font-semibold text-[#F5F7FA]">
                {t(lang, 'Channel 1 — Standard Gateway', 'চ্যানেল ১ — সাধারণ গেটওয়ে')}
              </h3>
              <p className="text-xs text-[#7F889B] mt-0.5">
                {t(lang, 'Used by bKash, Nagad, Rocket & Upay', 'বিকাশ, নগদ, রকেট ও উপায়ের জন্য')}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#9AA3B5] mb-1">
              {t(lang, 'Merchant Agent / Personal Number', 'মার্চেন্ট নম্বর')}
            </label>
            <input
              type="text"
              value={ch1Phone}
              onChange={(e) => setCh1Phone(e.target.value)}
              className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-pureGold font-mono outline-none focus:border-pureGold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#9AA3B5] mb-1">
                {t(lang, 'Min Deposit (৳)', 'সর্বনিম্ন জমা')}
              </label>
              <input
                type="number"
                value={ch1Min}
                onChange={(e) => setCh1Min(e.target.value)}
                className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-pureGold"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9AA3B5] mb-1">
                {t(lang, 'Max Deposit (৳)', 'সর্বোচ্চ জমা')}
              </label>
              <input
                type="number"
                value={ch1Max}
                onChange={(e) => setCh1Max(e.target.value)}
                className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-pureGold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#9AA3B5] mb-1">
              {t(lang, 'Preset Chips (comma-separated)', 'কুইক এমাউন্ট চিপস')}
            </label>
            <input
              type="text"
              value={ch1Presets}
              onChange={(e) => setCh1Presets(e.target.value)}
              className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-xs text-[#CBD5E1] font-mono outline-none focus:border-pureGold"
            />
          </div>
        </div>

        {/* Channel 2 */}
        <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="font-heading text-base font-semibold text-[#F5F7FA]">
              {t(lang, 'Channel 2 — High-Limit Nagad VIP', 'চ্যানেল ২ — নগদ ভিআইপি')}
            </h3>
            <p className="text-xs text-[#7F889B] mt-0.5">
              {t(lang, 'Dedicated high-volume Nagad deposit route', 'বড় অঙ্কের নগদ ডিপোজিট চ্যানেল')}
            </p>
          </div>

          <div>
            <label className="block text-xs text-[#9AA3B5] mb-1">
              {t(lang, 'Merchant Number', 'মার্চেন্ট নম্বর')}
            </label>
            <input
              type="text"
              value={ch2Phone}
              onChange={(e) => setCh2Phone(e.target.value)}
              className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-pureGold font-mono outline-none focus:border-pureGold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#9AA3B5] mb-1">
                {t(lang, 'Min Deposit (৳)', 'সর্বনিম্ন জমা')}
              </label>
              <input
                type="number"
                value={ch2Min}
                onChange={(e) => setCh2Min(e.target.value)}
                className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-pureGold"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9AA3B5] mb-1">
                {t(lang, 'Max Deposit (৳)', 'সর্বোচ্চ জমা')}
              </label>
              <input
                type="number"
                value={ch2Max}
                onChange={(e) => setCh2Max(e.target.value)}
                className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-pureGold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#9AA3B5] mb-1">
              {t(lang, 'Preset Chips (comma-separated)', 'কুইক এমাউন্ট চিপস')}
            </label>
            <input
              type="text"
              value={ch2Presets}
              onChange={(e) => setCh2Presets(e.target.value)}
              className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-xs text-[#CBD5E1] font-mono outline-none focus:border-pureGold"
            />
          </div>
        </div>
      </div>

      {/* Payment Methods & Withdraw Limits */}
      <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h3 className="font-heading text-sm font-semibold text-[#F5F7FA]">
            {t(lang, 'Enabled Payment Wallets', 'সক্রিয় পেমেন্ট মেথড')}
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                ['bkash', 'bKash (বিকাশ)'],
                ['nagad', 'Nagad (নগদ)'],
                ['rocket', 'Rocket (রকেট)'],
                ['upay', 'Upay (উপায়)'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-[#242B3A] bg-[#0B0D12] cursor-pointer"
              >
                <span className="text-xs font-medium text-[#E2E8F0]">{label}</span>
                <input
                  type="checkbox"
                  checked={methods[key]}
                  onChange={(e) => setMethods({ ...methods, [key]: e.target.checked })}
                  className="accent-[#E6C687] w-4 h-4"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="font-heading text-sm font-semibold text-[#F5F7FA]">
            {t(lang, 'Withdrawal Policy Limits', 'উত্তোলন সীমা')}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#9AA3B5] mb-1">
                {t(lang, 'Min Withdraw (৳)', 'সর্বনিম্ন উত্তোলন')}
              </label>
              <input
                type="number"
                value={wdMin}
                onChange={(e) => setWdMin(e.target.value)}
                className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-pureGold"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9AA3B5] mb-1">
                {t(lang, 'Max Withdraw (৳)', 'সর্বোচ্চ উত্তোলন')}
              </label>
              <input
                type="number"
                value={wdMax}
                onChange={(e) => setWdMax(e.target.value)}
                className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-pureGold"
              />
            </div>
          </div>
          <p className="text-xs text-[#737C8E]">
            {t(
              lang,
              'Saving updates the live SPG777 player deposit page immediately.',
              'সেভ করার সাথে সাথেই প্লেয়ার ওয়েবের ডিপোজিট নম্বর ও সীমা আপডেট হবে।'
            )}
          </p>
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          className="px-5 py-2.5 rounded-lg bg-pureGold hover:bg-shimmerGold text-[#090B0F] text-xs font-semibold transition"
        >
          {t(lang, 'Save Gateway Configuration', 'গেটওয়ে সেটিংস সেভ করুন')}
        </button>
      </div>
    </form>
  );
}
