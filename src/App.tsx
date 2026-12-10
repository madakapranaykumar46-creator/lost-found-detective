import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { Loader2, LogOut, Menu, User as UserIcon } from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  consumeGoogleRedirectResult,
  db,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from './lib/firebase';
import {
  DEMO_CLAIMS,
  DEMO_ITEMS,
  DEMO_MATCH_PREVIEWS,
  DEMO_NOTIFICATIONS,
} from './data/demoData';
import {
  fetchClaimsForUser,
  fetchNotificationsForUser,
  fetchPublicItems,
  fetchPublicMatches,
  markNotificationRead,
  seedSampleRecordsToFirestore,
  syncUserProfile,
} from './services/firestoreService';
import {
  AiMatchRecord,
  AuthUserSummary,
  ClaimStatus,
  ItemReport,
  ItemStatus,
  OwnershipClaim,
  SidebarView,
  UserNotification,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { ReportFormView } from './components/ReportFormView';
import { BrowseItemsView } from './components/BrowseItemsView';
import { AiMatchesView } from './components/AiMatchesView';
import { MyClaimsView } from './components/MyClaimsView';
import { NotificationsView } from './components/NotificationsView';
import { AdminPanelView } from './components/AdminPanelView';
import { ClaimModal } from './components/ClaimModal';

const VIEW_TITLES: Record<SidebarView, string> = {
  dashboard: 'Dashboard',
  'report-lost': 'Report Lost Item',
  'report-found': 'Report Found Item',
  browse: 'Browse Items',
  'ai-matches': 'AI Matches',
  'my-claims': 'My Claims',
  notifications: 'Notifications',
  admin: 'Admin Panel',
};

function AppWorkspace() {
  const [activeView, setActiveView] = useState<SidebarView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<AuthUserSummary | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authCanTryRedirect, setAuthCanTryRedirect] = useState(false);
  const [dbError, setDbError] = useState('');

  const signingInRef = useRef(false);
  const lastHydratedUidRef = useRef<string | null>(null);

  const [liveItems, setLiveItems] = useState<ItemReport[]>([]);
  const [demoItemsState, setDemoItemsState] = useState<ItemReport[]>(DEMO_ITEMS);
  const [liveMatches, setLiveMatches] = useState<AiMatchRecord[]>([]);
  const [liveClaims, setLiveClaims] = useState<OwnershipClaim[]>([]);
  const [demoClaimsState, setDemoClaimsState] = useState<OwnershipClaim[]>(DEMO_CLAIMS);
  const [liveNotifications, setLiveNotifications] = useState<UserNotification[]>([]);
  const [demoNotificationsState, setDemoNotificationsState] =
    useState<UserNotification[]>(DEMO_NOTIFICATIONS);

  const [loadingData, setLoadingData] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [inspectedItem, setInspectedItem] = useState<ItemReport | null>(null);
  const [matchSourceItemId, setMatchSourceItemId] = useState<string | null>(null);
  const [claimModalTarget, setClaimModalTarget] = useState<{
    item: ItemReport;
    match?: AiMatchRecord;
  } | null>(null);

  const loadPublicCatalog = useCallback(async () => {
    try {
      setDbError('');
      const [items, matches] = await Promise.all([
        fetchPublicItems(),
        fetchPublicMatches(),
      ]);
      setLiveItems(items);
      setLiveMatches(matches);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      let msg = raw;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.error) msg = parsed.error;
      } catch {
        // keep raw
      }
      setDbError(`Firestore read error: ${msg}`);
    }
  }, []);

  const loadUserPrivateData = useCallback(async (uid: string, isAdmin: boolean) => {
    try {
      const [claims, notifications] = await Promise.all([
        fetchClaimsForUser(uid, isAdmin),
        fetchNotificationsForUser(uid),
      ]);
      setLiveClaims(claims);
      setLiveNotifications(notifications);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      let msg = raw;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.error) msg = parsed.error;
      } catch {
        // keep raw
      }
      setDbError(`Firestore private query error: ${msg}`);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    testFirestoreConnection();
    loadPublicCatalog().finally(() => {
      if (mounted) setLoadingData(false);
    });

    consumeGoogleRedirectResult().then((redirectOutcome) => {
      if (!mounted) return;
      if (redirectOutcome.errorMessage) {
        setAuthError(redirectOutcome.errorMessage);
        setAuthCanTryRedirect(false);
      }
    });

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!mounted) return;

      if (!fbUser) {
        lastHydratedUidRef.current = null;
        setUser(null);
        setLiveClaims([]);
        setLiveNotifications([]);
        setAuthReady(true);
        return;
      }

      let isAdmin =
        fbUser.email === BOOTSTRAPPED_ADMIN_EMAIL && fbUser.emailVerified;
      if (!isAdmin) {
        try {
          const adminSnap = await getDoc(doc(db, 'admins', fbUser.uid));
          if (adminSnap.exists()) isAdmin = true;
        } catch {
          // Not an admin
        }
      }

      if (!mounted) return;

      const summary: AuthUserSummary = {
        uid: fbUser.uid,
        displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'User',
        email: fbUser.email || `${fbUser.uid}@member.local`,
        photoURL: fbUser.photoURL || '',
        emailVerified: fbUser.emailVerified,
        isAdmin,
      };
      setUser(summary);
      setAuthError('');
      setAuthCanTryRedirect(false);
      setAuthReady(true);

      if (lastHydratedUidRef.current !== fbUser.uid) {
        lastHydratedUidRef.current = fbUser.uid;
        try {
          await syncUserProfile(fbUser);
        } catch {
          // Non-blocking profile sync
        }
        if (mounted) {
          await loadUserPrivateData(fbUser.uid, isAdmin);
        }
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [loadPublicCatalog, loadUserPrivateData]);

  const handleSignIn = useCallback(async (preferRedirect = false) => {
    if (signingInRef.current) {
      return;
    }
    signingInRef.current = true;
    setSigningIn(true);
    setAuthError('');
    setAuthCanTryRedirect(false);

    let redirected = false;
    try {
      const outcome = await signInWithGoogle({ preferRedirect });
      redirected = outcome.redirected;
      if (!outcome.redirected && outcome.errorMessage) {
        setAuthError(outcome.errorMessage);
        setAuthCanTryRedirect(outcome.canTryRedirect);
      }
    } finally {
      if (!redirected) {
        signingInRef.current = false;
        setSigningIn(false);
      }
    }
  }, []);

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleSeedWorkspace = async () => {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      await handleSignIn();
      return;
    }
    setSeeding(true);
    setDbError('');
    try {
      await seedSampleRecordsToFirestore(fbUser);
      await loadPublicCatalog();
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      let msg = raw;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.error) msg = parsed.error;
      } catch {
        // keep raw
      }
      setDbError(`Could not save sample records: ${msg}`);
    } finally {
      setSeeding(false);
    }
  };

  const allItems = useMemo(() => [...liveItems, ...demoItemsState], [liveItems, demoItemsState]);
  const allMatches = useMemo(
    () => [...liveMatches, ...DEMO_MATCH_PREVIEWS],
    [liveMatches]
  );
  const allClaims = useMemo(
    () => [...liveClaims, ...demoClaimsState],
    [liveClaims, demoClaimsState]
  );
  const allNotifications = useMemo(
    () => [...liveNotifications, ...demoNotificationsState],
    [liveNotifications, demoNotificationsState]
  );

  const unreadNotificationsCount = allNotifications.filter((n) => !n.read).length;
  const pendingClaimsCount = allClaims.filter(
    (c) => c.status === 'submitted' || c.status === 'under_review'
  ).length;

  const handleRunMatchForItem = (item: ItemReport) => {
    setMatchSourceItemId(item.id);
    setActiveView('ai-matches');
  };

  const handleMarkNotificationRead = async (id: string) => {
    const isDemo = demoNotificationsState.some((n) => n.id === id);
    if (isDemo) {
      setDemoNotificationsState((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n))
      );
      return;
    }
    await markNotificationRead(id);
    setLiveNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  };

  const handleClaimSubmitted = (claim: OwnershipClaim) => {
    if (claim.isDemo) {
      setDemoClaimsState((prev) => [claim, ...prev]);
    } else {
      setLiveClaims((prev) => [claim, ...prev]);
      if (user) {
        loadUserPrivateData(user.uid, user.isAdmin);
      }
    }
    setActiveView('my-claims');
  };

  const handleClaimReviewed = (
    claimId: string,
    status: ClaimStatus,
    adminNotes: string
  ) => {
    setLiveClaims((prev) =>
      prev.map((c) => (c.id === claimId ? { ...c, status, adminNotes } : c))
    );
    setDemoClaimsState((prev) =>
      prev.map((c) => (c.id === claimId ? { ...c, status, adminNotes } : c))
    );
  };

  const handleItemStatusUpdated = (itemId: string, status: ItemStatus) => {
    setLiveItems((prev) =>
      prev.map((i) => (i.id === itemId ? { ...i, status } : i))
    );
    setDemoItemsState((prev) =>
      prev.map((i) => (i.id === itemId ? { ...i, status } : i))
    );
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        unreadNotificationsCount={unreadNotificationsCount}
        pendingClaimsCount={pendingClaimsCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 whitespace-nowrap">
                Lost & Found Detective
              </span>
              <span className="hidden sm:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {VIEW_TITLES[activeView]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {!authReady ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                Checking session...
              </span>
            ) : user ? (
              <div className="flex items-center gap-3">
                <div className="hidden sm:flex items-center gap-2 text-xs text-slate-700">
                  <UserIcon className="w-4 h-4 text-blue-600" aria-hidden="true" />
                  <span className="font-medium max-w-[140px] truncate">{user.displayName}</span>
                  {user.isAdmin && (
                    <span className="text-blue-700 font-semibold">· Admin</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => handleSignIn(false)}
                disabled={signingIn}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {signingIn && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>
            )}
          </div>
        </header>

        {authError && (
          <div
            role="alert"
            className="mx-4 sm:mx-6 lg:mx-8 mt-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <span>{authError}</span>
            <div className="flex items-center gap-2 shrink-0">
              {authCanTryRedirect && (
                <button
                  type="button"
                  onClick={() => handleSignIn(true)}
                  disabled={signingIn}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  Use Redirect Sign-In
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setAuthError('');
                  setAuthCanTryRedirect(false);
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-red-800 hover:bg-red-100 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {dbError && (
          <div
            role="alert"
            className="mx-4 sm:mx-6 lg:mx-8 mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
          >
            {dbError}
          </div>
        )}

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-7xl w-full mx-auto">
          {loadingData ? (
            <div className="space-y-4">
              <div className="h-36 bg-slate-200/70 rounded-xl animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-28 bg-slate-200/70 rounded-xl animate-pulse" />
                ))}
              </div>
            </div>
          ) : (
            <>
              {activeView === 'dashboard' && (
                <DashboardView
                  items={allItems}
                  matches={allMatches}
                  user={user}
                  signingIn={signingIn}
                  onNavigate={setActiveView}
                  onOpenClaim={(item, match) => setClaimModalTarget({ item, match })}
                  onInspectItem={(item) => {
                    setInspectedItem(item);
                    setActiveView('browse');
                  }}
                  onRunMatchForItem={handleRunMatchForItem}
                  onSeedWorkspace={handleSeedWorkspace}
                  seeding={seeding}
                  onSignIn={() => handleSignIn(false)}
                />
              )}

              {activeView === 'report-lost' && (
                <ReportFormView
                  reportType="lost"
                  user={user}
                  signingIn={signingIn}
                  onSignIn={() => handleSignIn(false)}
                  onItemCreated={(item) => setLiveItems((prev) => [item, ...prev])}
                  onRunMatchingAfterSubmit={handleRunMatchForItem}
                />
              )}

              {activeView === 'report-found' && (
                <ReportFormView
                  reportType="found"
                  user={user}
                  signingIn={signingIn}
                  onSignIn={() => handleSignIn(false)}
                  onItemCreated={(item) => setLiveItems((prev) => [item, ...prev])}
                  onRunMatchingAfterSubmit={handleRunMatchForItem}
                />
              )}

              {activeView === 'browse' && (
                <BrowseItemsView
                  items={allItems}
                  selectedItem={inspectedItem}
                  onSelectItem={setInspectedItem}
                  onOpenClaim={(item) => setClaimModalTarget({ item })}
                  onRunMatchForItem={handleRunMatchForItem}
                />
              )}

              {activeView === 'ai-matches' && (
                <AiMatchesView
                  items={allItems}
                  savedMatches={allMatches}
                  initialSourceItemId={matchSourceItemId}
                  user={user}
                  onMatchSaved={(m) => setLiveMatches((prev) => [m, ...prev])}
                  onOpenClaim={(item, match) => setClaimModalTarget({ item, match })}
                />
              )}

              {activeView === 'my-claims' && (
                <MyClaimsView
                  claims={allClaims}
                  user={user}
                  signingIn={signingIn}
                  onSignIn={() => handleSignIn(false)}
                  onNavigate={setActiveView}
                />
              )}

              {activeView === 'notifications' && (
                <NotificationsView
                  notifications={allNotifications}
                  onMarkRead={handleMarkNotificationRead}
                />
              )}

              {activeView === 'admin' && (
                <AdminPanelView
                  user={user}
                  signingIn={signingIn}
                  items={allItems}
                  claims={allClaims}
                  onClaimReviewed={handleClaimReviewed}
                  onItemStatusUpdated={handleItemStatusUpdated}
                  onSignIn={() => handleSignIn(false)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {claimModalTarget && (
        <ClaimModal
          item={claimModalTarget.item}
          match={claimModalTarget.match}
          user={user}
          signingIn={signingIn}
          onClose={() => setClaimModalTarget(null)}
          onClaimSubmitted={handleClaimSubmitted}
          onSignIn={() => handleSignIn(false)}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppWorkspace />
    </ErrorBoundary>
  );
}
