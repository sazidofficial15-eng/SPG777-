import { AdminLang, AdminSection } from './types';

export const SECTION_LABELS: Record<AdminSection, { en: string; bn: string }> = {
  overview: { en: 'Overview', bn: 'ড্যাশবোর্ড' },
  players: { en: 'Players', bn: 'ইউজার ম্যানেজমেন্ট' },
  transactions: { en: 'Deposits & Withdrawals', bn: 'ডিপোজিট ও উত্তোলন' },
  payments: { en: 'Payment Gateway', bn: 'পেমেন্ট গেটওয়ে' },
  games: { en: 'Games & RTP', bn: 'গেমস ও RTP' },
  promotions: { en: 'Promotions & VIP', bn: 'বোনাস, প্রোমো ও VIP' },
  support: { en: 'Support & Broadcasts', bn: 'সাপোর্ট ও নোটিশ' },
};

export function t(lang: AdminLang, en: string, bn: string): string {
  return lang === 'bn' ? bn : en;
}
