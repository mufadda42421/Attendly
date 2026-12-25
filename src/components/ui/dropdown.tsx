"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

const DropdownContext = React.createContext<{ close: () => void }>({ close: () => {} });

export function Dropdown({
  trigger,
  children,
  align = "right",
  width = "w-60",
  triggerClassName,
  contentClassName,
}: {
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: "left" | "right";
  width?: string;
  triggerClassName?: string;
  contentClassName?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative inline-block text-left">
      <button type="button" onClick={() => setOpen((v) => !v)} className={cn("inline-flex items-center", triggerClassName)} aria-haspopup="menu" aria-expanded={open}>
        {trigger}
      </button>
      {open ? (
        <div
          role="menu"
          className={cn(
            "absolute z-50 mt-2 origin-top animate-fade-in overflow-hidden rounded-xl border border-border bg-card p-1.5 text-card-foreground shadow-xl shadow-black/10",
            align === "right" ? "right-0" : "left-0",
            width,
            contentClassName,
          )}
        >
          <DropdownContext.Provider value={{ close: () => setOpen(false) }}>{children}</DropdownContext.Provider>
        </div>
      ) : null}
    </div>
  );
}

export function DropdownItem({
  children,
  onClick,
  className,
  danger,
  disabled,
  asChild,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  className?: string;
  danger?: boolean;
  disabled?: boolean;
  asChild?: boolean;
}) {
  const { close } = React.useContext(DropdownContext);
  const classes = cn(
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground disabled:opacity-50",
    danger && "text-destructive hover:bg-destructive/10 hover:text-destructive",
    className,
  );
  if (asChild && React.isValidElement(children)) {
    const child = children as React.ReactElement<{ className?: string; onClick?: () => void }>;
    return React.cloneElement(child, {
      className: cn(classes, child.props.className),
      onClick: () => {
        child.props.onClick?.();
        close();
      },
    });
  }
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      className={classes}
      onClick={() => {
        onClick?.();
        close();
      }}
    >
      {children}
    </button>
  );
}

export function DropdownLabel({ children }: { children: React.ReactNode }) {
  return <div className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{children}</div>;
}

export function DropdownSeparator() {
  return <div className="my-1.5 h-px bg-border" />;
}
