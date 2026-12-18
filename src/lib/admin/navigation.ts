export type AdminNavigationItem = {
  readonly href: string;
  readonly label: string;
};

export type AdminNavigationGroup = {
  readonly id: "monitor" | "configure";
  readonly label: string;
  readonly items: readonly AdminNavigationItem[];
};

export const adminNavigationGroups = [
  {
    id: "monitor",
    label: "Monitor",
    items: [
      { href: "/admin/dashboard", label: "Dashboard" },
      { href: "/admin/campaigns", label: "Campaigns" },
      { href: "/admin/conversions", label: "Conversions" },
    ],
  },
  {
    id: "configure",
    label: "Configure",
    items: [
      { href: "/admin/traffic-sources", label: "Traffic sources" },
      { href: "/admin/offers", label: "Offers" },
      { href: "/admin/custom-conversions", label: "Custom conversions" },
    ],
  },
] as const satisfies readonly AdminNavigationGroup[];

export const adminNavigation = [
  ...adminNavigationGroups[0].items,
  ...adminNavigationGroups[1].items,
] as const;

export function isAdminNavigationActive(href: string, pathname: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}
