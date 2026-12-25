import {
  BookOpen,
  Building2,
  Factory,
  GraduationCap,
  HeartHandshake,
  Landmark,
  Layers,
  Library,
  Stethoscope,
  Ticket,
  Trophy,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  GraduationCap,
  Library,
  Building2,
  Stethoscope,
  Factory,
  Ticket,
  Trophy,
  HeartHandshake,
  Landmark,
  BookOpen,
  UtensilsCrossed,
  Layers,
};

export function OrgIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Layers;
  return <Icon className={className} aria-hidden />;
}
