import { describe, expect, it } from "vitest";
import { OROLOGIO_DI_PROVA, SOCIETA_DI_PROVA, fatturaDiProva } from "./dati-di-prova";
import { generaFatturaPA } from "./genera";
import { validazioneStrutturale } from "./strutturale";
import { validaFatturaPA } from "./valida";

// Il controllo di ripiego deve dire le stesse cose dello schema ufficiale, almeno per quello che il
// gestionale scrive: qui si confrontano i due su tante modifiche della fattura di prova.

const XML = generaFatturaPA(fatturaDiProva(), SOCIETA_DI_PROVA, { orologio: OROLOGIO_DI_PROVA }).xml;

/** Sostituisce un pezzo che nella fattura di prova deve esserci, se no la prova non proverebbe nulla. */
function cambia(da: string | RegExp, a: string, xml = XML): string {
  const nuovo = xml.replace(da, a);
  if (nuovo === xml) throw new Error(`Nella fattura di prova non c'è ${String(da)}.`);
  return nuovo;
}

interface Variante {
  nome: string;
  xml: string;
  valida: boolean;
  /** Se il primo errore è scritto con le stesse parole (di solito sì). */
  stessoMessaggio?: boolean;
}

const RADICE = '<p:FatturaElettronica versione="FPR12"';

