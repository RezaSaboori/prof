import type { ReactNode, Ref } from "react";
import { GlassCard } from "@/components/ui/GlassCard";

export function ProfileSection({
  heading,
  footer,
  changes,
  children,
  bodyRef,
  className = "",
  loading,
  intro,
}: {
  heading: string;
  footer?: ReactNode;
  changes?: ReactNode;
  children: ReactNode;
  bodyRef?: Ref<HTMLDivElement>;
  className?: string;
  loading?: boolean;
  intro?: ReactNode;
}) {
  return (
    <div className="profile-slide">
      <div className="profile-slide__content">
        {intro}
        <GlassCard
          variant="container_standard_5xl"
          className={`profile-section ${className}`}
          heading={<h2>{heading}</h2>}
          footer={
            footer || changes ? (
              <>
                {footer}
                {changes}
              </>
            ) : undefined
          }
          bodyProps={{
            ref: bodyRef,
            className:
              "profile-scroll-body container-scroll-pad custom-scrollbar",
            role: "region",
            "aria-label": `${heading} fields`,
            tabIndex: children && !loading ? 0 : undefined,
          }}
        >
          {children}
        </GlassCard>
      </div>
    </div>
  );
}
