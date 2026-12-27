import { lazy, useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { HeroUIProvider } from "@heroui/react";
import { bootstrap } from "@/lib/bootstrap";
import { NavigationIsland } from "@/components/NavigationIsland";
import { Icon } from "@/components/icons";
import { Surface } from "@/components/ui/Surface";
import { PageLoad } from "@/components/ui/PageLoad";
import { ToastProvider } from "@/components/ui/motion/ToastProvider";
import { useToast, type ToastFeedback } from "@/components/ui/motion/useToast";
import { useNavigationFade } from "@/components/ui/motion/useNavigationFade";
import { Dialog } from "@/components/ui/Dialog";
import { GlassButton } from "@/components/ui/GlassButton";
import { GlassLink } from "@/components/ui/GlassLink";
import { PinDialog, SignInDialog } from "@/features/auth";
import type { ProfileNavigationGuard } from "@/features/profile/ProfilePage";
import "./layout.css";

const DashboardWorkspace = lazy(
  () => import("@/features/dashboard/DashboardWorkspace"),
);
const profLogo = new URL(`${import.meta.env.BASE_URL}prof.svg`, import.meta.url)
  .href;
const landingLinks = [
  { id: "problem", label: "Why Prof" },
  { id: "solution", label: "How it works" },
  { id: "pricing", label: "Pricing" },
];

function focusSignOutCancel(button: HTMLButtonElement | null) {
  if (button)
    requestAnimationFrame(() => {
      if (button.isConnected) button.focus();
    });
}

export function Brand({ textOnly = false }: { textOnly?: boolean }) {
  return (
    <Link to="/" className="prof-brand">
      {!textOnly && <img src={profLogo} alt="" />}
      Prof
    </Link>
  );
}
export function SiteLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <HeroUIProvider locale="en-US" navigate={navigate}>
      <ToastProvider>
        {pathname === bootstrap.urls.pin ? <PinDialog /> : <Layout />}
      </ToastProvider>
    </HeroUIProvider>
  );
}
function Layout() {
  const navigate = useNavigate();
  const { pathname, hash, state } = useLocation(),
    dashboard = pathname.startsWith("/dashboard/");
  const loginPage = pathname === bootstrap.urls.login;
  const [signInOpen, setSignInOpen] = useState(false);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const showSignIn = !bootstrap.authenticated && (loginPage || signInOpen);
  const landingSection = state?.landingSection;
  const header = useRef<HTMLElement>(null);
  const [activeSection, setActiveSection] = useState<string>();
  const [dashboardTab, setDashboardTab] = useState("home");
  const profileNavigationGuard = useRef<ProfileNavigationGuard>();
  const selectDashboardTab = (tab: string) => {
    if (tab === dashboardTab) return;
    const select = () => setDashboardTab(tab);
    if (!profileNavigationGuard.current?.("tab", select)) select();
  };
  useEffect(() => {
    if (state?.dashboardTab) setDashboardTab(state.dashboardTab);
  }, [state]);
  const fade = useNavigationFade(pathname, pathname !== "/");
  const [onHero, setOnHero] = useState(false);
  useEffect(() => {
    const update = () =>
      setOnHero(
        document.documentElement.classList.contains("prof-header-on-hero"),
      );
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    update();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (pathname !== "/") return;
    const update = () => {
      const readingLine =
        (header.current?.getBoundingClientRect().bottom ?? 0) + 1;
      const current = landingLinks.find(({ id }) => {
        const bounds = document.getElementById(id)?.getBoundingClientRect();
        return (
          bounds && bounds.top <= readingLine && bounds.bottom > readingLine
        );
      });
      setActiveSection(current?.id);
    };
    const observer = new ResizeObserver(update);
    if (fade.current) observer.observe(fade.current);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [fade, pathname]);
  useEffect(() => {
    if (hash)
      requestAnimationFrame(() =>
        document.getElementById(hash.slice(1))?.scrollIntoView(),
      );
    else if (!landingSection) window.scrollTo(0, 0);
    const titles: Record<string, string> = {
      "/": "Prof - Your Autonomous Career Agent",
      "/dashboard/": "Dashboard – Prof",
      "/dashboard/profile/": "Profile – Prof",
      "/dashboard/jobs/": "Jobs – Prof",
      "/auth/login/": "Sign In – Prof",
    };
    document.title = titles[pathname] || "Prof";
  }, [pathname, hash, landingSection]);
  return (
    <div className={`prof-app${dashboard ? " prof-app--dashboard" : ""}`}>
      {dashboard ? (
        <aside className="prof-sidebar">
          <div className="prof-sidebar__surface glass-transparent container container_compact_5xl">
            <h2 className="prof-sidebar__title">Navigation</h2>
            <NavigationIsland
              desktop
              activeKey={dashboardTab}
              onSelect={selectDashboardTab}
              label="Dashboard navigation"
              items={[
                { to: "home", label: "Home", icon: "home", end: true },
                { to: "jobs", label: "Jobs", icon: "jobs" },
                { to: "profile", label: "Profile", icon: "user" },
              ]}
            />
            <button
              type="button"
              className={`prof-sidebar__action prof-profile${dashboardTab === "profile" ? " blue-glass-transparent" : " glass-transparent"}`}
              aria-label="Profile"
              aria-current={dashboardTab === "profile" ? "page" : undefined}
              onClick={() => selectDashboardTab("profile")}
            >
              <Icon name="user" />
            </button>
            <NavigationIsland
              activeKey={dashboardTab}
              onSelect={selectDashboardTab}
              label="Dashboard navigation"
              items={[
                { to: "home", label: "Home", icon: "home", end: true },
                { to: "jobs", label: "Jobs", icon: "jobs" },
              ]}
            />
            <button
              type="button"
              className="prof-sidebar__action prof-signout glass-transparent"
              aria-label="Sign out"
              aria-haspopup="dialog"
              onClick={() => {
                const signOut = () => setSignOutOpen(true);
                if (!profileNavigationGuard.current?.("signOut", signOut)) signOut();
              }}
            >
              <span className="prof-navigation__hover glass" aria-hidden="true" />
              <Icon name="logout" />
              <span>Sign out</span>
            </button>
          </div>
        </aside>
      ) : (
        <header
          ref={header}
          className={`prof-header ${pathname === "/" && onHero ? "transparent_black_glass" : "glass-transparent"}`}
        >
          <Brand textOnly />
          <nav className="prof-header__links" aria-label="Landing page sections">
            {landingLinks.map(({ id, label }) => (
              <Link
                key={id}
                to="/"
                replace={pathname === "/"}
                state={{ landingSection: id }}
                aria-current={
                  pathname === "/" && activeSection === id ? "location" : undefined
                }
              >
                {label}
              </Link>
            ))}
          </nav>
          {bootstrap.authenticated ? (
            <GlassLink
              transparent
              inverse
              className="prof-header__action prof-header__dashboard"
              href="/dashboard/"
            >
              <Icon name="dashboard" />
              <span>Dashboard</span>
            </GlassLink>
          ) : (
            <GlassButton
              color="blackTransparent"
              className="prof-header__action prof-header__signin"
              aria-haspopup="dialog"
              aria-expanded={showSignIn}
              onPress={() => setSignInOpen(true)}
            >
              <Icon name="login" />
              <span>Sign In</span>
            </GlassButton>
          )}
        </header>
      )}
      <main id="main" ref={fade} className="prof-main" tabIndex={-1}>
        {dashboard && bootstrap.authenticated && pathname === "/dashboard/" ? (
          <PageLoad key="dashboard" label="Loading dashboard" waitForData>
            {(onReady) => (
              <DashboardWorkspace
                activeTab={dashboardTab}
                onSelectTab={selectDashboardTab}
                profileNavigationGuard={profileNavigationGuard}
                onReady={onReady}
              />
            )}
          </PageLoad>
        ) : pathname === "/__components/" ? (
          <PageLoad key={pathname}>{() => <Outlet />}</PageLoad>
        ) : (
          <Outlet />
        )}
      </main>
      {!dashboard && (
        <footer className="prof-footer page-container">
          <Surface as="div" variant="container_standard_6xl">
            <Brand />
            <p className="prof-footer__tagline">
              Career Intelligence. Delivered Autonomously.
            </p>
            <p>
              Prof is not a job board. It is not a resume builder. It is an
              autonomous agent that works while you don’t.
            </p>
            <small>
              © {new Date().getFullYear()} Prof. All rights reserved.
            </small>
          </Surface>
        </footer>
      )}
      <InitialMessages />
      <Dialog
        isOpen={dashboard && signOutOpen}
        onClose={() => setSignOutOpen(false)}
        title="Sign out of Prof?"
        closeButton={false}
        footer={
          <>
            <GlassButton ref={focusSignOutCancel} onPress={() => setSignOutOpen(false)}>
              Cancel
            </GlassButton>
            <GlassButton
              color="danger"
              onPress={() => window.location.assign(bootstrap.urls.logout)}
            >
              Sign out
            </GlassButton>
          </>
        }
      >
        <p>You’ll need to sign in again to access your dashboard.</p>
      </Dialog>
      <SignInDialog
        isOpen={showSignIn}
        onClose={() => {
          setSignInOpen(false);
          if (loginPage) navigate("/", { replace: true });
        }}
      />
    </div>
  );
}
function InitialMessages() {
  const toast = useToast(),
    shown = useRef(false);
  useEffect(() => {
    if (!shown.current) {
      shown.current = true;
      const tones: ToastFeedback["tone"][] = ["error", "warning", "success"];
      bootstrap.messages.forEach((m) => {
        const tags = m.tone.split(/\s+/);
        toast({
          tone: tones.find((tone) => tags.includes(tone)) ?? "info",
          message: m.message,
        });
      });
    }
  }, [toast]);
  return null;
}
export function RouteError() {
  return (
    <div className="page-content">
      <h1>We couldn’t open this page</h1>
      <p>Please refresh, or return to the dashboard.</p>
      <a href="/dashboard/">Dashboard</a>
    </div>
  );
}
export function SessionDialog({
  message,
  onClose,
}: {
  message: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      isOpen={Boolean(message)}
      onClose={onClose}
      title="Unable to complete request"
      footer={
        <>
          <GlassButton onPress={onClose}>OK</GlassButton>
          <a href={bootstrap.urls.login}>Sign in</a>
          <a href={bootstrap.urls.pin}>Verify access</a>
        </>
      }
    >
      <p>{message}</p>
    </Dialog>
  );
}
