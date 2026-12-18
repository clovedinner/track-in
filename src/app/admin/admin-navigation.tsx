"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore, useState, type ReactNode } from "react";

import { adminNavigationGroups, isAdminNavigationActive } from "@/lib/admin/navigation";
import SignOutButton from "@/app/admin/sign-out-button";
import TimezoneSelector from "@/app/admin/timezone-selector";

const SIDEBAR_STORAGE_KEY = "trakio_sidebar_collapsed";
const sidebarListeners = new Set<() => void>();
let fallbackCollapsed = false;

function subscribeSidebar(listener: () => void): () => void {
  sidebarListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === SIDEBAR_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    sidebarListeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function getSidebarSnapshot(): boolean {
  try {
    const stored = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    return stored === null ? fallbackCollapsed : stored === "1";
  } catch {
    return fallbackCollapsed;
  }
}

function getSidebarServerSnapshot(): boolean {
  return false;
}

function writeSidebarCollapsed(next: boolean): void {
  fallbackCollapsed = next;
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
  } catch {
    // Ignore storage failures in restricted browser modes.
  }
  for (const listener of sidebarListeners) listener();
}

function NavIcon({ href }: { href: string }) {
  const shared = {
    "aria-hidden": true as const,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "square" as const,
    strokeLinejoin: "miter" as const,
    className: "h-4 w-4 shrink-0",
  };

  switch (href) {
    case "/admin/dashboard":
      return (
        <svg {...shared}>
          <rect x="2" y="2" width="5" height="5" />
          <rect x="9" y="2" width="5" height="5" />
          <rect x="2" y="9" width="5" height="5" />
          <rect x="9" y="9" width="5" height="5" />
        </svg>
      );
    case "/admin/campaigns":
      return (
        <svg {...shared}>
          <circle cx="8" cy="8" r="5.5" />
          <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
          <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2" />
        </svg>
      );
    case "/admin/conversions":
      return (
        <svg {...shared}>
          <rect x="2" y="2" width="12" height="12" />
          <path d="m5 8 2 2 4-4" />
        </svg>
      );
    case "/admin/traffic-sources":
      return (
        <svg {...shared}>
          <circle cx="3.5" cy="8" r="1.75" />
          <circle cx="12.5" cy="3.5" r="1.75" />
          <circle cx="12.5" cy="12.5" r="1.75" />
          <path d="M5.2 7.2 10.8 4.3M5.2 8.8l5.6 2.9" />
        </svg>
      );
    case "/admin/offers":
      return (
        <svg {...shared}>
          <path d="M2 2h6l6 6-6 6-6-6V2Z" />
          <circle cx="5.5" cy="5.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      );
    case "/admin/custom-conversions":
      return (
        <svg {...shared}>
          <path d="M2 4h12M2 8h12M2 12h12" />
          <rect x="4" y="2.5" width="2.5" height="3" fill="currentColor" stroke="none" />
          <rect x="9.5" y="6.5" width="2.5" height="3" fill="currentColor" stroke="none" />
          <rect x="5.5" y="10.5" width="2.5" height="3" fill="currentColor" stroke="none" />
        </svg>
      );
    default:
      return (
        <svg {...shared}>
          <rect x="3" y="3" width="10" height="10" />
        </svg>
      );
  }
}

function ProfileIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="square"
      strokeLinejoin="miter"
      className="h-4 w-4 shrink-0"
    >
      <circle cx="8" cy="5.25" r="2.75" />
      <path d="M2.5 14c.6-2.5 2.7-4 5.5-4s4.9 1.5 5.5 4" />
    </svg>
  );
}

function CollapseChevron({ collapsed }: { collapsed: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="square"
      strokeLinejoin="miter"
      className="h-3.5 w-3.5"
    >
      {collapsed ? (
        <>
          <path d="m4.5 4 4 4-4 4" />
          <path d="m9 4 4 4-4 4" />
        </>
      ) : (
        <>
          <path d="m11.5 4-4 4 4 4" />
          <path d="m7 4-4 4 4 4" />
        </>
      )}
    </svg>
  );
}

function getBreadcrumb(pathname: string): { group: string; label: string } {
  if (pathname === "/admin/campaigns/new") {
    return { group: "Monitor", label: "New campaign" };
  }
  if (/^\/admin\/campaigns\/[^/]+\/setup\/?$/.test(pathname)) {
    return { group: "Monitor", label: "Campaign setup" };
  }
  if (/^\/admin\/campaigns\/[^/]+\/?$/.test(pathname)) {
    return { group: "Monitor", label: "Campaign detail" };
  }
  if (/^\/admin\/traffic-sources\/[^/]+\/edit\/?$/.test(pathname)) {
    return { group: "Configure", label: "Edit traffic source" };
  }
  if (/^\/admin\/traffic-sources\/[^/]+\/duplicate\/?$/.test(pathname)) {
    return { group: "Configure", label: "Duplicate traffic source" };
  }
  for (const group of adminNavigationGroups) {
    for (const item of group.items) {
      if (isAdminNavigationActive(item.href, pathname)) {
        return { group: group.label, label: item.label };
      }
    }
  }
  if (isAdminNavigationActive("/admin/delivery-health", pathname)) {
    return { group: "Monitor", label: "Postback delivery" };
  }
  if (isAdminNavigationActive("/admin/profile", pathname)) {
    return { group: "Account", label: "Profile" };
  }
  if (isAdminNavigationActive("/admin/subscribe", pathname)) {
    return { group: "Account", label: "Subscription" };
  }
  return { group: "Workspace", label: "Admin" };
}

