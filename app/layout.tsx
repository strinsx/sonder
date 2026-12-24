import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";

import { PwaProvider } from "@/components/sonder/pwa-provider";
import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";

import "./globals.css";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  applicationName: "Sonder",
  title: {
    default: "Sonder",
    template: "%s · Sonder",
  },
  description:
    "Sonder helps solo creators discover and commit to one Content Idea each day.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Sonder",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      {
        url: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        url: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
    apple: [
      {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#c96b43",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={cn("font-sans", geist.variable)}>
      <body className="min-h-dvh antialiased">
        <PwaProvider>{children}</PwaProvider>
        <Toaster />
      </body>
    </html>
  );
}
