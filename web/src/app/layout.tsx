import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Hogar Santiago — Comparador Territorial Gran Santiago",
  description:
    "Explorador interactivo de comunas y micro-zonas del Gran Santiago con precios referenciales, seguridad (ENUSC + CEAD), transporte (Metro y combinaciones), colegios, salud y servicios.",
};

const HYDRATION_GUARD_SCRIPT = `
(function(){
  function moveInjected(){
    var b = document.body;
    if (!b) return;
    var firstHidden = b.querySelector(':scope > div[hidden]');
    if (!firstHidden) return;
    var n = b.firstElementChild;
    while (n && n !== firstHidden) {
      var next = n.nextElementSibling;
      if (n.tagName === 'DIV' && !n.hasAttribute('hidden') && n.style && n.style.display === 'contents') {
        b.appendChild(n);
      }
      n = next;
    }
  }
  moveInjected();
  if (typeof MutationObserver !== 'undefined') {
    var obs = new MutationObserver(moveInjected);
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(function(){ obs.disconnect(); }, 4000);
  }
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <Script id="hydration-guard" strategy="beforeInteractive">
          {HYDRATION_GUARD_SCRIPT}
        </Script>
      </head>
      <body suppressHydrationWarning className="h-full overflow-hidden bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
