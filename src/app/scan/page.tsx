"use client";

import { useEffect, useState } from "react";
import { MerchantProvider, useMerchant } from "@/lib/merchant-context";
import { message } from "@/lib/messages";
import { Protected } from "@/lib/session";
import { supabase } from "@/lib/supabase";
import { Scanner } from "./scanner";

// Écran de scan plein écran, pensé pour un téléphone tenu d'une main au comptoir.
export default function ScanPage() {
  return (
    <Protected roles={["owner", "staff"]}>
      {(profile) => (
        <MerchantProvider profile={profile}>
          <ScanScreen />
        </MerchantProvider>
      )}
    </Protected>
  );
}

function ScanScreen() {
  const { profile, merchant, access } = useMerchant();
  const [data, setData] = useState<{ locations: { id: string; name: string }[]; ready: boolean } | null>(null);
  useEffect(() => {
    const sb = supabase();
    Promise.all([
      sb.from("locations").select("id, name").eq("merchant_id", merchant.id).order("created_at"),
      sb.from("programs").select("merchant_id").eq("merchant_id", merchant.id).maybeSingle(),
    ]).then(([l, p]) => setData({ locations: l.data ?? [], ready: !!p.data }));
  }, [merchant.id]);
  if (!data) return <div className="min-h-dvh bg-neutral-950" />;
  return (
    <Scanner
      merchantId={merchant.id}
      merchantName={merchant.name}
      userName={profile.name}
      isOwner={profile.role === "owner"}
      locations={data.locations}
      ready={data.ready}
      blocked={access.writable ? undefined : message("READONLY")}
    />
  );
}
