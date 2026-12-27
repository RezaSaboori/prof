import { GlassTabs, type GlassTabsProps } from "./GlassTabs";

/** General rail: indicator label insets use a 3:1 horizontal/vertical ratio. */
export function TabRail(props: Omit<GlassTabsProps, "railKind">) {
  return <GlassTabs {...props} railKind="general" />;
}
