"use client";

import { useEffect, useState } from "react";
import { withProgramType } from "@/lib/public-data";
import { rpc } from "@/lib/supabase";
import type { PublicMerchant, PublicProgram } from "./public-shell";

export type PublicData = { merchant: PublicMerchant; open: boolean; program: PublicProgram | null };

/** Commerce public par son adresse courte (null = introuvable, undefined = en cours). */
export function usePublicProgram(slug: string | null) {
  const [data, setData] = useState<PublicData | null | undefined>(undefined);
  useEffect(() => {
    if (!slug) {
      setData(null);
      return;
    }
    rpc<PublicData | null>("public_program", { p_slug: slug }).then((r) => setData(r.ok ? withProgramType(r.data) : null));
  }, [slug]);
  return data;
}
