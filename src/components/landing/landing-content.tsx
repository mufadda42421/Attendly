"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Bell,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Download,
  Fingerprint,
  KeyRound,
  Layers,
  Lock,
  Mail,
  MapPin,
  Menu,
  QrCode,
  ScanFace,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  UserCheck,
  Users,
  X,
  Zap,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { OrgIcon } from "@/components/org-icon";
import { Button } from "@/components/ui/button";
import { ORG_PRESETS, FEATURE_LABELS, type FeatureKey } from "@/lib/org-presets";
import { cn } from "@/lib/utils";

export interface PublicPlan {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  priceMonthly: number;
  priceYearly: number;
  limits: { maxPeople?: number } | null;
  features: string[];
}

const CONTACT_EMAIL = "jaorawalamuaddal7@gmail.com";

function useReveal<T extends HTMLElement>(): [React.RefObject<T | null>, boolean] {
  const ref = React.useRef<T>(null);
  const [shown, setShown] = React.useState(false);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShown(true);
          obs.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return [ref, shown];
}

function Reveal({ children, className, delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  const [ref, shown] = useReveal<HTMLDivElement>();
  return (
    <div
      ref={ref}
      className={cn("transition-none", shown ? "animate-fade-up" : "opacity-0", className)}
      style={shown ? { animationDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}

function RotatingWord() {
  const words = ["schools", "universities", "offices", "hospitals", "factories", "events", "sports clubs", "NGOs", "restaurants"];
  const [index, setIndex] = React.useState(0);
  React.useEffect(() => {
    const t = setInterval(() => setIndex((i) => (i + 1) % words.length), 2200);
    return () => clearInterval(t);
  }, [words.length]);
  return (
    <span className="relative inline-flex h-[1.35em] min-w-[7.5ch] overflow-hidden align-bottom text-emerald-600 dark:text-emerald-400">
      <span key={index} className="animate-fade-up whitespace-nowrap font-semibold">
        {words[index]}
      </span>
    </span>
  );
}

function useCountUp(target: number, duration = 1700, start = true) {
  const [value, setValue] = React.useState(0);
  React.useEffect(() => {
    if (!start) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      setValue(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, start]);
  return value;
}

const NAV_LINKS = [
  { href: "#product", label: "Product" },
  { href: "#industries", label: "Industries" },
  { href: "#methods", label: "Attendance" },
  { href: "#features", label: "Features" },
  { href: "#pricing", label: "Pricing" },
  { href: "#faq", label: "FAQ" },
];

function Header() {
  const [open, setOpen] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);
  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-all duration-300",
        scrolled ? "border-b border-border/70 glass shadow-sm" : "border-b border-transparent",
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {l.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/login" className="hidden sm:inline-flex">
            <Button variant="ghost" size="sm" className="h-9 px-3">
              Sign in
            </Button>
          </Link>
          <Link href="/register" className="hidden sm:inline-flex">
            <Button size="sm" className="h-9 px-4">
              Start Now <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
          <button
            type="button"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card lg:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle menu"
            aria-expanded={open}
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>
      {open ? (
        <div className="animate-fade-in border-t border-border bg-background/95 px-4 pb-4 pt-2 backdrop-blur lg:hidden">
          <nav className="flex flex-col">
            {NAV_LINKS.map((l) => (
              <a
                key={l.href}
                href={l.href}
                onClick={() => setOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/80 hover:bg-accent"
              >
                {l.label}
              </a>
            ))}
          </nav>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link href="/login">
              <Button variant="outline" className="w-full">
                Sign in
              </Button>
            </Link>
            <Link href="/register">
              <Button className="w-full">
                Start Now <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}

function AttendanceMock() {
  const pct = useCountUp(92.4);
  const bars = [64, 78, 71, 86, 80, 92, 88, 74, 81, 90, 84, 93, 89, 95];
  return (
    <div className="relative mx-auto w-full max-w-[520px]">
      <div className="absolute -inset-8 -z-10 rounded-[3rem] bg-emerald-500/10 blur-2xl" />
      {/* main card */}
      <div className="relative z-10 rounded-3xl border border-border bg-card p-5 shadow-2xl shadow-emerald-900/10 sm:p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Today&apos;s attendance</p>
            <p className="mt-0.5 font-display text-sm font-semibold">Northwind Technologies · Engineering</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
            </span>
            Live
          </span>
        </div>

        <div className="mt-5 flex items-end justify-between gap-4">
          <div>
            <p className="font-display text-4xl font-bold tracking-tight sm:text-5xl">
              {pct.toFixed(1)}
              <span className="text-xl text-muted-foreground">%</span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Attendance rate · last 14 days</p>
          </div>
          <div className="flex gap-4 text-right">
            <div>
              <p className="font-display text-lg font-semibold text-emerald-600 dark:text-emerald-400">29</p>
              <p className="text-[11px] text-muted-foreground">Present</p>
            </div>
            <div>
              <p className="font-display text-lg font-semibold text-amber-500">2</p>
              <p className="text-[11px] text-muted-foreground">Late</p>
            </div>
            <div>
              <p className="font-display text-lg font-semibold text-rose-500">1</p>
              <p className="text-[11px] text-muted-foreground">Absent</p>
            </div>
          </div>
        </div>

        <div className="mt-6 flex h-28 items-end gap-1.5 sm:gap-2">
          {bars.map((h, i) => (
            <div key={i} className="group relative flex flex-1 flex-col items-center justify-end">
              <div
                className="w-full origin-bottom rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400 opacity-90 transition-all duration-300 group-hover:opacity-100"
                style={{ height: `${h}%`, animation: `fade-up 0.9s cubic-bezier(0.16,1,0.3,1) ${i * 60}ms both` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px] text-muted-foreground">
          <div className="rounded-lg bg-muted/70 px-2 py-1.5">
            <span className="font-semibold text-foreground">7</span> methods
          </div>
          <div className="rounded-lg bg-muted/70 px-2 py-1.5">
            <span className="font-semibold text-foreground">QR</span> check-in live
          </div>
          <div className="rounded-lg bg-muted/70 px-2 py-1.5">
            <span className="font-semibold text-foreground">2</span> on leave
          </div>
        </div>
      </div>

      {/* floating check-in toast */}
      <div className="absolute -right-3 -top-7 z-20 hidden animate-float rounded-2xl border border-border bg-card/95 p-3 shadow-xl backdrop-blur sm:flex sm:items-center sm:gap-3">
        <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <UserCheck className="h-4 w-4" />
          <span className="absolute inset-0 animate-pulse-ring rounded-xl border border-emerald-500/50" />
        </span>
        <div>
          <p className="text-xs font-semibold">Aarav checked in</p>
          <p className="text-[11px] text-muted-foreground">QR code · 09:02 · Present</p>
        </div>
      </div>

      {/* floating QR card */}
      <div className="absolute -bottom-9 -left-4 z-20 hidden animate-float-slow rounded-2xl border border-border bg-card/95 p-3.5 shadow-xl backdrop-blur sm:block">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-foreground p-1.5 text-background">
            <QrCode className="h-full w-full" />
          </span>
          <div>
            <p className="text-xs font-semibold">Opening Keynote</p>
            <p className="text-[11px] text-muted-foreground">34 scans · session open</p>
          </div>
          <span className="ml-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">QR</span>
        </div>
      </div>
    </div>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden pb-16 pt-28 sm:pb-24 sm:pt-36">
      <div className="landing-grid pointer-events-none absolute inset-0 -z-10" />
      <div className="glow-green pointer-events-none absolute -top-40 left-1/2 -z-10 h-[620px] w-[900px] -translate-x-1/2" />
      <div className="pointer-events-none absolute right-[8%] top-24 -z-10 hidden h-24 w-24 animate-float rounded-3xl border border-emerald-500/20 bg-emerald-500/10 lg:block" />
      <div className="pointer-events-none absolute left-[6%] top-64 -z-10 hidden h-16 w-16 animate-float-slow rounded-2xl border border-emerald-500/20 bg-emerald-500/10 lg:block" />

      <div className="mx-auto grid max-w-7xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:px-8">
        <div>
          <div className="animate-fade-up inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Attendance built for <RotatingWord /></span>
          </div>
          <h1 className="animate-fade-up animate-delay-100 mt-6 text-balance font-display text-4xl font-bold leading-[1.06] tracking-tight sm:text-5xl lg:text-[64px]">
            One Attendance Platform.{" "}
            <span className="bg-gradient-green animate-gradient-x bg-clip-text text-transparent">Every Organization.</span>
          </h1>
          <p className="animate-fade-up animate-delay-200 mt-6 max-w-xl text-balance text-base leading-relaxed text-muted-foreground sm:text-lg">
            From classrooms to corporate offices, manage attendance, people and productivity with one powerful platform.
          </p>
          <div className="animate-fade-up animate-delay-300 mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/register">
              <Button size="lg" className="group w-full shadow-lg shadow-emerald-600/20 sm:w-auto">
                Start Now
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </Button>
            </Link>
            <a href="#features">
              <Button size="lg" variant="outline" className="w-full sm:w-auto">
                Explore Features
              </Button>
            </a>
          </div>
          <div className="animate-fade-up animate-delay-500 mt-7 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Free plan available</span>
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> No credit card needed</span>
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Set up in 2 minutes</span>
          </div>
        </div>
        <div className="animate-fade-up animate-delay-300 lg:pl-6">
          <AttendanceMock />
        </div>
      </div>

      {/* marquee */}
      <div className="relative mx-auto mt-24 max-w-7xl overflow-hidden px-4 sm:px-6 lg:px-8">
        <p className="mb-5 text-center text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          One platform for every kind of organization
        </p>
        <div className="relative flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
          <div className="flex min-w-full shrink-0 animate-marquee items-center gap-3 pause-on-hover">
            {[...Object.values(ORG_PRESETS), ...Object.values(ORG_PRESETS)].map((p, i) => (
              <span
                key={`${p.type}-${i}`}
                className="inline-flex shrink-0 items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground/80 shadow-sm"
              >
                <OrgIcon name={p.icon} className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {p.label}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function SectionHeading({ eyebrow, title, description }: { eyebrow: string; title: React.ReactNode; description?: string }) {
  return (
    <Reveal className="mx-auto max-w-2xl text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400">{eyebrow}</p>
      <h2 className="mt-3 text-balance font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {description ? <p className="mt-4 text-balance text-base text-muted-foreground">{description}</p> : null}
    </Reveal>
  );
}

function ProductPreview() {
  return (
    <section id="product" className="relative py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Product preview"
          title="A workspace that adapts to your organization"
          description="Pick your organization type during sign-up. Attendly configures the dashboard, terminology, groups and workflows for you."
        />
        <Reveal className="mt-12" delay={120}>
          <div className="relative mx-auto max-w-5xl">
            <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-r from-emerald-500/15 via-transparent to-emerald-500/15 blur-2xl" />
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xl shadow-black/10">
              {/* window bar */}
              <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-4 py-3">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                <span className="ml-3 rounded-md bg-card px-3 py-1 text-[11px] text-muted-foreground">app.attendly.local/dashboard</span>
              </div>
              {/* app mock */}
              <div className="grid grid-cols-1 bg-background sm:grid-cols-[190px_1fr]">
                <div className="hidden border-r border-border bg-sidebar p-3 sm:block">
                  <div className="flex items-center gap-2 px-2 py-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-emerald-500 to-green-700 text-[10px] font-bold text-white">A</span>
                    <span className="text-xs font-semibold">Greenwood High</span>
                  </div>
                  <div className="mt-2 space-y-1">
                    {["Dashboard", "Attendance", "Students", "Classes", "Leave", "Reports", "Settings"].map((item, i) => (
                      <div
                        key={item}
                        className={cn(
                          "flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium",
                          i === 0 ? "bg-primary/10 text-primary" : "text-muted-foreground",
                        )}
                      >
                        <span className={cn("h-1.5 w-1.5 rounded-full", i === 0 ? "bg-primary" : "bg-muted-foreground/40")} />
                        {item}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="p-4 sm:p-6">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Good morning, Anita</p>
                      <p className="font-display text-lg font-semibold tracking-tight">School overview</p>
                    </div>
                    <span className="rounded-lg bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground">Take attendance</span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {[
                      { label: "Students", value: "1,248", tint: "text-foreground" },
                      { label: "Present today", value: "1,163", tint: "text-emerald-600 dark:text-emerald-400" },
                      { label: "Late", value: "41", tint: "text-amber-500" },
                      { label: "On leave", value: "18", tint: "text-slate-500" },
                    ].map((s) => (
                      <div key={s.label} className="rounded-xl border border-border bg-card p-3">
                        <p className="text-[10px] text-muted-foreground">{s.label}</p>
                        <p className={cn("mt-1 font-display text-lg font-bold", s.tint)}>{s.value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-[1.3fr_1fr]">
                    <div className="rounded-xl border border-border bg-card p-4">
                      <p className="text-[11px] font-semibold">Attendance trend</p>
                      <div className="mt-4 flex h-28 items-end gap-1.5">
                        {[72, 80, 76, 88, 83, 91, 87, 78, 85, 93, 86, 90].map((h, i) => (
                          <div key={i} className="flex-1 rounded-t bg-primary/80" style={{ height: `${h}%` }} />
                        ))}
                      </div>
                    </div>
                    <div className="rounded-xl border border-border bg-card p-4">
                      <p className="text-[11px] font-semibold">Today by class</p>
                      <div className="mt-3 space-y-2.5">
                        {[
                          { name: "Grade 9 – A", pct: 96 },
                          { name: "Grade 9 – B", pct: 88 },
                          { name: "Grade 10 – A", pct: 92 },
                          { name: "Grade 10 – B", pct: 79 },
                        ].map((c) => (
                          <div key={c.name}>
                            <div className="flex justify-between text-[10px] text-muted-foreground">
                              <span>{c.name}</span>
                              <span className="font-semibold text-foreground">{c.pct}%</span>
                            </div>
                            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                              <div className="h-full rounded-full bg-primary" style={{ width: `${c.pct}%` }} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Industries() {
  return (
    <section id="industries" className="relative bg-muted/40 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Industries supported"
          title="Not just school attendance"
          description="Every organization gets its own terminology, groups, workflows and dashboard presets — and can customize all of them."
        />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Object.values(ORG_PRESETS).map((p, i) => (
            <Reveal key={p.type} delay={(i % 3) * 90}>
              <div className="group h-full rounded-2xl border border-border bg-card p-5 transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg hover:shadow-emerald-900/5">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-foreground transition-transform duration-300 group-hover:scale-110">
                    <OrgIcon name={p.icon} className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-display text-sm font-semibold">{p.label}</p>
                    <p className="text-xs text-muted-foreground">{p.tagline}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                  <span className="rounded-md bg-muted px-2 py-1">{p.terminology.people}</span>
                  <span className="rounded-md bg-muted px-2 py-1">{p.terminology.groups}</span>
                  {p.features.leave_management ? <span className="rounded-md bg-muted px-2 py-1">Leave</span> : null}
                  {p.features.qr_attendance ? <span className="rounded-md bg-muted px-2 py-1">QR check-in</span> : null}
                  {p.features.shifts_scheduling ? <span className="rounded-md bg-muted px-2 py-1">Shifts</span> : null}
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

const METHODS = [
  { icon: ClipboardCheck, title: "Manual register", text: "Mark present, absent, late, half-day, on-leave or excused. Bulk actions and past-date edits with permission.", tag: "Classic & fast" },
  { icon: QrCode, title: "QR check-in", text: "Generate a unique QR code per session, set validity and stop duplicate check-ins automatically.", tag: "Event friendly" },
  { icon: KeyRound, title: "PIN kiosk", text: "Each person gets a personal PIN. A shared tablet or kiosk becomes a check-in station.", tag: "No phones needed" },
  { icon: Smartphone, title: "Self-service", text: "People check in and out from their own account, with breaks, work-from-home and live history.", tag: "Employee & student self-serve" },
  { icon: MapPin, title: "Location & geofencing", text: "Optional GPS check-in. Set a radius for the site and see a clear explanation before location is shared.", tag: "Opt-in GPS" },
  { icon: Fingerprint, title: "Biometric-ready API", text: "Create a device key and push punches to a real webhook. No fake hardware promises — only real APIs.", tag: "Developer friendly" },
  { icon: Upload, title: "CSV & Excel import", text: "Bring people and historical attendance in bulk, with validation and duplicate detection.", tag: "Migration ready" },
];

function Methods() {
  return (
    <section id="methods" className="py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Attendance methods"
          title="Seven ways to capture attendance"
          description="Mix and match per organization, group or session. Every method writes to the same attendance engine with audit trails."
        />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {METHODS.map((m, i) => (
            <Reveal key={m.title} delay={(i % 3) * 90} className={i === 6 ? "sm:col-span-2 lg:col-span-1" : ""}>
              <div className="group h-full rounded-2xl border border-border bg-card p-5 transition-all duration-300 hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg">
                <div className="flex items-start justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/15 to-emerald-500/5 text-emerald-600 ring-1 ring-emerald-500/20 transition-transform duration-300 group-hover:scale-110 dark:text-emerald-400">
                    <m.icon className="h-5 w-5" />
                  </span>
                  <span className="rounded-full border border-border px-2 py-0.5 text-[10px] font-medium text-muted-foreground">{m.tag}</span>
                </div>
                <h3 className="mt-4 font-display text-base font-semibold">{m.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{m.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

const FEATURE_CARDS = [
  { icon: CalendarCheck, title: "Leave management", text: "Leave types, balances, multi-level approvals and automatic attendance updates after approval." },
  { icon: Clock, title: "Shifts & schedules", text: "Rotating shifts, weekly work days, holiday calendars and weekend rules for every team." },
  { icon: BarChart3, title: "Timesheets & overtime", text: "Check-in, check-out, breaks, worked hours, overtime and early departures — calculated automatically." },
  { icon: Users, title: "People & groups", text: "Unlimited groups, custom fields, bulk import, activation and deactivation, and group admins." },
  { icon: Layers, title: "Multi-organization", text: "Each organization has its own workspace, members, data isolation, roles and settings." },
  { icon: Bell, title: "Notifications", text: "In-app alerts for check-ins, missing check-outs, late arrivals, absences and leave decisions." },
  { icon: ShieldCheck, title: "Roles & permissions", text: "Ten roles with configurable permissions — from owner and manager to operator, employee and viewer." },
  { icon: Download, title: "Reports & exports", text: "Daily to annual reports, CSV and Excel exports, and print-ready PDF reports." },
];

function Features() {
  return (
    <section id="features" className="relative bg-muted/40 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Features"
          title="Everything an attendance workflow needs"
          description="Not a static dashboard — every button, form, filter and report is wired to the database."
        />
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURE_CARDS.map((f, i) => (
            <Reveal key={f.title} delay={(i % 4) * 80}>
              <div className="h-full rounded-2xl border border-border bg-card p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
                <f.icon className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                <h3 className="mt-3.5 font-display text-sm font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function AnalyticsPreview() {
  const bars = [
    { label: "Week 1", present: 88, absent: 8 },
    { label: "Week 2", present: 91, absent: 6 },
    { label: "Week 3", present: 84, absent: 11 },
    { label: "Week 4", present: 94, absent: 5 },
    { label: "Week 5", present: 90, absent: 7 },
    { label: "Week 6", present: 93, absent: 4 },
  ];
  const reports = ["Daily", "Weekly", "Monthly", "Individual", "Group", "Department", "Shift", "Late arrivals", "Absence", "Working hours", "Overtime", "Leave"];
  return (
    <section id="analytics" className="py-20 sm:py-28">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
        <Reveal>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-600 dark:text-emerald-400">Analytics & reports</p>
          <h2 className="mt-3 text-balance font-display text-3xl font-bold tracking-tight sm:text-4xl">
            Numbers you can act on, not decoration
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Every chart is calculated from real attendance records. Filter by date range, group or person, then export to CSV, Excel or print a PDF.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            {reports.map((r) => (
              <span key={r} className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground/80">
                {r}
              </span>
            ))}
          </div>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/register">
              <Button>
                Start tracking free <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <a href="#pricing" className="inline-flex">
              <Button variant="outline">See plans</Button>
            </a>
          </div>
        </Reveal>
        <Reveal delay={120}>
          <div className="relative rounded-3xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">Attendance overview</p>
                <p className="font-display text-base font-semibold">Last 6 weeks</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <Zap className="h-3 w-3" /> 90.0% average
              </span>
            </div>
            <div className="mt-8 flex h-56 items-end gap-4">
              {bars.map((b, i) => (
                <div key={b.label} className="flex h-full flex-1 flex-col justify-end gap-1.5">
                  <div className="flex h-full items-end gap-1">
                    <div
                      className="w-full rounded-t-lg bg-gradient-to-t from-emerald-600 to-emerald-400"
                      style={{ height: `${b.present}%`, animation: `fade-up 0.9s cubic-bezier(0.16,1,0.3,1) ${i * 90}ms both` }}
                    />
                    <div
                      className="w-1/2 rounded-t-lg bg-rose-400/70"
                      style={{ height: `${b.absent * 2.2}%`, animation: `fade-up 0.9s cubic-bezier(0.16,1,0.3,1) ${i * 90 + 120}ms both` }}
                    />
                  </div>
                  <p className="text-center text-[10px] text-muted-foreground">{b.label}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex items-center gap-5 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Present</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-rose-400" /> Absent</span>
              <span className="ml-auto">Computed from attendance records</span>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

const SECURITY = [
  { icon: Lock, title: "Hashed passwords & PINs", text: "Passwords and attendance PINs are stored with bcrypt hashing and a server-side pepper. Secrets stay in environment variables." },
  { icon: ShieldCheck, title: "Organization-level isolation", text: "Every record carries an organization ID. Every query is scoped to your active organization and role." },
  { icon: ScanFace, title: "Role-based access control", text: "Ten roles with configurable permissions. Sensitive actions are checked on the server, never only in the UI." },
  { icon: Clock, title: "Rate limiting & audit logs", text: "Login, PIN and check-in endpoints are rate limited. Attendance edits, role changes and exports are logged." },
];

function Security() {
  return (
    <section id="security" className="relative bg-muted/40 py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Security"
          title="Built to protect attendance records"
          description="Attendance data is sensitive. Attendly treats it that way on every request."
        />
        <div className="mt-12 grid gap-4 sm:grid-cols-2">
          {SECURITY.map((s, i) => (
            <Reveal key={s.title} delay={(i % 2) * 100}>
              <div className="flex h-full gap-4 rounded-2xl border border-border bg-card p-5">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                  <s.icon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-base font-semibold">{s.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function formatPrice(cents: number, cycle: "monthly" | "yearly") {
  if (cents <= 0) return "$0";
  return `$${(cycle === "yearly" ? cents / 100 / 12 : cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

function Pricing({ plans }: { plans: PublicPlan[] }) {
  const [cycle, setCycle] = React.useState<"monthly" | "yearly">("monthly");
  return (
    <section id="pricing" className="py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Pricing"
          title="Simple plans that grow with you"
          description="Start free. Upgrade when you need advanced methods, multiple branches or enterprise administration."
        />
        <Reveal className="mt-8 flex justify-center">
          <div className="inline-flex items-center rounded-full border border-border bg-card p-1">
            <button
              type="button"
              onClick={() => setCycle("monthly")}
              className={cn("rounded-full px-4 py-1.5 text-sm font-medium transition-colors", cycle === "monthly" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setCycle("yearly")}
              className={cn("inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors", cycle === "yearly" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              Yearly <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold", cycle === "yearly" ? "bg-primary-foreground/20" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300")}>2 months free</span>
            </button>
          </div>
        </Reveal>
        <div className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {(plans.length ? plans : FALLBACK_PLANS).map((plan, i) => {
            const popular = plan.slug === "pro";
            const enterprise = plan.slug === "enterprise";
            const price = cycle === "yearly" ? plan.priceYearly : plan.priceMonthly;
            return (
              <Reveal key={plan.id} delay={i * 80}>
                <div
                  className={cn(
                    "relative flex h-full flex-col rounded-2xl border bg-card p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl",
                    popular ? "border-primary shadow-lg shadow-emerald-600/10 ring-1 ring-primary" : "border-border",
                  )}
                >
                  {popular ? (
                    <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-primary-foreground shadow">
                      Most popular
                    </span>
                  ) : null}
                  <h3 className="font-display text-lg font-semibold">{plan.name}</h3>
                  <p className="mt-1 min-h-[40px] text-[13px] leading-relaxed text-muted-foreground">{plan.description}</p>
                  <div className="mt-5 flex items-end gap-1">
                    {enterprise ? (
                      <span className="font-display text-4xl font-bold tracking-tight">Custom</span>
                    ) : (
                      <>
                        <span className="font-display text-4xl font-bold tracking-tight">{formatPrice(price, cycle)}</span>
                        <span className="pb-1 text-sm text-muted-foreground">/month</span>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {enterprise ? "Tailored limits and integrations" : price > 0 ? (cycle === "yearly" ? `Billed $${(plan.priceYearly / 100).toFixed(0)} yearly` : "Billed monthly") : "Free forever"}
                  </p>
                  <ul className="mt-5 flex-1 space-y-2.5 text-[13px]">
                    <li className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      <span>
                        {plan.limits?.maxPeople === -1
                          ? "Unlimited people"
                          : plan.limits?.maxPeople
                            ? `Up to ${plan.limits.maxPeople.toLocaleString()} people`
                            : "People included"}
                      </span>
                    </li>
                    {plan.features
                      .filter((f): f is FeatureKey => f in FEATURE_LABELS)
                      .sort((a, b) => FEATURE_ORDER.indexOf(a) - FEATURE_ORDER.indexOf(b))
                      .slice(0, 9)
                      .map((f) => (
                        <li key={f} className="flex items-start gap-2">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                          <span>{FEATURE_LABELS[f].label}</span>
                        </li>
                      ))}
                  </ul>
                  <div className="mt-6">
                    {enterprise ? (
                      <a href={`mailto:${CONTACT_EMAIL}?subject=Attendly%20Enterprise`}>
                        <Button variant="outline" className="w-full">Contact sales</Button>
                      </a>
                    ) : (
                      <Link href="/register">
                        <Button variant={popular ? "default" : "outline"} className="w-full">
                          {plan.slug === "free" ? "Start free" : `Start with ${plan.name}`}
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Online payments are handled by Stripe when configured. Plan limits are configurable by platform administrators.
        </p>
      </div>
    </section>
  );
}

const FEATURE_ORDER: string[] = [
  "manual_attendance", "qr_attendance", "pin_attendance", "self_service", "leave_management", "shifts_scheduling",
  "overtime_tracking", "attendance_import", "exports", "office_suite", "education_suite", "event_suite",
  "location_attendance", "biometric", "custom_fields", "custom_roles", "multi_branch", "audit_logs",
  "advanced_reports", "pdf_reports", "api_access", "notifications", "remote_work",
];

const FALLBACK_PLANS: PublicPlan[] = [
  { id: "free", name: "Free", slug: "free", description: "For small teams getting started with attendance.", priceMonthly: 0, priceYearly: 0, limits: { maxPeople: 25 }, features: ["manual_attendance", "notifications"] },
  { id: "pro", name: "Pro", slug: "pro", description: "Advanced attendance methods, leave, shifts and exports.", priceMonthly: 1900, priceYearly: 19000, limits: { maxPeople: 250 }, features: ["manual_attendance", "qr_attendance", "pin_attendance", "self_service", "leave_management", "shifts_scheduling", "overtime_tracking", "attendance_import", "exports"] },
  { id: "business", name: "Business", slug: "business", description: "Multiple branches, custom roles, geofencing and advanced analytics.", priceMonthly: 7900, priceYearly: 79000, limits: { maxPeople: 2500 }, features: ["manual_attendance", "qr_attendance", "pin_attendance", "self_service", "leave_management", "shifts_scheduling", "overtime_tracking", "attendance_import", "exports", "location_attendance", "biometric", "custom_roles", "multi_branch", "audit_logs", "advanced_reports", "pdf_reports", "api_access"] },
  { id: "enterprise", name: "Enterprise", slug: "enterprise", description: "Custom limits, enterprise integrations and dedicated administration.", priceMonthly: 0, priceYearly: 0, limits: { maxPeople: -1 }, features: ["manual_attendance", "qr_attendance", "pin_attendance", "self_service", "leave_management", "shifts_scheduling", "overtime_tracking", "attendance_import", "exports", "location_attendance", "biometric", "custom_fields", "custom_roles", "multi_branch", "audit_logs", "advanced_reports", "pdf_reports", "api_access"] },
];

const FAQS = [
  { q: "How is Attendly different from a school attendance app?", a: "Attendly is universal. When you register you pick your organization type — school, office, hospital, factory, event, sports club, NGO, government, coaching center, restaurant or something else. Attendly configures the dashboard, terminology, default groups, features, working hours and leave types for that type. You can rename and customize everything later." },
  { q: "Which attendance methods are included?", a: "Manual registers, QR code check-in, PIN kiosk, self-service check-in/out with breaks, optional GPS/geofenced check-in, CSV and Excel import, and a biometric device webhook with per-device API keys. Available methods depend on your plan and organization settings." },
  { q: "How does QR attendance work?", a: "Create a session (for example an event, class period or daily kiosk). Attendly generates a unique QR code and a check-in link. People scan the code, enter their ID, and the system marks them present — late if the session is past the late time. The same person cannot check in twice, and you can set an expiry or close the session any time." },
  { q: "Does Attendly work for multiple organizations?", a: "Yes. One login can belong to several organizations with different roles in each. Each organization has its own people, groups, attendance records, leave, reports, settings and subscription. Data is isolated by organization on every query." },
  { q: "Can people check in from their phone?", a: "Yes. Self-service check-in, QR check-in links and PIN kiosks all work in a mobile browser. If your organization turns on geofencing, the browser asks for location permission and Attendly explains why before collecting it." },
  { q: "How are payments handled?", a: "Plans and limits are fully configurable. When a Stripe key is configured, checkout and webhooks work with Stripe. Until then, billing stays off — there is no fake payment flow, and platform administrators can assign plans manually." },
];

function Faq() {
  const [open, setOpen] = React.useState<number | null>(0);
  return (
    <section id="faq" className="relative bg-muted/40 py-20 sm:py-28">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <SectionHeading eyebrow="FAQ" title="Questions, answered" />
        <div className="mt-10 space-y-3">
          {FAQS.map((f, i) => {
            const isOpen = open === i;
            return (
              <Reveal key={f.q} delay={i * 50}>
                <div className="overflow-hidden rounded-2xl border border-border bg-card">
                  <button
                    type="button"
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                    aria-expanded={isOpen}
                  >
                    <span className="font-display text-sm font-semibold sm:text-[15px]">{f.q}</span>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-300", isOpen && "rotate-180")} />
                  </button>
                  <div className={cn("grid transition-all duration-300", isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                    <div className="overflow-hidden">
                      <p className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
                    </div>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <Reveal>
          <div className="bg-gradient-green animate-gradient-x relative overflow-hidden rounded-3xl px-6 py-14 text-center text-white shadow-2xl shadow-emerald-900/20 sm:px-12">
            <div className="pointer-events-none absolute -left-10 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl" />
            <div className="pointer-events-none absolute -bottom-20 -right-10 h-64 w-64 rounded-full bg-black/10 blur-2xl" />
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/80">Get started today</p>
            <h2 className="mx-auto mt-3 max-w-2xl text-balance font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Ready to bring every attendance workflow into one place?
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-balance text-sm text-white/85 sm:text-base">
              Create your workspace, choose your organization type, and start marking attendance in minutes.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link href="/register">
                <Button size="lg" className="group w-full bg-white text-emerald-800 hover:bg-white/90 sm:w-auto">
                  Start Now <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </Button>
              </Link>
              <a href={`mailto:${CONTACT_EMAIL}`}>
                <Button size="lg" variant="outline" className="w-full border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto">
                  <Mail className="h-4 w-4" /> Talk to us
                </Button>
              </a>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-8">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-muted-foreground">
            One attendance platform for every organization. Attendance, people, leave and productivity in one place.
          </p>
          <a href={`mailto:${CONTACT_EMAIL}`} className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-400">
            <Mail className="h-4 w-4" /> {CONTACT_EMAIL}
          </a>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Product</p>
          <ul className="mt-3 space-y-2 text-sm text-foreground/75">
            <li><a href="#product" className="hover:text-primary">Overview</a></li>
            <li><a href="#methods" className="hover:text-primary">Attendance methods</a></li>
            <li><a href="#features" className="hover:text-primary">Features</a></li>
            <li><a href="#analytics" className="hover:text-primary">Reports</a></li>
            <li><a href="#pricing" className="hover:text-primary">Pricing</a></li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Industries</p>
          <ul className="mt-3 space-y-2 text-sm text-foreground/75">
            <li><a href="#industries" className="hover:text-primary">Schools & colleges</a></li>
            <li><a href="#industries" className="hover:text-primary">Offices & startups</a></li>
            <li><a href="#industries" className="hover:text-primary">Hospitals & clinics</a></li>
            <li><a href="#industries" className="hover:text-primary">Factories & events</a></li>
            <li><a href="#industries" className="hover:text-primary">NGOs & government</a></li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Get started</p>
          <ul className="mt-3 space-y-2 text-sm text-foreground/75">
            <li><Link href="/register" className="hover:text-primary">Create an account</Link></li>
            <li><Link href="/login" className="hover:text-primary">Sign in</Link></li>
            <li><Link href="/checkin" className="hover:text-primary">PIN check-in kiosk</Link></li>
            <li><a href="#security" className="hover:text-primary">Security</a></li>
            <li><a href="#faq" className="hover:text-primary">FAQ</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:px-6 lg:px-8">
          <p>© {new Date().getFullYear()} Attendly. All rights reserved.</p>
          <p>Light & dark mode · No purple gradients · Built with care.</p>
        </div>
      </div>
    </footer>
  );
}

export function LandingContent({ plans }: { plans: PublicPlan[] }) {
  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      <Header />
      <main>
        <Hero />
        <ProductPreview />
        <Industries />
        <Methods />
        <Features />
        <AnalyticsPreview />
        <Security />
        <Pricing plans={plans} />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
