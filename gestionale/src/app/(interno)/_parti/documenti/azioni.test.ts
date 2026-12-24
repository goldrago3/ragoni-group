// L'azione di caricamento applica la regola della persona (valori.ts) con gli investitori veri
// dell'operazione, prima di scrivere: con chi entra, archivio e database simulati si controlla
// che una svista non arrivi né a caricaDocumento né al link firmato dei file grandi.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STATO_VUOTO } from "@/lib/moduli";
import { richiediUtente, type Utente } from "@/server/contesto";
import { caricaDocumento, preparaCaricamento } from "@/server/documenti";
import { investitoriOperazione } from "@/server/moduli/documenti";
import { caricaDocumentoAzione, preparaCaricamentoAzione } from "./azioni";
import { ERRORE_IDENTITA, ERRORI_PERSONA } from "./valori";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/contesto", () => ({ richiediUtente: vi.fn() }));
vi.mock("@/server/documenti", async (originale) => ({
  ...(await originale<typeof import("@/server/documenti")>()),
  caricaDocumento: vi.fn(),
  preparaCaricamento: vi.fn(),
}));
vi.mock("@/server/moduli/documenti", () => ({ investitoriOperazione: vi.fn() }));

const OPERAZIONE = "30000000-0000-4000-8000-000000000001";
const UNO = "10000000-0000-4000-8000-000000000007";
const DUE = "10000000-0000-4000-8000-000000000008";
const ESTRANEO = "10000000-0000-4000-8000-000000000099";
const SOCIO: Utente = {
  id: "20000000-0000-4000-8000-000000000002",
  email: "socio@esempio.test",
  nome: "Socio Esempio",
  ruolo: "socio",
  lingua: "it",
  contattoId: null,
  aal: "aal2",
  mfaAttiva: true,
  sessioneId: "sessione-socio",
  identita: { tipo: "utente", utenteId: "20000000-0000-4000-8000-000000000002", aal: "aal2", mfaAttiva: true, canale: "web" },
  eAdmin: false,
};

/** Il modulo come lo manda la scheda dell'operazione: un contratto per gli investitori, senza persona. */
const CONTRATTO = {
  titolo: "Contratto di prestito di prova",
  tipo: "contratto",
  operazioneId: OPERAZIONE,
  visibileInvestitori: "on",
  visibileCollaboratori: "1",
  percorso: `/operazioni/${OPERAZIONE}`,
};

function modulo(campi: Record<string, string>, conFile = true): FormData {
  const dati = new FormData();
  for (const [nome, valore] of Object.entries(campi)) dati.set(nome, valore);
  if (conFile) dati.set("file", new File(["%PDF-1.7 prova"], "contratto.pdf", { type: "application/pdf" }));
  return dati;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(richiediUtente).mockResolvedValue(SOCIO);
  vi.mocked(investitoriOperazione).mockResolvedValue([
    { id: UNO, nome: "Investitore Uno Esempio" },
    { id: DUE, nome: "Investitrice Due Esempio" },
  ]);
  vi.mocked(caricaDocumento).mockResolvedValue({ id: "40000000-0000-4000-8000-000000000001" });
});

