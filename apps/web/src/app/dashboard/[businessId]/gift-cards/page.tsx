"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { GiftCardsManager } from "@/components/gift-cards/gift-cards-manager";

export default function GiftCardsPage() {
  const { business } = useBusiness();
  return (
    <ModulePage module="gift_cards" label="Gift cards">
      <GiftCardsManager businessId={business.id} manager={business.role !== "staff"} />
    </ModulePage>
  );
}
