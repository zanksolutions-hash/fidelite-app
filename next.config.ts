import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pages statiques (dossier out/) publiées sur GitHub Pages. Tout ce qui demande un serveur
  // est dans Supabase : base et règles RLS, Auth, Storage, Edge Functions.
  output: "export",
  // /pro/clients/ → out/pro/clients/index.html (GitHub Pages sert les dossiers).
  trailingSlash: true,
  images: { unoptimized: true },
  // *.trycloudflare.com : tunnel https provisoire pour tester le scan au téléphone (dev uniquement).
  allowedDevOrigins: ["*.trycloudflare.com"],
};

export default nextConfig;
