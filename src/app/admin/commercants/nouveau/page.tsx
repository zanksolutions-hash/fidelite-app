"use client";

import { MerchantForm } from "./merchant-form";

export default function NewMerchantPage() {
  return (
    <div className="max-w-lg space-y-6">
      <title>Nouveau commerçant · ZankFidélité</title>
      <h1 className="text-xl font-semibold">Nouveau commerçant</h1>
      <MerchantForm />
    </div>
  );
}