function SidebarNavContent({
  activePathname,
  collapsed,
  userEmail,
  onNavigate,
}: {
  activePathname: string;
  collapsed: boolean;
  userEmail?: string;
  onNavigate?: () => void;
}) {
  const profileActive = isAdminNavigationActive("/admin/profile", activePathname);

  return (
    <>
      <nav aria-label="Private navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {adminNavigationGroups.map((group, groupIndex) => (
          <div
            key={group.id}
            className={groupIndex > 0 ? "border-t border-[#E0E0E0] pt-4" : ""}
          >
            {collapsed ? null : (
              <p className="mb-2 px-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#545454]">
                {group.label}
              </p>
            )}
            <ul className="space-y-1">
              {group.items.map((item) => {
                const active = isAdminNavigationActive(item.href, activePathname);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      title={collapsed ? item.label : undefined}
                      className={`flex min-h-10 items-center gap-2.5 border-2 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020] ${
                        collapsed ? "justify-center px-0" : "px-2.5 py-2"
                      } ${
                        active
                          ? "border-[#121212] bg-[#F0C020] font-bold text-[#121212] shadow-[2px_2px_0_#121212]"
                          : "border-transparent font-medium text-[#121212] hover:border-[#D4D4D4] hover:bg-[#F4F4F4]"
                      }`}
                    >
                      <NavIcon href={item.href} />
                      {collapsed ? null : <span className="truncate">{item.label}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="space-y-2 border-t-2 border-[#121212] bg-[#FAFAFA] p-3">
        <Link
          href="/admin/profile"
          onClick={onNavigate}
          aria-current={profileActive ? "page" : undefined}
          aria-label={collapsed ? "Profile" : undefined}
          title={collapsed ? (userEmail ? `Profile (${userEmail})` : "Profile") : undefined}
          className={`flex min-h-10 items-center gap-2.5 border-2 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020] ${
            collapsed ? "justify-center px-0" : "px-2.5 py-2"
          } ${
            profileActive
              ? "border-[#121212] bg-[#F0C020] font-bold text-[#121212] shadow-[2px_2px_0_#121212]"
              : "border-[#121212] bg-[#FFFFFF] font-semibold text-[#121212] shadow-[2px_2px_0_#121212] hover:bg-[#F0C020]"
          }`}
        >
          <ProfileIcon />
          {collapsed ? null : (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-bold uppercase tracking-[0.06em]">
                Profile
              </span>
              {userEmail ? (
                <span className="block truncate text-[11px] font-medium text-[#545454]">
                  {userEmail}
                </span>
              ) : null}
            </span>
          )}
        </Link>
        <SignOutButton compact={collapsed} />
      </div>
    </>
  );
}

export type AdminShellProps = {
  initialTimezone?: string;
  userEmail?: string;
  pathname?: string;
  children?: ReactNode;
};

export function AdminShell({
  initialTimezone = "UTC",
  userEmail,
  pathname,
  children,
}: AdminShellProps) {
  const currentPathname = usePathname();
  const activePathname = pathname ?? currentPathname ?? "";
  const collapsed = useSyncExternalStore(
    subscribeSidebar,
    getSidebarSnapshot,
    getSidebarServerSnapshot,
  );
  const [drawerOpenPathname, setDrawerOpenPathname] = useState<string | null>(null);
  const mobileOpen = drawerOpenPathname === activePathname;
  const breadcrumb = getBreadcrumb(activePathname);

  useEffect(() => {
    if (!mobileOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setDrawerOpenPathname(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen]);

  return (
    <div className="flex min-h-screen bg-[#F0F0F0] text-[#121212]">
      <aside
        aria-label="Workspace sidebar"
        className={`sticky top-0 hidden h-screen shrink-0 border-r-2 border-[#121212] bg-[#FFFFFF] transition-[width] duration-150 lg:flex lg:flex-col ${
          collapsed ? "w-[72px]" : "w-60"
        }`}
      >
        <div
          className={`flex h-14 shrink-0 items-center justify-between border-b-2 border-[#121212] ${
            collapsed ? "px-2" : "px-4"
          }`}
        >
          <Link
            href="/admin/dashboard"
            aria-label="Trakio dashboard"
            title="Trakio dashboard"
            className={`flex items-center gap-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020] ${
              collapsed
                ? "p-1"
                : "border-2 border-[#121212] bg-[#FFFFFF] px-2 py-1 shadow-[3px_3px_0_#121212] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
            }`}
          >
            {collapsed ? (
              <span className="grid grid-cols-2 place-items-center gap-0.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-[#D02020]" />
                <span className="h-2.5 w-2.5 bg-[#1040C0]" />
                <span className="col-span-2 h-0 w-0 border-x-[5px] border-b-[8px] border-x-transparent border-b-[#F0C020]" />
              </span>
            ) : (
              <>
                <span aria-hidden="true" className="h-3 w-3 rounded-full bg-[#D02020]" />
                <span aria-hidden="true" className="h-3 w-3 bg-[#1040C0]" />
                <span aria-hidden="true" className="h-0 w-0 border-x-[6px] border-b-[10px] border-x-transparent border-b-[#F0C020]" />
                <span className="ml-1 text-sm font-black tracking-tight">Trakio</span>
              </>
            )}
          </Link>

          <button
            type="button"
            onClick={() => writeSidebarCollapsed(!collapsed)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex h-7 w-7 shrink-0 items-center justify-center border-2 border-[#121212] bg-[#FFFFFF] text-[#121212] shadow-[2px_2px_0_#121212] transition hover:bg-[#F0C020] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0]"
          >
            <CollapseChevron collapsed={collapsed} />
          </button>
        </div>

        <SidebarNavContent
          activePathname={activePathname}
          collapsed={collapsed}
          userEmail={userEmail}
        />
      </aside>

      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation menu"
        >
          <div
            className="fixed inset-0 bg-[#121212]/60"
            aria-hidden="true"
            onClick={() => setDrawerOpenPathname(null)}
          />
          <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r-2 border-[#121212] bg-[#FFFFFF] shadow-[6px_0_0_#121212]">
            <div className="flex h-14 shrink-0 items-center justify-between border-b-2 border-[#121212] px-4">
              <Link
                href="/admin/dashboard"
                onClick={() => setDrawerOpenPathname(null)}
                aria-label="Trakio dashboard"
                className="flex items-center gap-1 border-2 border-[#121212] bg-[#FFFFFF] px-2 py-1 shadow-[3px_3px_0_#121212]"
              >
                <span aria-hidden="true" className="h-3 w-3 rounded-full bg-[#D02020]" />
                <span aria-hidden="true" className="h-3 w-3 bg-[#1040C0]" />
                <span aria-hidden="true" className="h-0 w-0 border-x-[6px] border-b-[10px] border-x-transparent border-b-[#F0C020]" />
                <span className="ml-1 text-sm font-black tracking-tight">Trakio</span>
              </Link>
              <button
                type="button"
                onClick={() => setDrawerOpenPathname(null)}
                aria-label="Close navigation menu"
                className="flex h-9 w-9 items-center justify-center border-2 border-[#121212] bg-[#FFFFFF] text-base font-bold text-[#121212] shadow-[2px_2px_0_#121212] hover:bg-[#F0C020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D02020]"
              >
                ×
              </button>
            </div>

            <SidebarNavContent
              activePathname={activePathname}
              collapsed={false}
              userEmail={userEmail}
              onNavigate={() => setDrawerOpenPathname(null)}
            />
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b-2 border-[#121212] bg-[#FFFFFF] px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpenPathname(activePathname)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="flex h-9 w-9 shrink-0 items-center justify-center border-2 border-[#121212] bg-[#FFFFFF] text-[#121212] shadow-[2px_2px_0_#121212] hover:bg-[#F0C020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0] lg:hidden"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="square"
                className="h-4 w-4"
              >
                <path d="M2 4h12M2 8h12M2 12h12" />
              </svg>
            </button>

            <div className="flex min-w-0 items-center gap-2 text-xs">
              <span className="hidden font-bold uppercase tracking-[0.14em] text-[#545454] sm:inline">
                {breadcrumb.group}
              </span>
              <span aria-hidden="true" className="hidden font-bold text-[#A3A3A3] sm:inline">
                /
              </span>
              <span className="truncate font-bold text-[#121212]">{breadcrumb.label}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <TimezoneSelector initialTimezone={initialTimezone} />
            <Link
              href="/admin/campaigns/new"
              className="hidden min-h-9 items-center border-2 border-[#121212] bg-[#1040C0] px-3 py-1.5 text-xs font-bold text-white shadow-[2px_2px_0_#121212] transition hover:bg-[#1239a2] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1040C0] sm:inline-flex"
            >
              + New campaign
            </Link>
          </div>
        </header>

        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

export default function AdminNavigation(props: AdminShellProps) {
  return <AdminShell {...props} />;
}
