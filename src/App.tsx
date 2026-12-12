import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { AnimatedRoyalBackdrop } from './components/AnimatedRoyalBackdrop';
import { AuthScreen } from './components/AuthScreen';
import { DashboardHome } from './components/DashboardHome';
import { MorePage } from './components/MorePage';
import { PlansAndDeposit } from './components/PlansAndDeposit';
import { ProofsPage } from './components/ProofsPage';
import { GiftRainOverlay } from './components/RoyalIcons';
import { RoyalBottomNav, RoyalHeader } from './components/RoyalNavigation';
import {
  ChatNotificationToast,
  LiveChatPage,
  SupportPage,
  SupportTopModal,
} from './components/SupportAndChat';
import { TeamPage } from './components/TeamPage';
import { ToastViewport } from './components/ToastPortal';
import { WithdrawPage } from './components/WithdrawPage';
import { warmAndCacheStaticAssets } from './lib/assetCache';
import {
  hydrateDatabaseFromSupabase,
  loadDatabase,
  loadScreenPreferences,
  loadSession,
  processDuePlanIncomes,
  processTeamLeaderTargets,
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
    const { db: withTargets } = processTeamLeaderTargets(withIncomes);
    const { db: cleaned } = purgeExpiredRelayMessages(withTargets);
    return cleaned;
  });

  const [session, setSession] = useState<SessionState>(() => loadSession());
  const [screenPrefs, setScreenPrefs] = useState<ScreenPreferences>(() =>
    loadScreenPreferences()
  );
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [isSupportTopModalOpen, setIsSupportTopModalOpen] = useState(false);
  const [openPromoSignal, setOpenPromoSignal] = useState(0);
  const [hideNavigationChrome, setHideNavigationChrome] = useState(false);
  const lastLocalMutationRef = useRef<number>(0);

  const handleNavigate = useCallback((tab: AppTab) => {
    if (tab === 'support') {
      setIsSupportTopModalOpen(true);
    } else {
      setIsSupportTopModalOpen(false);
    }
    setActiveTab(tab);
  }, []);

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

  // Periodic background processor for 24-hour plan cycles, leader target verification & expired message cleanup
  useEffect(() => {
    const interval = window.setInterval(() => {
      setDb((prev) => {
        const incomeRes = processDuePlanIncomes(prev);
        const targetRes = processTeamLeaderTargets(incomeRes.db);
        const purgeRes = purgeExpiredRelayMessages(targetRes.db);
        if (incomeRes.updated || targetRes.updated || purgeRes.purged) {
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
        <ToastViewport hasHeader={false} />
        <AuthScreen
          db={db}
          screenPrefs={screenPrefs}
          onAuthComplete={handleAuthComplete}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen relative isolate bg-[#1B0738] text-[#f8f5ff] pb-28 lg:pb-10">
        {/* Global Animated Gaming-Royal Backdrop visible on EVERY page */}
        <AnimatedRoyalBackdrop preferences={screenPrefs} />

        {/* Portal Toast Viewport: Always rendered at z-[9999] on document.body, never behind header or bottom nav */}
        <ToastViewport hasHeader={activeTab !== 'live_chat' && !hideNavigationChrome} />

        {/* Top-Sliding Support Modal (Options open cleanly from TOP with 2 clear options) */}
        <SupportTopModal
          isOpen={isSupportTopModalOpen}
          db={db}
          currentUser={activeUser}
          onClose={() => setIsSupportTopModalOpen(false)}
          onOpenLiveChat={() => {
            setIsSupportTopModalOpen(false);
            setActiveTab('live_chat');
          }}
        />

        {/* Live Admin Reply Top Toast */}
        {activeTab !== 'admin' && (
          <ChatNotificationToast
            db={db}
            currentUser={activeUser}
            isChatActive={false}
            onOpenLiveChat={() => setActiveTab('live_chat')}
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

        {/* 3. Live Chat must open as a full separate page */}
        {activeTab === 'live_chat' ? (
          <LiveChatPage
            db={db}
            currentUser={activeUser}
            onUpdateDb={updateDb}
            onBack={() => setActiveTab('home')}
          />
        ) : (
          <>
            <GiftRainOverlay
              enabled={Boolean(db.settings.discountEnabled)}
              percent={db.settings.discountPercent || 10}
            />

            {/* Redesigned Premium Glowing Top Header (Hidden in Admin or while Modal is open) */}
            {!hideNavigationChrome && activeTab !== 'admin' && (
              <RoyalHeader activeTab={activeTab} onSelectTab={handleNavigate} />
            )}

            {/* Animated Main Content */}
            <main className={`mx-auto px-4 sm:px-6 relative z-10 ${activeTab === 'admin' ? 'max-w-full p-0 py-0' : 'max-w-6xl py-6'}`}>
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
                      onNavigate={handleNavigate}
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
                      onModalOpenChange={setHideNavigationChrome}
                    />
                  )}

                  {activeTab === 'plans' && (
                    <PlansAndDeposit
                      db={db}
                      currentUser={activeUser}
                      screenPrefs={screenPrefs}
                      onUpdateDb={updateDb}
                      onBackHome={() => setActiveTab('home')}
                      onModalOpenChange={setHideNavigationChrome}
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
                      onNavigate={handleNavigate}
                    />
                  )}

                  {activeTab === 'more' && (
                    <MorePage
                      db={db}
                      currentUser={activeUser}
                      screenPrefs={screenPrefs}
                      onUpdateScreenPrefs={handleUpdateScreenPrefs}
                      onUpdateDb={updateDb}
                      onNavigate={handleNavigate}
                      onOpenSupport={() => setIsSupportTopModalOpen(true)}
                      onLogout={handleLogout}
                      openPromoSignal={openPromoSignal}
                    />
                  )}

                  {activeTab === 'support' && (
                    <SupportPage
                      db={db}
                      currentUser={activeUser}
                      screenPrefs={screenPrefs}
                      onNavigate={handleNavigate}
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

            {/* Redesigned Shiny Gaming-Style 5-Tab Bottom Navigation (Hidden in Admin or Modal) */}
            {!hideNavigationChrome && activeTab !== 'admin' && (
              <RoyalBottomNav activeTab={activeTab} onSelectTab={handleNavigate} />
            )}
          </>
        )}
      </div>
    </MotionConfig>
  );
}
