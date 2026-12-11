// L'avviso della verifica incrociata nella scheda interna di un investitore: nulla quando i conti
// tornano, le tre cifre quando non tornano. Le cifre le calcola numeriPanoramica, provata in
// src/app/area/_parti/calcoli.test.ts; qui si prova che cosa vede chi lavora in Ragoni.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { numeriPanoramica } from "@/app/area/_parti/calcoli";
import { VerificaArea } from "./VerificaArea";

function disegna(numeri: Parameters<typeof VerificaArea>[0]["numeri"]): string {
  return renderToStaticMarkup(createElement(VerificaArea, { numeri })).replaceAll("&#x27;", "'");
}

describe("verifica incrociata dell'area, nella scheda interna", () => {
  it("se i conti tornano non c'è niente da dire", () => {
    expect(disegna({ investitoOggi: 75000, verifica: { daMovimenti: 75000, daContratti: 75000, torna: true } })).toBe("");
    // Una persona senza posizioni firmate: tutto zero, torna.
    expect(disegna(numeriPanoramica([]))).toBe("");
  });

  it("se non tornano: l'avviso con le tre cifre e dove cercare", () => {
    const html = disegna({ investitoOggi: 75000, verifica: { daMovimenti: 40000, daContratti: 75000, torna: false } });
    expect(html).toContain("Nella sua area i conti non tornano");
    expect(html).toContain('data-tipo="attenzione"');
    expect(html).toMatch(/come lo legge nella panoramica: .*75\.000/);
    expect(html).toMatch(/Versato meno rimborsato: .*40\.000/);
    expect(html).toMatch(/Capitale dei contratti aperti: .*75\.000/);
    expect(html).toContain("manca un movimento");
    expect(html).not.toContain(" style=");
  });
});
