import {
  ClipboardList,
  FolderOpen,
  History,
  LayoutDashboard,
  PlayCircle,
  ScanSearch,
  Sparkles,
  Settings,
  ShieldCheck,
  TriangleAlert,
  Users,
  type LucideIcon,
} from "lucide-react";

export type NavCountKey = "openDefects" | "awaitingVerification" | "coordinator";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  count?: NavCountKey;
}

export const NAV_SECTIONS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Overview",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/demo", label: "Guided demo", icon: PlayCircle },
    ],
  },
  {
    title: "Inspect",
    items: [
      { href: "/inspections", label: "Inspections", icon: ScanSearch },
      { href: "/defects", label: "Defects & evidence", icon: TriangleAlert },
    ],
  },
  {
    title: "Repair",
    items: [
      { href: "/coordinator", label: "Coordinator", icon: Sparkles, count: "coordinator" },
      { href: "/punch-list", label: "Punch list", icon: ClipboardList, count: "openDefects" },
      { href: "/contractors", label: "Contractors", icon: Users },
      { href: "/verification", label: "Verification", icon: ShieldCheck, count: "awaitingVerification" },
    ],
  },
  {
    title: "Records",
    items: [
      { href: "/projects", label: "Project records", icon: FolderOpen },
      { href: "/audit", label: "Inspection journal", icon: History },
      { href: "/settings", label: "Settings & AI", icon: Settings },
    ],
  },
];
