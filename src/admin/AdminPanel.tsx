import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  ExternalLink,
  Gamepad2,
  Gift,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { GamesControlSection } from './components/GamesControlSection';
import { OverviewSection } from './components/OverviewSection';
import { PaymentGatewaySection } from './components/PaymentGatewaySection';
import { PlayersSection } from './components/PlayersSection';
import { PromotionsSection } from './components/PromotionsSection';
import { SupportSection } from './components/SupportSection';
import { TransactionsSection } from './components/TransactionsSection';
import { SECTION_LABELS, t } from './i18n';
import {
  adminAdjustPlayerBalance,
  adminApproveTransaction,
  adminBroadcastNotice,
  adminRejectTransaction,
  adminSaveConfig,
  adminSendChatReply,
  adminSetPlayerTurnover,
  adminSetPlayerVipLevel,
  adminToggleBanPlayer,
  subscribeAdminDashboard,
} from './store/firestoreAdminStore';
import { AdminConfig, AdminLang, AdminSection, FlatTransaction, PlayerRecord } from './types';

interface AdminPanelProps {
  adminEmail: string;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{ id: AdminSection; icon: typeof LayoutDashboard }> = [
  { id: 'overview', icon: LayoutDashboard },
  { id: 'players', icon: Users },
  { id: 'transactions', icon: ArrowLeftRight },
  { id: 'payments', icon: SlidersHorizontal },
  { id: 'games', icon: Gamepad2 },
  { id: 'promotions', icon: Gift },
  { id: 'support', icon: MessageSquare },
];

export function AdminPanel({ adminEmail, onLogout }: AdminPanelProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [lang, setLang] = useState<AdminLang>('bn');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [players, setPlayers] = useState<PlayerRecord[]>([]);
  const [transactions, setTransactions] = useState<FlatTransaction[]>([]);
  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let gotConfig = false;
    const unsub = subscribeAdminDashboard({
      onPlayers: (list) => {
        setPlayers(list);
      },
      onTransactions: (list) => {
        setTransactions(list);
      },
      onConfig: (cfg) => {
        setConfig(cfg);
        if (!gotConfig) {
          gotConfig = true;
          setLoading(false);
        }
      },
      onError: (err) => {
        setLoading(false);
        showToast(err instanceof Error ? err.message : 'Realtime sync warning');
      },
    });
    return () => unsub();
  }, [showToast]);

  const pendingCount = transactions.filter((tx) => tx.status === 'pending').length;

  const findPlayerByKey = (key: string): PlayerRecord | undefined =>
    players.find((p) => (p.uid || p.username) === key || p.username === key);

  const handleAdjustBalance = async (playerKey: string, delta: number, reason: string) => {
    const player = findPlayerByKey(playerKey);
    if (!player) {
      showToast('Player not found');
      return;
    }
    try {
      await adminAdjustPlayerBalance(player, delta, reason);
      showToast(
        t(
          lang,
          `Balance updated by ${delta >= 0 ? '+' : ''}৳${delta}`,
          'ব্যালেন্স আপডেট হয়েছে এবং ওয়েবসাইটে লাইভ হয়েছে'
        )
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Balance update failed');
    }
  };

  const handleSetTurnover = async (playerKey: string, turnover: number) => {
    const player = findPlayerByKey(playerKey);
    if (!player?.uid) return;
    try {
      await adminSetPlayerTurnover(player.uid, turnover);
      showToast(t(lang, 'Turnover updated', 'টার্নওভার আপডেট হয়েছে'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update turnover');
    }
  };

  const handleSetVipLevel = async (playerKey: string, level: number) => {
    const player = findPlayerByKey(playerKey);
    if (!player?.uid) return;
    try {
      await adminSetPlayerVipLevel(player.uid, level);
      showToast(t(lang, `Set to VIP ${level}`, `VIP ${level} সেট করা হয়েছে`));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update VIP');
    }
  };

  const handleToggleBan = async (playerKey: string) => {
    const player = findPlayerByKey(playerKey);
    if (!player?.uid) return;
    try {
      const nextBanned = await adminToggleBanPlayer(player.uid, player.isBanned);
      showToast(
        nextBanned
          ? t(lang, 'Account suspended', 'অ্যাকাউন্ট স্থগিত করা হয়েছে')
          : t(lang, 'Account reactivated', 'অ্যাকাউন্ট পুনরায় সচল হয়েছে')
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleApproveTx = async (txId: string | number) => {
    if (!config) return;
    const tx = transactions.find((x) => String(x.docId || x.id) === String(txId));
    if (!tx) return;
    try {
      await adminApproveTransaction(tx, config);
      showToast(
        t(
          lang,
          'Transaction approved and synced to website',
          'লেনদেন অনুমোদিত হয়েছে এবং ওয়েবসাইটে লাইভ হয়েছে'
        )
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval failed');
    }
  };

  const handleRejectTx = async (txId: string | number) => {
    const tx = transactions.find((x) => String(x.docId || x.id) === String(txId));
    if (!tx) return;
    try {
      await adminRejectTransaction(tx);
      showToast(
        t(
          lang,
          'Transaction rejected (withdrawals refunded)',
          'লেনদেন বাতিল হয়েছে (উত্তোলন হলে টাকা ফেরত দেওয়া হয়েছে)'
        )
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Rejection failed');
    }
  };

  const handleSaveConfig = async (next: AdminConfig) => {
    try {
      const saved = await adminSaveConfig(next);
      setConfig(saved);
      showToast(
        t(lang, 'Configuration saved to database', 'সেটিংস ডেটাবেসে সেভ ও ওয়েবসাইটে লাইভ হয়েছে')
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save configuration');
    }
  };

  const handleSendChatReply = async (uid: string, playerUsername: string, text: string) => {
    try {
      await adminSendChatReply(uid, playerUsername, text);
      showToast(
        t(lang, `Reply sent to ${playerUsername}`, `${playerUsername} কে উত্তর পাঠানো হয়েছে`)
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to send reply');
    }
  };

  const handleBroadcastNotice = async (target: string | 'ALL', title: string, detail: string) => {
    try {
      const count = await adminBroadcastNotice(target, players, title, detail);
      showToast(
        t(
          lang,
          `Notification delivered to ${count} player(s)`,
          `${count} জন ইউজারকে নোটিশ পাঠানো হয়েছে`
        )
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Broadcast failed');
    }
  };

  return (
    <div className="admin-shell min-h-screen bg-[#090B0F] text-[#F5F7FA] flex overflow-hidden">
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-[#0D1016] border-r border-[#1E2330] flex flex-col justify-between transition-transform duration-200 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-[#1E2330] flex items-center justify-between">
            <span className="font-heading text-lg font-bold tracking-tight text-pureGold whitespace-nowrap">
              SPG777 Admin
            </span>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="lg:hidden p-1 text-[#8D96A8] hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {NAV_ITEMS.map(({ id, icon: Icon }) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSection(id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? 'bg-[#171C26] text-pureGold border border-[#283042]'
                      : 'text-[#9AA3B5] hover:text-[#F5F7FA] hover:bg-[#131720] border border-transparent'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{SECTION_LABELS[id][lang]}</span>
                  </span>
                  {id === 'transactions' && pendingCount > 0 && (
                    <span className="font-mono text-xs text-amber-400 tabular-nums shrink-0">
                      {pendingCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#1E2330] space-y-3">
          <div className="text-xs">
            <div className="font-medium text-[#E2E8F0] truncate">
              {adminEmail}
            </div>
            <div className="text-[#737C8E] truncate font-mono text-[11px] tabular-nums">
              {players.length} {t(lang, 'registered players', 'জন নিবন্ধিত ইউজার')}
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-[#242B3A] hover:border-rose-500/50 text-xs font-medium text-[#CBD5E1] hover:text-rose-300 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{t(lang, 'Sign Out', 'লগআউট')}</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <header className="h-16 px-4 sm:px-6 border-b border-[#1E2330] bg-[#0D1016] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-[#242B3A] text-[#CBD5E1]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#7F889B] hidden sm:inline whitespace-nowrap">
                SPG777 Admin
              </span>
              <span className="text-[#4B5364] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-heading font-semibold text-[#F5F7FA] truncate">
                {SECTION_LABELS[section][lang]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#242B3A] hover:border-pureGold/60 text-xs font-medium text-pureGold transition whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t(lang, 'Open Player Web', 'প্লেয়ার ওয়েব')}</span>
            </a>

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'en' ? 'bn' : 'en'))}
              className="px-3 py-1.5 rounded-lg border border-[#242B3A] hover:border-pureGold/60 text-xs font-medium text-[#CBD5E1] transition whitespace-nowrap"
            >
              {lang === 'en' ? 'বাংলা' : 'English'}
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-[1280px] mx-auto">
            {loading || !config ? (
              <div className="py-20 text-center text-sm text-[#7F889B]">
                {t(lang, 'Connecting to live SPG777 database...', 'লাইভ ডেটাবেস সংযুক্ত হচ্ছে...')}
              </div>
            ) : (
              <>
                {section === 'overview' && (
                  <OverviewSection
                    lang={lang}
                    players={players}
                    transactions={transactions}
                    config={config}
                    onApproveTx={(txId) => void handleApproveTx(txId)}
                    onRejectTx={(txId) => void handleRejectTx(txId)}
                    onNavigate={setSection}
                  />
                )}

                {section === 'players' && (
                  <PlayersSection
                    lang={lang}
                    players={players}
                    onAdjustBalance={handleAdjustBalance}
                    onSetTurnover={handleSetTurnover}
                    onSetVipLevel={handleSetVipLevel}
                    onToggleBan={handleToggleBan}
                    onSendDirectNotice={handleBroadcastNotice}
                  />
                )}

                {section === 'transactions' && (
                  <TransactionsSection
                    lang={lang}
                    transactions={transactions}
                    onApproveTx={(txId) => void handleApproveTx(txId)}
                    onRejectTx={(txId) => void handleRejectTx(txId)}
                  />
                )}

                {section === 'payments' && (
                  <PaymentGatewaySection
                    lang={lang}
                    config={config}
                    onSaveConfig={handleSaveConfig}
                  />
                )}

                {section === 'games' && (
                  <GamesControlSection
                    lang={lang}
                    config={config}
                    onSaveConfig={handleSaveConfig}
                  />
                )}

                {section === 'promotions' && (
                  <PromotionsSection
                    lang={lang}
                    config={config}
                    onSaveConfig={handleSaveConfig}
                  />
                )}

                {section === 'support' && (
                  <SupportSection
                    lang={lang}
                    players={players}
                    config={config}
                    onSendChatReply={handleSendChatReply}
                    onBroadcastNotice={handleBroadcastNotice}
                    onSaveConfig={handleSaveConfig}
                  />
                )}
              </>
            )}
          </div>
        </main>
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#161B26] border border-pureGold/60 text-[#F5F7FA] px-4 py-2.5 rounded-lg text-xs font-medium shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
