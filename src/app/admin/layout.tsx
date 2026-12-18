import type { ReactNode } from "react";

import { AdminShell } from "@/app/admin/admin-navigation";
import { getCurrentUser } from "@/lib/auth/current-user";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();
  return (
    <AdminShell initialTimezone={user?.timezone ?? "UTC"} userEmail={user?.email}>
      {children}
    </AdminShell>
  );
}
