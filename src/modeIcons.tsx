import {
  BookOpen, Brain, Briefcase, Car, Code, Coffee, Crosshair, Dumbbell, Film, Flame, Gamepad2,
  GraduationCap, Headphones, Heart, Laptop, Leaf, Mic, Moon, Music, Palette, PenLine, Plane,
  Sparkles, Sun, Swords, Target, Tv, Utensils, Zap, type LucideIcon,
} from "lucide-react";

/** Icons a mode can use. They draw in the notch's text colour, so they match any theme. */
export const MODE_ICONS: Record<string, LucideIcon> = {
  book: BookOpen, grad: GraduationCap, brain: Brain, pen: PenLine, laptop: Laptop, code: Code,
  briefcase: Briefcase, gamepad: Gamepad2, crosshair: Crosshair, swords: Swords, target: Target,
  headphones: Headphones, music: Music, mic: Mic, film: Film, tv: Tv, palette: Palette,
  dumbbell: Dumbbell, flame: Flame, zap: Zap, leaf: Leaf, coffee: Coffee, utensils: Utensils,
  moon: Moon, sun: Sun, heart: Heart, sparkles: Sparkles, car: Car, plane: Plane,
};

export function ModeIcon({ icon, size = 14, strokeWidth = 2 }: { icon: string; size?: number; strokeWidth?: number }) {
  const Icon = MODE_ICONS[icon] ?? Sparkles;
  return <Icon size={size} strokeWidth={strokeWidth} />;
}

export type ModeApp = { name: string; path: string; args?: string | null; executable?: string | null };

export type Mode = {
  id: string;
  name: string;
  icon: string;
  aliases: string[];
  dnd: boolean;
  apps: ModeApp[];
  links: string[];
  closeApps: ModeApp[];
  volume: number | null;
  brightness: number | null;
  endAfterMinutes: number | null;
  endCloseApps: boolean;
  endRevert: boolean;
};

export type ActiveMode = { id: string; name: string; icon: string; startedAt: number; endsAt?: number | null };

export const modeLabel = (name: string) => (/mode$/i.test(name.trim()) ? name.trim() : `${name.trim()} mode`);
