import { useEffect, useMemo, useState } from 'react';
import { t } from '../i18n';
import { AdminConfig, AdminLang, AdminSection, FlatTransaction, PlayerRecord } from '../types';

interface OverviewSectionProps {
  lang: AdminLang;
  players: PlayerRecord[];
  transactions: FlatTransaction[];
  config: AdminConfig;
  onApproveTx: (txId: string | number) => void;
  onRejectTx: (txId: string | number) => void;
  onNavigate: (section: AdminSection) => void;
}

function getBdClockSummary(nowMs: number, lang: AdminLang) {
  const dt = new Date(nowMs);
  let hour = dt.getUTCHours() + 6;
  const minute = dt.getUTCMinutes();
  hour = ((hour % 24) + 24) % 24;
  let timeText = '';
  try {
    timeText = dt.toLocaleTimeString(lang === 'bn' ? 'bn-BD' : 'en-US', {
      timeZone: 'Asia/Dhaka',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
    const bdHourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
      hour: 'numeric',
      hour12: false,
    }).format(dt);
    const parsedHr = parseInt(bdHourStr, 10);
    if (Number.isFinite(parsedHr)) hour = parsedHr % 24;
  } catch {
    timeText = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  }

  const isGuaranteedWin = hour === 14 || hour === 15 || hour === 0 || hour === 2;
  const isHighMorning = hour === 10 || hour === 11;

  return {
    timeText,
    type: isGuaranteedWin ? 'guaranteed_win' : isHighMorning ? 'high_morning' : 'normal',
  };
}

