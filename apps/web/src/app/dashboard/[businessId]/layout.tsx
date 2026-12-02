import { BusinessShellLazy } from "@/components/business-shell-lazy";

export default function BusinessLayout({ children }: LayoutProps<"/dashboard/[businessId]">) {
  return <BusinessShellLazy>{children}</BusinessShellLazy>;
}
