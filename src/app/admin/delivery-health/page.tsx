import type { Metadata } from "next";

import DeliveryHealthClient from "./delivery-health-client";
import AdminNavigation from "@/app/admin/admin-navigation";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { parseDeliveryHealthStatus } from "@/lib/admin/delivery-health";
import { getDeliveryHealthWorkspace } from "@/lib/admin/delivery-health-data";

export const metadata: Metadata = {
  title: "Delivery health | Trakio",
  description: "Private outbound postback delivery health.",
};
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function DeliveryHealthPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const [params, user] = await Promise.all([searchParams, requireCurrentUser()]);
  const resolvedParams = params ?? {};
  const status = parseDeliveryHealthStatus(first(resolvedParams.status) ?? null);
  const initialData = await getDeliveryHealthWorkspace(user.id, { status });
  const initialFilter = status ?? "all";

  return <main className="min-h-screen bg-[#F0F0F0] text-[#121212]"><AdminNavigation pathname="/admin/delivery-health" /><DeliveryHealthClient key={initialFilter} timezone={user.timezone} initialData={initialData} initialFilter={initialFilter} /></main>;
}
