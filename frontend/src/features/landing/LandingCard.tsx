import type { ReactNode } from "react";
import { CardFooter, CardHeader, CardTitle } from "@/components/ui/CardParts";
import { Surface, type SurfaceMaterial } from "@/components/ui/Surface";
import type { ContainerVariant } from "@/components/ui/containerVariant";

type LandingCardProps = {
  className: string;
  title: ReactNode;
  icon?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  material?: SurfaceMaterial;
  variant?: ContainerVariant;
  badge?: ReactNode;
};

export function LandingCard({
  className,
  title,
  icon,
  children,
  footer,
  material,
  variant = "container_compact_4xl",
  badge,
}: LandingCardProps) {
  return (
    <Surface
      as="article"
      shell="card_container"
      variant={variant}
      className={`landing-card ${className}`}
      material={material}
    >
      {badge}
      <header className="container__header">
        <CardHeader
          start={
            <CardTitle as="h3" leadingIcon={icon}>
              {title}
            </CardTitle>
          }
        />
      </header>
      {children && <div className="container__body">{children}</div>}
      {footer && (
        <footer className="container__footer">
          <CardFooter>{footer}</CardFooter>
        </footer>
      )}
    </Surface>
  );
}

export function LandingCardLabel({
  children,
  className,
  neutral = false,
}: {
  children: ReactNode;
  className: string;
  neutral?: boolean;
}) {
  return (
    <span
      className={`ui-control-button landing-card__label ${neutral ? "glass" : "blue-glass"} ${className}`}
    >
      {children}
    </span>
  );
}
