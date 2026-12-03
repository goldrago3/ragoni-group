// robots.txt segue l'interruttore INDICIZZABILE di src/lib/config.ts.
import type { APIRoute } from "astro";
import { INDICIZZABILE, SITE_URL } from "../lib/config";

export const GET: APIRoute = () => {
  const righe = INDICIZZABILE
    ? ["User-agent: *", "Allow: /", "Disallow: /api/", "", `Sitemap: ${SITE_URL}/sitemap-index.xml`]
    : ["User-agent: *", "Disallow: /"];
  return new Response(righe.join("\n") + "\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
};
