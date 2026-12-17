"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useMerchant } from "@/lib/merchant-context";
import { callFunction, supabase } from "@/lib/supabase";
import { AddStaffForm, ResetStaffButton } from "./staff-forms";

type Staff = { id: string; name: string; email: string; username: string; last_login_at: string | null };

export default function TeamPage() {
  const { merchant } = useMerchant();
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const { data } = await supabase().from("profiles").select("id, name, email, username, last_login_at").eq("merchant_id", merchant.id).eq("role", "staff").order("created_at");
    setStaff(data ?? []);
  }, [merchant.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  if (!staff) return <p className="text-sm text-neutral-500">Chargement…</p>;

  async function remove(s: Staff) {
    if (!confirm(`Retirer l'accès de ${s.name} ?`)) return;
    const r = await callFunction("comptes", { action: "delete_staff", userId: s.id });
    setError(r.ok ? "" : r.error);
    await load();
  }

  return (
    <>
      <title>Équipe · Fideloo</title>
      <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Équipe</h1>
      <p className="mt-1 text-neutral-600">Les employés n&apos;ont accès qu&apos;à l&apos;écran de scan.</p>
      {error && <p className="mt-4 text-sm text-red-600">{error}</p>}
      <div className="mt-6 space-y-3">
        {staff.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-4">
            <div className="min-w-0">
              <p className="font-medium">{s.name}</p>
              <p className="text-sm text-neutral-500">
                identifiant {s.username} · {s.email} · {s.last_login_at ? `dernière connexion le ${new Date(s.last_login_at).toLocaleDateString("fr-BE")}` : "jamais connecté"}
              </p>
            </div>
            <div className="ml-auto flex items-start gap-2">
              <ResetStaffButton id={s.id} />
              <Button type="button" variant="ghost" size="sm" className="text-red-600" onClick={() => remove(s)}>Retirer</Button>
            </div>
          </div>
        ))}
        <div className="rounded-lg border border-dashed bg-white p-4">
          <p className="mb-4 font-medium">Ajouter un employé</p>
          <AddStaffForm onDone={load} />
        </div>
      </div>
    </>
  );
}
