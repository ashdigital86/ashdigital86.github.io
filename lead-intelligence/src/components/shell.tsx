"use client";
import { Building2, ChevronsLeft, ChevronsRight, FileUp, LayoutDashboard, LogOut, Menu, Moon, Radar, Settings, ShieldCheck, Sun, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { cx } from "./ui";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/discover", label: "Discover leads", icon: Radar },
  { href: "/leads", label: "Lead directory", icon: Building2 },
  { href: "/import", label: "Import CSV", icon: FileUp },
  { href: "/compliance", label: "Compliance", icon: ShieldCheck },
  { href: "/settings", label: "Settings", icon: Settings, admin: true },
  { href: "/team", label: "Team", icon: Users, admin: true },
];

function Logo({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand text-[13px] font-bold text-brand-fg">SS</div>
      {!collapsed && (
        <div className="leading-tight">
          <div className="text-[13px] font-semibold">SmartSpace</div>
          <div className="text-[11px] text-muted">Lead Engine</div>
        </div>
      )}
    </div>
  );
}

export function Shell({ user, mode, children }: { user: { fullName: string; role: string }; mode: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setCollapsed(localStorage.getItem("ss_sidebar") === "collapsed");
  }, []);
  useEffect(() => setMobileOpen(false), [pathname]);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    localStorage.setItem("ss_sidebar", next ? "collapsed" : "open");
  };
  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  };
  const items = NAV.filter((n) => !n.admin || user.role === "admin" || (n.href === "/team" && user.role === "manager"));

  const nav = (isCollapsed: boolean) => (
    <nav className="flex flex-1 flex-col gap-0.5 px-2">
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            title={isCollapsed ? label : undefined}
            className={cx(
              "flex h-9 items-center gap-3 rounded-md px-2.5 text-sm transition-colors",
              active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-surface-2 hover:text-ink",
            )}
          >
            <Icon className="size-[18px] shrink-0" strokeWidth={1.8} />
            {!isCollapsed && label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className={cx("sticky top-0 hidden h-screen shrink-0 flex-col border-r border-line bg-surface py-4 transition-[width] md:flex", collapsed ? "w-[60px]" : "w-60")}>
        <div className={cx("mb-6 px-3.5", collapsed && "px-3.5")}><Logo collapsed={collapsed} /></div>
        {nav(collapsed)}
        <div className="mt-auto px-2">
          <button onClick={toggle} className="flex h-9 w-full items-center gap-3 rounded-md px-2.5 text-sm text-muted hover:bg-surface-2" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            {collapsed ? <ChevronsRight className="size-[18px]" /> : <><ChevronsLeft className="size-[18px]" /> Collapse</>}
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="animate-in absolute inset-y-0 left-0 flex w-64 flex-col bg-surface py-4">
            <div className="mb-6 flex items-center justify-between px-3.5">
              <Logo collapsed={false} />
              <button onClick={() => setMobileOpen(false)} aria-label="Close menu" className="p-1 text-muted"><X className="size-5" /></button>
            </div>
            {nav(false)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/85 px-4 backdrop-blur md:px-6">
          <button className="md:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu className="size-5" /></button>
          <div className="text-sm text-muted">
            <span className="hidden sm:inline">One team. One number. The whole building.</span>
          </div>
          <div className="ml-auto flex items-center gap-1">
            {mode === "development" && (
              <span className="mr-2 rounded-full border border-warm/40 bg-warm-soft px-2 py-0.5 text-xs font-medium text-warm">Development mode</span>
            )}
            <button
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              className="grid size-9 place-items-center rounded-md text-muted hover:bg-surface-2"
              aria-label="Toggle dark mode"
            >
              {mounted && resolvedTheme === "dark" ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
            </button>
            <div className="ml-2 hidden text-right leading-tight sm:block">
              <div className="text-[13px] font-medium">{user.fullName}</div>
              <div className="text-[11px] capitalize text-muted">{user.role}</div>
            </div>
            <button onClick={logout} className="ml-1 grid size-9 place-items-center rounded-md text-muted hover:bg-surface-2" aria-label="Sign out" title="Sign out">
              <LogOut className="size-[18px]" />
            </button>
          </div>
        </header>
        <main className="animate-in mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
