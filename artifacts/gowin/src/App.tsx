import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { Suspense, lazy, useEffect } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ConfirmProvider } from "@/contexts/ConfirmContext";
import { BetSlipProvider } from "@/contexts/BetSlipContext";
import { LiveSocketProvider } from "@/contexts/LiveSocketContext";
import { SiteSettingsProvider } from "@/contexts/SiteSettingsContext";
import { Shell } from "@/components/layout/Shell";
import NotFound from "@/pages/not-found";

// Pages are split into separate chunks so the initial bundle stays small.
const Login = lazy(() => import("@/pages/login"));
const Register = lazy(() => import("@/pages/register"));
const ForgotPassword = lazy(() => import("@/pages/forgot-password"));
const ResetPassword = lazy(() => import("@/pages/reset-password"));
const ChangePassword = lazy(() => import("@/pages/change-password"));
const Home = lazy(() => import("@/pages/home"));
const SportsHub = lazy(() => import("@/pages/sports"));
const FixtureDetail = lazy(() => import("@/pages/fixture-detail"));
const History = lazy(() => import("@/pages/history"));
const Results = lazy(() => import("@/pages/results"));
const Wallet = lazy(() => import("@/pages/wallet"));
const Profile = lazy(() => import("@/pages/profile"));
const DepositStatusPage = lazy(() => import("@/pages/wallet/DepositStatusPage"));
const LiveBetting = lazy(() => import("@/pages/LiveBetting"));
const AdminDashboard = lazy(() => import("@/pages/admin/dashboard"));
const AdminUsers = lazy(() => import("@/pages/admin/users"));
const AdminFixtures = lazy(() => import("@/pages/admin/fixtures"));
const AdminBets = lazy(() => import("@/pages/admin/bets"));
const AdminTransactions = lazy(() => import("@/pages/admin/transactions"));
const AdminVouchers = lazy(() => import("@/pages/admin/vouchers"));
const AdminWithdrawals = lazy(() => import("@/pages/admin/withdrawals"));
const AdminSettings = lazy(() => import("@/pages/admin/settings"));
const AdminSlides = lazy(() => import("@/pages/admin/slides"));
const AdminFixtureUpdate = lazy(() => import("@/pages/admin/fixture-update"));
const AdminBranches = lazy(() => import("@/pages/admin/BranchesPage"));
const ApiMonitorPage = lazy(() => import("@/pages/admin/ApiMonitorPage"));
const AdminWinBonus = lazy(() => import("@/pages/admin/win-bonus"));
const AdminUpMarkets = lazy(() => import("@/pages/admin/up-markets"));
const AdminReferral = lazy(() => import("@/pages/admin/referral"));
const AdminCashOut = lazy(() => import("@/pages/admin/cash-out"));
const BranchPerformancePage = lazy(() => import("@/pages/admin/BranchPerformancePage"));
const ReferralPage = lazy(() => import("@/pages/referral"));
const LotteryLobby = lazy(() => import("@/pages/lottery/index"));
const LotteryGame = lazy(() => import("@/pages/lottery/game"));
const LotteryTickets = lazy(() => import("@/pages/lottery/tickets"));
const AdminLottery = lazy(() => import("@/pages/admin/lottery"));
const BranchDashboard = lazy(() => import("@/pages/branch/DashboardPage"));
const BranchAgents = lazy(() => import("@/pages/branch/AgentsPage"));
const BranchBets = lazy(() => import("@/pages/branch/BetsPage"));
const BranchCashUp = lazy(() => import("@/pages/branch/CashUpPage"));
const BranchVouchers = lazy(() => import("@/pages/branch/VouchersPage"));
const BranchReports = lazy(() => import("@/pages/branch/ReportsPage"));
const AgentDashboard = lazy(() => import("@/pages/agent/DashboardPage"));
const AgentVouchers = lazy(() => import("@/pages/agent/VouchersPage"));
const AgentReports = lazy(() => import("@/pages/agent/ReportsPage"));
const AgentBets = lazy(() => import("@/pages/agent/BetsPage"));
const PayoutDashboard = lazy(() => import("@/pages/payout/DashboardPage"));
const PayoutPage = lazy(() => import("@/pages/payout/PayoutPage"));
const ClerkDashboard = lazy(() => import("@/pages/clerk/DashboardPage"));
const ClerkWithdrawals = lazy(() => import("@/pages/clerk/WithdrawalsPage"));
const PrivacyPolicy = lazy(() => import("@/pages/privacy-policy"));
const TermsOfService = lazy(() => import("@/pages/terms-of-service"));
const BettingRules = lazy(() => import("@/pages/betting-rules"));
const ResponsibleGambling = lazy(() => import("@/pages/responsible-gambling"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      gcTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
      refetchOnMount: true,
      retry: 1,
    },
  },
});

function PageLoader() {
  return (
    <div className="min-h-40 w-full flex items-center justify-center">
      <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
    </div>
  );
}

