import type { HTMLAttributes, ReactNode } from "react";
import "./CardParts.css";

/** Either slot can contain a title, tabs, buttons, or another composition. */
export function CardHeader({
  start,
  end,
}: {
  start?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <div className="ui-card-header">
      {start != null && <div className="ui-card-header__start">{start}</div>}
      {end != null && <div className="ui-card-header__end">{end}</div>}
    </div>
  );
}
export function CardTitle({
  children,
  emoji,
  leadingIcon,
  as: Tag = "h2",
}: {
  children: ReactNode;
  emoji?: ReactNode;
  leadingIcon?: ReactNode;
  as?: "h1" | "h2" | "h3";
}) {
  return (
    <Tag className="ui-card-title">
      {leadingIcon && <CardIcon>{leadingIcon}</CardIcon>}
      {leadingIcon ? <span>{children}</span> : children}
      {emoji && <CardIcon>{emoji}</CardIcon>}
    </Tag>
  );
}
export function CardIcon({ children }: { children: ReactNode }) {
  return (
    <span className="ui-card-emoji glass glass--light" aria-hidden="true">
      <span className="ui-card-emoji__glyph">{children}</span>
    </span>
  );
}
/** Footer controls share a row, grow into free space, and wrap on narrow cards. */
export function CardFooter({
  as: Tag = "div",
  className = "",
  ...props
}: HTMLAttributes<HTMLElement> & { as?: "div" | "form" }) {
  return <Tag {...props} className={`ui-card-footer ${className}`} />;
}
