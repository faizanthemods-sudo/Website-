import { MotionConfig } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AdminPanel } from './components/AdminPanel';
import { AnimatedRoyalBackdrop } from './components/AnimatedRoyalBackdrop';
import { AuthScreen } from './components/AuthScreen';
import { DashboardHome } from './components/DashboardHome';
import { MorePage, type MoreSubpage } from './components/MorePage';
import { PlansAndDeposit } from './components/PlansAndDeposit';
import { ProofsPage, ProofUploadModal } from './components/ProofsPage';
import { GiftRainOverlay, PlanListPosterModal } from './components/RoyalIcons';
import { RoyalBottomNav, RoyalHeader } from './components/RoyalNavigation';
import {
  ChatNotificationToast,
  LiveChatPage,
  SupportPage,
  SupportTopModal,
} from './components/SupportAndChat';
import { TeamPage } from './components/TeamPage';
import { ToastViewport } from './components/ToastPortal';
import { SpinWheelPage } from './components/SpinWheelPage';
import { WithdrawPage } from './components/WithdrawPage';
import {
  fetchCurrentSessionUser,
  fetchPublicBootstrap,
  getLastRemoteMutationAt,
  hasPendingRemoteSync,
  logoutFromServer,
  onAccountBlocked,
} from './lib/api';
import { warmAndCacheStaticAssets } from './lib/assetCache';
import {
  hydrateDatabaseFromServer,
  loadDatabase,
  loadScreenPreferences,
  loadSession,
  processDuePlanIncomes,
  processTeamLeaderTargets,
  purgeExpiredRelayMessages,
  saveDatabase,
  saveScreenPreferences,
  saveSession,
  syncSelectiveCaches,
  type SessionState,
} from './lib/store';
import type { AppDatabase, AppTab, ScreenPreferences, User } from './types';

const VALID_TABS: readonly AppTab[] = [
  'home',
  'proofs',
  'plans',
  'team',
  'more',
  'withdraw',
  'support',
  'live_chat',
  'spin',
  'admin',
];

const VALID_MORE_SUBPAGES: readonly MoreSubpage[] = [
  'hub',
  'transactions',
  'deposits',
  'withdrawals',
  'promo',
];

function routeToHash(tab: AppTab, subpage: MoreSubpage): string {
  if (tab === 'more' && subpage !== 'hub') {
    return `#more/${subpage}`;
  }
  return `#${tab}`;
}

