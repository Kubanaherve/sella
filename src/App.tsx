import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { ConfirmHost } from "@/components/ui/confirm-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { AccountStatusProvider } from "./contexts/AccountStatusContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import { CartProvider } from "./contexts/CartContext";
import { SubscriptionGuard } from "./components/SubscriptionGuard";
import { ProFeatureGate } from "./components/ProFeatureGate";
import { AppShell } from "./components/AppShell";
import { DesktopLayoutProvider } from "./hooks/useDesktopLayout";
import { SellaSplash } from "./components/SellaSplash";
import { NativeLaunch } from "./components/NativeLaunch";
import { DesktopSplash } from "./components/DesktopSplash";
import { isDesktopApp, isNativeApp } from "./lib/platform";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ConfigGate } from "./components/ConfigGate";
import { NativeOAuthBridge } from "./components/auth/NativeOAuthBridge";
import { NativeBackButton } from "./components/NativeBackButton";
import { Analytics } from "./components/marketing/Analytics";
import { Capacitor } from "@capacitor/core";

// The PIN screen is loaded for native users and /app, not public web visitors.
const AuthPage = lazy(() => import("./pages/Auth"));

// Dashboard and the marketing landing page are split out: native users never
// see the landing page, and web visitors to it do not need the dashboard.
const DashboardPage = lazy(() => import("./pages/Dashboard"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
const SiteTransition = lazy(() =>
  import("@/components/landing/motionKit").then((m) => ({ default: m.SiteTransition }))
);

// Code-split routes loaded on demand
const LoginPage = lazy(() => import("./pages/Login"));
const SignupPage = lazy(() => import("./pages/Signup"));
const SettingsPage = lazy(() => import("./pages/Settings"));
const EbmPage = lazy(() => import("./pages/Ebm"));
const AddDebtPage = lazy(() => import("./pages/AddDebt"));
const OAuthCallbackPage = lazy(() => import("./pages/OAuthCallback"));
const PosLayout = lazy(() => import("./pages/pos/PosLayout"));
const PosBillingScreen = lazy(() => import("./pages/pos/BillingScreen"));
const PosCartScreen = lazy(() => import("./pages/pos/CartScreen"));
const PosHeldBills = lazy(() => import("./pages/pos/HeldBills"));
const PosReceiptScreen = lazy(() => import("./pages/pos/ReceiptScreen"));
const DebtsPage = lazy(() => import("./pages/Debts"));
const SalesPage = lazy(() => import("./pages/Sales"));
const InventoryPage = lazy(() => import("./pages/Inventory"));
const InstallPage = lazy(() => import("./pages/Install"));
const ClientsPage = lazy(() => import("./pages/Clients"));
const InboxPage = lazy(() => import("./pages/Inbox"));
const BillingPage = lazy(() => import("./pages/Billing"));
const SubscribePage = lazy(() => import("./pages/Subscribe"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPassword"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPassword"));
const ImportCustomersPage = lazy(() => import("./pages/ImportCustomers"));
const ImportInventoryPage = lazy(() => import("./pages/ImportInventory"));
const ReceiveStockPage = lazy(() => import("./pages/ReceiveStock"));
const AccountPage = lazy(() => import("./pages/Settings"));
const SyncConflictsPage = lazy(() => import("./pages/SyncConflicts"));
const AdminPaymentsPage = lazy(() => import("./pages/AdminPayments"));
const AdminDashboardPage = lazy(() => import("./pages/AdminDashboard"));
const NotificationsPage = lazy(() => import("./pages/Notifications"));
const StaffManagementPage = lazy(() => import("./pages/StaffManagement"));
const KitchenPage = lazy(() => import("./pages/Kitchen"));
const LegalTermsPage = lazy(() => import("./pages/LegalTerms"));
const PrivacyPolicyPage = lazy(() => import("./pages/PrivacyPolicy"));
const DocumentationPage = lazy(() => import("./pages/DocumentationPage"));
const FeaturesPage = lazy(() => import("./pages/marketing/FeaturesPage"));
const BenefitsPage = lazy(() => import("./pages/marketing/BenefitsPage"));
const HowItWorksPage = lazy(() => import("./pages/marketing/HowItWorksPage"));
const PricingPage = lazy(() => import("./pages/marketing/PricingPage"));
const DownloadPage = lazy(() => import("./pages/marketing/DownloadPage"));
const AboutPage = lazy(() => import("./pages/marketing/AboutPage"));
const ContactPage = lazy(() => import("./pages/Support"));
const SupportPage = lazy(() => import("./pages/Support"));
const FaqPage = lazy(() => import("./pages/marketing/FaqPage"));
const DeleteAccountRequestPage = lazy(() => import("./pages/DeleteAccountRequest"));
const MorePage = lazy(() => import("./pages/More"));
const ReceiptSettingsPage = lazy(() => import("./pages/ReceiptSettings"));
const AssistantPage = lazy(() => import("./pages/Assistant"));
const NotFound = lazy(() => import("./pages/NotFound"));

function PageFallback() {
  return (
    <div className="min-h-screen sella-hero-bg flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-brand/25 border-t-brand rounded-full animate-spin" />
    </div>
  );
}

const queryClient = new QueryClient();

const SPLASH_KEY = "sella_splash_seen_v10_launch";

function ThemedToasts() {
  return (
    <>
      <Sonner />
      <ConfirmHost />
    </>
  );
}

function DesktopBoot({ children }: { children: ReactNode }) {
  const desktop = isDesktopApp();
  const { isLoading } = useAuth();
  const [minElapsed, setMinElapsed] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!desktop) return;
    setMinElapsed(false);
    setGaveUp(false);
    const min = window.setTimeout(() => setMinElapsed(true), 400);
    const max = window.setTimeout(() => setGaveUp(true), 8000);
    return () => {
      window.clearTimeout(min);
      window.clearTimeout(max);
    };
  }, [desktop, attempt]);

  if (!desktop) return <>{children}</>;

  const ready = minElapsed && !isLoading;
  if (!ready && !gaveUp) return <DesktopSplash />;
  if (!ready && gaveUp && isLoading) {
    return (
      <DesktopSplash
        failed
        onRetry={() => {
          setAttempt((n) => n + 1);
          window.location.reload();
        }}
      />
    );
  }
  return <>{children}</>;
}

