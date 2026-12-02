"use client";

import { createContext, useContext } from "react";
import type { Me } from "@/lib/types";

// `me` is undefined while the signed-in user is still loading.
export const MeContext = createContext<{ me?: Me; reload: () => void }>({ reload: () => {} });

export function useMe() {
  return useContext(MeContext);
}
