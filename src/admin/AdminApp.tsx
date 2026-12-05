import { useCallback, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { Download, ExternalLink, Lock, ShieldCheck, Smartphone, UserCheck } from 'lucide-react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { auth, BOOTSTRAP_ADMIN_EMAIL, googleProvider } from '../lib/firebase';
import { AdminPanel } from './AdminPanel';
import {
  checkIsAdminUser,
  ensurePlatformConfigSeeded,
} from './store/firestoreAdminStore';

interface AdminStatusPayload {
  ok?: boolean;
  configured?: boolean;
  source?: 'env' | 'local' | 'unconfigured';
}

function getApiBase(): string {
  return typeof window !== 'undefined' && window.location.pathname.startsWith('/SPG777-')
    ? '/SPG777-/api'
    : '/api';
}

function AdminPortalContent() {
  // Go directly to Admin Login / Dashboard without splash delay
  const [showIntro, setShowIntro] = useState(false);

  // 2. Server-verified Admin Portal Gate (Bearer token stored in memory ONLY)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string>('');
  const [portalMode, setPortalMode] = useState<'loading' | 'backend' | 'static'>('loading');
  const [configured, setConfigured] = useState<boolean>(true);
  const [staticGoogleMode, setStaticGoogleMode] = useState(false);

  // Login / First-run setup fields
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 3. Firebase Live Database Connection & Download status
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [fbAdminVerified, setFbAdminVerified] = useState(false);
  const [connectingFirebase, setConnectingFirebase] = useState(false);
  const [downloadingPanel, setDownloadingPanel] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const pwa = usePWAInstall();

  const refreshBackendStatus = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBase()}/admin/status`, { cache: 'no-store' });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !contentType.includes('application/json')) {
        setPortalMode('static');
        return;
      }
      const data = (await res.json()) as AdminStatusPayload;
      setConfigured(Boolean(data.configured));
      setPortalMode('backend');
    } catch {
      setPortalMode('static');
    }
  }, []);

  useEffect(() => {
    void refreshBackendStatus();
  }, [refreshBackendStatus]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      void (async () => {
        if (!u) {
          setFbUser(null);
          setFbAdminVerified(false);
          return;
        }
        setFbUser(u);
        const ok = await checkIsAdminUser(u);
        setFbAdminVerified(ok);
        if (ok) {
          setStaticGoogleMode(true);
          setAdminUsername((prev) => prev || u.email || BOOTSTRAP_ADMIN_EMAIL);
          try {
            await ensurePlatformConfigSeeded();
            const idToken = await u.getIdToken();
            void fetch(`${getApiBase()}/auth/verify`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
            }).catch(() => {});
          } catch {
            // Firestore listener will surface any rule errors cleanly
          }
        }
      })();
    });
    return () => unsub();
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const uname = usernameInput.trim();
    const pass = passwordInput;
    if (!uname || !pass) {
      setAuthError('অনুগ্রহ করে ইউজারনেম এবং পাসওয়ার্ড দিন।');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${getApiBase()}/admin/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: uname, password: pass }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.token) {
        setAuthError(data.error || 'ভুল ইউজারনেম অথবা পাসওয়ার্ড! অনুমোদিত তথ্য দিন।');
        return;
      }
      setAdminToken(data.token);
      setAdminUsername(data.username || uname);
      setPasswordInput('');
    } catch {
      setAuthError('সার্ভারের সাথে সংযোগ স্থাপন করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBootstrapSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const uname = usernameInput.trim();
    const pass = passwordInput;
    if (uname.length < 3) {
      setAuthError('ইউজারনেম কমপক্ষে ৩ অক্ষরের হতে হবে।');
      return;
    }
    if (pass.length < 6) {
      setAuthError('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }
    if (pass !== confirmPasswordInput) {
      setAuthError('পাসওয়ার্ড দুইটি মিলছে না।');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${getApiBase()}/admin/bootstrap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: uname, password: pass }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.token) {
        setAuthError(data.error || 'প্রথমবার অ্যাডমিন সেটআপ সম্পন্ন করা যায়নি।');
        void refreshBackendStatus();
        return;
      }
      setConfigured(true);
      setAdminToken(data.token);
      setAdminUsername(data.username || uname);
      setPasswordInput('');
      setConfirmPasswordInput('');
    } catch {
      setAuthError('সার্ভারের সাথে সংযোগ স্থাপন করা যায়নি।');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConnectGoogleAdmin = async () => {
    setAuthError('');
    setSubmitting(true);
    setConnectingFirebase(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const ok = await checkIsAdminUser(cred.user);
      if (!ok) {
        setAuthError(
          `এই Google অ্যাকাউন্টটি (${cred.user.email || cred.user.uid}) অনুমোদিত অ্যাডমিন নয়।`
        );
      } else {
        setFbAdminVerified(true);
        if (portalMode === 'static') {
          setStaticGoogleMode(true);
          setAdminUsername(cred.user.email || BOOTSTRAP_ADMIN_EMAIL);
        }
      }
    } catch (err) {
      setAuthError(
        err instanceof Error && err.message.includes('popup-closed-by-user')
          ? 'সাইন ইন পপআপ বন্ধ করা হয়েছে।'
          : err instanceof Error
            ? err.message
            : 'Google সাইন ইন ব্যর্থ হয়েছে।'
      );
    } finally {
      setSubmitting(false);
      setConnectingFirebase(false);
    }
  };

  const getAdminApkHref = (): string => {
    const isGitHubPages =
      typeof window !== 'undefined' && /github\.io$/i.test(window.location.hostname || '');
    if (isGitHubPages) {
      return 'https://sazidofficial15-eng.github.io/SPG777-/SPG777-Admin.apk';
    }
    if (portalMode === 'static') {
      return window.location.pathname.startsWith('/SPG777-')
        ? '/SPG777-/SPG777-Admin.apk'
        : '/SPG777-Admin.apk';
    }
    return `${getApiBase()}/download/admin-apk`;
  };

  const handleDownloadAdminPanel = () => {
    setDownloadingPanel(true);
    window.setTimeout(() => setDownloadingPanel(false), 1800);
  };

  const handleInstallHomeScreen = async () => {
    if (pwa.isInstallable) {
      await pwa.install();
      return;
    }
    if (pwa.isIOS) {
      setShowIosGuide(true);
    }
  };

  const handleLogout = async () => {
    setAuthError('');
    if (adminToken) {
      void fetch(`${getApiBase()}/admin/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    setAdminToken(null);
    setStaticGoogleMode(false);
    if (fbUser) {
      await firebaseSignOut(auth).catch(() => {});
    }
  };

  // 1. Cinematic SPG777 Intro First
  if (showIntro) {
    return (
      <div
        onClick={() => setShowIntro(false)}
        className="fixed inset-0 z-50 bg-black flex items-center justify-center cursor-pointer select-none px-4"
      >
        <div className="text-center space-y-3">
          <h1
            className="text-6xl sm:text-8xl font-extrabold tracking-widest"
            style={{
              fontFamily: "'Cinzel', serif",
              background:
                'linear-gradient(90deg, #A37832 0%, #E6C687 35%, #FFF3D1 50%, #E6C687 65%, #A37832 100%)',
              WebkitBackgroundClip: 'text',
              color: 'transparent',
            }}
          >
            SPG777
          </h1>
          <p className="text-xs sm:text-sm font-light tracking-[0.4em] text-white/90 uppercase">
            SPG777 Admin Control
          </p>
          <span className="inline-block px-3 py-1 bg-white/10 rounded-full text-[10px] text-neutral-400 uppercase tracking-widest border border-white/10 animate-pulse">
            Click anywhere to skip
          </span>
        </div>
      </div>
    );
  }

  // 2. Authenticated Admin Workspace
  const isUnlocked =
    (portalMode === 'backend' && Boolean(adminToken)) ||
    (portalMode === 'static' && staticGoogleMode && fbAdminVerified);

  if (isUnlocked) {
    return (
      <AdminPanel
        adminEmail={adminUsername || fbUser?.email || BOOTSTRAP_ADMIN_EMAIL}
        firebaseConnected={Boolean(fbUser && fbAdminVerified)}
        connectingFirebase={connectingFirebase}
        onConnectFirebase={() => void handleConnectGoogleAdmin()}
        adminApkHref={getAdminApkHref()}
        onDownloadAdminPanel={handleDownloadAdminPanel}
        downloadingPanel={downloadingPanel}
        canInstallHomeScreen={!pwa.isInstalled && (pwa.isInstallable || pwa.isIOS)}
        onInstallHomeScreen={() => void handleInstallHomeScreen()}
        onLogout={() => void handleLogout()}
      />
    );
  }

  // 3. Login-Only Gate (NO registration link, NO player site links on player site)
  return (
    <div className="min-h-screen bg-[#07090D] text-[#F5F7FA] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#11141B] border border-[#242B3A] rounded-2xl p-6 sm:p-8 space-y-6 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-pureGold to-transparent" />

        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center px-3 py-1 rounded-full bg-[#191E2A] border border-pureGold/40 text-pureGold text-[11px] font-bold tracking-widest">
            SPG777
          </div>
          <h1 className="font-heading text-2xl font-extrabold text-pureGold">
            অ্যাডমিন প্যানেল
          </h1>
          <p className="text-xs text-[#8D96A8]">
            শুধুমাত্র অনুমোদিত অ্যাডমিন লগইন করুন
          </p>
        </div>

        {authError && (
          <div className="px-3.5 py-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300 leading-relaxed">
            {authError}
          </div>
        )}

        {portalMode === 'loading' ? (
          <div className="py-8 text-center text-xs text-[#8D96A8]">
            অ্যাডমিন সার্ভার যাচাই করা হচ্ছে...
          </div>
        ) : portalMode === 'backend' && !configured ? (
          <form onSubmit={handleBootstrapSubmit} className="space-y-4">
            <div className="px-3.5 py-2.5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-[11px] text-amber-200 leading-relaxed">
              প্রথমবার অ্যাডমিন সেটআপ: আপনার অ্যাডমিন ইউজারনেম ও পাসওয়ার্ড সেট করুন। একবার সেট করলে এটি সার্ভারে স্থায়ীভাবে লক হয়ে যাবে।
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#CBD5E1]">
                অ্যাডমিন ইউজারনেম
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-[#697285] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="ইউজারনেম লিখুন"
                  autoComplete="username"
                  className="w-full bg-[#090B0F] border border-[#242B3A] focus:border-pureGold rounded-lg pl-9 pr-3 py-2.5 text-sm text-white outline-none"
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#CBD5E1]">
                পাসওয়ার্ড
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#697285] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড"
                  autoComplete="new-password"
                  className="w-full bg-[#090B0F] border border-[#242B3A] focus:border-pureGold rounded-lg pl-9 pr-3 py-2.5 text-sm text-white outline-none"
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#CBD5E1]">
                পাসওয়ার্ড নিশ্চিত করুন
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#697285] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="আবার পাসওয়ার্ড লিখুন"
                  autoComplete="new-password"
                  className="w-full bg-[#090B0F] border border-[#242B3A] focus:border-pureGold rounded-lg pl-9 pr-3 py-2.5 text-sm text-white outline-none"
                  required
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-lg bg-pureGold hover:bg-shimmerGold disabled:opacity-60 text-[#090B0F] text-sm font-bold transition"
            >
              {submitting ? 'সংরক্ষণ হচ্ছে...' : 'অ্যাডমিন সেটআপ ও লগইন'}
            </button>
          </form>
        ) : portalMode === 'backend' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#CBD5E1]">
                ইউজারনেম (Username)
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-[#697285] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="অ্যাডমিন ইউজারনেম"
                  autoComplete="username"
                  className="w-full bg-[#090B0F] border border-[#242B3A] focus:border-pureGold rounded-lg pl-9 pr-3 py-2.5 text-sm text-white outline-none"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#CBD5E1]">
                পাসওয়ার্ড (Password)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#697285] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="অ্যাডমিন পাসওয়ার্ড"
                  autoComplete="current-password"
                  className="w-full bg-[#090B0F] border border-[#242B3A] focus:border-pureGold rounded-lg pl-9 pr-3 py-2.5 text-sm text-white outline-none"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-lg bg-pureGold hover:bg-shimmerGold disabled:opacity-60 text-[#090B0F] text-sm font-bold transition"
            >
              {submitting ? 'যাচাই করা হচ্ছে...' : 'লগইন করুন'}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="px-3.5 py-2.5 rounded-lg bg-[#171C26] border border-[#283042] text-xs text-[#CBD5E1] leading-relaxed">
              স্ট্যাটিক হোস্টিংয়ে নিরাপত্তা নিশ্চিত করতে অনুমোদিত Google অ্যাডমিন অ্যাকাউন্ট দিয়ে লগইন করুন।
            </div>
            <button
              type="button"
              onClick={() => void handleConnectGoogleAdmin()}
              disabled={submitting}
              className="w-full py-3 rounded-lg bg-pureGold hover:bg-shimmerGold disabled:opacity-60 text-[#090B0F] text-sm font-bold transition flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'যাচাই হচ্ছে...' : 'অ্যাডমিন Google লগইন'}</span>
            </button>
          </div>
        )}

        <div className="pt-4 border-t border-[#1E2330] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={getAdminApkHref()}
              download="SPG777-Admin.apk"
              onClick={handleDownloadAdminPanel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#171C26] hover:bg-[#1E2432] border border-pureGold/40 text-xs font-semibold text-pureGold transition no-underline"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {downloadingPanel ? 'ডাউনলোড শুরু হচ্ছে...' : 'অ্যাডমিন প্যানেল ডাউনলোড করুন'}
              </span>
            </a>

            {!pwa.isInstalled && (pwa.isInstallable || pwa.isIOS) && (
              <button
                type="button"
                onClick={() => void handleInstallHomeScreen()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-pureGold hover:bg-shimmerGold text-xs font-bold text-[#090B0F] transition"
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>হোমস্ক্রিনে যোগ করুন</span>
              </button>
            )}
          </div>

          <a
            href={
              typeof window !== 'undefined' && window.location.pathname.startsWith('/SPG777-')
                ? '/SPG777-/'
                : '/'
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#242B3A] hover:border-pureGold/50 text-xs font-medium text-[#9AA3B5] hover:text-white transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>ইউজার প্যানেল দেখুন</span>
          </a>
        </div>

        {showIosGuide && (
          <div className="p-3 rounded-xl bg-[#171C26] border border-pureGold/30 text-xs text-[#CBD5E1] space-y-1.5">
            <div className="font-semibold text-pureGold">হোমস্ক্রিনে যোগ করার নিয়ম:</div>
            <p>
              Safari বা ব্রাউজারের Share/Menu বাটনে ট্যাপ করে <strong>Add to Home Screen</strong> নির্বাচন করুন।
            </p>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="text-[11px] text-pureGold underline"
            >
              বন্ধ করুন
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminApp() {
  return (
    <ErrorBoundary>
      <AdminPortalContent />
    </ErrorBoundary>
  );
}