const VARIANTI: Variante[] = [
  { nome: "la fattura generata", xml: XML, valida: true },
  { nome: "BOM iniziale", xml: `﻿${XML}`, valida: true },
  { nome: "attributi xsi ammessi", xml: cambia(RADICE, `${RADICE} xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="a b"`), valida: true },
  { nome: "commento e CDATA dentro un valore", xml: cambia("<Numero>1/2026</Numero>", "<Numero><![CDATA[1/]]><!-- nota -->2026</Numero>"), valida: true },
  { nome: "riferimenti numerici a lettere accentate", xml: cambia("Sopralluogo tecnico", "Sopralluogo tecnico &#232; &#xE0;"), valida: true },
  {
    nome: "allegato (contenuto non controllato)",
    xml: cambia("</DatiPagamento>", "</DatiPagamento><Allegati><NomeAttachment>preventivo.pdf</NomeAttachment><Attachment>QQ==</Attachment></Allegati>"),
    valida: true,
  },
  { nome: "formato FPA12", xml: cambia("<FormatoTrasmissione>FPR12</FormatoTrasmissione>", "<FormatoTrasmissione>FPA12</FormatoTrasmissione>"), valida: true },

  { nome: "CAP di quattro cifre", xml: cambia("<CAP>09100</CAP>", "<CAP>9100</CAP>"), valida: false },
  { nome: "manca il numero", xml: cambia(/<Numero>[^<]*<\/Numero>/, ""), valida: false },
  { nome: "elementi in ordine sbagliato", xml: cambia(/(<Divisa>EUR<\/Divisa>)\s*(<Data>[^<]*<\/Data>)/, "$2$1"), valida: false },
  { nome: "elemento ripetuto", xml: cambia("<Numero>1/2026</Numero>", "<Numero>1/2026</Numero><Numero>2/2026</Numero>"), valida: false },
  { nome: "elemento sconosciuto", xml: cambia("</Numero>", "</Numero><Pippo>1</Pippo>"), valida: false },
  { nome: "manca il comune", xml: cambia("<Comune>Cagliari</Comune>", ""), valida: false },
  { nome: "mancano i riepiloghi", xml: cambia(/<DatiRiepilogo>[\s\S]*?<\/DatiRiepilogo>\s*/g, ""), valida: false, stessoMessaggio: false },
  { nome: "importo senza decimali", xml: cambia(/<ImportoTotaleDocumento>(\d+)\.\d+</, "<ImportoTotaleDocumento>$1<"), valida: false },
  { nome: "quantità negativa", xml: cambia("<Quantita>2.00</Quantita>", "<Quantita>-2.00</Quantita>"), valida: false },
  { nome: "aliquota oltre 100", xml: cambia("<AliquotaIVA>22.00</AliquotaIVA>", "<AliquotaIVA>150.00</AliquotaIVA>"), valida: false },
  { nome: "natura che non esiste", xml: cambia("<AliquotaIVA>22.00</AliquotaIVA>", "<AliquotaIVA>0.00</AliquotaIVA><Natura>N9</Natura>"), valida: false },
  { nome: "numero di linea zero", xml: cambia("<NumeroLinea>1</NumeroLinea>", "<NumeroLinea>0</NumeroLinea>"), valida: false },
  { nome: "data impossibile", xml: cambia("<Data>2026-12-07</Data>", "<Data>2026-02-30</Data>"), valida: false },
  { nome: "data prima del 1970", xml: cambia("<Data>2026-12-07</Data>", "<Data>1969-12-31</Data>"), valida: false },
  { nome: "emoji nella descrizione", xml: cambia("Sopralluogo tecnico", "Sopralluogo tecnico 🙂"), valida: false },
  { nome: "emoji come riferimento numerico", xml: cambia("Sopralluogo tecnico", "Sopralluogo tecnico &#x1F642;"), valida: false },
  { nome: "accento dove va il latino di base", xml: cambia("<UnitaMisura>h</UnitaMisura>", "<UnitaMisura>è</UnitaMisura>"), valida: false },
  { nome: "descrizione di 1001 caratteri", xml: cambia("Sopralluogo tecnico", "x".repeat(1001)), valida: false },
  { nome: "descrizione vuota", xml: cambia("Sopralluogo tecnico", ""), valida: false },
  { nome: "identificativo di 29 caratteri", xml: cambia("<IdCodice>12345678903</IdCodice>", `<IdCodice>${"1".repeat(29)}</IdCodice>`), valida: false },
  { nome: "PEC non valida", xml: cambia("</CodiceDestinatario>", "</CodiceDestinatario><PECDestinatario>non-una-pec</PECDestinatario>"), valida: false },
  { nome: "nome senza cognome", xml: cambia("<Cognome>Esempio</Cognome>", ""), valida: false },
  { nome: "denominazione e nome insieme", xml: cambia("<Nome>Mario</Nome>", "<Denominazione>Ditta</Denominazione><Nome>Mario</Nome>"), valida: false, stessoMessaggio: false },
  { nome: "testo in un elemento composto", xml: cambia("<DatiGeneraliDocumento>", "<DatiGeneraliDocumento>testo"), valida: false },
  { nome: "elemento dentro un valore", xml: cambia("<Numero>1/2026</Numero>", "<Numero><b>1</b></Numero>"), valida: false },
  { nome: "attributo non previsto", xml: cambia("<Numero>", '<Numero id="1">'), valida: false },
  { nome: "versione sbagliata", xml: cambia('versione="FPR12"', 'versione="FPR13"'), valida: false },
  { nome: "manca la versione", xml: cambia(' versione="FPR12"', ""), valida: false },
  { nome: "attributo della radice troppo lungo", xml: cambia(RADICE, `${RADICE} SistemaEmittente="GESTIONALE-RG"`), valida: false },
  {
    nome: "namespace predefinito sulla radice",
    xml: cambia(RADICE, `<FatturaElettronica xmlns="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" versione="FPR12"`, cambia("</p:FatturaElettronica>", "</FatturaElettronica>")),
    valida: false,
  },
  { nome: "radice sbagliata", xml: '<?xml version="1.0"?>\n<Fattura><Numero>1</Numero></Fattura>', valida: false },
  { nome: "tag chiuso con un altro nome", xml: cambia("</Numero>", "</Numer>"), valida: false },
  { nome: "& da solo", xml: cambia("Sopralluogo tecnico", "Sopralluogo & verifica"), valida: false },
  { nome: "entità che non esiste", xml: cambia("Sopralluogo tecnico", "Sopralluogo&nbsp;tecnico"), valida: false },
  { nome: "carattere di controllo", xml: cambia("Sopralluogo tecnico", "Sopralluogo\u0001tecnico"), valida: false },
  { nome: "prefisso non dichiarato", xml: cambia("<Numero>1/2026</Numero>", "<q:Numero>1/2026</q:Numero>"), valida: false },
  { nome: "attributo ripetuto", xml: cambia('versione="FPR12"', 'versione="FPR12" versione="FPR12"'), valida: false },
  { nome: "dichiarazione XML non all'inizio", xml: `\n${XML}`, valida: false },
  { nome: "testo dopo la fine", xml: `${XML}fine`, valida: false },
  { nome: "una seconda radice", xml: `${XML}<altro/>`, valida: false },
  { nome: "commento non chiuso", xml: cambia("<Numero>", "<!-- <Numero>"), valida: false, stessoMessaggio: false },
  { nome: "CDATA fuori dalla radice", xml: cambia("\n<p:", "\n<![CDATA[x]]><p:"), valida: false, stessoMessaggio: false },
  { nome: "surrogato spaiato", xml: cambia("Sopralluogo tecnico", "Sopralluogo\uD800tecnico"), valida: false },
  { nome: "carattere U+FFFE", xml: cambia("Sopralluogo tecnico", "Sopralluogo￾tecnico"), valida: false },
  // Nomi che ogni oggetto JavaScript ha nel prototipo: non devono passare per entità o attributi ammessi.
  ...["toString", "constructor", "__proto__", "valueOf", "hasOwnProperty"].map((nome) => ({
    nome: `entità &${nome};`,
    xml: cambia("Sopralluogo tecnico", `Sopralluogo &${nome}; tecnico`),
    valida: false,
  })),
  ...["hasOwnProperty", "__proto__", "toString", "constructor", "isPrototypeOf", "valueOf"].map((nome) => ({
    nome: `attributo ${nome} sulla radice`,
    xml: cambia(RADICE, `${RADICE} ${nome}="x"`),
    valida: false,
  })),
];

