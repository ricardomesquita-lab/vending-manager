import type { Metadata } from "next";
import type { Viewport } from "next";
import "./globals.css";
import { BrandHeader } from "@/components/brand-header";
import { ServiceWorkerRegistration } from "@/components/service-worker-registration";

export const metadata: Metadata = {
  title: "Vending Manager",
  description: "Gestão simples de máquinas de vending",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = { themeColor: "#087e70", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-PT"><body><ServiceWorkerRegistration /><BrandHeader />{children}</body></html>;
}
