// Prove delle regole pure della modalità sopralluogo: voci della check list rapida, lettura e
// unione delle verifiche salvate, campi del taccuino, ore e «Chi c'era».
import { describe, expect, it } from "vitest";
import {
  CHIAVI_VOCI,
  ESITI,
  GIUDIZI,
  INFO_GIUDIZI,
  MASSIMO_NOTA_VOCE,
  MASSIMO_PRESENTI,
  TUTTI_I_CAMPI,
  VOCI_RAPIDE,
  alternaPresente,
  campiDaSalvare,
  cePresente,
  durata,
  eCampoTaccuino,
  leggiVerifiche,
  modificheDa,
  nomiPresenti,
  perCampoOra,
  prossimoPasso,
  stessoGiorno,
  quanteFoto,
  riassuntoVerifiche,
  statiVuoti,
  statoCheckList,
  unisciVerifiche,
  valoreDi,
  voceDi,
  vociNonViste,
  type ValoriTaccuino,
} from "./valori";

describe("check list rapida", () => {
  it("ha le voci della specifica, una per chiave e nell'ordine delle chiavi", () => {
    expect(VOCI_RAPIDE.map((v) => v.chiave)).toEqual([...CHIAVI_VOCI]);
    expect(new Set(VOCI_RAPIDE.map((v) => v.nome)).size).toBe(VOCI_RAPIDE.length);
    for (const voce of VOCI_RAPIDE) {
      expect(Object.keys(voce.valori).sort()).toEqual([...ESITI].sort());
      for (const valore of Object.values(voce.valori)) expect(valore.length).toBeLessThanOrEqual(20);
    }
  });

  it("ha un nome e un tono per ogni giudizio", () => {
    expect(Object.keys(INFO_GIUDIZI).sort()).toEqual([...GIUDIZI].sort());
  });

  it("legge le verifiche salvate scartando ciò che non è una voce", () => {
    const lette = leggiVerifiche([
      { voce: "  Umidità e muffe ", esito: "ko", nota: " Macchie in bagno " },
      { voce: "Infissi", esito: "rotto" },
      { voce: "", esito: "ok" },
      { esito: "ok" },
      "testo",
      null,
      ["voce"],
      { voce: "Rumori", chiave: "rumori", esito: "ok", valore: "Silenzioso", nota: "   " },
    ]);
    expect(lette).toEqual([
      { voce: "Umidità e muffe", esito: "ko", nota: "Macchie in bagno" },
      { voce: "Infissi" },
      { voce: "Rumori", chiave: "rumori", esito: "ok", valore: "Silenzioso" },
    ]);
    expect(leggiVerifiche({ voce: "Infissi" })).toEqual([]);
    expect(leggiVerifiche(null)).toEqual([]);
  });

  it("riconosce la voce per chiave o, nelle verifiche scritte prima, per nome", () => {
    expect(voceDi({ voce: "Qualsiasi", chiave: "luce" })?.nome).toBe("Luce ed esposizione");
    expect(voceDi({ voce: "umidita e MUFFE" })?.chiave).toBe("umidita");
    expect(voceDi({ voce: "Umidità e infiltrazioni" })).toBeUndefined();
    expect(voceDi({ voce: "Stato generale", chiave: "sconosciuta" })).toBeUndefined();
  });

  it("dà lo stato di ogni voce e mette da parte le verifiche fuori elenco", () => {
    const { voci, altre } = statoCheckList([
      { voce: "Impianto elettrico", chiave: "impianto_elettrico", esito: "ko", valore: "Da rifare", nota: "Quadro vecchio" },
      { voce: "Umidità", esito: "ok" },
      { voce: "Occupazione", nota: "Inquilino fino a marzo" },
      { voce: "Impianto elettrico", esito: "ok" },
    ]);
    expect(voci.impianto_elettrico).toEqual({ esito: "ko", nota: "Quadro vecchio" });
    expect(voci.occupazione).toEqual({ esito: null, nota: "Inquilino fino a marzo" });
    expect(voci.umidita).toEqual({ esito: null, nota: "" });
    expect(altre).toEqual([
      { voce: "Umidità", esito: "ok" },
      { voce: "Impianto elettrico", esito: "ok" },
    ]);
    expect(vociNonViste(voci).map((v) => v.chiave)).not.toContain("occupazione");
    expect(vociNonViste(voci)).toHaveLength(CHIAVI_VOCI.length - 2);
  });

  it("unisce le modifiche: riscrive al loro posto, toglie le vuote, aggiunge in fondo e conserva il resto", () => {
    const esistenti = [
      { voce: "Umidità", esito: "ok" },
      { voce: "Infissi", esito: "ok", nota: "Doppi vetri" },
      { voce: "Rumori", chiave: "rumori", esito: "ko", valore: "Rumoroso" },
      { voce: "Infissi", esito: "ko" },
      { voce: "Stato generale", chiave: "stato_generale", esito: "da_verificare" },
    ];
    const unite = unisciVerifiche(esistenti, [
      { chiave: "infissi", esito: "da_verificare", nota: " Una finestra non chiude " },
      { chiave: "stato_generale", esito: null, nota: "" },
      { chiave: "occupazione", esito: null, nota: "Chiedere al custode" },
      { chiave: "luce", esito: "ok", nota: null },
    ]);
    expect(unite).toEqual([
      { voce: "Umidità", esito: "ok" },
      { voce: "Infissi", chiave: "infissi", esito: "da_verificare", valore: "Da sistemare", nota: "Una finestra non chiude" },
      { voce: "Rumori", chiave: "rumori", esito: "ko", valore: "Rumoroso" },
      { voce: "Luce ed esposizione", chiave: "luce", esito: "ok", valore: "Buona" },
      { voce: "Occupazione", chiave: "occupazione", nota: "Chiedere al custode" },
    ]);
  });

  it("taglia la nota di una voce alla lunghezza massima", () => {
    const [unica] = unisciVerifiche([], [{ chiave: "rumori", esito: "ok", nota: "x".repeat(MASSIMO_NOTA_VOCE + 50) }]);
    expect(unica?.nota).toHaveLength(MASSIMO_NOTA_VOCE);
  });

  it("mostra il valore breve della voce, quello salvato o il nome dell'esito", () => {
    expect(valoreDi({ voce: "Infissi", esito: "ko" })).toBe("Da cambiare");
    expect(valoreDi({ voce: "Giardino", esito: "da_verificare", valore: "Incolto" })).toBe("Incolto");
    expect(valoreDi({ voce: "Giardino", esito: "ok" })).toBe("A posto");
    expect(valoreDi({ voce: "Giardino", nota: "Da vedere" })).toBeNull();
  });

  it("conta esiti e problemi per il riepilogo", () => {
    expect(
      riassuntoVerifiche([
        { voce: "a", esito: "ok" },
        { voce: "b", esito: "ko" },
        { voce: "c", esito: "ko" },
        { voce: "d", esito: "da_verificare" },
        { voce: "e", nota: "solo nota" },
      ]),
    ).toEqual({ totale: 5, ok: 1, daVerificare: 1, ko: 2 });
  });
});

