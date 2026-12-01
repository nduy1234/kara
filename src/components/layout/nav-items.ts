import {
  ClipboardList,
  History,
  LayoutDashboard,
  ScanSearch,
  Settings,
  ShieldCheck,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Executive Dashboard", icon: LayoutDashboard },
  { href: "/inspections", label: "AI Video Inspection", icon: ScanSearch },
  { href: "/defects", label: "Defects & Evidence", icon: TriangleAlert },
  { href: "/punch-list", label: "Punch List", icon: ClipboardList },
  { href: "/contractors", label: "Contractors", icon: Users },
  { href: "/verification", label: "Repair Verification", icon: ShieldCheck },
  { href: "/audit", label: "History & Audit", icon: History },
  { href: "/settings", label: "Settings & AI", icon: Settings },
];
