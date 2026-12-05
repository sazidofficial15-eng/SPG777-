import { useEffect, useMemo, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { t } from '../i18n';
import { subscribeAdminChatThread } from '../store/firestoreAdminStore';
import { AdminConfig, AdminLang, ChatMessage, PlayerRecord } from '../types';

interface SupportSectionProps {
  lang: AdminLang;
  players: PlayerRecord[];
  config: AdminConfig;
  firebaseConnected?: boolean;
  onSendChatReply: (uid: string, username: string, text: string) => Promise<void>;
  onBroadcastNotice: (targetUid: string | 'ALL', title: string, detail: string) => Promise<void>;
  onSaveConfig: (next: AdminConfig) => Promise<void>;
}

const getPlayerKey = (p: PlayerRecord) => p.uid || p.username;

export function SupportSection({
  lang,
  players,
  config,
  firebaseConnected = true,
  onSendChatReply,
  onBroadcastNotice,
  onSaveConfig,
}: SupportSectionProps) {
  const playersWithChatFirst = useMemo(() => {
    return [...players].sort((a, b) => {
      const aNeedsReply = a.chat[a.chat.length - 1]?.sender === 'user' ? 1 : 0;
      const bNeedsReply = b.chat[b.chat.length - 1]?.sender === 'user' ? 1 : 0;
      if (aNeedsReply !== bNeedsReply) return bNeedsReply - aNeedsReply;
      return b.chat.length - a.chat.length;
    });
  }, [players]);

  const [selectedUid, setSelectedUid] = useState<string>(
    playersWithChatFirst[0] ? getPlayerKey(playersWithChatFirst[0]) : ''
  );
  const [liveThreadMessages, setLiveThreadMessages] = useState<ChatMessage[] | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Broadcast form
  const [noticeTarget, setNoticeTarget] = useState<string>('ALL');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeDetail, setNoticeDetail] = useState('');

  // Auto-reply settings
  const [autoReply, setAutoReply] = useState(config.supportAutoReply);
  const [fbUrl, setFbUrl] = useState(config.officialFbUrl);

  useEffect(() => {
    setAutoReply(config.supportAutoReply);
    setFbUrl(config.officialFbUrl);
  }, [config]);

  useEffect(() => {
    if (!selectedUid && playersWithChatFirst[0]) {
      setSelectedUid(getPlayerKey(playersWithChatFirst[0]));
    }
  }, [playersWithChatFirst, selectedUid]);

  const activeThreadPlayer = players.find((p) => getPlayerKey(p) === selectedUid) || null;
  const activeUid = activeThreadPlayer?.uid || '';

  useEffect(() => {
    setLiveThreadMessages(null);
    if (!firebaseConnected || !activeUid) return;
    const unsub = subscribeAdminChatThread(
      activeUid,
      (msgs) => {
        setLiveThreadMessages(msgs);
      },
      () => {}
    );
    return () => unsub();
  }, [firebaseConnected, activeUid]);

  const activeMessages = liveThreadMessages ?? activeThreadPlayer?.chat ?? [];

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [activeMessages.length, selectedUid]);

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThreadPlayer || !replyText.trim() || sendingReply) return;
    const textToSend = replyText.trim();
    setSendingReply(true);
    try {
      await onSendChatReply(
        getPlayerKey(activeThreadPlayer),
        activeThreadPlayer.username,
        textToSend
      );
      setReplyText('');
    } finally {
      setSendingReply(false);
    }
  };

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeDetail.trim()) return;
    await onBroadcastNotice(noticeTarget, noticeTitle.trim(), noticeDetail.trim());
    setNoticeTitle('');
    setNoticeDetail('');
  };

  const handleSaveSupportSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveConfig({
      ...config,
      supportAutoReply: autoReply.trim() || config.supportAutoReply,
      officialFbUrl: fbUrl.trim() || config.officialFbUrl,
    });
  };

  return (
    <div className="space-y-6">
      {/* Live Support Chat Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 bg-[#11141B] border border-[#1E2330] rounded-xl overflow-hidden min-h-[440px]">
        {/* Left Thread List */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#1E2330] flex flex-col">
          <div className="px-4 py-3 border-b border-[#1E2330] bg-[#0D1016]">
            <h3 className="font-heading text-sm font-semibold text-[#F5F7FA]">
              {t(lang, 'Player Support Threads', 'ইউজার সাপোর্ট ইনবক্স')}
            </h3>
          </div>
          <div className="divide-y divide-[#1A1F2B] overflow-y-auto max-h-[380px]">
            {playersWithChatFirst.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#737C8E]">
                {t(
                  lang,
                  'No registered players yet.',
                  'এখনও কোনো নিবন্ধিত ইউজার নেই।'
                )}
              </div>
            ) : (
              playersWithChatFirst.map((p) => {
                const key = getPlayerKey(p);
                const lastMsg = p.chat[p.chat.length - 1];
                const isSelected = key === selectedUid;
                const waitingOnAdmin = lastMsg?.sender === 'user';
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedUid(key)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      isSelected ? 'bg-[#191F2C]' : 'hover:bg-[#151A24]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[#F5F7FA]">{p.username}</span>
                      {waitingOnAdmin ? (
                        <span className="text-[11px] font-medium text-amber-400">
                          {t(lang, 'Needs Reply', 'উত্তর প্রয়োজন')}
                        </span>
                      ) : (
                        <span className="text-[11px] text-[#697285] font-mono tabular-nums">
                          {p.chat.length} msg
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#7F889B] truncate mt-1">
                      {lastMsg
                        ? lastMsg.text
                        : t(lang, 'No messages yet', 'এখনও কোনো মেসেজ নেই')}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Conversation */}
        <div className="lg:col-span-8 flex flex-col justify-between">
          <div className="px-5 py-3 border-b border-[#1E2330] flex items-center justify-between bg-[#0D1016]">
            <div>
              <div className="text-sm font-semibold text-[#F5F7FA]">
                {activeThreadPlayer ? activeThreadPlayer.username : t(lang, 'Select a player', 'ইউজার নির্বাচন করুন')}
              </div>
              {activeThreadPlayer && (
                <div className="text-xs text-[#7F889B] font-mono tabular-nums">
                  Balance: ৳{activeThreadPlayer.balance.toLocaleString()} · VIP{' '}
                  {activeThreadPlayer.vip.level}
                </div>
              )}
            </div>
          </div>

          <div ref={chatScrollRef} className="flex-1 p-5 space-y-3 overflow-y-auto max-h-80 bg-[#0A0C11]">
            {!activeThreadPlayer || activeMessages.length === 0 ? (
              <div className="h-full flex items-center justify-center py-12 text-xs text-[#697285]">
                {t(
                  lang,
                  'No chat messages with this player yet. Send a direct reply below.',
                  'এই ইউজারের সাথে কোনো চ্যাট হিস্ট্রি নেই। নিচ থেকে মেসেজ পাঠাতে পারেন।'
                )}
              </div>
            ) : (
              activeMessages.map((msg, idx) => (
                <div
                  key={msg.id || idx}
                  className={`flex ${msg.sender === 'support' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[78%] rounded-xl px-3.5 py-2.5 text-xs ${
                      msg.sender === 'support'
                        ? 'bg-pureGold text-[#090B0F] font-medium'
                        : 'bg-[#161B26] border border-[#242B3A] text-[#E2E8F0]'
                    }`}
                  >
                    <div className="leading-relaxed">{msg.text}</div>
                    <div
                      className={`text-[10px] mt-1 font-mono ${
                        msg.sender === 'support' ? 'text-[#3F3218]' : 'text-[#737C8E]'
                      }`}
                    >
                      {msg.sender === 'support' ? 'Admin' : activeThreadPlayer.username} · {msg.time}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleReplySubmit}
            className="p-3.5 border-t border-[#1E2330] bg-[#0D1016] flex items-center gap-2.5"
          >
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={t(
                lang,
                'Write an official admin reply to player chat...',
                'ইউজারকে সরাসরি সাপোর্ট উত্তর লিখুন...'
              )}
              className="flex-1 bg-[#11141B] border border-[#242B3A] rounded-lg px-3.5 py-2 text-sm text-white outline-none focus:border-pureGold"
            />
            <button
              type="submit"
              disabled={sendingReply || !activeThreadPlayer}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-pureGold hover:bg-shimmerGold disabled:opacity-60 text-[#090B0F] text-xs font-semibold whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sendingReply ? t(lang, 'Sending...', 'পাঠানো হচ্ছে...') : t(lang, 'Send Reply', 'পাঠান')}</span>
            </button>
          </form>
        </div>
      </div>

      {/* Bottom Split: Broadcast Notice + Auto-Reply Config */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <form
          onSubmit={handleBroadcastSubmit}
          className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5 space-y-4"
        >
          <div>
            <h3 className="font-heading text-base font-semibold text-[#F5F7FA]">
              {t(lang, 'Broadcast Inbox Notification', 'ইনবক্স নোটিফিকেশন পাঠান')}
            </h3>
            <p className="text-xs text-[#7F889B] mt-0.5">
              {t(
                lang,
                'Send an announcement directly to player Member → Inbox.',
                'সকল ইউজার বা নির্দিষ্ট ইউজারের ইনবক্সে নোটিশ পাঠান।'
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-[#9AA3B5] mb-1">
                {t(lang, 'Recipient', 'প্রাপক')}
              </label>
              <select
                value={noticeTarget}
                onChange={(e) => setNoticeTarget(e.target.value)}
                className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-pureGold"
              >
                <option value="ALL">
                  {t(lang, `All Players (${players.length})`, `সকল ইউজার (${players.length})`)}
                </option>
                {players.map((p) => (
                  <option key={getPlayerKey(p)} value={getPlayerKey(p)}>
                    {p.username}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#9AA3B5] mb-1">
                {t(lang, 'Notice Title', 'নোটিশ শিরোনাম')}
              </label>
              <input
                type="text"
                required
                value={noticeTitle}
                onChange={(e) => setNoticeTitle(e.target.value)}
                placeholder={t(lang, 'Weekend Bonus Live!', 'উইকেন্ড বোনাস অফার!')}
                className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-pureGold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#9AA3B5] mb-1">
              {t(lang, 'Message Detail', 'বিস্তারিত বার্তা')}
            </label>
            <textarea
              rows={2}
              required
              value={noticeDetail}
              onChange={(e) => setNoticeDetail(e.target.value)}
              placeholder={t(
                lang,
                'Deposit today with code SPG777 to receive an extra reward...',
                'আজই SPG777 প্রোমো কোড ব্যবহার করে বোনাস সংগ্রহ করুন...'
              )}
              className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-pureGold resize-none"
            />
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-pureGold hover:bg-shimmerGold text-[#090B0F] text-xs font-semibold transition"
          >
            {t(lang, 'Send Inbox Notice', 'নোটিশ পাঠান')}
          </button>
        </form>

        <form
          onSubmit={handleSaveSupportSettings}
          className="bg-[#11141B] border border-[#1E2330] rounded-xl p-5 space-y-4"
        >
          <div>
            <h3 className="font-heading text-base font-semibold text-[#F5F7FA]">
              {t(lang, 'Support Auto-Reply & Social Link', 'অটো-রিপ্লাই ও ফেসবুক লিংক')}
            </h3>
            <p className="text-xs text-[#7F889B] mt-0.5">
              {t(
                lang,
                'Controls the automated support chat reply and official Facebook button.',
                'প্লেয়ার সাপোর্ট চ্যাটের স্বয়ংক্রিয় উত্তর ও ফেসবুক পেজ লিংক নির্ধারণ করুন।'
              )}
            </p>
          </div>

          <div>
            <label className="block text-xs text-[#9AA3B5] mb-1">
              {t(lang, 'Automated Support Message', 'অটো-রিপ্লাই বার্তা')}
            </label>
            <textarea
              rows={2}
              value={autoReply}
              onChange={(e) => setAutoReply(e.target.value)}
              className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-sm text-white outline-none focus:border-pureGold resize-none"
            />
          </div>

          <div>
            <label className="block text-xs text-[#9AA3B5] mb-1">
              {t(lang, 'Official Facebook Page URL', 'অফিসিয়াল ফেসবুক পেজ URL')}
            </label>
            <input
              type="url"
              value={fbUrl}
              onChange={(e) => setFbUrl(e.target.value)}
              className="w-full bg-[#0B0D12] border border-[#242B3A] rounded-lg px-3 py-2 text-xs text-[#CBD5E1] font-mono outline-none focus:border-pureGold"
            />
          </div>

          <button
            type="submit"
            className="px-4 py-2 rounded-lg border border-[#2A3244] hover:border-pureGold text-xs font-semibold text-[#F5F7FA] transition"
          >
            {t(lang, 'Save Support Settings', 'সাপোর্ট সেটিংস সেভ করুন')}
          </button>
        </form>
      </div>
    </div>
  );
}
