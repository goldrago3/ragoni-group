// Il gestionale non si indicizza: nessun motore di ricerca deve elencarne le pagine, nemmeno
// quella di accesso. Lo dice anche l'intestazione X-Robots-Tag (next.config.ts).
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
