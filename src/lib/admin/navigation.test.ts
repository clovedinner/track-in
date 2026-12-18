import { describe, expect, it } from "vitest";

import { adminNavigation, adminNavigationGroups, isAdminNavigationActive } from "./navigation";

describe("admin navigation", () => {
  it("keeps the dashboard link distinct from nested admin routes", () => {
    expect(isAdminNavigationActive("/admin/dashboard", "/admin/dashboard")).toBe(true);
    expect(isAdminNavigationActive("/admin/dashboard", "/admin/dashboard/details")).toBe(true);
    expect(isAdminNavigationActive("/admin/dashboard", "/admin/campaigns")).toBe(false);
    expect(isAdminNavigationActive("/admin/campaigns", "/admin/campaigns/abc")).toBe(true);
  });

  it("organizes navigation into Monitor and Configure groups", () => {
    expect(adminNavigationGroups.map((group) => group.label)).toEqual(["Monitor", "Configure"]);
    expect(adminNavigationGroups[0].items.map((item) => item.href)).toEqual([
      "/admin/dashboard",
      "/admin/campaigns",
      "/admin/conversions",
    ]);
    expect(adminNavigationGroups[1].items.map((item) => item.href)).toEqual([
      "/admin/traffic-sources",
      "/admin/offers",
      "/admin/custom-conversions",
    ]);
  });

  it("exposes all 6 private destinations as a flat array in grouped order", () => {
    expect(adminNavigation.map((item) => item.href)).toEqual([
      "/admin/dashboard",
      "/admin/campaigns",
      "/admin/conversions",
      "/admin/traffic-sources",
      "/admin/offers",
      "/admin/custom-conversions",
    ]);
  });
});