function parseRouteHash(
  hash: string,
  allowAdmin: boolean
): { tab: AppTab; moreSubpage: MoreSubpage } | null {
  const cleaned = hash.replace(/^#/, '').trim().toLowerCase();
  if (!cleaned) return null;

  const [rawTab, rawSub] = cleaned.split('/');
  if (!VALID_TABS.includes(rawTab as AppTab)) return null;

  const tab = rawTab as AppTab;
  if (tab === 'admin' && !allowAdmin) {
    return { tab: 'home', moreSubpage: 'hub' };
  }

  const subpage: MoreSubpage =
    tab === 'more' && VALID_MORE_SUBPAGES.includes(rawSub as MoreSubpage)
      ? (rawSub as MoreSubpage)
      : 'hub';

  return { tab, moreSubpage: subpage };
}

function scrollViewportToTop(smooth = false): void {
  if (typeof window === 'undefined') return;
  const behavior: ScrollBehavior = smooth ? 'smooth' : 'auto';
  try {
    window.scrollTo({ top: 0, left: 0, behavior });
  } catch {
    window.scrollTo(0, 0);
  }
  if (!smooth) {
    if (document.documentElement) {
      document.documentElement.scrollTop = 0;
    }
    if (document.body) {
      document.body.scrollTop = 0;
    }
    const mainEl = document.querySelector('main');
    if (mainEl && mainEl.scrollTop > 0) {
      mainEl.scrollTop = 0;
    }
  }
}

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

  const initialRoute = (() => {
    if (typeof window === 'undefined' || !session.authUserId) {
      return { tab: 'home' as AppTab, moreSubpage: 'hub' as MoreSubpage };
    }
    return (
      parseRouteHash(window.location.hash, true) ?? {
        tab: 'home' as AppTab,
        moreSubpage: 'hub' as MoreSubpage,
      }
    );
  })();

  const [activeTab, setActiveTab] = useState<AppTab>(initialRoute.tab);
  const [moreSubpage, setMoreSubpage] = useState<MoreSubpage>(initialRoute.moreSubpage);
  const [navRevision, setNavRevision] = useState(0);
  const [isSupportTopModalOpen, setIsSupportTopModalOpen] = useState(false);
  const [hideNavigationChrome, setHideNavigationChrome] = useState(false);
  const [isProofUploadOpen, setIsProofUploadOpen] = useState(false);
  const [isPlanPosterOpen, setIsPlanPosterOpen] = useState(false);
  const [isRemoteHydrated, setIsRemoteHydrated] = useState(false);
  const [hasAdminAccount, setHasAdminAccount] = useState(true);
  const [blockedAccountMessage, setBlockedAccountMessage] = useState('');
  const lastLocalMutationRef = useRef<number>(0);
  const nextScrollSmoothRef = useRef<boolean>(false);
  const dbRef = useRef<AppDatabase>(db);
  dbRef.current = db;

  const handleNavigate = useCallback(
    (tab: AppTab, subpage: MoreSubpage = 'hub') => {
      const nextSubpage: MoreSubpage = tab === 'more' ? subpage : 'hub';

      // Clear any modal/overlay flags so navigation can never get blocked
      setIsSupportTopModalOpen(tab === 'support');
      setIsProofUploadOpen(false);
      setIsPlanPosterOpen(false);
      setHideNavigationChrome(false);

      const isSameRoute =
        tab === activeTab && (tab !== 'more' || nextSubpage === moreSubpage);

      if (isSameRoute) {
        // Re-clicking active bottom nav tab returns smoothly to top
        nextScrollSmoothRef.current = true;
        setNavRevision((n) => n + 1);
        scrollViewportToTop(true);
        return;
      }

      nextScrollSmoothRef.current = false;
      setActiveTab(tab);
      setMoreSubpage(nextSubpage);

      if (typeof window !== 'undefined') {
        const nextUrl = `${window.location.pathname}${window.location.search}${routeToHash(
          tab,
          nextSubpage
        )}`;
        window.history.pushState(
          { malikaNav: { tab, moreSubpage: nextSubpage } },
          '',
          nextUrl
        );
      }
      scrollViewportToTop(false);
    },
    [activeTab, moreSubpage]
  );

  const updateDb = useCallback((next: AppDatabase, options?: { skipRemote?: boolean }) => {
    lastLocalMutationRef.current = Date.now();
    const prev = dbRef.current;
    dbRef.current = next;
    setDb(next);
    if (options?.skipRemote) {
      syncSelectiveCaches(next);
    } else {
      void saveDatabase(next, prev);
    }
  }, []);

  const handleUpdateScreenPrefs = useCallback((next: ScreenPreferences) => {
    setScreenPrefs(next);
    saveScreenPreferences(next);
  }, []);

  // Pre-cache all icons, logo, backgrounds, and section thumbnails locally in the browser
  useEffect(() => {
    void warmAndCacheStaticAssets();
  }, []);

  // Force immediate logout + show Account Blocked popup whenever backend rejects session as ACCOUNT_BLOCKED
  useEffect(() => {
    return onAccountBlocked((msg) => {
      const nextSession: SessionState = { authUserId: null, impersonatedUserId: null };
      setSession(nextSession);
      saveSession(nextSession);
      setBlockedAccountMessage(msg || 'Your account has been blocked by Admin.');
      setMoreSubpage('hub');
      setActiveTab('home');
      setIsSupportTopModalOpen(false);
      setIsProofUploadOpen(false);
      setIsPlanPosterOpen(false);
      setHideNavigationChrome(false);
    });
  }, []);

  // Restore persistent session from HttpOnly JWT cookie and sync from Express + MySQL API
  useEffect(() => {
    let active = true;

    const bootstrapSessionAndRemote = async () => {
      try {
        const sessionUser = await fetchCurrentSessionUser();
        if (!active) return;

        if (sessionUser) {
          const prevSession = loadSession();
          const nextSession: SessionState = {
            authUserId: sessionUser.id,
            impersonatedUserId:
              sessionUser.role === 'admin' ? prevSession.impersonatedUserId : null,
          };
          setSession(nextSession);
          saveSession(nextSession);

          const remote = await hydrateDatabaseFromServer();
          if (!active) return;
          if (remote) {
            const { db: withIncomes } = processDuePlanIncomes(remote);
            const { db: cleaned } = purgeExpiredRelayMessages(withIncomes);
            setDb(cleaned);
            syncSelectiveCaches(cleaned, sessionUser.id);
          }
        } else {
          // Not authenticated: clear stale auth session and load public showcase data
          const cleared: SessionState = { authUserId: null, impersonatedUserId: null };
          setSession(cleared);
          saveSession(cleared);

          const pub = await fetchPublicBootstrap();
          if (!active || !pub) return;
          setHasAdminAccount(pub.hasAdmin);
          setDb((prev) => {
            const merged: AppDatabase = {
              ...prev,
              plans: pub.plans,
              paymentMethods: pub.paymentMethods,
              settings: pub.settings,
            };
            syncSelectiveCaches(merged, null);
            return merged;
          });
        }
      } finally {
        if (active) {
          setIsRemoteHydrated(true);
        }
      }
    };

    void bootstrapSessionAndRemote();

    let lastSyncAt = Date.now();
    const syncLatestNow = async (force = false) => {
      if (!active) return;
      if (!force && Date.now() - lastSyncAt < 2500) return;
      lastSyncAt = Date.now();
      const curSession = loadSession();
      if (!curSession.authUserId) {
        const pub = await fetchPublicBootstrap();
        if (!active || !pub) return;
        setHasAdminAccount(pub.hasAdmin);
        setDb((prev) => {
          const merged: AppDatabase = {
            ...prev,
            plans: pub.plans,
            paymentMethods: pub.paymentMethods,
            settings: pub.settings,
          };
          syncSelectiveCaches(merged, null);
          return merged;
        });
        return;
      }

      const latestMutationAt = Math.max(lastLocalMutationRef.current, getLastRemoteMutationAt());
      if (Date.now() - latestMutationAt < 5000 || hasPendingRemoteSync()) {
        return;
      }
      const syncStartedAt = Date.now();
      const remote = await hydrateDatabaseFromServer();
      if (!active || !remote) return;
      const postFetchMutationAt = Math.max(lastLocalMutationRef.current, getLastRemoteMutationAt());
      if (
        postFetchMutationAt >= syncStartedAt ||
        Date.now() - postFetchMutationAt < 5000 ||
        hasPendingRemoteSync()
      ) {
        return;
      }
      const { db: withIncomes } = processDuePlanIncomes(remote);
      const { db: cleaned } = purgeExpiredRelayMessages(withIncomes);
      dbRef.current = cleaned;
      setDb(cleaned);
      syncSelectiveCaches(cleaned, curSession.authUserId);
    };

    const pollInterval = window.setInterval(() => {
      void syncLatestNow(true);
    }, 6000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void syncLatestNow(false);
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      active = false;
      window.clearInterval(pollInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  // Periodic background processor for 24-hour plan cycles, leader target verification & expired message cleanup
  useEffect(() => {
    const interval = window.setInterval(() => {
      const prev = dbRef.current;
      const incomeRes = processDuePlanIncomes(prev);
      const targetRes = processTeamLeaderTargets(incomeRes.db);
      const purgeRes = purgeExpiredRelayMessages(targetRes.db);
      if (incomeRes.updated || targetRes.updated || purgeRes.purged) {
        lastLocalMutationRef.current = Date.now();
        dbRef.current = purgeRes.db;
        setDb(purgeRes.db);
        void saveDatabase(purgeRes.db, prev);
      }
    }, 15000);
    return () => window.clearInterval(interval);
  }, []);

  const authUser = db.users.find((u) => u.id === session.authUserId) || null;
  const impersonatedUser =
    authUser?.role === 'admin' && session.impersonatedUserId
      ? db.users.find((u) => u.id === session.impersonatedUserId) || null
      : null;

  const activeUser = impersonatedUser || authUser;
  const isLoggedIn = Boolean(activeUser);
  const canAdmin = authUser?.role === 'admin';

  // Ensure browser never restores stale scroll offsets during history navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  const currentRouteRef = useRef<{ tab: AppTab; moreSubpage: MoreSubpage }>({
    tab: activeTab,
    moreSubpage,
  });
  currentRouteRef.current = { tab: activeTab, moreSubpage };

  // Sync browser Back/Forward (popstate) cleanly with app tab & More subpage state
  useEffect(() => {
    if (typeof window === 'undefined' || !isLoggedIn) return;

    // Seed initial history entry with current route state if missing
    if (!window.history.state?.malikaNav) {
      const { tab, moreSubpage: sub } = currentRouteRef.current;
      const seedUrl = `${window.location.pathname}${window.location.search}${routeToHash(
        tab,
        sub
      )}`;
      window.history.replaceState(
        { malikaNav: { tab, moreSubpage: sub } },
        '',
        seedUrl
      );
    }

    const onPopState = (event: PopStateEvent) => {
      const stateNav = event.state?.malikaNav as
        | { tab?: AppTab; moreSubpage?: MoreSubpage }
        | undefined;
      const parsed =
        stateNav?.tab && VALID_TABS.includes(stateNav.tab)
          ? {
              tab: stateNav.tab === 'admin' && !canAdmin ? 'home' : stateNav.tab,
              moreSubpage:
                stateNav.tab === 'more' &&
                stateNav.moreSubpage &&
                VALID_MORE_SUBPAGES.includes(stateNav.moreSubpage)
                  ? stateNav.moreSubpage
                  : ('hub' as MoreSubpage),
            }
          : parseRouteHash(window.location.hash, canAdmin) ?? {
              tab: 'home' as AppTab,
              moreSubpage: 'hub' as MoreSubpage,
            };

      nextScrollSmoothRef.current = false;
      setIsSupportTopModalOpen(parsed.tab === 'support');
      setIsProofUploadOpen(false);
      setIsPlanPosterOpen(false);
      setHideNavigationChrome(false);
      setActiveTab(parsed.tab);
      setMoreSubpage(parsed.moreSubpage);
      scrollViewportToTop(false);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isLoggedIn, canAdmin]);

  // Reset viewport scroll position synchronously before paint on every route/subpage transition
  useLayoutEffect(() => {
    const smooth = nextScrollSmoothRef.current;
    nextScrollSmoothRef.current = false;
    scrollViewportToTop(smooth);
    if (!smooth && typeof window !== 'undefined') {
      const rafId = window.requestAnimationFrame(() => {
        scrollViewportToTop(false);
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [activeTab, moreSubpage, navRevision, isLoggedIn]);

  const handleAuthComplete = (user: User, freshDb: AppDatabase) => {
    lastLocalMutationRef.current = Date.now();
    const { db: withIncomes, updated: incomesUpdated } = processDuePlanIncomes(freshDb);
    const { db: cleaned, purged: relayUpdated } = purgeExpiredRelayMessages(withIncomes);

    const nextSession: SessionState = { authUserId: user.id, impersonatedUserId: null };
    setSession(nextSession);
    saveSession(nextSession);
    dbRef.current = cleaned;
    setDb(cleaned);
    setIsRemoteHydrated(true);
    if (incomesUpdated || relayUpdated) {
      void saveDatabase(cleaned, freshDb);
    }
    syncSelectiveCaches(cleaned, user.id);
    // Both normal users and admins land on the main website Home dashboard; Admin accesses Admin Panel from More -> Admin Access
    nextScrollSmoothRef.current = false;
    setMoreSubpage('hub');
    setActiveTab('home');
    setIsSupportTopModalOpen(false);
    setHideNavigationChrome(false);
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        { malikaNav: { tab: 'home', moreSubpage: 'hub' } },
        '',
        `${window.location.pathname}${window.location.search}#home`
      );
    }
    scrollViewportToTop(false);
  };

  const handleLogout = () => {
    void logoutFromServer();
    const nextSession: SessionState = { authUserId: null, impersonatedUserId: null };
    setSession(nextSession);
    saveSession(nextSession);
    syncSelectiveCaches(db, null);
    nextScrollSmoothRef.current = false;
    setMoreSubpage('hub');
    setActiveTab('home');
    setIsSupportTopModalOpen(false);
    setIsProofUploadOpen(false);
    setIsPlanPosterOpen(false);
    setHideNavigationChrome(false);
    if (typeof window !== 'undefined') {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`
      );
    }
    scrollViewportToTop(false);
  };

  const handleImpersonate = (targetUserId: string) => {
    const nextSession: SessionState = {
      authUserId: session.authUserId,
      impersonatedUserId: targetUserId,
    };
    setSession(nextSession);
    saveSession(nextSession);
    handleNavigate('home');
  };

  const handleStopImpersonating = () => {
    const nextSession: SessionState = {
      authUserId: session.authUserId,
      impersonatedUserId: null,
    };
    setSession(nextSession);
    saveSession(nextSession);
    handleNavigate('admin');
  };

  const handleMarkUserThreadReadLocal = useCallback((threadUserId: string) => {
    setDb((prev) => {
      let changed = false;
      const nextQueue = prev.chatRelayQueue.map((m) => {
        if (
          m.threadUserId === threadUserId &&
          m.senderRole === 'admin' &&
          !m.seenByRecipient
        ) {
          changed = true;
          return { ...m, seenByRecipient: true };
        }
        return m;
      });
      return changed ? { ...prev, chatRelayQueue: nextQueue } : prev;
    });
  }, []);

  if (!activeUser) {
    return (
      <MotionConfig reducedMotion="user">
        <ToastViewport hasHeader={false} />
        <AuthScreen
          db={db}
          hasAdmin={hasAdminAccount}
          screenPrefs={screenPrefs}
          blockedPopupMessage={blockedAccountMessage}
          onDismissBlockedPopup={() => setBlockedAccountMessage('')}
          onAuthComplete={(user, freshDb) => {
            setBlockedAccountMessage('');
            handleAuthComplete(user, freshDb);
          }}
        />
      </MotionConfig>
    );
  }

  const isOfferTheme = Boolean(db.settings.discountEnabled && activeTab !== 'admin');

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={`min-h-screen relative isolate text-[#f8f5ff] transition-colors duration-300 ${
          isOfferTheme ? 'offer-festive-theme bg-[#06221B]' : 'bg-[#1B0738]'
        } ${activeTab === 'admin' ? 'pb-0' : 'pb-28 lg:pb-10'}`}
      >
        {/* Global Animated Backdrop visible on user pages */}
        {activeTab !== 'admin' && (
          <AnimatedRoyalBackdrop
            preferences={screenPrefs}
            discountEnabled={Boolean(db.settings.discountEnabled)}
          />
        )}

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
            handleNavigate('live_chat');
          }}
        />

        {/* Live Admin Reply Top Toast */}
        {activeTab !== 'admin' && (
          <ChatNotificationToast
            db={db}
            currentUser={activeUser}
            isChatActive={activeTab === 'live_chat'}
            onOpenLiveChat={() => handleNavigate('live_chat')}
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
            onMarkThreadReadLocal={handleMarkUserThreadReadLocal}
            onBack={() => handleNavigate('home')}
          />
        ) : (
          <>
            {activeTab !== 'admin' && (
              <GiftRainOverlay
                enabled={Boolean(db.settings.discountEnabled)}
                percent={db.settings.discountPercent || 10}
              />
            )}

            {/* Redesigned Premium Glowing Top Header (Hidden in Admin or while Modal is open) */}
            {!hideNavigationChrome && activeTab !== 'admin' && (
              <RoyalHeader
                activeTab={activeTab}
                onSelectTab={handleNavigate}
                onOpenUploadProof={() => setIsProofUploadOpen(true)}
                discountEnabled={Boolean(db.settings.discountEnabled)}
                discountPercent={db.settings.discountPercent || 10}
              />
            )}

            {/* Smooth GPU-Accelerated Tab Container */}
            <main
              className={
                activeTab === 'admin'
                  ? 'w-full p-0 relative z-10'
                  : 'max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 relative z-10'
              }
            >
              <div key={activeTab} className="page-enter">
                  {activeTab === 'home' && (
                    <DashboardHome
                      db={db}
                      currentUser={activeUser}
                      isBalanceSyncing={!isRemoteHydrated}
                      screenPrefs={screenPrefs}
                      onUpdateDb={updateDb}
                      onNavigate={handleNavigate}
                      onOpenPromoFromHome={() => handleNavigate('more', 'promo')}
                      onOpenPlanList={() => setIsPlanPosterOpen(true)}
                    />
                  )}

                  {activeTab === 'proofs' && (
                    <ProofsPage
                      db={db}
                      currentUser={activeUser}
                      screenPrefs={screenPrefs}
                      onUpdateDb={updateDb}
                      onModalOpenChange={setHideNavigationChrome}
                      onOpenUploadProof={() => setIsProofUploadOpen(true)}
                    />
                  )}

                  {activeTab === 'plans' && (
                    <PlansAndDeposit
                      db={db}
                      currentUser={activeUser}
                      screenPrefs={screenPrefs}
                      onUpdateDb={updateDb}
                      onBackHome={() => handleNavigate('home')}
                      onModalOpenChange={setHideNavigationChrome}
                      onOpenPlanList={() => setIsPlanPosterOpen(true)}
                    />
                  )}

                  {activeTab === 'team' && (
                    <TeamPage db={db} currentUser={activeUser} screenPrefs={screenPrefs} />
                  )}

                  {activeTab === 'withdraw' && (
                    <WithdrawPage
                      db={db}
                      currentUser={activeUser}
                      isBalanceSyncing={!isRemoteHydrated}
                      screenPrefs={screenPrefs}
                      onUpdateDb={updateDb}
                      onNavigate={handleNavigate}
                      onModalOpenChange={setHideNavigationChrome}
                    />
                  )}

                  {activeTab === 'more' && (
                    <MorePage
                      db={db}
                      currentUser={activeUser}
                      isBalanceSyncing={!isRemoteHydrated}
                      screenPrefs={screenPrefs}
                      onUpdateScreenPrefs={handleUpdateScreenPrefs}
                      onUpdateDb={updateDb}
                      onNavigate={handleNavigate}
                      onOpenSupport={() => setIsSupportTopModalOpen(true)}
                      onLogout={handleLogout}
                      activeSubpage={moreSubpage}
                      onSelectSubpage={(sub) => handleNavigate('more', sub)}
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

                  {activeTab === 'spin' && (
                    <SpinWheelPage
                      db={db}
                      currentUser={activeUser}
                      screenPrefs={screenPrefs}
                      onUpdateDb={updateDb}
                      onNavigate={handleNavigate}
                      onBack={() => handleNavigate('home')}
                    />
                  )}

                  {activeTab === 'admin' && authUser?.role === 'admin' && (
                    <AdminPanel
                      db={db}
                      adminUser={authUser}
                      onUpdateDb={updateDb}
                      onImpersonateUser={handleImpersonate}
                      onExitAdmin={() => handleNavigate('home')}
                    />
                  )}
              </div>
            </main>

            {/* Redesigned Shiny Gaming-Style 5-Tab Bottom Navigation (Hidden in Admin or Modal) */}
            {!hideNavigationChrome && activeTab !== 'admin' && (
              <RoyalBottomNav activeTab={activeTab} onSelectTab={handleNavigate} />
            )}

            {/* Global Proof Upload Modal (Header + Proofs empty state) */}
            <ProofUploadModal
              isOpen={isProofUploadOpen}
              onClose={() => setIsProofUploadOpen(false)}
              db={db}
              currentUser={activeUser}
              onUpdateDb={updateDb}
            />

            {/* Global Plan List Poster Popup (Dashboard Quick Options + Plans Page) */}
            <PlanListPosterModal
              isOpen={isPlanPosterOpen}
              posterUrl={db.settings.planListPosterUrl}
              onClose={() => setIsPlanPosterOpen(false)}
            />
          </>
        )}
      </div>
    </MotionConfig>
  );
}