describe("campi del taccuino", () => {
  const valori: ValoriTaccuino = {
    note: "Cucina grande, bagno cieco.",
    presenti: "Socio Esempio, Agente Finto (agente)",
    voci: { ...statiVuoti(), infissi: { esito: "ko", nota: "Legno marcio" }, luce: { esito: null, nota: "" } },
  };

  it("manda solo i campi indicati e l'azione li rilegge uguali", () => {
    const coppie = campiDaSalvare(valori, ["note", "voce:infissi", "voce:luce"]);
    expect(coppie[0]).toEqual(["campi", "note,voce:infissi,voce:luce"]);
    const letti = Object.fromEntries(coppie.slice(1).map(([k, v]) => [k, v === "" ? undefined : v]));
    expect(modificheDa(coppie[0]?.[1], letti)).toEqual({
      note: "Cucina grande, bagno cieco.",
      voci: [
        { chiave: "infissi", esito: "ko", nota: "Legno marcio" },
        { chiave: "luce", esito: null, nota: null },
      ],
    });
  });

  it("senza elenco salva tutto; ignora i nomi sconosciuti e gli esiti non validi", () => {
    const tutto = modificheDa("tutti", { note: "Testo", esito_luce: "ok", esito_rumori: "pessimo" });
    expect(tutto.note).toBe("Testo");
    expect(tutto.presenti).toBeNull();
    expect(tutto.voci).toHaveLength(CHIAVI_VOCI.length);
    expect(tutto.voci?.find((v) => v.chiave === "luce")?.esito).toBe("ok");
    expect(tutto.voci?.find((v) => v.chiave === "rumori")?.esito).toBeNull();
    expect(modificheDa(undefined, {}).voci).toHaveLength(CHIAVI_VOCI.length);
    expect(modificheDa("presenti,voce:giardino,cantina", { presenti: "Io" })).toEqual({ presenti: "Io" });
    expect(TUTTI_I_CAMPI.every(eCampoTaccuino)).toBe(true);
    expect(eCampoTaccuino("voce:giardino")).toBe(false);
  });
});

