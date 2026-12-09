"use client";

import { useBusiness } from "@/components/business-context";
import { ModulePage } from "@/components/hours/hours-rules";
import { ReviewsManager } from "@/components/reviews/reviews-manager";

export default function ReviewsPage() {
  const { business } = useBusiness();
  return (
    <ModulePage module="reviews" label="Reviews">
      <ReviewsManager businessId={business.id} manager={business.role !== "staff"} />
    </ModulePage>
  );
}
