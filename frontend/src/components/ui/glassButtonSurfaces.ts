export const glassButtonSurfaces = {
  neutral: "glass",
  neutralTransparent: "glass-transparent",
  black: "black_glass",
  blackTransparent: "transparent_black_glass",
  primary: "blue-glass",
  danger: "red-glass",
  pending: "indigo-glass",
  success: "green-glass",
  warning: "orange-glass",
  opal: "opal-glass",
} as const;

export type GlassButtonTone = keyof typeof glassButtonSurfaces;
