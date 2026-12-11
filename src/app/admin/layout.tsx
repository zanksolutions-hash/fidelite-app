"use client";

import { AppHeader } from "@/components/app-header";
import { Protected } from "@/lib/session";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Protected roles={["super_admin"]}>
      {(profile) => (
        <>
          <AppHeader
            title="ZankFidélité · Admin"
            userName={profile.name}
            nav={[
              { href: "/admin/", label: "Commerçants" },
              { href: "/admin/commercants/nouveau/", label: "Nouveau commerçant" },
            ]}
          />
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
        </>
      )}
    </Protected>
  );
}
