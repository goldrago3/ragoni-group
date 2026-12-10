// Prove del lavoro del sopralluogo rimasto sul telefono: le bozze e le foto di chi esce si
// contano (e solo le sue), l'avviso all'uscita dice quante sono e che si cancellano, e
// l'indicatore del guscio mostra le foto in caricamento fuori dalla pagina del loro sopralluogo.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DURATA_BOZZA,
  SCADENZA_FOTO,
  annunciaCaricamenti,
  bozzeDellaPersona,
  bozzeSulTelefono,
  bustaBozza,
  caricamentiDaMostrare,
  caricamentiInCorso,
  chiaveBozza,
  consiglioUscita,
  daAvvisare,
  descriviSopralluogo,
  fotoInVigore,
  fraseUscita,
  iscriviCaricamenti,
  lavoroDaAvvisare,
  lavoroSulTelefono,
  raggruppaFoto,
  riepilogaLavoro,
  sopralluogoDellaBozza,
  titoloUscita,
} from "./sul-telefono";

const adesso = Date.UTC(2026, 11, 10, 10, 0);
const IO = "utente-prova-1";
const ALTRO = "utente-prova-2";

function bozza(scrittaIl = adesso - 60_000, campi: unknown[] = ["note"]): string {
  return JSON.stringify({ campi, valori: { note: "Nota finta", presenti: "", voci: {} }, scrittaIl });
}

/** Una memoria del browser finta, con le stesse funzioni di localStorage che servono qui. */
function memoriaFinta(voci: Record<string, string>) {
  const chiavi = Object.keys(voci);
  return {
    get length() {
      return chiavi.length;
    },
    key: (i: number) => chiavi[i] ?? null,
    getItem: (chiave: string) => voci[chiave] ?? null,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  annunciaCaricamenti([]);
});

describe("bozze del taccuino sul telefono", () => {
  it("la chiave dice di chi è e di quale sopralluogo", () => {
    expect(chiaveBozza(IO, "s1")).toBe(`ragoni:sopralluogo:${IO}:s1`);
    expect(sopralluogoDellaBozza(chiaveBozza(IO, "s1"), IO)).toBe("s1");
    expect(sopralluogoDellaBozza(chiaveBozza(ALTRO, "s1"), IO)).toBeNull();
    expect(sopralluogoDellaBozza(`ragoni:sopralluogo:${IO}:`, IO)).toBeNull();
    expect(sopralluogoDellaBozza(`ragoni:sopralluogo:${IO}:s1:altro`, IO)).toBeNull();
    expect(sopralluogoDellaBozza("altra-chiave", IO)).toBeNull();
  });

  it("vale se è intera, della settimana e con almeno un campo riconoscibile", () => {
    expect(bustaBozza(bozza(), adesso)).toMatchObject({ campi: ["note"], scrittaIl: adesso - 60_000 });
    expect(bustaBozza(bozza(adesso, ["voce:umidita", "chissà", 3]), adesso)?.campi).toEqual(["voce:umidita"]);
    expect(bustaBozza(null, adesso)).toBeNull();
    expect(bustaBozza("{rovinata", adesso)).toBeNull();
    expect(bustaBozza(JSON.stringify("testo"), adesso)).toBeNull();
    expect(bustaBozza(bozza(adesso - DURATA_BOZZA - 1), adesso)).toBeNull();
    expect(bustaBozza(bozza(adesso + 3_600_000), adesso)).toBeNull();
    expect(bustaBozza(bozza(adesso, ["chissà"]), adesso)).toBeNull();
    expect(bustaBozza(JSON.stringify({ campi: ["note"], scrittaIl: adesso }), adesso)).toBeNull();
  });

  it("riconosce solo i campi che il taccuino conosce: una bozza con sole voci sconosciute non si conta", () => {
    // Scritta da una versione diversa dell'app: aprendo il sopralluogo non ci sarebbe niente da
    // recuperare (leggiBozza la scarta), quindi all'uscita non deve comparire «1 bozza non salvata».
    expect(bustaBozza(bozza(adesso, ["voce:sconosciuta"]), adesso)).toBeNull();
    expect(bustaBozza(bozza(adesso, ["voce:sconosciuta", "voce:umidita", "voce:umidita"]), adesso)?.campi).toEqual(["voce:umidita"]);
    expect(bustaBozza(bozza(adesso, ["presenti", "voce:Umidita", "voce:"]), adesso)?.campi).toEqual(["presenti"]);
    const voci: [string, string | null][] = [
      [chiaveBozza(IO, "s1"), bozza(adesso, ["voce:sconosciuta"])],
      [chiaveBozza(IO, "s2"), bozza(adesso, ["voce:occupazione"])],
    ];
    expect(bozzeDellaPersona(voci, IO, adesso)).toEqual(["s2"]);
  });

  it("si contano solo quelle buone di chi esce", () => {
    const voci: [string, string | null][] = [
      [chiaveBozza(IO, "s1"), bozza()],
      [chiaveBozza(IO, "s2"), bozza(adesso - DURATA_BOZZA - 1)],
      [chiaveBozza(ALTRO, "s3"), bozza()],
      [chiaveBozza(IO, "s4"), null],
      ["altra-chiave", bozza()],
    ];
    expect(bozzeDellaPersona(voci, IO, adesso)).toEqual(["s1"]);
  });

  it("si leggono dalla memoria del browser; senza memoria nessuna", () => {
    vi.stubGlobal("localStorage", memoriaFinta({ [chiaveBozza(IO, "s1")]: bozza(), "tema-altro-sito": "scuro" }));
    expect(bozzeSulTelefono(IO, adesso)).toEqual(["s1"]);
    expect(bozzeSulTelefono(ALTRO, adesso)).toEqual([]);
    vi.stubGlobal("localStorage", {
      get length(): number {
        throw new Error("memoria negata");
      },
    });
    expect(bozzeSulTelefono(IO, adesso)).toEqual([]);
  });
});

