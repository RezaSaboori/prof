import type { ReactNode } from "react"
import type { ContainerVariant } from "./containerVariant"
import "./GlassButton.css"

interface GlassCardProps {
  children?: ReactNode
  heading?: ReactNode
  footer?: ReactNode
  variant?: ContainerVariant
  className?: string
}

export function GlassCard({ children, heading, footer, variant = "container_standard_6xl", className = "" }: GlassCardProps) {
  return (
    <section className={`glass card_container ${variant} ${className}`}>
      {heading != null && <header className="container__header">{heading}</header>}
      {children != null && <div className="container__body">{children}</div>}
      {footer != null && <footer className="container__footer ui-button-row">{footer}</footer>}
    </section>
  )
}
