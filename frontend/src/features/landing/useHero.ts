import { useEffect, type RefObject } from "react";
import { startHero } from "./heroRuntime";
export function useHero(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let dispose = startHero(root);
    const restart = () => {
      dispose();
      dispose = startHero(root);
    };
    window.addEventListener("prof:hero-restart", restart);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener("change", restart);
    const headerObserver = new IntersectionObserver(([entry]) =>
      document.documentElement.classList.toggle(
        "prof-header-on-hero",
        entry.isIntersecting,
      ),
    );
    const hero = root.querySelector("#hero");
    if (hero) headerObserver.observe(hero);
    return () => {
      dispose();
      headerObserver.disconnect();
      document.documentElement.classList.remove("prof-header-on-hero");
      window.removeEventListener("prof:hero-restart", restart);
      motion.removeEventListener("change", restart);
    };
  }, [ref]);
}
