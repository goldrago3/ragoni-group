// Il layout radice del gestionale: lingua, caratteri, foglio di stile di base, niente indicizzazione.
// I caratteri sono gli stessi del sito pubblico, serviti da noi (@fontsource): nessuna richiesta
// a server esterni, e la CSP resta su 'self'.
import "@fontsource-variable/bodoni-moda/opsz.css";
import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/cormorant-garamond";
import "@/ui/base.css";
import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { template: "%s | Ragoni Group", default: "Gestionale | Ragoni Group" },
  description: "Gestionale interno di Ragoni Group.",
  applicationName: "Ragoni Group",
  // Il gestionale non deve finire nei motori di ricerca, nemmeno la pagina di accesso.
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  // Su iPhone i numeri lunghi (importi, codici) non devono diventare numeri di telefono.
  formatDetection: { telephone: false, email: false, address: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Il contenuto arriva fino ai bordi dello schermo: i margini li danno env(safe-area-inset-*).
  viewportFit: "cover",
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default async function LayoutRadice({ children }: { children: ReactNode }) {
  // La CSP ha un nonce nuovo a ogni richiesta (src/proxy.ts): le pagine si disegnano sempre al momento.
  await connection();
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