export function OverviewSection({
  lang,
  players,
  transactions,
  config,
  onApproveTx,
  onRejectTx,
  onNavigate,
}: OverviewSectionProps) {
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const bdSummary = getBdClockSummary(nowMs, lang);

  const totalDeposits = transactions
    .filter((tx) => tx.type === 'deposit' && tx.status === 'success')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  const totalWithdrawals = transactions
    .filter((tx) => tx.type === 'withdraw' && tx.status === 'success')
    .reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  const totalPlayerBalances = players.reduce((sum, p) => sum + (Number(p.balance) || 0), 0);

  const pendingItems = transactions.filter(
    (tx) => (tx.type === 'deposit' || tx.type === 'withdraw') && tx.status === 'pending'
  );
  const pendingTotalAmount = pendingItems.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);

  const activeUsersCount = players.filter((p) => !p.isBanned).length;
  const bannedCount = players.length - activeUsersCount;
  const unreadSupportCount = players.filter(
    (p) => p.chat.length > 0 && p.chat[p.chat.length - 1]?.sender === 'user'
  ).length;

  // Real 7-day breakdown derived strictly from SQLite transactions
  const dailySeries = useMemo(() => {
    const days: Array<{ key: string; label: string; deposit: number; withdraw: number }> = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const label = d.toLocaleDateString('en-US', { weekday: 'short' });
      days.push({ key, label, deposit: 0, withdraw: 0 });
    }

    for (const tx of transactions) {
      if (!tx.createdAt || tx.status === 'reject') continue;
      const d = new Date(tx.createdAt);
      const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
      const bucket = days.find((item) => item.key === key);
      if (!bucket) continue;
      if (tx.type === 'deposit' && tx.status === 'success') {
        bucket.deposit += Number(tx.amount) || 0;
      } else if (tx.type === 'withdraw' && tx.status === 'success') {
        bucket.withdraw += Number(tx.amount) || 0;
      }
    }
    return days;
  }, [transactions]);

  const maxChartVal = Math.max(
    ...dailySeries.map((d) => Math.max(d.deposit, d.withdraw)),
    1000
  );

  return (
    <div className="space-y-6">
      {/* Automated Engine Summary (Read-Only) */}
      <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="px-3 py-1.5 rounded-lg text-xs font-extrabold tracking-wide border bg-emerald-500/15 border-emerald-500/45 text-emerald-300">
            {t(lang, 'AUTO ENGINE: HOUSE EDGE', 'অটো ইঞ্জিন: অটো কন্ট্রোল')}
          </div>
          <div className="text-xs text-[#9AA3B5] font-mono tabular-nums">
            {t(lang, 'BD Time:', 'বাংলাদেশ সময়:')} {bdSummary.timeText} ·{' '}
            {t(
              lang,
              'Crash: Big Pre-Bet Showcase & Varied Mega Spikes · Post-Bet: Normal House Edge (All Games)',
              'ক্রাশ: বেটের আগে বড় হিস্ট্রি ও ভিন্ন ভিন্ন মেগা মাল্টিপ্লায়ার · বেটের পর নরমাল হাউস এজ (সব গেম)'
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('games')}
          className="px-3 py-1.5 rounded-lg border border-pureGold/40 bg-[#171C26] text-xs font-semibold text-pureGold hover:bg-[#1E2432] transition whitespace-nowrap"
        >
          {t(lang, 'Manage Games', 'গেম তালিকা দেখুন')}
        </button>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#8D96A8]">
            <span>{t(lang, 'Approved Deposits', 'মোট অনুমোদিত ডিপোজিট')}</span>
            <span className="font-mono text-emerald-400">+৳</span>
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#F5F7FA] tabular-nums">
            ৳{totalDeposits.toLocaleString()}
          </div>
          <div className="mt-2 text-xs text-[#737C8E]">
            {transactions.filter((x) => x.type === 'deposit' && x.status === 'success').length}{' '}
            {t(lang, 'approved deposits', 'টি সফল ডিপোজিট')}
          </div>
        </div>

        <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#8D96A8]">
            <span>{t(lang, 'Approved Withdrawals', 'মোট অনুমোদিত উত্তোলন')}</span>
            <span className="font-mono text-amber-400">-৳</span>
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#F5F7FA] tabular-nums">
            ৳{totalWithdrawals.toLocaleString()}
          </div>
          <div className="mt-2 text-xs text-[#737C8E]">
            {transactions.filter((x) => x.type === 'withdraw' && x.status === 'success').length}{' '}
            {t(lang, 'completed payouts', 'টি সফল উত্তোলন')}
          </div>
        </div>

        <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#8D96A8]">
            <span>{t(lang, 'Player Liability Pool', 'ইউজার মোট ব্যালেন্স')}</span>
            <span className="font-mono text-pureGold">WALLET</span>
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-pureGold tabular-nums">
            ৳{totalPlayerBalances.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </div>
          <div className="mt-2 text-xs text-[#737C8E]">
            {activeUsersCount} {t(lang, 'active', 'সক্রিয়')} · {bannedCount}{' '}
            {t(lang, 'suspended', 'স্থগিত')}
          </div>
        </div>

        <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5">
          <div className="flex items-center justify-between text-xs text-[#8D96A8]">
            <span>{t(lang, 'Pending Approvals', 'পেন্ডিং অনুমোদন')}</span>
            <span className="font-mono text-rose-400">QUEUE</span>
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#F5F7FA] tabular-nums">
            ৳{pendingTotalAmount.toLocaleString()}
          </div>
          <div className="mt-2 text-xs text-[#737C8E]">
            {pendingItems.length} {t(lang, 'requests', 'টি রিকোয়েস্ট')} · {unreadSupportCount}{' '}
            {t(lang, 'support', 'টি চ্যাট')}
          </div>
        </div>
      </div>

      {/* Main Split: 7-Day Real Cashflow Chart + Pending Approvals Queue */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7 bg-[#11141B] border border-[#1E2330] rounded-xl p-5 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="font-heading text-base font-semibold text-[#F5F7FA]">
                {t(lang, '7-Day Cashflow Volume', '৭ দিনের ডিপোজিট ও উত্তোলন প্রবাহ')}
              </h2>
              <p className="text-xs text-[#7F889B] mt-0.5">
                {t(
                  lang,
                  'Live totals calculated from approved database transactions',
                  'ডেটাবেসে অনুমোদিত লেনদেনের সরাসরি হিসাব'
                )}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#9AA3B5]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-pureGold inline-block" />
                {t(lang, 'Deposits', 'ডিপোজিট')}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#3B82F6] inline-block" />
                {t(lang, 'Withdrawals', 'উত্তোলন')}
              </span>
            </div>
          </div>

          <div className="relative h-56 w-full">
            <svg viewBox="0 0 700 220" className="w-full h-full overflow-visible">
              {[0.25, 0.5, 0.75, 1].map((ratio, idx) => {
                const y = 190 - ratio * 160;
                const val = Math.round(maxChartVal * ratio);
                return (
                  <g key={idx}>
                    <line
                      x1="46"
                      y1={y}
                      x2="685"
                      y2={y}
                      stroke="#1F2533"
                      strokeDasharray="3 3"
                    />
                    <text
                      x="40"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-[#697285] text-[10px] font-mono"
                    >
                      {val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}
                    </text>
                  </g>
                );
              })}

              {dailySeries.map((item, i) => {
                const groupX = 72 + i * 88;
                const depH = item.deposit > 0 ? Math.max(4, (item.deposit / maxChartVal) * 160) : 2;
                const wdH = item.withdraw > 0 ? Math.max(4, (item.withdraw / maxChartVal) * 160) : 2;
                const isHovered = hoveredDay === i;
                return (
                  <g
                    key={item.key}
                    onMouseEnter={() => setHoveredDay(i)}
                    onMouseLeave={() => setHoveredDay(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={groupX - 8}
                      y="20"
                      width="66"
                      height="172"
                      rx="6"
                      fill={isHovered ? 'rgba(230,198,135,0.05)' : 'transparent'}
                    />
                    <rect
                      x={groupX}
                      y={190 - depH}
                      width="20"
                      height={depH}
                      rx="3"
                      fill={item.deposit > 0 ? '#E6C687' : '#252B3B'}
                    />
                    <rect
                      x={groupX + 26}
                      y={190 - wdH}
                      width="20"
                      height={wdH}
                      rx="3"
                      fill={item.withdraw > 0 ? '#3B82F6' : '#1E2432'}
                    />
                    <text
                      x={groupX + 23}
                      y="209"
                      textAnchor="middle"
                      className="fill-[#8D96A8] text-[11px] font-mono"
                    >
                      {item.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            {hoveredDay !== null && (
              <div className="absolute top-2 right-2 bg-[#0B0D12] border border-[#293142] rounded-lg px-3 py-2 text-xs shadow-lg pointer-events-none">
                <div className="font-medium text-[#F5F7FA] mb-1">
                  {dailySeries[hoveredDay].label}
                </div>
                <div className="font-mono text-pureGold tabular-nums">
                  In: ৳{dailySeries[hoveredDay].deposit.toLocaleString()}
                </div>
                <div className="font-mono text-[#60A5FA] tabular-nums">
                  Out: ৳{dailySeries[hoveredDay].withdraw.toLocaleString()}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Pending Deposits & Withdrawals Approval Queue */}
        <div className="xl:col-span-5 bg-[#11141B] border border-[#1E2330] rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-heading text-base font-semibold text-[#F5F7FA]">
                {t(lang, 'Pending Deposits & Withdrawals', 'পেন্ডিং ডিপোজিট ও উত্তোলন')}
              </h2>
              <p className="text-xs text-[#7F889B] mt-0.5">
                {t(
                  lang,
                  'Approve deposits to credit balance or approve/refund withdrawals',
                  'ডিপোজিট বা উত্তোলন যাচাই করে অনুমোদন বা বাতিল করুন'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs font-medium text-pureGold hover:underline whitespace-nowrap shrink-0"
            >
              {t(lang, 'View All', 'সব দেখুন')}
            </button>
          </div>

          {pendingItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center border border-dashed border-[#242B3A] rounded-lg px-4">
              <p className="text-sm font-medium text-[#C2C9D6]">
                {t(lang, 'No pending requests', 'কোনো পেন্ডিং ডিপোজিট বা উত্তোলন নেই')}
              </p>
              <p className="text-xs text-[#737C8E] mt-1">
                {t(
                  lang,
                  'When a player submits a deposit or withdrawal on your website, it will appear here for approval.',
                  'ওয়েবসাইট থেকে কোনো প্লেয়ার ডিপোজিট বা উইথড্র করলে সাথে সাথে এখানে চলে আসবে।'
                )}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#1C212E] overflow-y-auto max-h-64">
              {pendingItems.slice(0, 8).map((item) => (
                <div
                  key={item.id}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#F5F7FA]">
                      <span className="truncate">{item.username}</span>
                      <span className="text-[#596173]" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          item.type === 'deposit' ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {item.type === 'deposit' ? t(lang, 'Deposit', 'ডিপোজিট') : t(lang, 'Withdraw', 'উত্তোলন')}
                      </span>
                      <span className="text-[#596173]" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-mono text-pureGold tabular-nums">
                        ৳{item.amount.toLocaleString()}
                      </span>
                    </div>
                    <div className="text-xs text-[#7F889B] truncate mt-0.5 font-mono">
                      {item.meta}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onApproveTx(item.id)}
                      className="px-2.5 py-1.5 rounded-md bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium transition whitespace-nowrap"
                    >
                      {t(lang, 'Approve', 'অনুমোদন')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRejectTx(item.id)}
                      className="px-2.5 py-1.5 rounded-md bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-medium transition whitespace-nowrap"
                    >
                      {t(lang, 'Reject', 'বাতিল')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Operational Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-heading text-sm font-semibold text-[#F5F7FA]">
              {t(lang, 'Live Merchant Channels', 'সক্রিয় পেমেন্ট চ্যানেল')}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="text-xs font-medium text-pureGold hover:underline"
            >
              {t(lang, 'Configure', 'পরিবর্তন')}
            </button>
          </div>
          <div className="divide-y divide-[#1C212E] text-sm">
            <div className="py-2.5 flex items-center justify-between">
              <div>
                <div className="text-[#E2E8F0] font-medium">
                  Channel 1 — bKash / Nagad / Rocket / Upay
                </div>
                <div className="text-xs text-[#7F889B] font-mono tabular-nums">
                  Limit: ৳{config.channels[1].min.toLocaleString()} - ৳
                  {config.channels[1].max.toLocaleString()}
                </div>
              </div>
              <div className="font-mono text-sm text-pureGold tabular-nums">
                {config.channels[1].phone}
              </div>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <div>
                <div className="text-[#E2E8F0] font-medium">Channel 2 — Nagad VIP</div>
                <div className="text-xs text-[#7F889B] font-mono tabular-nums">
                  Limit: ৳{config.channels[2].min.toLocaleString()} - ৳
                  {config.channels[2].max.toLocaleString()}
                </div>
              </div>
              <div className="font-mono text-sm text-pureGold tabular-nums">
                {config.channels[2].phone}
              </div>
            </div>
          </div>
        </div>

        <div className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-heading text-sm font-semibold text-[#F5F7FA]">
              {t(lang, 'Game Engine Status', 'গেমস স্ট্যাটাস')}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('games')}
              className="text-xs font-medium text-pureGold hover:underline"
            >
              {t(lang, 'Manage Games', 'গেম নিয়ন্ত্রণ')}
            </button>
          </div>
          <div className="divide-y divide-[#1C212E] text-sm">
            {config.games.map((g) => {
              const isMaint = config.disabledGames.includes(g.id);
              return (
                <div key={g.id} className="py-2 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="text-[#E2E8F0] font-medium">{g.title}</span>
                    <span className="text-[#596173] mx-2" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs text-[#7F889B]">{g.category}</span>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 font-mono text-xs tabular-nums">
                    <span className="text-[#9AA3B5]">RTP {g.rtp.toFixed(1)}%</span>
                    <span className={isMaint ? 'text-amber-400' : 'text-emerald-400'}>
                      {isMaint ? t(lang, 'Maintenance', 'বন্ধ') : t(lang, 'Active', 'সক্রিয়')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
