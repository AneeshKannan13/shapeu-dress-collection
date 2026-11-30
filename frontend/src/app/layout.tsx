import type { Metadata, Viewport } from "next";
import "./globals.css";
import { StoreProvider } from "@/context/StoreContext";
import { SiteShell } from "@/components/SiteShell";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FAF7F0",
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://shapeu-dress-collection.vercel.app"),
  title: {
    default: "SHAPE U – Dress Collection | Elegance in Every Outfit",
    template: "%s | SHAPE U – Dress Collection",
  },
  description:
    "SHAPE U – Dress Collection. Discover women's maxi dresses, kurtis, tops, two-piece and three-piece ensembles with explainable AI Colour Intelligence.",
  openGraph: {
    title: "SHAPE U – Dress Collection",
    description: "Elegance in Every Outfit · Your Style. Your Statement.",
    type: "website",
    locale: "en_IN",
    siteName: "SHAPE U – Dress Collection",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500;600;700&family=DM+Sans:wght@400;500;600&family=Manrope:wght@400;500;600;700&family=Noto+Sans+Tamil:wght@400;500;600&family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;1,400&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen flex flex-col bg-ivory text-ink antialiased">
        <StoreProvider>
          <SiteShell>{children}</SiteShell>
        </StoreProvider>
      </body>
    </html>
  );
}
