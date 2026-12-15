import type { Metadata } from "next";

import AdminNavigation from "@/app/admin/admin-navigation";
import { MAX_CUSTOM_CONVERSIONS } from "@/lib/admin/custom-conversions";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/database/prisma";
import CustomConversionsClient from "./custom-conversions-client";

export const metadata: Metadata = { title: "Custom conversions | Trakio", description: "Configure your conversion event names and accepted event values." };
export const dynamic = "force-dynamic";

export default async function CustomConversionsPage() {
  const user = await requireCurrentUser();
  const rows = await prisma.customConversion.findMany({
    where: { ownerId: user.id },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      eventValues: true,
      includeInConversions: true,
      includeInRevenue: true,
      sendPostbackToTrafficSource: true,
      includeInCost: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  const initialItems = rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));

  return <main className="min-h-screen bg-[#F0F0F0] text-[#121212]"><AdminNavigation pathname="/admin/custom-conversions" /><div className="mx-auto max-w-7xl px-5 py-8 sm:px-8 lg:px-12 lg:py-12"><CustomConversionsClient initialItems={initialItems} initialLimit={MAX_CUSTOM_CONVERSIONS} /></div></main>;
}
