import Link from "next/link";
import { Logo } from "@/components/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-accent/40">
      <div className="mx-auto flex min-h-screen max-w-6xl items-center justify-center px-4 py-10">
        <div className="grid w-full gap-8 lg:grid-cols-2">
          <div className="hidden flex-col justify-between rounded-3xl border border-border bg-card/60 p-10 shadow-sm lg:flex">
            <Logo href="/" subtitle="Attendance platform" />
            <div className="space-y-4">
              <h1 className="font-display text-3xl font-bold tracking-tight">
                One Attendance Platform. Every Organization.
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                From classrooms to corporate offices, manage people, attendance, leave and
                productivity with one powerful platform.
              </p>
            </div>
            <p className="text-xs text-muted-foreground">Contact: jaorawalamuaddal7@gmail.com</p>
          </div>
          <div className="flex items-center justify-center">
            <div className="w-full max-w-md">{children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}