function ProtectedRoute({ component: Component, allowedRoles, adminOnly = false, ...rest }: any) {
  const { user, isLoading } = useAuth();

  if (isLoading) return <PageLoader />;

  if (!user) return <Login />;

  if ((user as any).mustChangePassword) return <ChangePassword />;

  if (adminOnly && user.role !== "admin") return <Home />;

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    if (user.role === "admin") return <AdminDashboard />;
    if (user.role === "manager") return <AdminDashboard />;
    if (user.role === "branch_admin") return <BranchDashboard />;
    if (user.role === "agent") return <AgentDashboard />;
    if (user.role === "payout") return <PayoutDashboard />;
    if (user.role === "payment_clerk") return <ClerkDashboard />;
    return <Home />;
  }

  return <Component {...rest} />;
}

/** Resolves a sport name to its DB id then redirects to /sports?sportId=…&sportName=… */
function SportRedirect({ name }: { name: string }) {
  const [, navigate] = useLocation();
  const { data: sportsData, isError } = useQuery<Array<{ id: number; name: string; icon: string }>>({
    queryKey: ["sports-list"],
    queryFn: () => fetch("/api/sports").then((r) => r.json()),
    staleTime: 10 * 60 * 1000,
    retry: 2,
  });

  useEffect(() => {
    if (isError) { navigate("/", { replace: true }); return; }
    if (!sportsData) return;
    if (!Array.isArray(sportsData)) { navigate("/", { replace: true }); return; }
    const sport = sportsData.find((s) => s.name.toLowerCase() === name.toLowerCase());
    navigate(
      sport
        ? `/sports?sportId=${sport.id}&sportName=${encodeURIComponent(sport.name)}`
        : "/",
      { replace: true },
    );
  }, [sportsData, isError, name, navigate]);

  return <PageLoader />;
}

function RootPage() {
  const { user, isLoading } = useAuth();
  const [, navigate] = useLocation();
  useEffect(() => {
    if (isLoading || !user) return;
    const redirects: Record<string, string> = {
      payout: "/payout",
      manager: "/admin",
      payment_clerk: "/clerk",
      branch_admin: "/branch",
      agent: "/agent",
    };
    const target = redirects[user.role];
    if (target) navigate(target, { replace: true });
  }, [user?.role, isLoading, navigate]);
  const roleRedirect: Record<string, string> = {
    payout: "/payout",
    manager: "/admin",
    payment_clerk: "/clerk",
    branch_admin: "/branch",
    agent: "/agent",
  };
  if (user && roleRedirect[user.role]) return null;
  return <Home />;
}

