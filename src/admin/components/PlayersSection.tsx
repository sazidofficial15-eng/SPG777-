import { useMemo, useState } from 'react';
import { Search, Send, Trash2, X } from 'lucide-react';
import { t } from '../i18n';
import { AdminLang, PlayerRecord } from '../types';

interface PlayersSectionProps {
  lang: AdminLang;
  players: PlayerRecord[];
  onAdjustBalance: (playerKey: string, delta: number, reason: string) => Promise<void>;
  onSetTurnover: (playerKey: string, turnover: number) => Promise<void>;
  onSetVipLevel: (playerKey: string, level: number) => Promise<void>;
  onToggleBan: (playerKey: string) => Promise<void>;
  onDeletePlayer: (playerKey: string) => Promise<void>;
  onSendDirectNotice: (playerKey: string, title: string, detail: string) => Promise<void>;
}

const getPlayerKey = (p: PlayerRecord) => p.uid || p.username;

export function PlayersSection({
  lang,
  players,
  onAdjustBalance,
  onSetTurnover,
  onSetVipLevel,
  onToggleBan,
  onDeletePlayer,
  onSendDirectNotice,
}: PlayersSectionProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'vip' | 'banned'>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const [balDelta, setBalDelta] = useState('');
  const [balReason, setBalReason] = useState('Manual Admin Adjustment');
  const [turnoverInput, setTurnoverInput] = useState('');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeDetail, setNoticeDetail] = useState('');
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (filter === 'active' && p.isBanned) return false;
      if (filter === 'banned' && !p.isBanned) return false;
      if (filter === 'vip' && p.vip.level < 1) return false;
      if (!q) return true;
      return (
        p.username.toLowerCase().includes(q) ||
        (p.contact || '').toLowerCase().includes(q) ||
        p.security.personalInfo.phone.toLowerCase().includes(q) ||
        p.security.personalInfo.fullName.toLowerCase().includes(q) ||
        p.security.personalInfo.email.toLowerCase().includes(q)
      );
    });
  }, [players, search, filter]);

  const activePlayer = useMemo(
    () => players.find((p) => getPlayerKey(p) === selectedKey) || null,
    [players, selectedKey]
  );

  const openDrawer = (p: PlayerRecord) => {
    setSelectedKey(getPlayerKey(p));
    setBalDelta('');
    setBalReason('Manual Admin Adjustment');
    setTurnoverInput(String(p.turnover));
    setNoticeTitle('');
    setNoticeDetail('');
    setConfirmDeleteKey(null);
  };

  const handleConfirmDelete = async () => {
    if (!activePlayer) return;
    const key = getPlayerKey(activePlayer);
    setDeletingKey(key);
    try {
      await onDeletePlayer(key);
      setConfirmDeleteKey(null);
      setSelectedKey(null);
    } finally {
      setDeletingKey(null);
    }
  };

  const handleBalanceSubmit = async (sign: 1 | -1) => {
    if (!activePlayer) return;
    const amt = parseFloat(balDelta);
    if (!amt || isNaN(amt) || amt <= 0) return;
    await onAdjustBalance(getPlayerKey(activePlayer), sign * amt, balReason);
    setBalDelta('');
  };

  const handleDirectNoticeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePlayer || !noticeTitle.trim() || !noticeDetail.trim()) return;
    await onSendDirectNotice(getPlayerKey(activePlayer), noticeTitle.trim(), noticeDetail.trim());
    setNoticeTitle('');
    setNoticeDetail('');
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#697285] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(
                lang,
                'Search username, phone, name...',
                'ইউজারনেম বা ফোন খুঁজুন...'
              )}
              className="bg-[#11141B] border border-[#1E2330] focus:border-pureGold/60 rounded-lg pl-9 pr-3 py-2 text-sm text-[#F5F7FA] placeholder-[#697285] outline-none w-64"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#11141B] border border-[#1E2330] rounded-lg">
            {(['all', 'active', 'vip', 'banned'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
                  filter === tab
                    ? 'bg-pureGold text-[#090B0F]'
                    : 'text-[#9AA3B5] hover:text-[#F5F7FA]'
                }`}
              >
                {tab === 'all' && t(lang, 'All Players', 'সকল')}
                {tab === 'active' && t(lang, 'Active', 'সক্রিয়')}
                {tab === 'vip' && t(lang, 'VIP 1+', 'ভিআইপি')}
                {tab === 'banned' && t(lang, 'Suspended', 'স্থগিত')}
              </button>
            ))}
          </div>
        </div>

        <div className="text-xs text-[#8D96A8]">
          {t(
            lang,
            'Players appear live after sign-in',
            'নতুন ইউজার নিবন্ধন করলে সরাসরি এখানে দেখা যাবে'
          )}
        </div>
      </div>

      {/* Data Grid */}
      <div className="bg-[#11141B] border border-[#1E2330] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2330] text-[11px] font-semibold text-[#7F889B] bg-[#0D1016]">
                <th className="py-3 px-4">{t(lang, 'Player', 'ইউজার')}</th>
                <th className="py-3 px-4">{t(lang, 'Contact', 'যোগাযোগ')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'Balance', 'ব্যালেন্স')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'Turnover', 'টার্নওভার')}</th>
                <th className="py-3 px-4">{t(lang, 'VIP & Deposit', 'VIP ও জমা')}</th>
                <th className="py-3 px-4">{t(lang, 'Bound Wallets', 'ওয়ালেট')}</th>
                <th className="py-3 px-4">{t(lang, 'Status', 'অবস্থা')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'Action', 'অ্যাকশন')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1F2B] text-sm">
              {filteredPlayers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-[#7F889B]">
                    {t(
                      lang,
                      'No registered players yet. Players who sign in on your website will appear here automatically.',
                      'এখনও কোনো প্লেয়ার নিবন্ধন করেনি। ওয়েবসাইটে কেউ সাইন ইন করলে সাথে সাথে এখানে দেখা যাবে।'
                    )}
                  </td>
                </tr>
              ) : (
                filteredPlayers.map((p) => (
                  <tr
                    key={getPlayerKey(p)}
                    className="hover:bg-[#161B25] transition-colors cursor-pointer"
                    onClick={() => openDrawer(p)}
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#F5F7FA]">{p.username}</div>
                      <div className="text-xs text-[#737C8E]">
                        {p.security.personalInfo.fullName || t(lang, 'Verified Google member', 'ভেরিফায়েড সদস্য')}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs text-[#CBD5E1] tabular-nums">
                        {p.security.personalInfo.phone || p.contact || '—'}
                      </div>
                      <div className="text-xs text-[#737C8E] truncate max-w-[180px]">
                        {p.security.personalInfo.email || p.security.personalInfo.city || '—'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-pureGold tabular-nums">
                      ৳{p.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-[#9AA3B5] tabular-nums">
                      ৳{p.turnover.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#CBD5E1]">
                      <span className="font-medium text-pureGold">VIP {p.vip.level}</span>
                      <span className="text-[#596173] mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        ৳{p.vip.totalDeposit.toLocaleString()}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#9AA3B5]">
                      {p.wallets.length > 0
                        ? p.wallets.map((w) => w.group).join(' · ')
                        : t(lang, 'None', 'নেই')}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      {p.isBanned ? (
                        <span className="text-rose-400">{t(lang, 'Suspended', 'স্থগিত')}</span>
                      ) : (
                        <span className="text-emerald-400">{t(lang, 'Active', 'সক্রিয়')}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDrawer(p);
                        }}
                        className="px-3 py-1.5 rounded-md border border-[#283042] hover:border-pureGold/60 text-xs font-medium text-[#E2E8F0] transition whitespace-nowrap"
                      >
                        {t(lang, 'Manage', 'পরিচালনা')}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Player Detail Drawer */}
      {activePlayer && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedKey(null);
          }}
        >
          <div className="w-full max-w-lg bg-[#0E1117] border-l border-[#1E2330] h-full overflow-y-auto p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#1E2330]">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-heading text-xl font-bold text-[#F5F7FA]">
                    {activePlayer.username}
                  </h3>
                  <span className="text-xs font-medium text-pureGold">
                    · VIP {activePlayer.vip.level}
                  </span>
                  <span
                    className={`text-xs font-medium ${
                      activePlayer.isBanned ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    · {activePlayer.isBanned ? t(lang, 'Suspended', 'স্থগিত') : t(lang, 'Active', 'সক্রিয়')}
                  </span>
                </div>
                <p className="text-xs text-[#7F889B] mt-1 font-mono tabular-nums">
                  {activePlayer.security.personalInfo.email || activePlayer.contact || 'SPG777 Member'} ·{' '}
                  {activePlayer.security.personalInfo.phone || 'No phone'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedKey(null)}
                className="p-1.5 rounded-lg border border-[#232A38] text-[#9AA3B5] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-[#11141B] border border-[#1E2330] rounded-lg p-3.5">
                <div className="text-xs text-[#7F889B]">{t(lang, 'Wallet Balance', 'বর্তমান ব্যালেন্স')}</div>
                <div className="font-mono text-xl font-bold text-pureGold mt-1 tabular-nums">
                  ৳{activePlayer.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>
              <div className="bg-[#11141B] border border-[#1E2330] rounded-lg p-3.5">
                <div className="text-xs text-[#7F889B]">{t(lang, 'Total Deposit', 'মোট ডিপোজিট')}</div>
                <div className="font-mono text-xl font-bold text-[#F5F7FA] mt-1 tabular-nums">
                  ৳{activePlayer.vip.totalDeposit.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="space-y-3 pb-5 border-b border-[#1E2330]">
              <h4 className="font-heading text-sm font-semibold text-[#F5F7FA]">
                {t(lang, 'Adjust Balance', 'ব্যালেন্স যোগ / কর্তন')}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="number"
                  min="1"
                  value={balDelta}
                  onChange={(e) => setBalDelta(e.target.value)}
                  placeholder={t(lang, 'Amount (BDT)', 'টাকার পরিমাণ')}
                  className="bg-[#11141B] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white font-mono outline-none focus:border-pureGold"
                />
                <input
                  type="text"
                  value={balReason}
                  onChange={(e) => setBalReason(e.target.value)}
                  placeholder={t(lang, 'Reason / Note', 'কারণ লিখুন')}
                  className="bg-[#11141B] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-pureGold"
                />
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleBalanceSubmit(1)}
                  className="flex-1 py-2 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition"
                >
                  + {t(lang, 'Credit Balance', 'ব্যালেন্স যোগ করুন')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleBalanceSubmit(-1)}
                  className="flex-1 py-2 rounded-lg bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-semibold transition"
                >
                  - {t(lang, 'Deduct Balance', 'ব্যালেন্স কাটুন')}
                </button>
              </div>
            </div>

            <div className="space-y-3 pb-5 border-b border-[#1E2330]">
              <h4 className="font-heading text-sm font-semibold text-[#F5F7FA]">
                {t(lang, 'Turnover & VIP Level', 'টার্নওভার ও VIP নিয়ন্ত্রণ')}
              </h4>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  value={turnoverInput}
                  onChange={(e) => setTurnoverInput(e.target.value)}
                  className="flex-1 bg-[#11141B] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={() => void onSetTurnover(getPlayerKey(activePlayer), parseFloat(turnoverInput) || 0)}
                  className="px-3.5 py-2 rounded-lg border border-[#2A3244] hover:border-pureGold text-xs font-medium text-[#F5F7FA] whitespace-nowrap"
                >
                  {t(lang, 'Save Turnover', 'সেভ করুন')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTurnoverInput('0');
                    void onSetTurnover(getPlayerKey(activePlayer), 0);
                  }}
                  className="px-3 py-2 rounded-lg border border-[#2A3244] text-xs font-medium text-pureGold hover:bg-pureGold/10 whitespace-nowrap"
                >
                  {t(lang, 'Clear (0)', 'রিসেট (০)')}
                </button>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#9AA3B5]">
                  {t(lang, 'Override VIP Tier (0 - 10)', 'VIP লেভেল পরিবর্তন')}
                </span>
                <select
                  value={activePlayer.vip.level}
                  onChange={(e) => void onSetVipLevel(getPlayerKey(activePlayer), Number(e.target.value))}
                  className="bg-[#11141B] border border-[#242B3A] rounded-lg px-3 py-1.5 text-xs text-pureGold font-mono outline-none"
                >
                  {Array.from({ length: 11 }, (_, i) => (
                    <option key={i} value={i}>
                      VIP {i}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-3 pb-5 border-b border-[#1E2330]">
              <h4 className="font-heading text-sm font-semibold text-[#F5F7FA]">
                {t(lang, 'Account Access, Block & Delete ID', 'অ্যাকাউন্ট ব্লক ও আইডি ডিলিট')}
              </h4>
              <div className="flex items-center justify-between pt-1">
                <div className="text-xs text-[#8D96A8]">
                  {t(lang, 'Withdraw PIN:', 'উইথড্র পাসওয়ার্ড:')}{' '}
                  <span className="font-mono text-[#CBD5E1]">
                    {activePlayer.security.hasWithdrawPassword ? 'Configured' : 'Not set'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void onToggleBan(getPlayerKey(activePlayer))}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition ${
                    activePlayer.isBanned
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-rose-600/20 border-rose-500/40 text-rose-300'
                  }`}
                >
                  {activePlayer.isBanned
                    ? t(lang, 'Unblock Account', 'ব্লক খুলুন (Unblock)')
                    : t(lang, 'Block Account', 'ইউজার ব্লক করুন')}
                </button>
              </div>

              {confirmDeleteKey === getPlayerKey(activePlayer) ? (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/40 space-y-2.5">
                  <p className="text-xs text-rose-200 leading-relaxed">
                    {t(
                      lang,
                      `Permanently delete ${activePlayer.username} and all their balances, wallets, and history?`,
                      `${activePlayer.username} এর অ্যাকাউন্ট, ব্যালেন্স, ওয়ালেট এবং সব হিস্ট্রি স্থায়ীভাবে মুছে ফেলতে চান?`
                    )}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={deletingKey === getPlayerKey(activePlayer)}
                      onClick={() => void handleConfirmDelete()}
                      className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-xs font-semibold transition"
                    >
                      {deletingKey === getPlayerKey(activePlayer)
                        ? t(lang, 'Deleting...', 'মুছে ফেলা হচ্ছে...')
                        : t(lang, 'Confirm Delete ID', 'হ্যাঁ, আইডি ডিলিট করুন')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteKey(null)}
                      className="px-3.5 py-2 rounded-lg border border-[#2A3244] text-xs text-[#CBD5E1]"
                    >
                      {t(lang, 'Cancel', 'বাতিল')}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteKey(getPlayerKey(activePlayer))}
                  className="w-full py-2 rounded-lg bg-[#160D11] hover:bg-rose-950/50 border border-rose-500/35 text-rose-300 text-xs font-semibold flex items-center justify-center gap-2 transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t(lang, 'Delete User ID Permanently', 'ইউজারের আইডি ডিলিট করুন')}</span>
                </button>
              )}
            </div>

            <form
              onSubmit={handleDirectNoticeSubmit}
              className="space-y-3 pb-5 border-b border-[#1E2330]"
            >
              <h4 className="font-heading text-sm font-semibold text-[#F5F7FA]">
                {t(lang, 'Direct Inbox Message', 'সরাসরি ইনবক্স মেসেজ')}
              </h4>
              <input
                type="text"
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                placeholder={t(lang, 'Notification title...', 'নোটিশ শিরোনাম...')}
                className="w-full bg-[#11141B] border border-[#242B3A] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-pureGold"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={noticeDetail}
                  onChange={(e) => setNoticeDetail(e.target.value)}
                  placeholder={t(lang, 'Message for this player...', 'ইউজারের জন্য বার্তা লিখুন...')}
                  className="flex-1 bg-[#11141B] border border-[#242B3A] rounded-lg px-3 py-2 text-xs text-white outline-none focus:border-pureGold"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-pureGold text-[#090B0F] text-xs font-semibold whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{t(lang, 'Send', 'পাঠান')}</span>
                </button>
              </div>
            </form>

            <div className="space-y-2 pb-5 border-b border-[#1E2330]">
              <h4 className="font-heading text-sm font-semibold text-[#F5F7FA]">
                {t(lang, 'Bound E-Wallets', 'যুক্ত করা ই-ওয়ালেট')} ({activePlayer.wallets.length})
              </h4>
              {activePlayer.wallets.length === 0 ? (
                <p className="text-xs text-[#737C8E]">
                  {t(lang, 'No e-wallets linked yet.', 'কোনো ওয়ালেট যুক্ত করা হয়নি।')}
                </p>
              ) : (
                <div className="divide-y divide-[#1A1F2B] border border-[#1E2330] rounded-lg bg-[#11141B]">
                  {activePlayer.wallets.map((w, idx) => (
                    <div key={idx} className="px-3 py-2 flex items-center justify-between text-xs">
                      <span className="text-[#E2E8F0] font-medium">
                        {w.group} · {w.name}
                      </span>
                      <span className="font-mono text-pureGold tabular-nums">{w.number}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 pb-5 border-b border-[#1E2330]">
              <h4 className="font-heading text-sm font-semibold text-[#F5F7FA]">
                {t(lang, 'Transaction History', 'সাম্প্রতিক লেনদেন')} ({activePlayer.transactions.length})
              </h4>
              {activePlayer.transactions.length === 0 ? (
                <p className="text-xs text-[#737C8E]">
                  {t(lang, 'No transactions recorded.', 'কোনো লেনদেন পাওয়া যায়নি।')}
                </p>
              ) : (
                <div className="divide-y divide-[#1A1F2B] border border-[#1E2330] rounded-lg bg-[#11141B]">
                  {activePlayer.transactions.slice(0, 12).map((tx) => (
                    <div key={tx.id} className="px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="text-[#E2E8F0] font-medium truncate">{tx.title}</div>
                        <div className="text-[#737C8E] truncate">
                          {tx.meta} · {tx.time}
                        </div>
                      </div>
                      <span className="font-mono font-semibold text-pureGold tabular-nums shrink-0">
                        ৳{tx.amount.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h4 className="font-heading text-sm font-semibold text-[#F5F7FA]">
                {t(lang, 'Game History', 'সাম্প্রতিক গেম হিস্ট্রি')} ({(activePlayer.gameHistory || []).length})
              </h4>
              {(activePlayer.gameHistory || []).length === 0 ? (
                <p className="text-xs text-[#737C8E]">
                  {t(lang, 'No game rounds recorded yet.', 'এখনো কোনো গেম হিস্ট্রি নেই।')}
                </p>
              ) : (
                <div className="divide-y divide-[#1A1F2B] border border-[#1E2330] rounded-lg bg-[#11141B]">
                  {(activePlayer.gameHistory || []).slice(0, 15).map((gh) => (
                    <div key={gh.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="text-[#E2E8F0] font-medium truncate">
                          {gh.gameTitle} · {gh.eventType.toUpperCase()}
                        </div>
                        <div className="text-[#737C8E] truncate">
                          {gh.detail} · {gh.createdAtMs ? new Date(gh.createdAtMs).toLocaleTimeString() : ''}
                        </div>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums shrink-0 ${
                          gh.eventType === 'win'
                            ? 'text-emerald-400'
                            : gh.eventType === 'refund'
                              ? 'text-sky-400'
                              : 'text-pureGold'
                        }`}
                      >
                        {gh.eventType === 'win' ? '+' : ''}৳{gh.amount.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
