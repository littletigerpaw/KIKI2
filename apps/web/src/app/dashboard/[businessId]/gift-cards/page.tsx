"use client";

import { useBusiness } from "@/components/business-context";
import { GiftCardsManager } from "@/components/gift-cards/gift-cards-manager";

export default function GiftCardsPage() {
  const { business } = useBusiness();
  return <GiftCardsManager businessId={business.id} manager={business.role !== "staff"} />;
}
