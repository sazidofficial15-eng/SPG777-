import { useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { ExternalLink, LogOut, ShieldCheck } from 'lucide-react';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { auth, BOOTSTRAP_ADMIN_EMAIL, googleProvider } from '../lib/firebase';
import { AdminPanel } from './AdminPanel';
import {
  checkIsAdminUser,
  ensurePlatformConfigSeeded,
} from './store/firestoreAdminStore';

function AdminPortalContent() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      void (async () => {
        setChecking(true);
        setError('');
        if (!u) {
          setUser(null);
          setIsAdmin(false);
          setChecking(false);
          return;
        }
        setUser(u);
        const ok = await checkIsAdminUser(u);
        setIsAdmin(ok);
        if (ok) {
          try {
            await ensurePlatformConfigSeeded();
            const token = await u.getIdToken();
            void fetch('/api/auth/verify', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
            }).catch(() => {});
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to initialize platform config.');
          }
        }
        setChecking(false);
      })();
    });
    return () => unsub();
  }, []);

  const handleGoogleSignIn = async () => {
    setError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(
        err instanceof Error && err.message.includes('popup-closed-by-user')
          ? 'সাইন ইন পপআপ বন্ধ করা হয়েছে।'
          : err instanceof Error
            ? err.message
            : 'Google Sign-In failed.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    setError('');
    await signOut(auth);
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-[#090B0F] text-[#F5F7FA] flex items-center justify-center p-4">
        <div className="text-xs text-[#8D96A8]">Verifying SPG777 Admin Session...</div>
      </div>
    );
  }

  if (user && isAdmin) {
    return (
      <AdminPanel
        adminEmail={user.email || BOOTSTRAP_ADMIN_EMAIL}
        onLogout={() => void handleLogout()}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#090B0F] text-[#F5F7FA] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#11141B] border border-[#1E2330] rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <div className="w-10 h-10 rounded-lg bg-[#171C26] border border-[#283042] flex items-center justify-center text-pureGold">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h1 className="font-heading text-xl font-bold text-[#F5F7FA]">
            SPG777 Operations Console
          </h1>
          <p className="text-xs text-[#8D96A8] leading-relaxed">
            অ্যাডমিন প্যানেল, ইউজার ডেটাবেস, ডিপোজিট-উত্তোলন এবং গেম কনফিগারেশন নিয়ন্ত্রণ করতে অনুমোদিত Google অ্যাকাউন্ট দিয়ে সাইন ইন করুন।
          </p>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {error}
          </div>
        )}

        {user && !isAdmin ? (
          <div className="space-y-4">
            <div className="px-3.5 py-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 leading-relaxed">
              এই অ্যাকাউন্টটি (<b>{user.email || user.uid}</b>) অ্যাডমিন হিসেবে অনুমোদিত নয়। অ্যাডমিন প্যানেলে প্রবেশ করতে অনুমোদিত অ্যাডমিন অ্যাকাউন্ট দিয়ে সাইন ইন করুন।
            </div>
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={signingIn}
              className="w-full py-2.5 rounded-lg bg-pureGold hover:bg-shimmerGold disabled:opacity-60 text-[#090B0F] text-xs font-semibold transition flex items-center justify-center gap-2"
            >
              <span>{signingIn ? 'Signing in...' : 'Switch Google Account'}</span>
            </button>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 rounded-lg border border-[#242B3A] hover:border-rose-500/40 text-xs font-medium text-[#CBD5E1]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>সাইন আউট</span>
              </button>
              <a
                href="/"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#171C26] border border-[#283042] text-xs font-medium text-pureGold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Player Web</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={signingIn}
              className="w-full py-3 rounded-lg bg-pureGold hover:bg-shimmerGold disabled:opacity-60 text-[#090B0F] text-sm font-semibold transition flex items-center justify-center gap-2"
            >
              <span>{signingIn ? 'Signing in...' : 'Sign In with Google'}</span>
            </button>
            <a
              href="/"
              className="w-full py-2.5 rounded-lg border border-[#242B3A] hover:border-pureGold/50 text-xs font-medium text-[#9AA3B5] hover:text-[#F5F7FA] flex items-center justify-center gap-1.5 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Player Website</span>
            </a>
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
