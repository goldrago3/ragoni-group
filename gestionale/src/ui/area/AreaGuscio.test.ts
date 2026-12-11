// Il guscio dell'area disegnato sul server (renderToStaticMarkup): il numero degli avvisi da
// leggere accanto ad «Avvisi», nelle schede del computer e nella barra del telefono. Il numero si
// vede ma i lettori di schermo lo saltano (aria-hidden) e leggono la frase accanto; senza avvisi
// da leggere non c'è niente; oltre 99 il quadratino resta corto.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AreaGuscio, type AreaGuscioProps } from "./AreaGuscio";

vi.mock("next/navigation", () => ({ usePathname: () => "/area/avvisi" }));

function disegna(props: Partial<Omit<AreaGuscioProps, "children">> = {}): string {
  const proprieta: Omit<AreaGuscioProps, "children"> = { persona: { nome: "Ivo Investitore Esempio", ruolo: "investitore" }, lingua: "it", ...props };
  // Il contenuto passa come terzo argomento (regola react/no-children-prop), il tipo lo vuole tra le proprietà.
  return renderToStaticMarkup(createElement(AreaGuscio, proprieta as AreaGuscioProps, createElement("p", null, "Contenuto")));
}

/** I collegamenti del menu che portano agli avvisi, uno per variante. */
function vociAvvisi(html: string): string[] {
  return [...html.matchAll(/<a [^>]*href="\/area\/avvisi"[^>]*>.*?<\/a>/g)].map(([a]) => a);
}

describe("guscio dell'area: avvisi da leggere nel menu", () => {
  it("il numero accanto ad «Avvisi» nelle due varianti del menu, nascosto ai lettori di schermo", () => {
    const voci = vociAvvisi(disegna({ contatori: { avvisi: { numero: 3, testo: "3 nuovi" } } }));
    expect(voci).toHaveLength(2);
    for (const voce of voci) {
      expect(voce).toMatch(/<span>Avvisi<\/span> <span[^>]*aria-hidden="true"[^>]*>3<\/span><span class="solo-lettori">3 nuovi<\/span>/);
    }
  });

  it("solo accanto alla voce del suo contatore", () => {
    const html = disegna({ contatori: { avvisi: { numero: 3, testo: "3 nuovi" } } });
    const altre = [...html.matchAll(/<a [^>]*href="\/area(\/(operazioni|movimenti|documenti|profilo))?"[^>]*>.*?<\/a>/g)].map(([a]) => a);
    expect(altre.length).toBeGreaterThan(0);
    for (const voce of altre) expect(voce).not.toContain("aria-hidden=\"true\">3<");
  });

  it("senza avvisi da leggere niente numero", () => {
    for (const html of [disegna(), disegna({ contatori: { avvisi: { numero: 0, testo: "0 nuovi" } } })]) {
      for (const voce of vociAvvisi(html)) {
        expect(voce).not.toContain("solo-lettori");
        expect(voce).toMatch(/<span>Avvisi<\/span><\/a>$/);
      }
    }
  });

  it("oltre 99 il quadratino dice 99+, la frase il numero vero", () => {
    const [voce] = vociAvvisi(disegna({ lingua: "en", contatori: { avvisi: { numero: 120, testo: "120 new" } } }));
    expect(voce).toContain(">99+</span>");
    expect(voce).toContain('<span class="solo-lettori">120 new</span>');
    expect(voce).toContain("<span>Notifications</span>");
  });

  it("il guscio non scrive stili in linea (la CSP li blocca)", () => {
    expect(disegna({ contatori: { avvisi: { numero: 3, testo: "3 nuovi" } } })).not.toMatch(/ style="/);
  });
});
