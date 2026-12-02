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
  /** Position in the core workflow (1–5), shown in the sidebar. */
  step?: number;
}

/** The core workflow, in order: upload video → detect defects → punch list → coordinate → verify. */
export const WORKFLOW: NavItem[] = [
  { href: "/inspections", label: "Upload video", icon: ScanSearch, step: 1 },
  { href: "/defects", label: "Detected defects", icon: TriangleAlert, step: 2 },
  { href: "/punch-list", label: "Punch list", icon: ClipboardList, count: "openDefects", step: 3 },
  { href: "/coordinator", label: "Coordinate repairs", icon: Sparkles, count: "coordinator", step: 4 },
  { href: "/verification", label: "Verify fixes", icon: ShieldCheck, count: "awaitingVerification", step: 5 },
];

export const NAV_SECTIONS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Overview",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/demo", label: "Guided demo", icon: PlayCircle },
    ],
  },
  { title: "Workflow", items: WORKFLOW },
  {
    title: "Records",
    items: [
      { href: "/projects", label: "Project records", icon: FolderOpen },
      { href: "/audit", label: "Inspection journal", icon: History },
      { href: "/contractors", label: "Contractors", icon: Users },
      { href: "/settings", label: "Settings & AI", icon: Settings },
    ],
  },
];
