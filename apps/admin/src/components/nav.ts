import type { Me } from "@nav/contracts";
import {
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Flag,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Map as MapIcon,
  Megaphone,
  MessageSquareWarning,
  Network,
  ScrollText,
  ShieldCheck,
  Soup,
  Users,
  UsersRound,
  Wrench,
  Briefcase,
  Factory,
  ListChecks,
  type LucideIcon,
} from "lucide-react";
import { can, type Capability } from "@/lib/permissions";

export type NavItem = { href: string; label: string; icon: LucideIcon; cap?: Capability; keywords?: string };
export type NavGroup = { label: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  {
    label: "",
    items: [{ href: "/", label: "Overview", icon: LayoutDashboard, keywords: "home dashboard stats" }],
  },
  {
    label: "People & campus",
    items: [
      { href: "/users", label: "People", icon: Users, cap: "people", keywords: "users students faculty roles import" },
      { href: "/org", label: "Organisation", icon: Network, cap: "org", keywords: "departments programmes batches sections" },
      { href: "/map", label: "Buildings & rooms", icon: MapIcon, cap: "org", keywords: "map building room" },
    ],
  },
  {
    label: "Academics",
    items: [
      { href: "/courses", label: "Courses", icon: BookOpen, cap: "academics" },
      { href: "/offerings", label: "Offerings", icon: GraduationCap, cap: "academics", keywords: "roster marks grades assessments" },
      { href: "/timetable", label: "Timetable", icon: CalendarClock, cap: "timetable", keywords: "slots schedule exceptions" },
      { href: "/exams", label: "Exam seating", icon: ClipboardCheck, cap: "exams" },
    ],
  },
  {
    label: "Communication",
    items: [
      { href: "/notices", label: "Notices", icon: Megaphone, cap: "notices", keywords: "announcements circular" },
      { href: "/events", label: "Events", icon: CalendarDays, cap: "events", keywords: "check-in tickets certificates" },
      { href: "/clubs", label: "Clubs", icon: UsersRound, cap: "clubs", keywords: "members recruitment forms" },
      { href: "/moderation", label: "Moderation", icon: Flag, cap: "moderation", keywords: "reports community channels" },
    ],
  },
  {
    label: "Services",
    items: [
      { href: "/placement", label: "Placement drives", icon: Briefcase, cap: "placement", keywords: "companies applications" },
      { href: "/placement/companies", label: "Companies", icon: Factory, cap: "placement" },
      { href: "/requests", label: "Requests", icon: ClipboardList, cap: "requests", keywords: "approvals bonafide noc" },
      { href: "/requests/types", label: "Request types", icon: ListChecks, cap: "requestTypes" },
      { href: "/hostel/mess", label: "Mess menu", icon: Soup, cap: "hostel", keywords: "food meals" },
      { href: "/hostel/complaints", label: "Hostel complaints", icon: Wrench, cap: "hostel" },
      { href: "/grievances", label: "Grievances", icon: MessageSquareWarning, cap: "grievances" },
    ],
  },
  {
    label: "System",
    items: [
      { href: "/ai", label: "AI knowledge", icon: Bot, cap: "ai", keywords: "sources assistant index" },
      { href: "/security/keys", label: "Signing keys", icon: KeyRound, cap: "security" },
      { href: "/security/audit", label: "Audit log", icon: ScrollText, cap: "security", keywords: "history activity" },
      { href: "/verify", label: "Verify a document", icon: ShieldCheck, keywords: "signature qr" },
    ],
  },
];

export function visibleNav(me: Me): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => !i.cap || can[i.cap](me)) })).filter((g) => g.items.length > 0);
}

export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (pathname === href) return true;
  // "/placement" must not light up for "/placement/companies"; "/requests" not for "/requests/types".
  const all = NAV.flatMap((g) => g.items.map((i) => i.href));
  const longer = all.filter((h) => h !== href && h.startsWith(href + "/") && (pathname === h || pathname.startsWith(h + "/")));
  if (longer.length) return false;
  return pathname.startsWith(href + "/");
}

