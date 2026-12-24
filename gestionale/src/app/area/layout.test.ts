// Il layout dell'area disegnato sul server, con chi entra e il conteggio simulati: il numero
// degli avvisi da leggere (contaAvvisiNonLetti) arriva accanto ad «Avvisi» nel menu, nella lingua
// della persona. Senza conteggio (un errore, un cliente) il menu c'è lo stesso, senza numero.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { richiediUtente, type Utente } from "@/server/contesto";
import { contaAvvisiNonLetti } from "@/server/moduli/area";
import LayoutArea from "./layout";

vi.mock("next/navigation", async (originale) => ({
  ...(await originale<typeof import("next/navigation")>()),
  usePathname: () => "/area/avvisi",
}));
vi.mock("@/server/contesto", () => ({ richiediUtente: vi.fn() }));
vi.mock("@/server/moduli/area", () => ({ contaAvvisiNonLetti: vi.fn() }));

function persona(ruolo: "investitore" | "cliente", lingua: "it" | "en" = "it"): Utente {
  const id = "20000000-0000-4000-8000-000000000009";
  return {
    id,
    email: `${ruolo}@esempio.test`,
    nome: "Ivo Investitore Esempio",
    ruolo,
    lingua,
    contattoId: "10000000-0000-4000-8000-000000000009",
    aal: "aal2",
    mfaAttiva: false,
    sessioneId: "sessione-prova",
    identita: { tipo: "utente", utenteId: id, aal: "aal2", mfaAttiva: false, canale: "web" },
    eAdmin: false,
  };
}

async function disegna(): Promise<string> {
  return renderToStaticMarkup(await LayoutArea({ children: createElement("p", null, "Contenuto") }));
}

/** Le voci del menu che portano agli avvisi: le schede del computer e la barra del telefono. */
function vociAvvisi(html: string): string[] {
  return [...html.matchAll(/<a [^>]*href="\/area\/avvisi"[^>]*>.*?<\/a>/g)].map(([a]) => a);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("layout dell'area: gli avvisi da leggere nel menu", () => {
  it("il conteggio dell'investitore arriva accanto ad «Avvisi», in tutte e due le varianti del menu", async () => {
    const ivo = persona("investitore");
    vi.mocked(richiediUtente).mockResolvedValue(ivo);
    vi.mocked(contaAvvisiNonLetti).mockResolvedValue(3);
    const voci = vociAvvisi(await disegna());
    expect(contaAvvisiNonLetti).toHaveBeenCalledWith(ivo);
    expect(voci).toHaveLength(2);
    for (const voce of voci) expect(voce).toContain('<span class="solo-lettori">3 nuovi</span>');
  });

  it("uno solo al singolare; in inglese nella sua lingua", async () => {
    vi.mocked(richiediUtente).mockResolvedValue(persona("investitore"));
    vi.mocked(contaAvvisiNonLetti).mockResolvedValue(1);
    expect(vociAvvisi(await disegna())[0]).toContain('<span class="solo-lettori">1 nuovo</span>');
    vi.mocked(richiediUtente).mockResolvedValue(persona("investitore", "en"));
    vi.mocked(contaAvvisiNonLetti).mockResolvedValue(2);
    const [voce] = vociAvvisi(await disegna());
    expect(voce).toContain("<span>Notifications</span>");
    expect(voce).toContain('<span class="solo-lettori">2 new</span>');
  });

  it("tutti letti: niente numero", async () => {
    vi.mocked(richiediUtente).mockResolvedValue(persona("investitore"));
    vi.mocked(contaAvvisiNonLetti).mockResolvedValue(0);
    for (const voce of vociAvvisi(await disegna())) expect(voce).not.toContain("solo-lettori");
  });

  it("se il conteggio non riesce il menu c'è lo stesso, e nel log va solo il tipo dell'errore", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      vi.mocked(richiediUtente).mockResolvedValue(persona("investitore"));
      vi.mocked(contaAvvisiNonLetti).mockRejectedValue(new TypeError("dettaglio da non scrivere: Ivo Investitore Esempio"));
      const html = await disegna();
      expect(html).toContain("Contenuto");
      expect(vociAvvisi(html).length).toBeGreaterThan(0);
      for (const voce of vociAvvisi(html)) expect(voce).not.toContain("solo-lettori");
      expect(log).toHaveBeenCalledWith("[area] avvisi da leggere non contati:", "TypeError");
      expect(JSON.stringify(log.mock.calls)).not.toContain("dettaglio da non scrivere");
    } finally {
      log.mockRestore();
    }
  });

  it("un cliente non ha avvisi da contare", async () => {
    vi.mocked(richiediUtente).mockResolvedValue(persona("cliente"));
    expect(await disegna()).toContain("Contenuto");
    expect(contaAvvisiNonLetti).not.toHaveBeenCalled();
  });
});
