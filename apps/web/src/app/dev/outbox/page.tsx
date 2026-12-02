import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OutboxView } from "@/components/outbox-view";

export const metadata: Metadata = { title: "Test inbox" };

// Developer tool: the emails KIKI would have sent. Never available in production.
export default function OutboxPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <OutboxView />;
}