describe("foto non ancora caricate", () => {
  it("valgono due settimane; quelle senza data no", () => {
    expect(fotoInVigore({ creata: adesso - SCADENZA_FOTO }, adesso)).toBe(true);
    expect(fotoInVigore({ creata: adesso - SCADENZA_FOTO - 1 }, adesso)).toBe(false);
    expect(fotoInVigore({ creata: undefined as unknown as number }, adesso)).toBe(false);
  });

  it("si contano per sopralluogo, solo quelle di chi chiede", () => {
    const foto = [
      { utenteId: IO, sopralluogoId: "s1", etichetta: "ML-901" },
      { utenteId: IO, sopralluogoId: "s2", etichetta: "" },
      { utenteId: ALTRO, sopralluogoId: "s1", etichetta: "ML-901" },
      { utenteId: IO, sopralluogoId: "s1", etichetta: "ML-901" },
    ];
    expect(raggruppaFoto(foto, IO)).toEqual([
      { sopralluogoId: "s1", etichetta: "ML-901", quante: 2 },
      { sopralluogoId: "s2", etichetta: "", quante: 1 },
    ]);
    expect(raggruppaFoto(foto, "nessuno")).toEqual([]);
  });
});

describe("avviso all'uscita", () => {
  it("foto e bozze insieme per sopralluogo: prima quelli con le foto", () => {
    const lavoro = riepilogaLavoro(
      [
        { sopralluogoId: "s1", etichetta: "ML-901", quante: 3 },
        { sopralluogoId: "s2", etichetta: "ML-902", quante: 0 },
      ],
      ["s3", "s1", "s3"],
    );
    expect(lavoro).toEqual({
      foto: 3,
      bozze: 2,
      fotoIncerte: false,
      sopralluoghi: [
        { sopralluogoId: "s1", etichetta: "ML-901", foto: 3, bozza: true },
        { sopralluogoId: "s3", etichetta: "", foto: 0, bozza: true },
      ],
    });
    expect(daAvvisare(lavoro)).toBe(true);
    expect(daAvvisare(riepilogaLavoro([], []))).toBe(false);
    expect(daAvvisare(riepilogaLavoro([], [], true))).toBe(true);
  });

  it("dice quante sono e che uscendo si cancellano, al singolare e al plurale", () => {
    const una = riepilogaLavoro([{ sopralluogoId: "s1", etichetta: "ML-901", quante: 1 }], []);
    expect(titoloUscita(una)).toBe("Uscire senza caricare la foto?");
    expect(fraseUscita(una)).toBe("Su questo telefono c'è 1 foto non ancora caricata: uscendo si cancella e non si recupera.");
    expect(consiglioUscita(una)).toBe("Per non perderla apri il sopralluogo con la rete e aspetta che sia tutto caricato e salvato, poi esci.");

    const tante = riepilogaLavoro([{ sopralluogoId: "s1", etichetta: "ML-901", quante: 4 }], ["s2"]);
    expect(titoloUscita(tante)).toBe("Uscire senza caricare le foto e salvare la bozza?");
    expect(fraseUscita(tante)).toBe(
      "Su questo telefono ci sono 4 foto non ancora caricate e 1 bozza del taccuino non salvata: uscendo si cancellano e non si recuperano.",
    );
    expect(consiglioUscita(tante)).toBe("Per non perderle apri ogni sopralluogo con la rete e aspetta che sia tutto caricato e salvato, poi esci.");

    const bozze = riepilogaLavoro([], ["s1", "s2"]);
    expect(titoloUscita(bozze)).toBe("Uscire senza salvare le bozze?");
    expect(fraseUscita(bozze)).toBe("Su questo telefono ci sono 2 bozze del taccuino non salvate: uscendo si cancellano e non si recuperano.");
  });

  it("se le foto non si sono potute contare, avvisa lo stesso", () => {
    const incerte = riepilogaLavoro([], [], true);
    expect(titoloUscita(incerte)).toBe("Uscire lo stesso?");
    expect(fraseUscita(incerte)).toBe(
      "Non è stato possibile controllare le foto rimaste sul telefono: se ce ne sono di non caricate, uscendo si cancellano.",
    );
    expect(consiglioUscita(incerte)).toBe("");
    expect(fraseUscita(riepilogaLavoro([], ["s1"], true))).toMatch(/^Su questo telefono c'è 1 bozza .* Non è stato possibile controllare/);
  });

  it("ogni sopralluogo dice il codice dell'immobile, se si sa, e che cosa aspetta", () => {
    expect(descriviSopralluogo({ sopralluogoId: "s1", etichetta: "ML-901", foto: 2, bozza: true })).toEqual({
      titolo: "Sopralluogo ML-901",
      dettaglio: "2 foto e bozza del taccuino",
    });
    expect(descriviSopralluogo({ sopralluogoId: "s2", etichetta: "", foto: 0, bozza: true })).toEqual({
      titolo: "Sopralluogo",
      dettaglio: "bozza del taccuino",
    });
  });

  it("legge bozze e foto di chi esce; senza IndexedDB le foto sono zero", async () => {
    vi.stubGlobal("localStorage", memoriaFinta({ [chiaveBozza(IO, "s1")]: bozza(Date.now() - 1000) }));
    const lavoro = await lavoroSulTelefono(IO);
    expect(lavoro).toMatchObject({ foto: 0, bozze: 1, fotoIncerte: false });
    expect(lavoro.sopralluoghi.map((s) => s.sopralluogoId)).toEqual(["s1"]);
  });

  it("una memoria delle foto che non si apre vale come «non si sa», e la volta dopo si riprova", async () => {
    for (const evento of ["onerror", "onblocked"] as const) {
      vi.resetModules();
      let aperture = 0;
      // indexedDB.open che fallisce poco dopo, come fa il browser: errore, o bloccata da un'altra scheda.
      vi.stubGlobal("indexedDB", {
        open: () => {
          aperture += 1;
          const richiesta: Record<string, unknown> = { error: new Error("memoria finta rotta") };
          setTimeout(() => (richiesta[evento] as (() => void) | undefined)?.(), 0);
          return richiesta;
        },
      });
      const modulo = await import("./sul-telefono");
      // Prima della correzione: nessuna foto, come senza IndexedDB, e all'uscita nessun avviso.
      const lavoro = await modulo.lavoroSulTelefono(IO, 1000);
      expect(lavoro, evento).toMatchObject({ foto: 0, bozze: 0, fotoIncerte: true });
      expect(await modulo.lavoroDaAvvisare(IO), evento).toMatchObject({ fotoIncerte: true });
      // La scelta del sopralluogo invece non mostra niente, senza errori.
      expect(await modulo.fotoSulTelefono(IO), evento).toEqual([]);
      // L'apertura fallita non resta in memoria: ogni volta si riprova (prima restava per sempre).
      await expect(modulo.apriMemoriaFoto(), evento).rejects.toThrow();
      expect(aperture, evento).toBe(4);
    }
  });

  it("un'apertura che lancia subito un'eccezione vale come «non si sa»; senza IndexedDB nessuna foto", async () => {
    vi.resetModules();
    vi.stubGlobal("indexedDB", {
      open: () => {
        throw new Error("memoria negata");
      },
    });
    const conEccezione = await import("./sul-telefono");
    expect(await conEccezione.lavoroSulTelefono(IO, 1000)).toMatchObject({ fotoIncerte: true });
    vi.unstubAllGlobals();
    vi.resetModules();
    const senza = await import("./sul-telefono");
    expect(await senza.apriMemoriaFoto()).toBeNull();
    expect(await senza.lavoroSulTelefono(IO, 1000)).toMatchObject({ foto: 0, fotoIncerte: false });
  });

  it("prima di «Esci»: null se non c'è niente, il lavoro se c'è, e un conteggio rotto vale come «non si sa»", async () => {
    const niente = riepilogaLavoro([], []);
    const bozzaMia = riepilogaLavoro([], ["s1"]);
    expect(await lavoroDaAvvisare(IO, async () => niente)).toBeNull();
    expect(await lavoroDaAvvisare(IO, async () => bozzaMia)).toBe(bozzaMia);
    // Prima un conteggio rifiutato lasciava «Esci» fermo fino al ricaricamento della pagina.
    const rotto = await lavoroDaAvvisare(IO, async () => {
      throw new Error("conteggio finto rotto");
    });
    expect(rotto).toEqual(riepilogaLavoro([], [], true));
    expect(fraseUscita(rotto!)).toContain("Non è stato possibile controllare");
  });

  it("una memoria delle foto che non risponde non blocca l'uscita, ma vale come «non si sa»", async () => {
    vi.resetModules();
    // indexedDB.open che non risponde mai (né successo né errore).
    vi.stubGlobal("indexedDB", { open: () => ({}) });
    const { lavoroSulTelefono: leggi } = await import("./sul-telefono");
    const lavoro = await leggi(IO, 20);
    expect(lavoro).toMatchObject({ foto: 0, bozze: 0, fotoIncerte: true });
  });
});

describe("foto in caricamento, nel guscio", () => {
  const elenco = [
    { utenteId: IO, sopralluogoId: "s1", quante: 2 },
    { utenteId: IO, sopralluogoId: "s2", quante: 1 },
    { utenteId: ALTRO, sopralluogoId: "s3", quante: 5 },
  ];

  it("conta le foto di chi guarda fuori dalla pagina del loro sopralluogo", () => {
    expect(caricamentiDaMostrare(elenco, "/immobili", IO)).toEqual({ testo: "3 foto in caricamento", href: "/sopralluogo" });
    expect(caricamentiDaMostrare(elenco, "/sopralluogo/s1", IO)).toEqual({ testo: "1 foto in caricamento", href: "/sopralluogo/s2" });
    expect(caricamentiDaMostrare(elenco, "/sopralluogo/s2/stampa", IO)).toEqual({ testo: "2 foto in caricamento", href: "/sopralluogo/s1" });
    expect(caricamentiDaMostrare(elenco.slice(0, 1), "/sopralluogo/s1", IO)).toBeNull();
    expect(caricamentiDaMostrare(elenco, "/immobili", "nessuno")).toBeNull();
    expect(caricamentiDaMostrare([], "/immobili", IO)).toBeNull();
  });

  it("chi ascolta sente solo i cambi veri", () => {
    const ascoltatore = vi.fn();
    const smetti = iscriviCaricamenti(ascoltatore);
    annunciaCaricamenti([{ utenteId: IO, sopralluogoId: "s1", quante: 2 }]);
    annunciaCaricamenti([{ utenteId: IO, sopralluogoId: "s1", quante: 2 }]);
    expect(ascoltatore).toHaveBeenCalledTimes(1);
    expect(caricamentiInCorso()).toEqual([{ utenteId: IO, sopralluogoId: "s1", quante: 2 }]);
    annunciaCaricamenti([{ utenteId: IO, sopralluogoId: "s1", quante: 1 }]);
    expect(ascoltatore).toHaveBeenCalledTimes(2);
    smetti();
    annunciaCaricamenti([]);
    expect(ascoltatore).toHaveBeenCalledTimes(2);
    expect(caricamentiInCorso()).toEqual([]);
  });
});