function Router() {
  return (
    <Shell>
      <Suspense fallback={<PageLoader />}>
        <Switch>
          <Route path="/" component={RootPage} />
          <Route path="/login" component={Login} />
          <Route path="/register" component={Register} />
          <Route path="/forgot-password" component={ForgotPassword} />
          <Route path="/reset-password" component={ResetPassword} />
          <Route path="/change-password" component={() => <ProtectedRoute component={ChangePassword} />} />
          <Route path="/live" component={LiveBetting} />
          <Route path="/live-betting" component={LiveBetting} />
          <Route path="/sports" component={SportsHub} />
          <Route path="/sports/:sportId" component={SportsHub} />
          <Route path="/basketball">{() => <SportRedirect name="Basketball" />}</Route>
          <Route path="/tennis">{() => <SportRedirect name="Tennis" />}</Route>
          <Route path="/cricket">{() => <SportRedirect name="Cricket" />}</Route>
          <Route path="/fixtures/:id" component={FixtureDetail} />
          <Route path="/results" component={Results} />
          <Route path="/history" component={() => <ProtectedRoute component={History} />} />
          <Route path="/wallet" component={() => <ProtectedRoute component={Wallet} allowedRoles={["user", "admin"]} />} />
          <Route path="/wallet/deposit/:depositId" component={() => <ProtectedRoute component={DepositStatusPage} allowedRoles={["user", "admin"]} />} />
          <Route path="/profile" component={() => <ProtectedRoute component={Profile} />} />

          {/* Admin + Manager Routes */}
          <Route path="/admin" component={() => <ProtectedRoute component={AdminDashboard} allowedRoles={["admin", "manager"]} />} />
          <Route path="/admin/users" component={() => <ProtectedRoute component={AdminUsers} allowedRoles={["admin", "manager"]} />} />
          <Route path="/admin/fixtures" component={() => <ProtectedRoute component={AdminFixtures} allowedRoles={["admin", "manager"]} />} />
          <Route path="/admin/bets" component={() => <ProtectedRoute component={AdminBets} allowedRoles={["admin", "manager"]} />} />
          <Route path="/admin/transactions" component={() => <ProtectedRoute component={AdminTransactions} allowedRoles={["admin", "manager"]} />} />
          <Route path="/admin/vouchers" component={() => <ProtectedRoute component={AdminVouchers} allowedRoles={["admin", "manager"]} />} />
          <Route path="/admin/withdrawals" component={() => <ProtectedRoute component={AdminWithdrawals} allowedRoles={["admin", "manager"]} />} />
          <Route path="/admin/fixture-update" component={() => <ProtectedRoute component={AdminFixtureUpdate} allowedRoles={["admin", "manager"]} />} />
          <Route path="/admin/branches" component={() => <ProtectedRoute component={AdminBranches} allowedRoles={["admin", "manager"]} />} />
          {/* Super Admin Only Routes */}
          <Route path="/admin/settings" component={() => <ProtectedRoute component={AdminSettings} adminOnly />} />
          <Route path="/admin/slides" component={() => <ProtectedRoute component={AdminSlides} adminOnly />} />
          <Route path="/admin/api-monitor" component={() => <ProtectedRoute component={ApiMonitorPage} adminOnly />} />
          <Route path="/admin/win-bonus" component={() => <ProtectedRoute component={AdminWinBonus} adminOnly />} />
          <Route path="/admin/up-markets" component={() => <ProtectedRoute component={AdminUpMarkets} adminOnly />} />
          <Route path="/admin/referral" component={() => <ProtectedRoute component={AdminReferral} adminOnly />} />
          <Route path="/admin/cash-out" component={() => <ProtectedRoute component={AdminCashOut} adminOnly />} />
          <Route path="/admin/branch-performance" component={() => <ProtectedRoute component={BranchPerformancePage} allowedRoles={["admin", "manager"]} />} />
          <Route path="/referral" component={() => <ProtectedRoute component={ReferralPage} allowedRoles={["user", "admin"]} />} />

          {/* Lottery Routes */}
          <Route path="/lottery/tickets" component={() => <ProtectedRoute component={LotteryTickets} allowedRoles={["user", "admin"]} />} />
          <Route path="/lottery/:gameId" component={LotteryGame} />
          <Route path="/lottery" component={LotteryLobby} />
          <Route path="/admin/lottery" component={() => <ProtectedRoute component={AdminLottery} adminOnly />} />

          {/* Branch Admin Routes */}
          <Route path="/branch" component={() => <ProtectedRoute component={BranchDashboard} allowedRoles={["branch_admin"]} />} />
          <Route path="/branch/agents" component={() => <ProtectedRoute component={BranchAgents} allowedRoles={["branch_admin"]} />} />
          <Route path="/branch/bets"   component={() => <ProtectedRoute component={BranchBets}   allowedRoles={["branch_admin"]} />} />
          <Route path="/branch/cashup" component={() => <ProtectedRoute component={BranchCashUp} allowedRoles={["branch_admin"]} />} />
          <Route path="/branch/vouchers" component={() => <ProtectedRoute component={BranchVouchers} allowedRoles={["branch_admin"]} />} />
          <Route path="/branch/reports" component={() => <ProtectedRoute component={BranchReports} allowedRoles={["branch_admin"]} />} />

          {/* Agent Routes */}
          <Route path="/agent" component={() => <ProtectedRoute component={AgentDashboard} allowedRoles={["agent"]} />} />
          <Route path="/agent/bets" component={() => <ProtectedRoute component={AgentBets} allowedRoles={["agent"]} />} />
          <Route path="/agent/vouchers" component={() => <ProtectedRoute component={AgentVouchers} allowedRoles={["agent"]} />} />
          <Route path="/agent/reports" component={() => <ProtectedRoute component={AgentReports} allowedRoles={["agent"]} />} />

          {/* Payout Routes */}
          <Route path="/payout" component={() => <ProtectedRoute component={PayoutDashboard} allowedRoles={["payout"]} />} />
          <Route path="/payout/desk" component={() => <ProtectedRoute component={PayoutPage} allowedRoles={["payout", "admin"]} />} />

          {/* Payment Clerk Routes */}
          <Route path="/clerk" component={() => <ProtectedRoute component={ClerkDashboard} allowedRoles={["payment_clerk", "admin"]} />} />
          <Route path="/clerk/withdrawals" component={() => <ProtectedRoute component={ClerkWithdrawals} allowedRoles={["payment_clerk", "admin"]} />} />

          {/* Legal Pages */}
          <Route path="/privacy" component={PrivacyPolicy} />
          <Route path="/terms" component={TermsOfService} />
          <Route path="/betting-rules" component={BettingRules} />
          <Route path="/responsible-gambling" component={ResponsibleGambling} />

          <Route component={NotFound} />
        </Switch>
      </Suspense>
    </Shell>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SiteSettingsProvider>
        <AuthProvider>
          <LiveSocketProvider>
          <BetSlipProvider>
            <TooltipProvider>
              <ConfirmProvider>
                <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
                  <Router />
                </WouterRouter>
                <Toaster />
              </ConfirmProvider>
            </TooltipProvider>
          </BetSlipProvider>
          </LiveSocketProvider>
        </AuthProvider>
      </SiteSettingsProvider>
    </QueryClientProvider>
  );
}

export default App;
