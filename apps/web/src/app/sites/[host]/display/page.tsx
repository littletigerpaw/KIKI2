"use client";

import dynamic from "next/dynamic";
import { use } from "react";
import { toHost } from "@/lib/store";

// A full-screen page for the customer-facing device (no store menu); runs in the browser.
const CustomerDisplay = dynamic(() => import("@/components/pos/customer-display").then((m) => m.CustomerDisplay), { ssr: false });

export default function DisplayPage({ params }: PageProps<"/sites/[host]/display">) {
  const { host } = use(params);
  return <CustomerDisplay host={toHost(host)} />;
}
