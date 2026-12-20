"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Swords, MessageCircle, User, Trophy, Users } from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard",     icon: LayoutDashboard, label: "Home" },
  { href: "/quests",        icon: Swords,          label: "Quests" },
  { href: "/chat",          icon: MessageCircle,   label: "Log" },
  { href: "/achievements",  icon: Trophy,          label: "Awards" },
  { href: "/social",        icon: Users,           label: "Social",  badge: true },
  { href: "/profile",       icon: User,            label: "Profile" },
];

// Will be driven by real notification count once backend social API exists.
const UNREAD_SOCIAL = 2;

export function Nav() {
  const pathname = usePathname();

  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 flex items-center justify-around px-1 pb-safe"
      style={{
        background: "rgba(10,11,15,0.95)",
        backdropFilter: "blur(16px)",
        borderTop: "1px solid rgba(212,175,55,0.12)",
        height: 64,
      }}
    >
      {NAV_ITEMS.map(({ href, icon: Icon, label, badge }) => {
        const active = pathname === href || pathname.startsWith(href + "/");
        return (
          <Link
            key={href}
            href={href}
            className="relative flex flex-col items-center gap-1 px-2 py-2 rounded-xl transition-all"
            style={{ color: active ? "#D4AF37" : "#8A8FA8" }}
          >
            <div className="relative">
              <Icon size={20} strokeWidth={active ? 2.5 : 1.8} />
              {badge && UNREAD_SOCIAL > 0 && !active && (
                <span
                  className="absolute -top-1 -right-1 flex items-center justify-center rounded-full text-white font-bold"
                  style={{
                    background: "#22C55E",
                    fontSize: 9,
                    minWidth: 14,
                    height: 14,
                    padding: "0 3px",
                  }}
                >
                  {UNREAD_SOCIAL}
                </span>
              )}
            </div>
            <span className="text-xs font-medium tracking-wide">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
