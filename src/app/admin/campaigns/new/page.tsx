import Link from "next/link";
import type { Metadata } from "next";

import CampaignForm from "@/app/admin/campaigns/new/campaign-form";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/database/prisma";

export const metadata: Metadata = {
  title: "New campaign | Trakio",
  description: "Create a private tracking campaign.",
};
export const dynamic = "force-dynamic";

export default async function NewCampaignPage() {
  const user = await requireCurrentUser();
  const [trafficSources, offers] = await Promise.all([
    prisma.trafficSource.findMany({
      where: { ownerId: user.id, enabled: true },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, type: true, configuration: true },
    }),
    prisma.offer.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, offerUrl: true },
    }),
  ]);

  return (
    <main className="mx-auto max-w-4xl px-5 py-8 sm:px-8 lg:py-10">
      <header className="mb-8 border-b-2 border-[#121212] pb-6">
        <Link href="/admin/campaigns" className="text-xs font-bold uppercase tracking-[0.18em] text-[#D02020] hover:underline">
          ← Campaigns
        </Link>
        <h1 className="mt-3 text-3xl font-black tracking-[-0.04em] sm:text-4xl">New campaign</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#3e4855]">
          Pair an enabled traffic source with an offer and choose how visitor clicks should be routed.
        </p>
      </header>
      <CampaignForm mode="page" initialSources={trafficSources} initialOffers={offers} />
    </main>
  );
}
