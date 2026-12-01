export const glassButtonSurfaces = {
  black: "black_glass",
  blackTransparent: "transparent_black_glass",
  primary: "blue-glass",
  danger: "red-glass",
  pending: "indigo-glass",
  success: "green-glass",
} as const;

export type GlassButtonTone = keyof typeof glassButtonSurfaces;
