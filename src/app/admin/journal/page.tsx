"use client";

import { useState } from "react";
import { useDashboard } from "../admin-data";
import { JournalList } from "./journal-list";

// Journal global : tout ce qui se passe sur la plateforme, filtrable par commerce.
export default function JournalPage() {
  const { data } = useDashboard();
  const [merchant, setMerchant] = useState("");
  return (
    <>
      <title>Journal · Fideloo</title>
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Journal</h1>
        <label className="ml-auto text-sm">
          <span className="sr-only">Commerce</span>
          <select value={merchant} onChange={(e) => setMerchant(e.target.value)} className="h-10 rounded-xl border bg-white px-3 text-sm">
            <option value="">Tous les commerces</option>
            {data?.merchants.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-1 mb-6 text-muted-foreground">Créations, connexions, virements, changements de carte, actus. Connexions : une ligne par compte et par heure au plus.</p>
      <JournalList key={merchant} merchantId={merchant || null} />
    </>
  );
}
