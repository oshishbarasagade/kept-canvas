import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kept",
  description:
    "A minimal infinite canvas for images, videos and notes. Free, open source, and stored only on your device.",
  applicationName: "Kept",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon.svg", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Kept", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // The canvas has its own zoom. This also stops iOS from zooming in on text fields.
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#202127",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
