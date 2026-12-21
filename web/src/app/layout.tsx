import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="h-full overflow-hidden bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
