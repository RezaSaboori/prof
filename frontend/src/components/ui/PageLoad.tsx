import {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import loadingImage from "@/assets/loading.svg?no-inline";
import { useReducedMotionPreference } from "./motion/useReducedMotionPreference";
import "./PageLoad.css";

const showDelay = 150;
const minimumVisible = 360;
const PageRevealed = createContext(true);

export function usePageRevealed() {
  return useContext(PageRevealed);
}

function Ready({ onReady }: { onReady: () => void }) {
  useEffect(onReady, [onReady]);
  return null;
}

export function PageLoad({
  label = "Loading page",
  waitForData = false,
  children,
}: {
  label?: string;
  waitForData?: boolean;
  children: (onReady: () => void) => ReactNode;
}) {
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<
    "waiting" | "visible" | "exiting" | "done"
  >("waiting");
  const [logo, setLogo] = useState<SVGSVGElement>();
  const logoHost = useRef<HTMLDivElement>(null);
  const shownAt = useRef(0);
  const reducedMotion = useReducedMotionPreference();
  const onReady = useCallback(() => setReady(true), []);
  const revealed =
    phase === "done" || phase === "exiting" || (ready && phase === "waiting");
  const showLoader = phase === "visible" || phase === "exiting";
  const loadLogo = phase === "visible" && !reducedMotion;
  const showLogo = Boolean(logo) && !reducedMotion;

  useEffect(() => {
    if (!loadLogo || logo) return;
    const request = new AbortController();
    void fetch(loadingImage, { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) return;
        // The build's own SVG is mounted inline to expose its animation clock.
        const svg = new DOMParser().parseFromString(
          await response.text(),
          "image/svg+xml",
        ).documentElement;
        if (
          !request.signal.aborted &&
          svg instanceof SVGSVGElement &&
          svg.querySelector("animateMotion")
        ) {
          setLogo(svg);
        }
      })
      .catch(() => {
        // The status text also serves as the fallback for an unavailable SVG.
      });
    return () => request.abort();
  }, [loadLogo, logo]);

  useLayoutEffect(() => {
    const host = logoHost.current;
    if (!host || !logo || !showLogo) return;
    host.append(logo);
    logo.setCurrentTime(0);
    return () => logo.remove();
  }, [logo, showLogo]);

  useLayoutEffect(() => {
    if (phase === "visible") shownAt.current = performance.now();
  }, [phase]);

  useEffect(() => {
    if (phase === "waiting" && !ready) {
      const timer = window.setTimeout(() => setPhase("visible"), showDelay);
      return () => window.clearTimeout(timer);
    }
    if (phase === "visible" && ready) {
      if (reducedMotion) {
        setPhase("done");
        return;
      }
      if (logo?.isConnected) {
        const orbit = logo.querySelector<SVGAnimationElement>("animateMotion")!;
        const cycle = orbit.getSimpleDuration();
        // The last two key points share the start position. The penultimate
        // key time is the first frame back at that position.
        const returnFraction = Number(
          orbit.getAttribute("keyTimes")?.split(";").at(-2),
        );
        const now = logo.getCurrentTime();
        const cycleStart = Math.floor(now / cycle) * cycle;
        const returnTime = cycleStart + cycle * returnFraction;
        const stopAt = Math.max(cycle, now, returnTime);
        let frame = 0;
        const finishOrbit = () => {
          if (logo.getCurrentTime() < stopAt) {
            frame = requestAnimationFrame(finishOrbit);
            return;
          }
          logo.pauseAnimations();
          logo.setCurrentTime(stopAt);
          setPhase("exiting");
        };
        finishOrbit();
        return () => cancelAnimationFrame(frame);
      }
      const remaining = Math.max(
        0,
        minimumVisible - (performance.now() - shownAt.current),
      );
      const timer = window.setTimeout(() => setPhase("exiting"), remaining);
      return () => window.clearTimeout(timer);
    }
    if (phase === "exiting" && reducedMotion) setPhase("done");
  }, [logo, phase, ready, reducedMotion]);

  return (
    <div className="ui-page-load">
      <div aria-busy={!ready} hidden={!revealed}>
        <Suspense fallback={null}>
          <PageRevealed.Provider value={revealed}>
            {children(onReady)}
          </PageRevealed.Provider>
          {!waitForData && <Ready onReady={onReady} />}
        </Suspense>
      </div>
      <div
        className={showLoader ? "ui-page-load__status" : "sr-only"}
        role="status"
      >
        {showLoader && (
          <div
            className="ui-page-load__indicator"
            data-exiting={phase === "exiting"}
            onAnimationEnd={(event) => {
              if (event.target === event.currentTarget && phase === "exiting") {
                setPhase("done");
              }
            }}
          >
            {showLogo && <div ref={logoHost} aria-hidden="true" />}
            <span
              className={showLogo ? "sr-only" : undefined}
              aria-hidden={phase === "exiting"}
            >
              {label}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
