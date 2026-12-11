import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { AnimatedRoyalBackdrop } from './components/AnimatedRoyalBackdrop';
import { AuthScreen } from './components/AuthScreen';
import { DashboardHome } from './components/DashboardHome';
import { MorePage } from './components/MorePage';
import { PlansAndDeposit } from './components/PlansAndDeposit';
import { ProofsPage } from './components/ProofsPage';
import { AiIconImage, MalikaLogoImage } from './components/RoyalIcons';
import {
  ChatNotificationToast,
  LiveChatPage,
  SupportPage,
} from './components/SupportAndChat';
import { TeamPage } from './components/TeamPage';
import { WithdrawPage } from './components/WithdrawPage';
import { warmAndCacheStaticAssets } from './lib/assetCache';
import {
  hydrateDatabaseFromSupabase,
  loadDatabase,
  loadScreenPreferences,
  loadSession,
  processDuePlanIncomes,
  purgeExpiredRelayMessages,
  saveDatabase,
  saveScreenPreferences,
  saveSession,
  type SessionState,
} from './lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User } from './types';

export default function App() {
  const [db, setDb] = useState<AppDatabase>(() => {
    const initial = loadDatabase();
    const { db: withIncomes } = processDuePlanIncomes(initial);
    const { db: cleaned } = purgeExpiredRelayMessages(withIncomes);
    return cleaned;
  });

  const [session, setSession] = useState<SessionState>(() => loadSession());
  const [screenPrefs, setScreenPrefs] = useState<ScreenPreferences>(() =>
    loadScreenPreferences()
  );
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [openPromoSignal, setOpenPromoSignal] = useState(0);
  const lastLocalMutationRef = useRef<number>(0);

  const updateDb = useCallback((next: AppDatabase) => {
    lastLocalMutationRef.current = Date.now();
    setDb((prev) => {
      saveDatabase(next, prev);
      return next;
    });
  }, []);

  const handleUpdateScreenPrefs = useCallback((next: ScreenPreferences) => {
    setScreenPrefs(next);
    saveScreenPreferences(next);
  }, []);

  // Pre-cache all icons, logo, backgrounds, and section thumbnails locally in the browser
  useEffect(() => {
    void warmAndCacheStaticAssets();
  }, []);

  // Hydrate from connected Supabase project on startup & poll every 10s for live User/Admin sync
  useEffect(() => {
    let active = true;

    const syncFromRemote = async (isInitial: boolean) => {
      const remote = await hydrateDatabaseFromSupabase();
      if (!active || !remote) return;
      if (!isInitial && Date.now() - lastLocalMutationRef.current < 4000) {
        return;
      }
      const { db: withIncomes } = processDuePlanIncomes(remote);
      const { db: cleaned } = purgeExpiredRelayMessages(withIncomes);
      setDb(cleaned);
    };

    void syncFromRemote(true);
    const pollInterval = window.setInterval(() => {
      void syncFromRemote(false);
    }, 10000);

    return () => {
      active = false;
      window.clearInterval(pollInterval);
    };
  }, []);

  // Periodic background processor for 24-hour plan cycles & expired message cleanup
  useEffect(() => {
    const interval = window.setInterval(() => {
      setDb((prev) => {
        const incomeRes = processDuePlanIncomes(prev);
        const purgeRes = purgeExpiredRelayMessages(incomeRes.db);
        if (incomeRes.updated || purgeRes.purged) {
          lastLocalMutationRef.current = Date.now();
          saveDatabase(purgeRes.db, prev);
          return purgeRes.db;
        }
        return prev;
      });
    }, 15000);
    return () => window.clearInterval(interval);
  }, []);

  const authUser = db.users.find((u) => u.id === session.authUserId) || null;
  const impersonatedUser =
    authUser?.role === 'admin' && session.impersonatedUserId
      ? db.users.find((u) => u.id === session.impersonatedUserId) || null
      : null;

  const activeUser = impersonatedUser || authUser;

  const handleAuthComplete = (user: User, freshDb: AppDatabase) => {
    lastLocalMutationRef.current = Date.now();
    const { db: withIncomes } = processDuePlanIncomes(freshDb);
    const { db: cleaned } = purgeExpiredRelayMessages(withIncomes);
    setDb(cleaned);
    saveDatabase(cleaned);

    const nextSession: SessionState = { authUserId: user.id, impersonatedUserId: null };
    setSession(nextSession);
    saveSession(nextSession);
    // Both normal users and admins land on the main website Home dashboard; Admin accesses Admin Panel from More -> Admin Access
    setActiveTab('home');
  };

  const handleLogout = () => {
    const nextSession: SessionState = { authUserId: null, impersonatedUserId: null };
    setSession(nextSession);
    saveSession(nextSession);
    setActiveTab('home');
  };

  const handleImpersonate = (targetUserId: string) => {
    const nextSession: SessionState = {
      authUserId: session.authUserId,
      impersonatedUserId: targetUserId,
    };
    setSession(nextSession);
    saveSession(nextSession);
    setActiveTab('home');
  };

  const handleStopImpersonating = () => {
    const nextSession: SessionState = {
      authUserId: session.authUserId,
      impersonatedUserId: null,
    };
    setSession(nextSession);
    saveSession(nextSession);
    setActiveTab('admin');
  };

  if (!activeUser) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthScreen
          db={db}
          screenPrefs={screenPrefs}
          onAuthComplete={handleAuthComplete}
        />
      </MotionConfig>
    );
  }

  // Exact 5-Tab Bottom Navigation Order: Home -> Proofs -> Plans -> Team -> More (Support kept OUT!)
  const bottomTabs: {
    id: 'home' | 'proofs' | 'plans' | 'team' | 'more';
    label: string;
    icon: 'home' | 'proofs' | 'recharge' | 'team' | 'withdraw';
  }[] = [
    { id: 'home', label: 'Home', icon: 'home' },
    { id: 'proofs', label: 'Proofs', icon: 'proofs' },
    { id: 'plans', label: 'Plans', icon: 'recharge' },
    { id: 'team', label: 'Team', icon: 'team' },
    { id: 'more', label: 'More', icon: 'withdraw' },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen relative text-[#f8f5ff] pb-24 lg:pb-10">
        {/* Global Animated Gaming-Royal Backdrop visible on EVERY page */}
        <AnimatedRoyalBackdrop preferences={screenPrefs} />

        {/* Live Admin Reply Top Toast */}
        {activeTab !== 'admin' && (
          <ChatNotificationToast
            db={db}
            currentUser={activeUser}
            isChatActive={activeTab === 'live_chat'}
            onOpenLiveChat={() => setActiveTab('live_chat')}
          />
        )}

        {/* Separate Full-Page Live Chat Mode */}
        {activeTab === 'live_chat' && (
          <LiveChatPage
            db={db}
            currentUser={activeUser}
            onUpdateDb={updateDb}
            onBackToSupport={() => setActiveTab('support')}
          />
        )}

        {impersonatedUser && (
          <div className="bg-amber-400 text-[#1E0B36] px-4 py-2 text-xs font-bold flex items-center justify-between gap-3 sticky top-0 z-50 shadow-sm">
            <span>
              Admin Preview Mode: Viewing account of {impersonatedUser.name} ({impersonatedUser.phone})
            </span>
            <button
              type="button"
              onClick={handleStopImpersonating}
              className="px-3 py-1 rounded-lg bg-[#35065B] text-[#FDE68A] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Return to Admin
            </button>
          </div>
        )}

        {/* Translucent Royal Top Header Bar */}
        <header className="sticky top-0 z-30 bg-[#1B0738]/75 backdrop-blur-xl border-b border-[#FDE68A]/30">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="flex items-center gap-3 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MalikaLogoImage className="w-10 h-10" />
              <span className="font-display text-lg font-bold text-[#FDE68A] tracking-tight">
                Malika Project
              </span>
            </button>

            <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold text-purple-200">
              {bottomTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    activeTab === item.id
                      ? 'text-[#FDE68A] underline underline-offset-8'
                      : 'hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="shrink-0 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setActiveTab('plans')}
                className="px-4 py-2 rounded-xl royal-btn-gold text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Recharge
              </button>
            </div>
          </div>
        </header>

        {/* Animated Main Content */}
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 relative z-10">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'home' && (
                <DashboardHome
                  db={db}
                  currentUser={activeUser}
                  screenPrefs={screenPrefs}
                  onUpdateDb={updateDb}
                  onNavigate={setActiveTab}
                  onOpenPromoFromHome={() => {
                    setOpenPromoSignal((n) => n + 1);
                    setActiveTab('more');
                  }}
                />
              )}

              {activeTab === 'proofs' && (
                <ProofsPage
                  db={db}
                  currentUser={activeUser}
                  screenPrefs={screenPrefs}
                  onUpdateDb={updateDb}
                />
              )}

              {activeTab === 'plans' && (
                <PlansAndDeposit
                  db={db}
                  currentUser={activeUser}
                  screenPrefs={screenPrefs}
                  onUpdateDb={updateDb}
                  onBackHome={() => setActiveTab('home')}
                />
              )}

              {activeTab === 'team' && (
                <TeamPage db={db} currentUser={activeUser} screenPrefs={screenPrefs} />
              )}

              {activeTab === 'withdraw' && (
                <WithdrawPage
                  db={db}
                  currentUser={activeUser}
                  screenPrefs={screenPrefs}
                  onUpdateDb={updateDb}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'more' && (
                <MorePage
                  db={db}
                  currentUser={activeUser}
                  screenPrefs={screenPrefs}
                  onUpdateScreenPrefs={handleUpdateScreenPrefs}
                  onUpdateDb={updateDb}
                  onNavigate={setActiveTab}
                  onOpenSupport={() => setActiveTab('support')}
                  onLogout={handleLogout}
                  openPromoSignal={openPromoSignal}
                />
              )}

              {activeTab === 'support' && (
                <SupportPage
                  db={db}
                  currentUser={activeUser}
                  screenPrefs={screenPrefs}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'admin' && authUser?.role === 'admin' && (
                <AdminPanel
                  db={db}
                  adminUser={authUser}
                  onUpdateDb={updateDb}
                  onImpersonateUser={handleImpersonate}
                  onExitAdmin={() => setActiveTab('home')}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Fixed 5-Tab Bottom Navigation Bar: Home -> Proofs -> Plans -> Team -> More (Support excluded) */}
        {activeTab !== 'live_chat' && (
          <nav
            aria-label="Primary Mobile Navigation"
            className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#1B0738]/88 backdrop-blur-xl border-t border-[#FDE68A]/35 pb-safe"
          >
            <div className="grid grid-cols-5 items-center h-16 max-w-xl mx-auto">
              {bottomTabs.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className="flex flex-col items-center justify-center min-h-[44px] gap-1 cursor-pointer"
                  >
                    <AiIconImage
                      name={tab.icon}
                      alt={tab.label}
                      className={`w-7 h-7 rounded-lg transition-transform ${
                        isActive
                          ? 'scale-110 ring-2 ring-[#FDE68A] shadow-md shadow-amber-400/25'
                          : 'opacity-80'
                      }`}
                    />
                    <span
                      className={`text-[10px] font-semibold tracking-tight whitespace-nowrap ${
                        isActive ? 'text-[#FDE68A]' : 'text-purple-200/85'
                      }`}
                    >
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </div>
    </MotionConfig>
  );
}
