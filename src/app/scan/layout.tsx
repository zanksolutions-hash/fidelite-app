import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Scanner",
  appleWebApp: { capable: true, title: "Scan fidélité", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#1a1a1a", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function ScanLayout({ children }: { children: React.ReactNode }) {
  return children;
}
