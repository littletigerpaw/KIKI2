"use client";

import { useState } from "react";
import { ProductImage } from "@/components/shop/price";

export function Gallery({ images, name }: { images: string[]; name: string }) {
  const [index, setIndex] = useState(0);
  return (
    <div className="space-y-3">
      <ProductImage src={images[index] ?? null} name={name} className="aspect-square w-full rounded-2xl" />
      {images.length > 1 && (
        <ul className="grid grid-cols-5 gap-2">
          {images.map((src, i) => (
            <li key={src + i}>
              <button
                type="button"
                aria-label={`Photo ${i + 1}`}
                onClick={() => setIndex(i)}
                className={`block w-full overflow-hidden rounded-lg ring-2 ${i === index ? "ring-slate-900" : "ring-transparent hover:ring-slate-300"}`}
              >
                <ProductImage src={src} name={name} className="aspect-square w-full" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
