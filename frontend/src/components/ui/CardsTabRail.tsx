import { GlassTabs, type GlassTabsProps } from "./GlassTabs";

/** Card headers: 32px selection face, 16px label insets, even 4px rail clearance. */
export function CardsTabRail(props: Omit<GlassTabsProps, "railKind">) {
  return <GlassTabs {...props} railKind="cards" />;
}
