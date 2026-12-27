import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Latin files only: the full family carries thousands of kanji nobody here reads
const zen = localFont({
  src: [
    { path: "./fonts/zen-400.woff2", weight: "400" },
    { path: "./fonts/zen-500.woff2", weight: "500" },
    { path: "./fonts/zen-700.woff2", weight: "700" },
    { path: "./fonts/zen-900.woff2", weight: "900" },
  ], display: "swap", variable: "--font-zen",
});
const pixel = localFont({ src: "./fonts/silkscreen-400.woff2", weight: "400", display: "swap", variable: "--font-pixel" });

const title = "Kevin Ongaro — Full-Stack Developer";
const description = "Kevin Ongaro — full-stack developer based in Nairobi. I turn 2am ideas into things that actually work.";

export const metadata: Metadata = {
  title,
  description,
  metadataBase: new URL("https://dapper-portfolio-roan.vercel.app"),
  openGraph: {
    title,
    description: "Full-stack developer based in Nairobi. I turn 2am ideas into things that actually work.",
    type: "website",
    url: "/",
  },
  twitter: { card: "summary_large_image" },
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='%2314201A'/%3E%3Crect x='3' y='3' width='10' height='10' fill='%23FF5277'/%3E%3C/svg%3E",
  },
};

export const viewport: Viewport = { themeColor: "#14201A", width: "device-width", initialScale: 1, viewportFit: "cover" };

// before the first paint: returning visitors, and links into the page, skip the opening
const early = `try{if(localStorage.getItem("night-opened")==="1"||location.hash.length>1)document.documentElement.dataset.open="1"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${zen.variable} ${pixel.variable}`} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: early }} />
        <link rel="preload" as="image" href="/poster/dial.webp" type="image/webp" media="(min-aspect-ratio: 95/100)" fetchPriority="high" />
        <link rel="preload" as="image" href="/poster/dial-tall.webp" type="image/webp" media="(max-aspect-ratio: 95/100)" fetchPriority="high" />
      </head>
      <body>{children}</body>
    </html>
  );
}