describe("validazioneStrutturale", () => {
  it.each(VARIANTI)("$nome: stesso esito dello schema ufficiale", async ({ xml, valida, stessoMessaggio = true }) => {
    const schema = await validaFatturaPA(xml);
    const strutturale = validazioneStrutturale(xml);
    expect(schema.schemaUfficiale).toBe(true);
    expect(schema.valida).toBe(valida);
    expect(strutturale.valida).toBe(valida);
    if (valida) expect(strutturale.errori).toEqual([]);
    else expect(strutturale.errori.length).toBeGreaterThan(0);
    if (!valida && stessoMessaggio) expect(strutturale.errori[0]).toBe(schema.errori[0]);
  });

  it("dice riga e motivo con parole semplici", () => {
    expect(validazioneStrutturale(cambia("<CAP>09100</CAP>", "<CAP>9100</CAP>")).errori).toEqual([
      "Riga 27: il valore «9100» di CAP non ha il formato richiesto (5 cifre).",
    ]);
    expect(validazioneStrutturale(cambia("</Numero>", "</Numer>")).errori).toEqual([
      "Riga 67: il file non è un XML ben formato (l'elemento Numero aperto alla riga 67 è chiuso come Numer).",
    ]);
    expect(validazioneStrutturale(cambia("<Nome>Mario</Nome>", "<Denominazione>Ditta</Denominazione><Nome>Mario</Nome>")).errori).toEqual([
      "Riga 47: in Anagrafica va la Denominazione oppure Nome e Cognome, non entrambi.",
    ]);
    expect(validazioneStrutturale(cambia(/<DatiRiepilogo>[\s\S]*?<\/DatiRiepilogo>\s*/g, "")).errori).toEqual([
      "Riga 72: in DatiBeniServizi manca DatiRiepilogo.",
    ]);
  });

  it("i nomi del prototipo di JavaScript non sono entità né attributi ammessi, e non fanno cadere il controllo", () => {
    expect(validazioneStrutturale(cambia("Sopralluogo tecnico", "Sopralluogo &toString; tecnico")).errori).toEqual([
      "Riga 84: il file non è un XML ben formato (l'entità &toString; non esiste: sono ammesse solo &amp; &lt; &gt; &apos; &quot;).",
    ]);
    expect(validazioneStrutturale(cambia(RADICE, `${RADICE} hasOwnProperty="x" __proto__="y" toString="z"`)).errori).toEqual([
      "Riga 2: l'attributo hasOwnProperty non è ammesso in FatturaElettronica.",
      "Riga 2: l'attributo __proto__ non è ammesso in FatturaElettronica.",
      "Riga 2: l'attributo toString non è ammesso in FatturaElettronica.",
    ]);
  });

  it("rifiuta DOCTYPE ed entità esterne", () => {
    const conDoctype = cambia(RADICE, `<!DOCTYPE p [<!ENTITY x SYSTEM "file:///etc/passwd">]>\n${RADICE}`);
    expect(validazioneStrutturale(conDoctype)).toEqual({
      valida: false,
      errori: ["Riga 2: il file non è un XML ben formato (c'è una dichiarazione DOCTYPE, che una fattura elettronica non può avere)."],
    });
  });

  it("documenti vuoti o senza elementi", () => {
    expect(validazioneStrutturale("").errori).toEqual(["Riga 1: il file non è un XML ben formato (il documento non contiene nessun elemento)."]);
    expect(validazioneStrutturale('<?xml version="1.0"?>\n<!-- solo un commento -->\n').valida).toBe(false);
    expect(validazioneStrutturale("non è XML").errori).toEqual([
      "Riga 1: il file non è un XML ben formato (non comincia con un elemento XML).",
    ]);
  });

  it("il contenuto della firma non si controlla senza lo schema", () => {
    // Limite voluto: le parti che il gestionale non scrive si accettano senza guardarle.
    const firmata = cambia("</p:FatturaElettronica>", "<ds:Signature><ds:SignedInfo/></ds:Signature></p:FatturaElettronica>");
    expect(validazioneStrutturale(firmata).valida).toBe(true);
  });

  it("un annidamento enorme non fa esplodere il controllo", () => {
    const profondo = cambia("</p:FatturaElettronica>", `${"<x>".repeat(100_000)}${"</x>".repeat(100_000)}</p:FatturaElettronica>`);
    const esito = validazioneStrutturale(profondo);
    expect(esito.valida).toBe(false);
    expect(esito.errori[0]).toMatch(/^Riga \d+: l'elemento x non è previsto in questa posizione/);
  });
});
