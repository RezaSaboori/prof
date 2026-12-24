import { useEffect, type RefObject } from "react";
import { startHero } from "./heroRuntime";
export function useHero(ref: RefObject<HTMLElement>, revealed: boolean) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !revealed) return;
    let dispose = startHero(root);
    const restart = () => {
      dispose();
      dispose = startHero(root);
    };
    window.addEventListener("prof:hero-restart", restart);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    motion.addEventListener("change", restart);
    const hero = root.querySelector("#hero");
    const header = document.querySelector(".prof-header");
    const updateHeader = () => {
      const threshold =
        window.innerWidth <= 960
          ? window.innerHeight * 0.5
          : (header?.getBoundingClientRect().bottom ?? 0);
      document.documentElement.classList.toggle(
        "prof-header-on-hero",
        Boolean(hero && hero.getBoundingClientRect().bottom > threshold),
      );
    };
    window.addEventListener("scroll", updateHeader, { passive: true });
    window.addEventListener("resize", updateHeader);
    updateHeader();
    return () => {
      dispose();
      window.removeEventListener("scroll", updateHeader);
      window.removeEventListener("resize", updateHeader);
      document.documentElement.classList.remove("prof-header-on-hero");
      window.removeEventListener("prof:hero-restart", restart);
      motion.removeEventListener("change", restart);
    };
  }, [ref, revealed]);
}
