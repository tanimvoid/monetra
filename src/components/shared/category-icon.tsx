"use client";

import {
  Utensils,
  Car,
  Home,
  ShoppingBag,
  HeartPulse,
  GraduationCap,
  Film,
  Sparkles,
  Users,
  Plane,
  Landmark,
  Briefcase,
  CircleDot,
  Wallet,
  Laptop,
  Building2,
  FileCheck2,
  TrendingUp,
  Percent,
  Gift,
  RotateCcw,
  PlusCircle,
  Coffee,
  Smartphone,
  Zap,
  Shield,
  Truck,
  Package,
  Wifi,
  ArrowLeftRight,
  type LucideIcon,
} from "lucide-react";

const ICON_MAP: Record<string, LucideIcon> = {
  Utensils,
  Car,
  Home,
  ShoppingBag,
  HeartPulse,
  GraduationCap,
  Film,
  Sparkles,
  Users,
  Plane,
  Landmark,
  Briefcase,
  CircleDot,
  Wallet,
  Laptop,
  Building2,
  FileCheck2,
  TrendingUp,
  Percent,
  Gift,
  RotateCcw,
  PlusCircle,
  Coffee,
  Smartphone,
  Zap,
  Shield,
  Truck,
  Package,
  Wifi,
  ArrowLeftRight,
};

export function CategoryIcon({
  name,
  className = "size-4",
  style,
}: {
  name?: string | null;
  className?: string;
  style?: React.CSSProperties;
}) {
  const Icon = (name && ICON_MAP[name]) || CircleDot;
  return <Icon className={className} style={style} />;
}
