import { createContext, useContext } from "react";
import type { DashboardSearch } from "./useSearchRun";
export const DashboardSearchContext = createContext<DashboardSearch | null>(
  null,
);
export function useDashboardSearch() {
  const value = useContext(DashboardSearchContext);
  if (!value) throw new Error("Dashboard search provider is required");
  return value;
}