const App = () => {
  const [showSplash, setShowSplash] = useState(() => {
    // Android uses the native Android 12 splash, then the language gate.
    // The long in-app splash would cover that handoff and flash a blue screen.
    if (Capacitor.getPlatform() === "android") return false;
    try {
      return sessionStorage.getItem(SPLASH_KEY) !== "1";
    } catch {
      return false;
    }
  });

  const finishSplash = useCallback(() => {
    try {
      sessionStorage.setItem(SPLASH_KEY, "1");
    } catch {
      /* ignore */
    }
    setShowSplash(false);
  }, []);

  return (
  <ErrorBoundary label="root">
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
    <TooltipProvider>
      <ConfigGate>
      <AuthProvider>
        {showSplash && <SellaSplash onDone={finishSplash} />}
        <ThemedToasts />
        <DesktopBoot>
        <NativeLaunch>
        <DesktopLayoutProvider>
        <CartProvider>
        <AccountStatusProvider>
        <BrowserRouter>
          <Analytics />
          <NativeOAuthBridge />
          <NativeBackButton />
          <SubscriptionGuard>
            {!isNativeApp() && !isDesktopApp() && (
              <Suspense fallback={null}>
                <SiteTransition />
              </Suspense>
            )}
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route
                  path="/"
                  element={
                    isNativeApp() || isDesktopApp() ? (
                      <AuthPage />
                    ) : (
                      <LandingPage />
                    )
                  }
                />
                <Route path="/app" element={<AuthPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/signup" element={<SignupPage />} />
                <Route path="/auth/callback" element={<OAuthCallbackPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/billing" element={<BillingPage />} />
                <Route path="/subscribe" element={<ErrorBoundary label="subscribe"><SubscribePage /></ErrorBoundary>} />
                <Route path="/docs" element={<DocumentationPage />} />
                <Route path="/features" element={<FeaturesPage />} />
                <Route path="/benefits" element={<BenefitsPage />} />
                <Route path="/how-it-works" element={<HowItWorksPage />} />
                <Route path="/pricing" element={<PricingPage />} />
                <Route path="/download" element={<DownloadPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/support" element={<SupportPage />} />
                <Route path="/faq" element={<FaqPage />} />
                <Route path="/delete-account" element={<DeleteAccountRequestPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/terms" element={<LegalTermsPage />} />
                <Route path="/privacy" element={<PrivacyPolicyPage />} />
                <Route path="/install" element={<InstallPage />} />

                <Route element={<AppShell />}>
                  <Route path="/dashboard" element={<ErrorBoundary label="dashboard"><DashboardPage /></ErrorBoundary>} />
                  <Route path="/debts" element={<ErrorBoundary label="debts"><DebtsPage /></ErrorBoundary>} />
                  <Route path="/sales" element={<ErrorBoundary label="sales"><SalesPage /></ErrorBoundary>} />
                  <Route path="/inventory" element={<ErrorBoundary label="inventory"><InventoryPage /></ErrorBoundary>} />
                  <Route path="/inventory/receive" element={<ErrorBoundary label="receive-stock"><ReceiveStockPage /></ErrorBoundary>} />
                  <Route path="/more" element={<MorePage />} />
                  <Route path="/assistant" element={<ProFeatureGate feature="Ask the Shop"><AssistantPage /></ProFeatureGate>} />
                  <Route path="/clients" element={<ClientsPage />} />
                  <Route path="/inbox" element={<InboxPage />} />
                  <Route path="/add-debt" element={<Navigate to="/dashboard?sell=credit" replace />} />
                  <Route path="/new-sale" element={<Navigate to="/dashboard?sell=1" replace />} />
                  <Route path="/sale-form" element={<ErrorBoundary label="sale"><AddDebtPage /></ErrorBoundary>} />
                  <Route path="/pos" element={<ErrorBoundary label="pos"><PosLayout /></ErrorBoundary>}>
                    <Route index element={<PosBillingScreen />} />
                    <Route path="bill" element={<PosBillingScreen />} />
                    <Route path="cart" element={<PosCartScreen />} />
                    <Route path="held" element={<PosHeldBills />} />
                    <Route path="receipt/:id" element={<PosReceiptScreen />} />
                  </Route>
                  <Route path="/receipt-settings" element={<ReceiptSettingsPage />} />
                  <Route path="/account" element={<AccountPage />} />
                  <Route path="/kitchen" element={<ProFeatureGate feature="Kitchen & recipes"><ErrorBoundary label="kitchen"><KitchenPage /></ErrorBoundary></ProFeatureGate>} />
                  <Route path="/ebm" element={<ErrorBoundary label="ebm"><EbmPage /></ErrorBoundary>} />
                  <Route path="/staff" element={<ErrorBoundary label="staff"><StaffManagementPage /></ErrorBoundary>} />
                  <Route path="/sync-conflicts" element={<ErrorBoundary label="sync-conflicts"><SyncConflictsPage /></ErrorBoundary>} />
                  <Route path="/billing" element={<BillingPage />} />
                  <Route path="/import-customers" element={<ProFeatureGate feature="Customer import"><ImportCustomersPage /></ProFeatureGate>} />
                  <Route path="/import-inventory" element={<ProFeatureGate feature="Product import"><ImportInventoryPage /></ProFeatureGate>} />
                  <Route path="/admin/payments" element={<AdminPaymentsPage />} />
                  <Route path="/admin" element={<AdminDashboardPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                </Route>

                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </SubscriptionGuard>
        </BrowserRouter>
        </AccountStatusProvider>
        </CartProvider>
        </DesktopLayoutProvider>
        </NativeLaunch>
        </DesktopBoot>
      </AuthProvider>
      </ConfigGate>
    </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
  </ErrorBoundary>
  );
};

export default App;
