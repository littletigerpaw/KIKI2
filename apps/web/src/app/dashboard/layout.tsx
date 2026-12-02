import { Suspense } from "react";
import { DashboardShell } from "@/components/dashboard-shell";
import { Loading } from "@/components/ui";

// The dashboard depends on who is signed in, so it renders in the browser.
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <Suspense fallback={<Loading />}>
      <DashboardShell>{children}</DashboardShell>
    </Suspense>
  );
}
