// Prove del motore delle foto con un browser e un server finti: una foto alla volta, ognuna
// confermata prima della successiva; errori di rete ripresi da soli dal passo raggiunto; rifiuti
// che si fermano; foto ritrovate nella memoria del telefono; niente lavoro senza rete.
import { describe, expect, it } from "vitest";
import { MASSIMO_FOTO_PER_VOLTA, type EsitoConferma, type PrenotazioneFoto } from "../tipi";
import { MotoreFoto, eFoto, type ServiziFoto } from "./motore";

type Risposta<T> = T | Error | "mai";

function scenario(opzioni: { inLinea?: boolean; salvate?: [string, File][] } = {}) {
  const stato = { adesso: 1_000, inLinea: opzioni.inLinea ?? true };
  const orologi: { quando: number; fn: () => void; annullato: boolean }[] = [];
  const registro: string[] = [];
  const memoria = new Map<string, File>(opzioni.salvate ?? []);
  const risposte = { prepara: [] as Risposta<PrenotazioneFoto>[], invia: [] as number[], conferma: [] as Risposta<EsitoConferma>[] };
  let chiavi = 0;
  const rispondi = <T>(coda: Risposta<T>[], predefinita: T): Promise<T> => {
    const risposta = coda.shift() ?? predefinita;
    if (risposta === "mai") return new Promise<T>(() => {});
    return risposta instanceof Error ? Promise.reject(risposta) : Promise.resolve(risposta);
  };
  const servizi: ServiziFoto = {
    sopralluogoId: "00000000-0000-4000-8000-0000000000aa",
    riduci: async (file) => {
      registro.push(`riduci ${file.name}`);
      return new File([await file.arrayBuffer()], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
    },
    prepara: (dati) => {
      const nome = String(dati.get("nomeFile"));
      registro.push(`prepara ${nome}`);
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
        memoria.set(chiave, file);
      },
      leggi: async () => [...memoria].map(([chiave, file]) => ({ chiave, file })),
      togli: async (chiave) => {
        memoria.delete(chiave);
      },
    },
    anteprima: (file) => `blob:${file.name}`,
    liberaAnteprima: () => {},
    aggiornaPagina: () => registro.push("aggiorna pagina"),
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
  return { motore, stato, registro, memoria, risposte, calma, avanza };
}

const jpeg = (nome: string) => new File([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], nome, { type: "image/jpeg" });

describe("motore delle foto", () => {
  it("carica una foto alla volta, ognuna confermata prima di passare alla successiva", async () => {
    const { motore, registro, memoria, calma, avanza } = scenario();
    await motore.avvia();
    expect(motore.aggiungi([jpeg("cucina.jpg"), jpeg("bagno.png")])).toBe(0);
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

  it("conserva le foto nel telefono finché non sono confermate e le riprende alla riapertura", async () => {
    const primo = scenario({ inLinea: false });
    await primo.motore.avvia();
    primo.motore.aggiungi([jpeg("soggiorno.jpg")]);
    await primo.calma();
    expect(primo.registro).toEqual([]);
    expect([...primo.memoria.values()].map((f) => f.name)).toEqual(["soggiorno.jpg"]);
    primo.motore.ferma();

    const secondo = scenario({ salvate: [...primo.memoria] });
    await secondo.motore.avvia();
    await secondo.calma();
    expect(secondo.registro).toContain("conferma ricevuta-soggiorno.jpg");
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

  it("se si perde la risposta della conferma, ripete solo la conferma", async () => {
    const { motore, risposte, registro, calma, avanza } = scenario();
    risposte.conferma.push(new TypeError("Failed to fetch"));
    await motore.avvia();
    motore.aggiungi([jpeg("balcone.jpg")]);
    await calma();
    await avanza(2_000);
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
    motore.aggiungi([jpeg("cantina.jpg")]);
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
    // Le foto ferme restano nel telefono.
    expect(memoria.size).toBe(2);
    const [tetto, facciata] = motore.istantanea();
    motore.togli(tetto?.chiave ?? "");
    motore.riprova(facciata?.chiave ?? "");
    await calma();
    expect(motore.istantanea().map((f) => f.stato)).toEqual(["caricata"]);
    expect(memoria.size).toBe(0);
    // Dopo una conferma rifiutata si rifà tutto il giro, con un link nuovo.
    expect(registro.filter((r) => r === "prepara facciata.jpg")).toHaveLength(2);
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

  it("scarta ciò che non è una foto e oltre il massimo per volta", async () => {
    const { motore, memoria, calma } = scenario({ inLinea: false });
    await motore.avvia();
    const troppe = Array.from({ length: MASSIMO_FOTO_PER_VOLTA + 3 }, (_, i) => jpeg(`foto-${i}.jpg`));
    expect(motore.aggiungi(troppe)).toBe(3);
    motore.aggiungi([new File(["%PDF"], "visura.pdf", { type: "application/pdf" })]);
    await calma();
    const ultima = motore.istantanea().at(-1);
    expect(ultima).toMatchObject({ stato: "errore", errore: "Non è una foto: toglila." });
    expect(memoria.size).toBe(MASSIMO_FOTO_PER_VOLTA);
    motore.togli(ultima?.chiave ?? "");
    expect(motore.istantanea()).toHaveLength(MASSIMO_FOTO_PER_VOLTA);
    expect(eFoto(new File([""], "scatto.HEIC"))).toBe(true);
    expect(eFoto(new File([""], "nota.txt"))).toBe(false);
  });
});
