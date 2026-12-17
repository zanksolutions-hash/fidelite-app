"use client";

import { AppHeader } from "@/components/app-header";
import { Protected } from "@/lib/session";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Protected roles={["super_admin"]}>
      {(profile) => (
        <>
          <AppHeader
            title="Fideloo · Admin"
            userName={profile.name}
            nav={[
              { href: "/admin/", label: "Tableau de bord" },
              { href: "/admin/commercants/", label: "Commerçants" },
              { href: "/admin/utilisation/", label: "Utilisation" },
              { href: "/admin/journal/", label: "Journal" },
            ]}
          />
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
        </>
      )}
    </Protected>
  );
}
