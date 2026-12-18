import { notFound } from "next/navigation";
import { prisma } from "@/lib/database/prisma";
import TrafficSourceCreateModal from "../../traffic-source-create-modal";
import { requireCurrentUser } from "@/lib/auth/current-user";
import { safeTrafficSourceConfiguration } from "@/lib/admin/traffic-sources";

export const dynamic = "force-dynamic";

export default async function DuplicateTrafficSourcePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireCurrentUser();
  const source = await prisma.trafficSource.findUnique({ where: { id: (await params).id, ownerId: user.id }, select: { id: true, name: true, type: true, enabled: true, configuration: true } });
  if (!source) notFound();
  return (
    <main className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
      <TrafficSourceCreateModal source={{ ...source, configuration: safeTrafficSourceConfiguration(source.configuration) }} duplicate />
    </main>
  );
}
