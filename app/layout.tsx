import type { Metadata, Viewport } from "next";
import "./globals.css";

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
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='%23F5F0E3'/%3E%3Crect x='3' y='3' width='10' height='10' fill='%23D9502E'/%3E%3C/svg%3E",
  },
};

export const viewport: Viewport = { themeColor: "#F5F0E3", width: "device-width", initialScale: 1 };

// pick the theme before the first paint: a saved choice, else the system's
const themeScript = `(function(){try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",t==="dark"?"#16120E":"#F5F0E3")}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+New:wght@400;500;700;900&family=Silkscreen:wght@400;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
