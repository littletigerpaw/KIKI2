"use client";

import { useBusiness } from "@/components/business-context";
import { ReviewsManager } from "@/components/reviews/reviews-manager";

export default function ReviewsPage() {
  const { business } = useBusiness();
  return <ReviewsManager businessId={business.id} manager={business.role !== "staff"} />;
}