describe("ore", () => {
  it("scrive il campo data e ora nell'ora di Roma, anche con l'ora legale", () => {
    expect(perCampoOra("2026-12-10T09:32:00Z")).toBe("2026-12-10T10:32");
    expect(perCampoOra("2026-07-01T22:15:00Z")).toBe("2026-07-02T00:15");
    expect(perCampoOra(null)).toBe("");
    expect(perCampoOra("non una data")).toBe("");
  });

  it("dice quanto è durato a parole", () => {
    expect(durata("2026-12-10T09:00:00Z", "2026-12-10T09:45:00Z")).toBe("45 min");
    expect(durata("2026-12-10T09:00:00Z", "2026-12-10T10:00:00Z")).toBe("1 h");
    expect(durata("2026-12-10T09:00:00Z", "2026-12-10T10:20:00Z")).toBe("1 h 20 min");
    expect(durata("2026-12-10T09:00:00Z", null)).toBeNull();
    expect(durata("2026-12-10T09:00:00Z", "2026-12-10T08:00:00Z")).toBeNull();
  });
});

describe("chi c'era", () => {
  it("legge i nomi separati da virgole, punti e virgola o a capo", () => {
    expect(nomiPresenti(" Socio Esempio, Agente Finto ;\nProprietaria Inventata,, ")).toEqual(["Socio Esempio", "Agente Finto", "Proprietaria Inventata"]);
    expect(cePresente("Socio Esempio, Agente Finto", "agente finto")).toBe(true);
    expect(cePresente("Socio Esempio", "")).toBe(false);
  });

  it("un tocco aggiunge il nome, un altro lo toglie", () => {
    const con = alternaPresente("Socio Esempio", "Agente Finto (agente)");
    expect(con).toBe("Socio Esempio, Agente Finto (agente)");
    expect(alternaPresente(con, "socio esempio")).toBe("Agente Finto (agente)");
    expect(alternaPresente("", "Admin Esempio")).toBe("Admin Esempio");
    expect(alternaPresente("Admin Esempio", "  ")).toBe("Admin Esempio");
    expect(alternaPresente("x".repeat(MASSIMO_PRESENTI), "Altro").length).toBeLessThanOrEqual(MASSIMO_PRESENTI);
  });
});

describe("foto", () => {
  it("dice quante foto a parole, senza zero", () => {
    expect(quanteFoto(0)).toBe("Nessuna foto");
    expect(quanteFoto(1)).toBe("1 foto");
    expect(quanteFoto(12)).toBe("12 foto");
  });
});

describe("dopo il sopralluogo", () => {
  it("suggerisce il prossimo passo dal giudizio e da dove sta l'immobile, senza cambiare niente", () => {
    const nessuno = { annuncio: null, lotto: null };
    expect(prossimoPasso(null, { annuncio: "da_vedere", lotto: null }).dove).toBe("giudizio");
    expect(prossimoPasso("dubbio", nessuno).dove).toBe("checklist");
    expect(prossimoPasso("promosso", { annuncio: null, lotto: "visita_fissata" }).testo).toMatch(/lotto/);
    expect(prossimoPasso("promosso", { annuncio: "da_vedere", lotto: null }).testo).toMatch(/Pipeline/);
    expect(prossimoPasso("promosso", { annuncio: "archiviato", lotto: "aggiudicato" }).testo).toMatch(/calcolo dalla scheda/);
    expect(prossimoPasso("bocciato", { annuncio: null, lotto: "visitato" }).testo).toMatch(/scarta il lotto/);
    expect(prossimoPasso("bocciato", { annuncio: "da_vedere", lotto: null }).testo).toMatch(/archivia/);
    expect(prossimoPasso("bocciato", nessuno).dove).toBe("scheda");
  });
});

describe("giorno dell'inizio", () => {
  it("confronta i giorni nell'ora di Roma", () => {
    // 22:30 UTC del 9 dicembre sono le 23:30 a Roma: un altro giorno rispetto alle 9 del 10.
    expect(stessoGiorno("2026-12-09T22:30:00Z", "2026-12-10T08:00:00Z")).toBe(false);
    // 23:30 UTC del 9 dicembre sono già le 0:30 del 10 a Roma.
    expect(stessoGiorno("2026-12-09T23:30:00Z", "2026-12-10T08:00:00Z")).toBe(true);
    expect(stessoGiorno("non è una data", "2026-12-10T08:00:00Z")).toBe(false);
  });
});
