// Prove del motore delle foto con un browser e un server finti: una foto alla volta, ognuna
// confermata prima della successiva; errori di rete ripresi da soli dal passo raggiunto, senza
// fermarsi mai; rifiuti che si fermano; foto ritrovate nella memoria del telefono, anche già
// inviate (si riparte dalla conferma); la galleria riletta una volta a coda finita, anche
// quando la pagina era chiusa; niente lavoro senza rete; file senza tipo riconosciuti.
import { describe, expect, it } from "vitest";
import { MASSIMO_FOTO_PER_VOLTA, type EsitoConferma, type PrenotazioneFoto } from "../tipi";
import { MotoreFoto, conTipoFoto, eFoto, tipoFoto, type ServiziFoto } from "./motore";

type Risposta<T> = T | Error | "mai";
type Conservata = { file: File; ricevuta: string | null };

function scenario(opzioni: { inLinea?: boolean; salvate?: [string, Conservata][]; riduciUguale?: boolean } = {}) {
  const stato = { adesso: 1_000, inLinea: opzioni.inLinea ?? true };
  const orologi: { quando: number; fn: () => void; annullato: boolean }[] = [];
  const registro: string[] = [];
  /** I tipi mandati al server con la preparazione. */
  const tipi: string[] = [];
  const memoria = new Map<string, Conservata>(opzioni.salvate ?? []);
  const risposte = { prepara: [] as Risposta<PrenotazioneFoto>[], invia: [] as number[], conferma: [] as Risposta<EsitoConferma>[] };
  let chiavi = 0;
  const rispondi = <T,>(coda: Risposta<T>[], predefinita: T): Promise<T> => {
    const risposta = coda.shift() ?? predefinita;
    if (risposta === "mai") return new Promise<T>(() => {});
    return risposta instanceof Error ? Promise.reject(risposta) : Promise.resolve(risposta);
  };
  const servizi: ServiziFoto = {
    sopralluogoId: "00000000-0000-4000-8000-0000000000aa",
    riduci: async (file) => {
      registro.push(`riduci ${file.name}`);
      if (opzioni.riduciUguale) return file;
      return new File([await file.arrayBuffer()], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
    },
    prepara: (dati) => {
      const nome = String(dati.get("nomeFile"));
      registro.push(`prepara ${nome}`);
      tipi.push(String(dati.get("mime")));
      return rispondi(risposte.prepara, { ok: true, indirizzo: `https://archivio.esempio.test/${nome}`, ricevuta: `ricevuta-${nome}` });
    },
    invia: async (_indirizzo, file, progresso) => {
      registro.push(`invia ${file.name}`);
      progresso(0.5);
      progresso(1);
      return risposte.invia.shift() ?? 200;
    },
    conferma: (dati) => {
      registro.push(`conferma ${String(dati.get("ricevuta"))}`);
      return rispondi(risposte.conferma, { ok: true });
    },
    memoria: {
      salva: async (chiave, file) => {
        memoria.set(chiave, { file, ricevuta: null });
      },
      leggi: async () => [...memoria].map(([chiave, { file, ricevuta }]) => ({ chiave, file, ricevuta })),
      segnaRicevuta: async (chiave, ricevuta) => {
        const foto = memoria.get(chiave);
        if (foto) memoria.set(chiave, { ...foto, ricevuta });
      },
      togli: async (chiave) => {
        memoria.delete(chiave);
      },
    },
    anteprima: (file) => `blob:${file.name}`,
    liberaAnteprima: () => {},
    adesso: () => stato.adesso,
    inLinea: () => stato.inLinea,
    dopo: (ms, fn) => {
      const orologio = { quando: stato.adesso + ms, fn, annullato: false };
      orologi.push(orologio);
      return () => {
        orologio.annullato = true;
      };
    },
    nuovaChiave: () => `k${++chiavi}`,
  };
  const motore = new MotoreFoto(servizi);
  // La pagina del sopralluogo è aperta: rileggerla lascia un segno nel registro.
  const pagina = () => registro.push("aggiorna pagina");
  const scollega = motore.collega(pagina);
  /** Lascia finire tutto ciò che non aspetta l'orologio. */
  const calma = async () => {
    for (let giro = 0; giro < 5; giro++) await new Promise((risolvi) => setImmediate(risolvi));
  };
  /** Fa passare il tempo, con gli orologi che scattano. */
  const avanza = async (ms: number) => {
    const fine = stato.adesso + ms;
    for (;;) {
      const prossimo = orologi.filter((o) => !o.annullato && o.quando <= fine).sort((a, b) => a.quando - b.quando)[0];
      if (!prossimo) break;
      stato.adesso = Math.max(stato.adesso, prossimo.quando);
      prossimo.annullato = true;
      prossimo.fn();
      await calma();
    }
    stato.adesso = fine;
    await calma();
  };
  const quanteVolte = (voce: string) => registro.filter((r) => r === voce).length;
  return { motore, stato, registro, tipi, memoria, risposte, calma, avanza, pagina, scollega, quanteVolte };
}

const jpeg = (nome: string) => new File([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], nome, { type: "image/jpeg" });

describe("motore delle foto", () => {
  it("carica una foto alla volta, ognuna confermata prima di passare alla successiva", async () => {
    const { motore, registro, memoria, calma, avanza } = scenario();
    await motore.avvia();
    expect(motore.aggiungi([jpeg("cucina.jpg"), jpeg("bagno.png")])).toEqual({ oltre: 0, nonFoto: 0 });
    await calma();
    expect(registro).toEqual([
      "riduci cucina.jpg",
      "prepara cucina.jpg",
      "invia cucina.jpg",
      "conferma ricevuta-cucina.jpg",
      "riduci bagno.png",
      "prepara bagno.jpg",
      "invia bagno.jpg",
      "conferma ricevuta-bagno.jpg",
      "aggiorna pagina",
    ]);
    expect(memoria.size).toBe(0);
    expect(motore.istantanea().map((f) => f.stato)).toEqual(["caricata", "caricata"]);
    await avanza(5_000);
    expect(motore.istantanea()).toEqual([]);
  });

  it("rilegge la galleria una volta sola, a coda finita; le caricate restano in elenco fino ad allora", async () => {
    const { motore, risposte, calma, avanza, quanteVolte } = scenario();
    risposte.invia.push(200, 200, 200, 200, 200, 200, 0);
    await motore.avvia();
    motore.aggiungi(Array.from({ length: 7 }, (_, i) => jpeg(`stanza-${i}.jpg`)));
    await calma();
    // Sei caricate, l'ultima aspetta il prossimo tentativo: la galleria non si rilegge ancora.
    expect(quanteVolte("aggiorna pagina")).toBe(0);
    expect(motore.istantanea().map((f) => f.stato)).toEqual(["caricata", "caricata", "caricata", "caricata", "caricata", "caricata", "in_attesa"]);
    await avanza(2_000);
    expect(quanteVolte("aggiorna pagina")).toBe(1);
    expect(motore.istantanea()).toHaveLength(7);
    await avanza(4_000);
    expect(motore.istantanea()).toEqual([]);
  });

  it("con la pagina chiusa il motore va avanti; tornando, la galleria si rilegge subito", async () => {
    const { motore, memoria, calma, pagina, scollega, quanteVolte } = scenario();
    await motore.avvia();
    scollega();
    motore.aggiungi([jpeg("corridoio.jpg")]);
    await calma();
    expect(memoria.size).toBe(0);
    // Nessuno guarda: la foto caricata esce subito dall'elenco, la galleria aspetta il ritorno.
    expect(motore.istantanea()).toEqual([]);
    expect(quanteVolte("aggiorna pagina")).toBe(0);
    motore.collega(pagina);
    expect(quanteVolte("aggiorna pagina")).toBe(1);
    // Tornando una seconda volta non c'è niente di nuovo da mostrare.
    motore.collega(pagina);
    expect(quanteVolte("aggiorna pagina")).toBe(1);
  });

  it("conserva le foto nel telefono finché non sono confermate e le riprende alla riapertura", async () => {
    const primo = scenario({ inLinea: false });
    await primo.motore.avvia();
    primo.motore.aggiungi([jpeg("soggiorno.jpg")]);
    await primo.calma();
    expect(primo.registro).toEqual([]);
    expect([...primo.memoria.values()].map((f) => [f.file.name, f.ricevuta])).toEqual([["soggiorno.jpg", null]]);
    primo.motore.ferma();

    const secondo = scenario({ salvate: [...primo.memoria] });
    await secondo.motore.avvia();
    await secondo.calma();
    expect(secondo.registro).toContain("conferma ricevuta-soggiorno.jpg");
    expect(secondo.memoria.size).toBe(0);
    // Avviato una seconda volta (la pagina si riapre), non riprende niente due volte.
    await secondo.motore.avvia();
    await secondo.calma();
    expect(secondo.quanteVolte("conferma ricevuta-soggiorno.jpg")).toBe(1);
  });

  it("una foto già inviata riparte dalla conferma alla riapertura, con la ricevuta conservata", async () => {
    const primo = scenario();
    primo.risposte.conferma.push("mai");
    await primo.motore.avvia();
    primo.motore.aggiungi([jpeg("cantina.jpg")]);
    await primo.calma();
    expect(primo.motore.istantanea()[0]?.stato).toBe("conferma");
    // La pagina si chiude mentre la conferma è per strada: nel telefono resta la ricevuta.
    primo.motore.ferma();
    expect([...primo.memoria.values()].map((f) => f.ricevuta)).toEqual(["ricevuta-cantina.jpg"]);

    const secondo = scenario({ salvate: [...primo.memoria] });
    await secondo.motore.avvia();
    await secondo.calma();
    // Né riduzione né invio: solo la conferma, che riconosce una foto già salvata.
    expect(secondo.registro).toEqual(["conferma ricevuta-cantina.jpg", "aggiorna pagina"]);
    expect(secondo.memoria.size).toBe(0);
  });

  it("senza rete aspetta, e riparte quando la rete torna", async () => {
    const { motore, stato, registro, calma } = scenario({ inLinea: false });
    await motore.avvia();
    motore.aggiungi([jpeg("ingresso.jpg")]);
    await calma();
    expect(motore.istantanea()[0]?.stato).toBe("in_attesa");
    stato.inLinea = true;
    motore.riprendi();
    await calma();
    expect(registro).toContain("conferma ricevuta-ingresso.jpg");
  });

  it("dopo un errore di rete nell'invio riprova da sola, più tardi", async () => {
    const { motore, risposte, registro, calma, avanza } = scenario();
    risposte.invia.push(0, 503);
    await motore.avvia();
    motore.aggiungi([jpeg("camera.jpg")]);
    await calma();
    expect(motore.istantanea()[0]).toMatchObject({ stato: "in_attesa", tentativi: 1, errore: "Connessione lenta: riprovo da sola." });
    await avanza(2_000);
    expect(motore.istantanea()[0]).toMatchObject({ stato: "in_attesa", tentativi: 2 });
    await avanza(5_000);
    expect(motore.istantanea()[0]?.stato).toBe("caricata");
    // La foto si riduce una volta sola; il link si chiede a ogni tentativo.
    expect(registro.filter((r) => r.startsWith("riduci"))).toHaveLength(1);
    expect(registro.filter((r) => r.startsWith("prepara"))).toHaveLength(3);
  });

  it("con la rete debole non si ferma mai: riprova ogni minuto finché passa", async () => {
    const { motore, risposte, memoria, avanza, calma, quanteVolte } = scenario();
    risposte.invia.push(...Array.from({ length: 20 }, () => 0));
    await motore.avvia();
    motore.aggiungi([jpeg("vano-scala.jpg")]);
    await calma();
    await avanza(600_000);
    expect(motore.istantanea()[0]).toMatchObject({ stato: "in_attesa", errore: "Connessione debole: riprovo ogni minuto." });
    await avanza(600_000);
    // Passata al ventunesimo tentativo: confermata, mostrata in galleria e tolta dal telefono.
    expect(quanteVolte("invia vano-scala.jpg")).toBe(21);
    expect(quanteVolte("aggiorna pagina")).toBe(1);
    expect(memoria.size).toBe(0);
  });

  it("se si perde la risposta della conferma, ripete solo la conferma, e non prima di venti secondi", async () => {
    const { motore, risposte, registro, calma, avanza, quanteVolte } = scenario();
    risposte.conferma.push(new TypeError("Failed to fetch"));
    await motore.avvia();
    motore.aggiungi([jpeg("balcone.jpg")]);
    await calma();
    // Nemmeno la rete che torna, o la pagina di nuovo in primo piano, la fa ripetere prima.
    motore.riprendi();
    await calma();
    await avanza(19_000);
    expect(quanteVolte("conferma ricevuta-balcone.jpg")).toBe(1);
    await avanza(1_000);
    expect(registro).toEqual([
      "riduci balcone.jpg",
      "prepara balcone.jpg",
      "invia balcone.jpg",
      "conferma ricevuta-balcone.jpg",
      "conferma ricevuta-balcone.jpg",
      "aggiorna pagina",
    ]);
  });

  it("una chiamata che non risponde più si considera persa e si riprova", async () => {
    const { motore, risposte, registro, calma, avanza } = scenario();
    risposte.prepara.push("mai");
    await motore.avvia();
    motore.aggiungi([jpeg("soffitta.jpg")]);
    await calma();
    expect(motore.istantanea()[0]?.stato).toBe("preparazione");
    await avanza(90_000 + 2_000);
    expect(motore.istantanea()[0]?.stato).toBe("caricata");
    expect(registro.filter((r) => r.startsWith("prepara"))).toHaveLength(2);
  });

  it("un rifiuto si ferma con il suo messaggio; riprova e togli li decide chi scatta", async () => {
    const { motore, risposte, registro, memoria, calma } = scenario();
    risposte.prepara.push({ ok: false, messaggio: "Sopralluogo non trovato: ricarica la pagina." });
    risposte.conferma.push({ messaggio: "Caricamento scaduto: riprova." });
    await motore.avvia();
    motore.aggiungi([jpeg("tetto.jpg"), jpeg("facciata.jpg")]);
    await calma();
    expect(motore.istantanea().map((f) => [f.stato, f.errore])).toEqual([
      ["errore", "Sopralluogo non trovato: ricarica la pagina."],
      ["errore", "Caricamento scaduto: riprova."],
    ]);
    // Le foto ferme restano nel telefono, senza la ricevuta che non vale più.
    expect([...memoria.values()].map((f) => f.ricevuta)).toEqual([null, null]);
    const [tetto, facciata] = motore.istantanea();
    motore.togli(tetto?.chiave ?? "");
    motore.riprova(facciata?.chiave ?? "");
    await calma();
    expect(motore.istantanea().map((f) => f.stato)).toEqual(["caricata"]);
    expect(memoria.size).toBe(0);
    // Dopo una conferma rifiutata si rifà tutto il giro, con un link nuovo.
    expect(registro.filter((r) => r === "prepara facciata.jpg")).toHaveLength(2);
  });

  it("riprova tutte insieme le foto ferme, e le toglie tutte se non servono più", async () => {
    const { motore, risposte, memoria, calma } = scenario();
    const rifiuto = { ok: false as const, messaggio: "Rifiutata." };
    risposte.prepara.push(rifiuto, rifiuto, rifiuto, rifiuto);
    await motore.avvia();
    motore.aggiungi([jpeg("uno.jpg"), jpeg("due.jpg")]);
    await calma();
    expect(motore.istantanea().map((f) => f.stato)).toEqual(["errore", "errore"]);
    motore.riprovaTutte();
    await calma();
    expect(motore.istantanea().map((f) => f.stato)).toEqual(["errore", "errore"]);
    motore.togliFerme();
    expect(motore.istantanea()).toEqual([]);
    await calma();
    expect(memoria.size).toBe(0);
  });

  it("un link scaduto o un file non arrivato non è un rifiuto: la foto riparte da capo, da sola", async () => {
    const { motore, risposte, registro, calma, avanza } = scenario();
    risposte.conferma.push({ messaggio: "Link della foto scaduto: riparte da capo.", riparti: true });
    await motore.avvia();
    motore.aggiungi([jpeg("terrazzo.jpg")]);
    await calma();
    expect(motore.istantanea()[0]).toMatchObject({ stato: "in_attesa", tentativi: 1 });
    await avanza(2_000);
    expect(motore.istantanea()[0]?.stato).toBe("caricata");
    expect(registro.filter((r) => r === "prepara terrazzo.jpg")).toHaveLength(2);
    expect(registro.filter((r) => r === "invia terrazzo.jpg")).toHaveLength(2);
    expect(registro.filter((r) => r.startsWith("riduci"))).toHaveLength(1);
  });

  it("lascia fuori ciò che non è una foto e quello che supera il massimo per volta", async () => {
    const { motore, memoria, calma } = scenario({ inLinea: false });
    await motore.avvia();
    const troppe = Array.from({ length: MASSIMO_FOTO_PER_VOLTA + 3 }, (_, i) => jpeg(`foto-${i}.jpg`));
    expect(motore.aggiungi(troppe)).toEqual({ oltre: 3, nonFoto: 0 });
    expect(motore.aggiungi([new File(["%PDF"], "visura.pdf", { type: "application/pdf" })])).toEqual({ oltre: 0, nonFoto: 1 });
    await calma();
    expect(motore.istantanea()).toHaveLength(MASSIMO_FOTO_PER_VOLTA);
    expect(memoria.size).toBe(MASSIMO_FOTO_PER_VOLTA);
  });

  it("una foto senza tipo (il browser non lo sa dire) lo prende dall'estensione e parte", async () => {
    expect(tipoFoto(new File([""], "scatto.HEIC"))).toBe("image/heic");
    expect(tipoFoto(new File([""], "scatto.heif"))).toBe("image/heic");
    expect(tipoFoto(new File([""], "pianta.jpeg"))).toBe("image/jpeg");
    expect(tipoFoto(new File([""], "nota.txt"))).toBe("");
    expect(tipoFoto(new File([""], "visura.pdf", { type: "application/pdf" }))).toBe("");
    expect(eFoto(new File([""], "scatto.HEIC"))).toBe(true);
    expect(eFoto(new File([""], "senza-estensione"))).toBe(false);
    const conTipo = jpeg("cucina.jpg");
    expect(conTipoFoto(conTipo)).toBe(conTipo);

    // Il browser non sa ridurla (HEIC fuori da Safari): parte com'è, con il suo tipo.
    const { motore, tipi, memoria, calma } = scenario({ riduciUguale: true });
    await motore.avvia();
    motore.aggiungi([new File([new Uint8Array([0, 0, 0, 24])], "scatto.HEIC")]);
    await calma();
    expect(tipi).toEqual(["image/heic"]);
    expect(motore.istantanea()[0]?.stato).toBe("caricata");
    expect(memoria.size).toBe(0);
  });
});