describe("caricare un documento nella scheda di un'operazione con investitori", () => {
  it("un contratto per gli investitori senza la persona: errore sul campo e niente caricamento", async () => {
    const stato = await caricaDocumentoAzione(STATO_VUOTO, modulo(CONTRATTO));
    expect(stato.ok).toBeFalsy();
    expect(stato.errori).toEqual({ contattoId: ERRORI_PERSONA.scegli });
    expect(stato.valori?.titolo).toBe(CONTRATTO.titolo);
    expect(investitoriOperazione).toHaveBeenCalledWith(SOCIO, OPERAZIONE);
    expect(caricaDocumento).not.toHaveBeenCalled();
  });

  it("una persona che non ha una posizione nell'operazione: errore e niente caricamento", async () => {
    const stato = await caricaDocumentoAzione(STATO_VUOTO, modulo({ ...CONTRATTO, contattoId: ESTRANEO }));
    expect(stato.errori).toEqual({ contattoId: ERRORI_PERSONA.estranea });
    expect(caricaDocumento).not.toHaveBeenCalled();
  });

  it("con la sua persona si carica, legato a lei", async () => {
    const stato = await caricaDocumentoAzione(STATO_VUOTO, modulo({ ...CONTRATTO, contattoId: DUE }));
    expect(stato.ok).toBe(true);
    expect(caricaDocumento).toHaveBeenCalledWith(
      SOCIO,
      expect.any(File),
      expect.objectContaining({ operazioneId: OPERAZIONE, contattoId: DUE, tipo: "contratto", visibileInvestitori: true }),
    );
  });

  it("un rendiconto di tutta l'operazione si carica senza persona", async () => {
    const stato = await caricaDocumentoAzione(STATO_VUOTO, modulo({ ...CONTRATTO, tipo: "rendiconto" }));
    expect(stato.ok).toBe(true);
    expect(caricaDocumento).toHaveBeenCalledWith(SOCIO, expect.any(File), expect.objectContaining({ contattoId: undefined }));
  });

  it("file grandi: il controllo viene prima del link firmato", async () => {
    const dati = modulo(CONTRATTO, false);
    dati.set("nomeFile", "contratto.pdf");
    dati.set("dimensione", String(6 * 1024 * 1024));
    dati.set("mime", "application/pdf");
    const esito = await preparaCaricamentoAzione(dati);
    expect(esito).toMatchObject({ ok: false, stato: { errori: { contattoId: ERRORI_PERSONA.scegli } } });
    expect(preparaCaricamento).not.toHaveBeenCalled();
  });
});

describe("fuori dalla scheda di un'operazione", () => {
  it("un documento di cantiere non chiede chi sono gli investitori", async () => {
    const stato = await caricaDocumentoAzione(
      STATO_VUOTO,
      modulo({ titolo: "Computo di prova", tipo: "computo", cantiereId: "50000000-0000-4000-8000-000000000001", visibileCollaboratori: "1" }),
    );
    expect(stato.ok).toBe(true);
    expect(investitoriOperazione).not.toHaveBeenCalled();
  });
});

describe("documenti d'identità (solo l'amministratore, policy 0040)", () => {
  const IDENTITA = { titolo: "Carta d'identità di prova", tipo: "identita", contattoId: UNO, visibileCollaboratori: "1", percorso: `/rubrica/${UNO}` };

  it("chi non è amministratore non li carica: errore sul tipo, i valori restano, niente file", async () => {
    const stato = await caricaDocumentoAzione(STATO_VUOTO, modulo(IDENTITA));
    expect(stato.ok).toBeFalsy();
    expect(stato.messaggio).toBe(ERRORE_IDENTITA);
    expect(stato.errori).toEqual({ tipo: ERRORE_IDENTITA });
    expect(stato.valori?.titolo).toBe(IDENTITA.titolo);
    expect(caricaDocumento).not.toHaveBeenCalled();
  });

  it("nemmeno con i file grandi: il rifiuto viene prima del link firmato", async () => {
    const dati = modulo(IDENTITA, false);
    dati.set("nomeFile", "carta.pdf");
    dati.set("dimensione", String(6 * 1024 * 1024));
    dati.set("mime", "application/pdf");
    const esito = await preparaCaricamentoAzione(dati);
    expect(esito).toMatchObject({ ok: false, stato: { messaggio: ERRORE_IDENTITA, errori: { tipo: ERRORE_IDENTITA } } });
    expect(preparaCaricamento).not.toHaveBeenCalled();
  });

  it("l'amministratore li carica", async () => {
    vi.mocked(richiediUtente).mockResolvedValue({ ...SOCIO, ruolo: "amministratore", eAdmin: true });
    const stato = await caricaDocumentoAzione(STATO_VUOTO, modulo(IDENTITA));
    expect(stato.ok).toBe(true);
    expect(caricaDocumento).toHaveBeenCalledWith(expect.objectContaining({ eAdmin: true }), expect.any(File), expect.objectContaining({ tipo: "identita" }));
  });
});
