import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { t } from '../i18n';
import { AdminLang, FlatTransaction } from '../types';

interface TransactionsSectionProps {
  lang: AdminLang;
  transactions: FlatTransaction[];
  onApproveTx: (txId: string | number) => void;
  onRejectTx: (txId: string | number) => void;
}

function downloadTransactionsCsv(rows: FlatTransaction[]) {
  const header = ['ID', 'Username', 'Type', 'Title', 'Amount (BDT)', 'Status', 'Details', 'Time'];
  const escapeCsv = (val: string | number) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const lines = [
    header.join(','),
    ...rows.map((r) => {
      const status =
        r.status === 'pending'
          ? 'Pending'
          : r.status === 'reject' || r.title.includes('Reject')
            ? 'Rejected'
            : 'Success';
      return [
        escapeCsv(r.id),
        escapeCsv(r.username),
        escapeCsv(r.type),
        escapeCsv(r.title),
        escapeCsv(r.amount),
        escapeCsv(status),
        escapeCsv(r.meta),
        escapeCsv(r.time),
      ].join(',');
    }),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `spg777-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function TransactionsSection({
  lang,
  transactions,
  onApproveTx,
  onRejectTx,
}: TransactionsSectionProps) {
  const [tab, setTab] = useState<'all' | 'pending' | 'deposit' | 'withdraw' | 'bonus'>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      const isRejected = tx.status === 'reject' || tx.title.includes('Reject');
      const isPending = tx.status === 'pending';

      if (tab === 'pending' && !isPending) return false;
      if (tab === 'deposit' && tx.type !== 'deposit') return false;
      if (tab === 'withdraw' && tx.type !== 'withdraw') return false;
      if (tab === 'bonus' && tx.type !== 'bonus' && tx.type !== 'promo') return false;

      if (!q) return true;
      return (
        tx.username.toLowerCase().includes(q) ||
        tx.title.toLowerCase().includes(q) ||
        tx.meta.toLowerCase().includes(q) ||
        (tx.trxId || '').toLowerCase().includes(q) ||
        (isRejected && 'reject'.includes(q))
      );
    });
  }, [transactions, tab, search]);

  const pendingCount = transactions.filter((x) => x.status === 'pending').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#11141B] border border-[#1E2330] rounded-lg overflow-x-auto">
            {(
              [
                ['all', t(lang, 'All', 'সকল')],
                ['pending', `${t(lang, 'Pending', 'পেন্ডিং')} (${pendingCount})`],
                ['deposit', t(lang, 'Deposits', 'ডিপোজিট')],
                ['withdraw', t(lang, 'Withdrawals', 'উত্তোলন')],
                ['bonus', t(lang, 'Bonuses & Wins', 'বোনাস ও উইন')],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap shrink-0 ${
                  tab === key
                    ? 'bg-pureGold text-[#090B0F]'
                    : 'text-[#9AA3B5] hover:text-[#F5F7FA]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#697285] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'Search user or TrxID...', 'ইউজার বা TrxID খুঁজুন...')}
              className="bg-[#11141B] border border-[#1E2330] focus:border-pureGold/60 rounded-lg pl-9 pr-3 py-2 text-sm text-[#F5F7FA] placeholder-[#697285] outline-none w-60"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => downloadTransactionsCsv(filtered)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#242B3A] hover:border-pureGold/60 bg-[#11141B] text-xs font-medium text-[#E2E8F0] transition whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-pureGold" />
          <span>{t(lang, 'Export CSV', 'CSV ডাউনলোড')}</span>
        </button>
      </div>

      <div className="bg-[#11141B] border border-[#1E2330] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2330] text-[11px] font-semibold text-[#7F889B] bg-[#0D1016]">
                <th className="py-3 px-4">{t(lang, 'Player', 'ইউজার')}</th>
                <th className="py-3 px-4">{t(lang, 'Type & Description', 'ধরন ও বিবরণ')}</th>
                <th className="py-3 px-4">{t(lang, 'TrxID / Wallet', 'TrxID / নম্বর')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'Amount', 'পরিমাণ')}</th>
                <th className="py-3 px-4">{t(lang, 'Status', 'অবস্থা')}</th>
                <th className="py-3 px-4">{t(lang, 'Timestamp', 'সময়')}</th>
                <th className="py-3 px-4 text-right">{t(lang, 'Actions', 'অ্যাকশন')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1A1F2B] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#7F889B]">
                    {t(
                      lang,
                      'No transactions recorded yet.',
                      'এখনও কোনো ডিপোজিট বা উত্তোলন রেকর্ড নেই।'
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const isRejected = tx.status === 'reject' || tx.title.includes('Reject');
                  const isPending = tx.status === 'pending';
                  const isCredit =
                    tx.type === 'deposit' || tx.type === 'bonus' || tx.type === 'promo';

                  return (
                    <tr key={tx.id} className="hover:bg-[#161B25] transition-colors">
                      <td className="py-3 px-4 font-medium text-[#F5F7FA]">{tx.username}</td>
                      <td className="py-3 px-4">
                        <div className="text-[#E2E8F0]">{tx.title}</div>
                        <div className="text-xs text-[#737C8E] capitalize">{tx.type}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#9AA3B5]">{tx.meta}</td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-semibold tabular-nums ${
                          isRejected
                            ? 'text-rose-400'
                            : isCredit
                              ? 'text-emerald-400'
                              : 'text-pureGold'
                        }`}
                      >
                        {isCredit ? '+' : '-'}৳{tx.amount.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium">
                        {isPending ? (
                          <span className="text-amber-400">{t(lang, 'Pending', 'পেন্ডিং')}</span>
                        ) : isRejected ? (
                          <span className="text-rose-400">{t(lang, 'Rejected', 'বাতিল')}</span>
                        ) : (
                          <span className="text-emerald-400">{t(lang, 'Approved', 'সফল')}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#7F889B] tabular-nums">
                        {tx.time}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isPending ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onApproveTx(tx.id)}
                              className="px-2.5 py-1 rounded-md bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium"
                            >
                              {t(lang, 'Approve', 'অনুমোদন')}
                            </button>
                            <button
                              type="button"
                              onClick={() => onRejectTx(tx.id)}
                              className="px-2.5 py-1 rounded-md bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-300 text-xs font-medium"
                            >
                              {t(lang, 'Reject', 'বাতিল')}
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-[#596173]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
