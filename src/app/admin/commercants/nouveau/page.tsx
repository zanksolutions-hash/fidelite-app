"use client";

import { MerchantForm } from "./merchant-form";

export default function NewMerchantPage() {
  return (
    <div className="max-w-lg space-y-6">
      <title>Nouveau commerçant · Fideloo</title>
      <div>
        <h1 className="font-heading text-3xl font-semibold tracking-tight text-nuit">Nouveau commerçant</h1>
        <p className="mt-1 text-sm text-muted-foreground">Le responsable reçoit ses identifiants par e-mail. Essai gratuit de 7 jours dès la création.</p>
      </div>
      <MerchantForm />
    </div>
  );
}
