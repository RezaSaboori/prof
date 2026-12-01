import { useEffect, useRef, useState } from "react";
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
import "./layout.css";

export function Brand() {
  return (
    <Link to="/" className="prof-brand">
      <img src="/static/img/prof.svg" alt="" />
      Prof
    </Link>
  );
}
export function SiteLayout() {
  const navigate = useNavigate();
  return (
    <HeroUIProvider locale="en-US" navigate={navigate}>
      <ToastProvider>
        <Layout />
      </ToastProvider>
    </HeroUIProvider>
  );
}
function Layout() {
  const { pathname, hash } = useLocation(),
    dashboard = pathname.startsWith("/dashboard/");
  const footer = useRef<HTMLElement>(null),
    [docked, setDocked] = useState(false);
  const fade = useNavigationFade(pathname, pathname !== "/");
  useEffect(() => {
    if (!footer.current) return;
    const measure = () =>
      document.documentElement.style.setProperty(
        "--footer-clearance",
        `${footer.current?.offsetHeight ?? 0}px`,
      );
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(footer.current);
    const observer = new IntersectionObserver(([entry]) =>
      setDocked(entry.isIntersecting),
    );
    observer.observe(footer.current);
    return () => {
      observer.disconnect();
      sizes.disconnect();
    };
  }, []);
  useEffect(() => {
    if (hash)
      requestAnimationFrame(() =>
        document.getElementById(hash.slice(1))?.scrollIntoView(),
      );
    else window.scrollTo(0, 0);
    const titles: Record<string, string> = {
      "/": "Prof - Your Autonomous Career Agent",
      "/dashboard/": "Dashboard – Prof",
      "/dashboard/infos/": "Information – Prof",
      "/dashboard/jobs/": "Jobs – Prof",
      "/pin/": "Access – Prof",
      "/auth/login/": "Sign in – Prof",
    };
    document.title = titles[pathname] || "Prof";
  }, [pathname, hash]);
  return (
    <div className={`prof-app${dashboard ? " prof-app--dashboard" : ""}`}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      {dashboard ? (
        <aside
          className={`prof-sidebar${docked ? " prof-sidebar--docked" : ""}`}
        >
          <div className="prof-sidebar__surface glass-transparent container container_compact_5xl">
            <Brand />
            <NavigationIsland
              compact
              label="Dashboard navigation"
              items={[
                { to: "/dashboard/", label: "Home", icon: "home", end: true },
                { to: "/dashboard/infos/", label: "Info’s", icon: "user" },
                { to: "/dashboard/jobs/", label: "Jobs", icon: "jobs" },
              ]}
            />
          </div>
          <a
            className="prof-signout glass-transparent"
            href={bootstrap.urls.logout}
            aria-label="Sign out"
          >
            <Icon name="logout" />
            <span>Sign out</span>
          </a>
        </aside>
      ) : (
        <header className="prof-header glass-transparent glass-navigation">
          <Brand />
          <div className="prof-header__links">
            <a href="/#problem">Why Prof</a>
            <a href="/#solution">How it works</a>
            <a href="/#pricing">Pricing</a>
          </div>
          <a
            className="ui-glass-button blue-glass"
            href={
              bootstrap.authenticated ? "/dashboard/" : bootstrap.urls.login
            }
          >
            {bootstrap.authenticated ? "Dashboard" : "Get started"}
          </a>
        </header>
      )}
      <main id="main" ref={fade} className="prof-main" tabIndex={-1}>
        <Outlet />
      </main>
      <footer ref={footer} className="prof-footer page-container">
        <Surface as="div" variant="container_standard_6xl">
          <Brand />
          <p>Career Intelligence. Delivered Autonomously.</p>
          <p>
            Prof is not a job board. It is not a resume builder. It is an
            autonomous agent that works while you don’t.
          </p>
          <small>
            © {new Date().getFullYear()} Prof. All rights reserved.
          </small>
        </Surface>
      </footer>
      <InitialMessages />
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
