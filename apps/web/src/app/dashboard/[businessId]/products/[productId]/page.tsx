"use client";

import { useParams } from "next/navigation";
import { useBusiness } from "@/components/business-context";
import { ProductForm } from "@/components/product-form";
import { ErrorNote, Loading } from "@/components/ui";
import type { Product } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function EditProductPage() {
  const { productId } = useParams<{ productId: string }>();
  const { business } = useBusiness();
  const { data: product, error } = useApi<Product>(`/businesses/${business.id}/products/${productId}`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!product) return <Loading />;
  return <ProductForm key={product.id} product={product} />;
}
