import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { HeroUIProvider } from "@heroui/react";
import { bootstrap } from "@/lib/bootstrap";
import { NavigationIsland } from "@/components/NavigationIsland";
import { Icon } from "@/components/icons";
import { Surface } from "@/components/ui/Surface";
import { ToastProvider } from "@/components/ui/motion/ToastProvider";
import { useToast } from "@/components/ui/motion/useToast";
import { useNavigationFade } from "@/components/ui/motion/useNavigationFade";
import { Dialog } from "@/components/ui/Dialog";
import { GlassButton } from "@/components/ui/GlassButton";
import { GlassLink } from "@/components/ui/GlassLink";
import { PinDialog, SignInDialog } from "@/features/auth";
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
  const showSignIn = !bootstrap.authenticated && (loginPage || signInOpen);
  const landingSection = state?.landingSection;
  const header = useRef<HTMLElement>(null);
  const [activeSection, setActiveSection] = useState<string>();
  const [dashboardTab, setDashboardTab] = useState("home");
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
      "/dashboard/infos/": "Information – Prof",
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
              compact
              activeKey={dashboardTab}
              onSelect={setDashboardTab}
              label="Dashboard navigation"
              items={[
                { to: "home", label: "Home", icon: "home", end: true },
                { to: "infos", label: "Info’s", icon: "user" },
                { to: "jobs", label: "Jobs", icon: "jobs" },
              ]}
            />
            <a
              className="prof-signout glass-transparent"
              href={bootstrap.urls.logout}
              aria-label="Sign out"
            >
              <Icon name="logout" />
              <span>Sign out</span>
            </a>
          </div>
        </aside>
      ) : (
        <header
          ref={header}
          className={`prof-header ${pathname === "/" && onHero ? "transparent_black_glass" : "glass-transparent"}`}
        >
          <Brand textOnly />
          <GlassLink
            href="/"
            aria-label="Prof home"
            transparent
            inverse={onHero}
            className="ui-glass-button--icon prof-header__mobile-brand"
          >
            <img src={profLogo} alt="" />
          </GlassLink>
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
              className="prof-header__action"
              href="/dashboard/"
            >
              Dashboard
            </GlassLink>
          ) : (
            <GlassButton
              color="blackTransparent"
              className="prof-header__action"
              aria-haspopup="dialog"
              aria-expanded={showSignIn}
              onPress={() => setSignInOpen(true)}
            >
              Sign In
            </GlassButton>
          )}
        </header>
      )}
      <main id="main" ref={fade} className="prof-main" tabIndex={-1}>
        {dashboard && bootstrap.authenticated && pathname === "/dashboard/" ? (
          <Suspense
            fallback={<div className="page-content">Opening dashboard�</div>}
          >
            <DashboardWorkspace activeTab={dashboardTab} onSelectTab={setDashboardTab} />
          </Suspense>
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
      bootstrap.messages.forEach((m) =>
        toast({
          tone: m.tone.includes("error") ? "error" : "success",
          message: m.message,
        }),
      );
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
