import type { Metadata } from "next";
import {
  Cormorant_Garamond,
  DM_Sans,
  Manrope,
  Noto_Sans_Tamil,
  Playfair_Display,
} from "next/font/google";
import "./globals.css";
import { StoreProvider } from "@/context/StoreContext";
import { SiteShell } from "@/components/SiteShell";

const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-cormorant",
  display: "swap",
});

const playfair = Playfair_Display({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-playfair",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-dm-sans",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-manrope",
  display: "swap",
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ["tamil"],
  weight: ["400", "500", "600"],
  variable: "--font-noto-tamil",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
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
    <html
      lang="en"
      className={`${cormorant.variable} ${playfair.variable} ${dmSans.variable} ${manrope.variable} ${notoTamil.variable}`}
    >
      <body className="min-h-screen flex flex-col bg-ivory text-ink antialiased">
        <StoreProvider>
          <SiteShell>{children}</SiteShell>
        </StoreProvider>
      </body>
    </html>
  );
}
