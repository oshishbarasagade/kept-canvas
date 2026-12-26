import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const description =
  "A minimal infinite canvas for images, videos and notes. Free, with no account, and stored only on your device.";

export const metadata: Metadata = {
  metadataBase: new URL("https://kept-canvas.vercel.app"),
  title: "Kept",
  description,
  // For the cards that other apps show for a link to Kept.
  openGraph: { title: "Kept", description, type: "website", images: [{ url: "/social.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image" },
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
