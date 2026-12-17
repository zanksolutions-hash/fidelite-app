"use client";

import { AppHeader } from "@/components/app-header";
import { BillingBanner } from "@/components/billing-banner";
import { MerchantProvider, useMerchant } from "@/lib/merchant-context";
import { Protected } from "@/lib/session";

const ROLES = ["owner"] as const;

export default function ProLayout({ children }: { children: React.ReactNode }) {
  return (
    <Protected roles={[...ROLES]}>
      {(profile) => (
        <MerchantProvider profile={profile}>
          <Shell>{children}</Shell>
        </MerchantProvider>
      )}
    </Protected>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const { profile, access } = useMerchant();
  return (
    <>
      <AppHeader
        title="ZankFidélité"
        userName={profile.name}
        nav={[
          { href: "/pro/", label: "Accueil" },
          { href: "/pro/tableau/", label: "Tableau de bord" },
          { href: "/pro/clients/", label: "Clients" },
          { href: "/pro/carte/", label: "Ma carte" },
          { href: "/pro/points-de-vente/", label: "Points de vente" },
          { href: "/pro/actus/", label: "Actus" },
          { href: "/pro/equipe/", label: "Équipe" },
          { href: "/scan/", label: "Scanner" },
        ]}
      />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <BillingBanner access={access} />
        {children}
      </main>
    </>
  );
}
