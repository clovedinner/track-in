import Link from "next/link";
import type { Metadata } from "next";

import { requireCurrentUser } from "@/lib/auth/current-user";
import { prisma } from "@/lib/database/prisma";
import CampaignSetupContent from "./setup-content";

export const metadata: Metadata = {
  title: "Campaign setup | Trakio",
  description: "Private campaign tracking and GTM setup.",
};
export const dynamic = "force-dynamic";

export default async function CampaignSetupPage({ params }: { params: Promise<{ campaignId: string }> }) {
  const { campaignId } = await params;
  const user = await requireCurrentUser();
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId, ownerId: user.id },
    select: {
      id: true,
      slug: true,
      name: true,
      status: true,
      trackingMode: true,
      destinationUrl: true,
      offerId: true,
      defaultCurrency: true,
      allowedTrackingParameters: true,
      trafficSource: { select: { type: true, enabled: true, configuration: true } },
    },
  });

  if (!campaign) {
    return (
      <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8 lg:py-10">
        <Link href="/admin/campaigns" className="text-xs font-bold uppercase tracking-[0.18em] text-[#D02020] hover:underline">
          ← Back to campaigns
        </Link>
        <h1 className="mt-5 text-2xl font-bold">Campaign not found.</h1>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-8 sm:px-8 lg:py-10">
      <div className="mb-4">
        <Link href={`/admin/campaigns/${campaign.id}`} className="text-xs font-bold uppercase tracking-[0.18em] text-[#D02020] hover:underline">
          ← Campaign detail
        </Link>
      </div>
      <CampaignSetupContent campaign={campaign} />
    </main>
  );
}
