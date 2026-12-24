// Le azioni degli avvisi chiedono di ridisegnare il layout dell'area (revalidatePath sul layout
// di /area): navigando tra le pagine dell'area il layout non si rifà da solo, e il numero accanto
// ad «Avvisi» resterebbe quello di prima. Per l'apertura di un avviso serve davvero: non scrive un
// messaggio flash, quindi nessun cookie nuovo fa ridisegnare la pagina. Chi entra, database,
// flash e redirect sono simulati.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { richiediUtente, type Utente } from "@/server/contesto";
import { apriAvviso, segnaAvvisiLetti } from "@/server/moduli/area";
import { scriviFlash } from "@/ui/server";
import { apriAvvisoAzione, segnaTuttiLettiAzione } from "./azioni";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", async (originale) => ({
  ...(await originale<typeof import("next/navigation")>()),
  // Come quello vero, lancia: l'azione finisce lì.
  redirect: vi.fn((percorso: string) => {
    throw new Error(`redirect ${percorso}`);
  }),
}));
vi.mock("@/server/contesto", () => ({ richiediUtente: vi.fn() }));
vi.mock("@/server/moduli/area", () => ({
  apriAvviso: vi.fn(),
  richiediMieiDati: vi.fn(),
  salvaAvvisiEmail: vi.fn(),
  salvaLinguaArea: vi.fn(),
  segnaAvvisiLetti: vi.fn(),
}));
vi.mock("@/server/auth/accesso", () => ({ cambiaPasswordDaDentro: vi.fn() }));
vi.mock("@/ui/server", () => ({ scriviFlash: vi.fn() }));

const OPERAZIONE = "30000000-0000-4000-8000-000000000001";
const AVVISO = "70000000-0000-4000-8000-000000000001";
const IVO: Utente = {
  id: "20000000-0000-4000-8000-000000000009",
  email: "investitore@esempio.test",
  nome: "Ivo Investitore Esempio",
  ruolo: "investitore",
  lingua: "it",
  contattoId: "10000000-0000-4000-8000-000000000009",
  aal: "aal2",
  mfaAttiva: false,
  sessioneId: "sessione-prova",
  identita: { tipo: "utente", utenteId: "20000000-0000-4000-8000-000000000009", aal: "aal2", mfaAttiva: false, canale: "web" },
  eAdmin: false,
};

function conAvviso(id: string): FormData {
  const dati = new FormData();
  dati.set("avviso", id);
  return dati;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(richiediUtente).mockResolvedValue(IVO);
});

describe("«Segna tutti come letti»", () => {
  it("segna, ridisegna il layout dell'area (il numero nel menu) e torna agli avvisi", async () => {
    vi.mocked(segnaAvvisiLetti).mockResolvedValue(3);
    await expect(segnaTuttiLettiAzione(new FormData())).rejects.toThrow("redirect /area/avvisi");
    expect(richiediUtente).toHaveBeenCalledWith({ ruoli: ["investitore"] }, "/area/avvisi");
    expect(segnaAvvisiLetti).toHaveBeenCalledWith(IVO);
    expect(revalidatePath).toHaveBeenCalledWith("/area", "layout");
    expect(scriviFlash).toHaveBeenCalledWith({ tipo: "successo", testo: "Avvisi segnati come letti" });
  });

  it("se la scrittura non riesce non ridisegna niente: messaggio d'errore e di nuovo gli avvisi", async () => {
    vi.mocked(segnaAvvisiLetti).mockRejectedValue(new Error("prova"));
    // messaggioDa scrive nel log il tipo degli errori inattesi: qui è voluto, non serve vederlo.
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await expect(segnaTuttiLettiAzione(new FormData())).rejects.toThrow("redirect /area/avvisi");
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(scriviFlash).toHaveBeenCalledWith(expect.objectContaining({ tipo: "errore" }));
    } finally {
      log.mockRestore();
    }
  });
});

describe("il clic su un avviso", () => {
  it("lo segna letto, ridisegna il layout dell'area e apre la scheda della sua operazione, senza flash", async () => {
    vi.mocked(apriAvviso).mockResolvedValue(OPERAZIONE);
    await expect(apriAvvisoAzione(conAvviso(AVVISO))).rejects.toThrow(`redirect /area/operazioni/${OPERAZIONE}`);
    expect(apriAvviso).toHaveBeenCalledWith(IVO, AVVISO);
    expect(revalidatePath).toHaveBeenCalledWith("/area", "layout");
    expect(scriviFlash).not.toHaveBeenCalled();
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it("un avviso senza operazione (non più sua) riporta agli avvisi", async () => {
    vi.mocked(apriAvviso).mockResolvedValue(null);
    await expect(apriAvvisoAzione(conAvviso(AVVISO))).rejects.toThrow("redirect /area/avvisi");
  });

  it("un id storto non arriva al database e non ridisegna niente", async () => {
    await expect(apriAvvisoAzione(conAvviso("non-un-id"))).rejects.toThrow("redirect /area/avvisi");
    expect(apriAvviso).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(scriviFlash).toHaveBeenCalledWith(expect.objectContaining({ tipo: "errore" }));
  });
});
