import { useEffect, useRef, useState } from "react";
import { useBeforeUnload, useBlocker } from "react-router-dom";
export function useUnsavedChanges(dirty: boolean) {
  const blocker = useBlocker(dirty);
  const [external, setExternal] = useState<string>();
  const leaving = useRef(false);
  useBeforeUnload((event) => {
    if (dirty && !leaving.current) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  useEffect(() => {
    if (!dirty) return;
    const intercept = (event: MouseEvent) => {
      const target =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(target instanceof HTMLAnchorElement) ||
        target.target === "_blank" ||
        target.origin !== location.origin
      )
        return;
      if (
        target.pathname.startsWith("/auth/logout/") ||
        target.pathname.startsWith("/social-auth/")
      ) {
        event.preventDefault();
        setExternal(target.href);
      }
    };
    document.addEventListener("click", intercept, true);
    return () => document.removeEventListener("click", intercept, true);
  }, [dirty]);
  return {
    state: external ? "blocked" : blocker.state,
    reset: () => {
      setExternal(undefined);
      if (blocker.state === "blocked") blocker.reset();
    },
    proceed: () => {
      if (external) {
        leaving.current = true;
        window.location.assign(external);
      }
      else if (blocker.state === "blocked") blocker.proceed();
    },
  };
}
