import type { Metadata, Viewport } from "next";
import { Comic_Neue, Instrument_Sans, Instrument_Serif, JetBrains_Mono } from "next/font/google";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { THEME_BOOT } from "@/components/brand/ThemeToggle";
import "./globals.css";

const serif = Instrument_Serif({ variable: "--font-serif", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });
const body = Instrument_Sans({ variable: "--font-body", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-code", subsets: ["latin"], weight: ["400", "500"] });
const comic = Comic_Neue({ variable: "--font-comic", subsets: ["latin"], weight: ["400", "700"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://cineink.vercel.app"),
  title: { default: "Cineink — From imagination to motion.", template: "%s · Cineink" },
  description: "An independent creative production studio that turns original stories into consistent characters, comics, webtoons and narrated motion comics.",
  openGraph: { title: "Cineink", description: "From imagination to motion.", type: "website" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#131311" },
    { media: "(prefers-color-scheme: light)", color: "#f4efe6" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning className={`${serif.variable} ${body.variable} ${mono.variable} ${comic.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="grain flex min-h-full flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded focus:bg-gold-fill focus:px-3 focus:py-1 focus:text-ink">
          Skip to content
        </a>
        <SiteHeader />
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  );
}
