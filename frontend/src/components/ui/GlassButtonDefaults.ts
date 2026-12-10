import { createContext } from "react";
import type { GlassButtonTone } from "./glassButtonSurfaces";

export const GlassButtonToneContext = createContext<
  GlassButtonTone | undefined
>(undefined);
