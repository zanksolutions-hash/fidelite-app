"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BillingBadge, toChase } from "@/components/billing-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/lib/supabase";
import { accessOf, type SubRow } from "./admin-data";

type Overview = {
  active: number;
  installed: number;
  scansToday: number;
  merchants: { id: string; name: string; slug: string; status: string; created_at: string; customers: number; cards: number; subscription: SubRow }[];
};

export default function AdminHome() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    supabase()
      .rpc("admin_overview")
      .then(({ data, error }) => (error ? setError(true) : setData(data as Overview)));
  }, []);
  if (error) return <p className="text-sm text-red-600">Chargement impossible. Rechargez la page.</p>;
  if (!data) return <p className="text-sm text-neutral-500">Chargement…</p>;

  const rows = data.merchants.map((m) => ({ ...m, access: accessOf(m.subscription, m.created_at) }));
  const chase = rows.filter((m) => m.status === "active" && toChase(m.access)).length;
  const stats = [
    { label: "Commerçants actifs", value: data.active },
    { label: "Cartes installées", value: data.installed },
    { label: "Scans aujourd'hui", value: data.scansToday },
    { label: "À relancer", value: chase },
  ];

  return (
    <div className="space-y-8">
      <title>Commerçants · ZankFidélité</title>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader>
              <CardTitle className="text-sm font-normal text-neutral-500">{s.label}</CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-semibold tabular-nums">{s.value}</CardContent>
          </Card>
        ))}
      </div>

      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Commerçants</h1>
        <Button asChild>
          <Link href="/admin/commercants/nouveau/">Nouveau commerçant</Link>
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="text-neutral-500">Aucun commerçant pour l&apos;instant.</p>
      ) : (
        <div className="rounded-lg border bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Commerce</TableHead>
                <TableHead>Adresse</TableHead>
                <TableHead className="text-right">Clients</TableHead>
                <TableHead className="text-right">Cartes</TableHead>
                <TableHead>Abonnement</TableHead>
                <TableHead>Statut</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>
                    <Link href={`/admin/commercant/?id=${m.id}`} className="font-medium hover:underline">
                      {m.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-neutral-500">{m.slug}</TableCell>
                  <TableCell className="text-right tabular-nums">{m.customers}</TableCell>
                  <TableCell className="text-right tabular-nums">{m.cards}</TableCell>
                  <TableCell>
                    <BillingBadge access={m.access} />
                  </TableCell>
                  <TableCell>{m.status === "active" ? <Badge variant="secondary">Actif</Badge> : <Badge variant="destructive">Suspendu</Badge>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
