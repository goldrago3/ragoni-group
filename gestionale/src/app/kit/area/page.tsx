// Il guscio dell'area riservata, in italiano e in inglese, con una pagina di riepilogo d'esempio.
// L'investitore vede le sue quote; il cliente di Ragoni Renovation il suo cantiere e i pagamenti.
// /kit/area?lingua=en&ruolo=cliente mostra l'inglese e il menu del cliente.
import type { Metadata } from "next";
import {
  AreaGuscio,
  BarraAvanzamento,
  Data,
  DataRelativa,
  EtichettaStato,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  paroleArea,
  parametroTra,
  Percentuale,
  Pila,
  Sezione,
  Tabella,
  type Colonna,
  type Lingua,
  type Parametri,
  type Tono,
} from "@/ui";
import { esciDiProva } from "../azioni";
import { giorno } from "../dati";
import { soloKit } from "../guardia";

export const metadata: Metadata = { title: "Area riservata" };

interface Quota {
  codice: string;
  immobile: string;
  stato: "corso" | "venduta";
  capitale: number;
  rendimento: number;
}

const QUOTE: readonly Quota[] = [
  { codice: "OP-2026-01", immobile: "Cagliari - Vico Modello 8", stato: "venduta", capitale: 40_000, rendimento: 0.142 },
  { codice: "OP-2026-03", immobile: "Cagliari - Largo Prova 4", stato: "corso", capitale: 25_000, rendimento: 0.118 },
  { codice: "OP-2026-05", immobile: "Quartu Sant'Elena - Via Saggio 14", stato: "corso", capitale: 30_000, rendimento: 0.105 },
];

type StatoFase = "fatta" | "corso" | "dafare";

interface Fase {
  nome: Record<Lingua, string>;
  stato: StatoFase;
  fine: string;
}

// Il cantiere della famiglia Melis: le fasi del contratto di ristrutturazione.
const FASI: readonly Fase[] = [
  { nome: { it: "Demolizioni e rimozioni", en: "Demolition and removal" }, stato: "fatta", fine: giorno(-41) },
  { nome: { it: "Impianto elettrico e idraulico", en: "Electrical and plumbing" }, stato: "corso", fine: giorno(9) },
  { nome: { it: "Massetti e pavimenti", en: "Screeds and floors" }, stato: "dafare", fine: giorno(30) },
  { nome: { it: "Bagno e cucina", en: "Bathroom and kitchen" }, stato: "dafare", fine: giorno(48) },
  { nome: { it: "Tinteggiatura e finiture", en: "Painting and finishes" }, stato: "dafare", fine: giorno(60) },
];

interface Pagamento {
  voce: Record<Lingua, string>;
  importo: number;
  /** Il giorno del pagamento, se fatto; altrimenti la scadenza. */
  data: string;
  pagato: boolean;
}

// Contratto da 64.000 €: acconto alla firma, due stati di avanzamento, saldo a fine lavori.
const PAGAMENTI: readonly Pagamento[] = [
  { voce: { it: "Acconto alla firma (30%)", en: "Deposit on signing (30%)" }, importo: 19_200, data: giorno(-80), pagato: true },
  { voce: { it: "Primo stato di avanzamento (20%)", en: "First progress payment (20%)" }, importo: 12_800, data: giorno(-30), pagato: true },
  { voce: { it: "Secondo stato di avanzamento (25%)", en: "Second progress payment (25%)" }, importo: 16_000, data: giorno(5), pagato: false },
  { voce: { it: "Saldo a fine lavori (25%)", en: "Balance on completion (25%)" }, importo: 16_000, data: giorno(60), pagato: false },
];

const TONI_FASE: Record<StatoFase, Tono> = { fatta: "positivo", corso: "neutro", dafare: "spento" };

// I testi della pagina: quelli del guscio stanno nel dizionario di @/ui, questi sono della pagina.
const TESTI = {
  it: {
    titolo: "Riepilogo",
    sottotitolo: "Le tue quote nelle operazioni di Ragoni Group, aggiornate a oggi.",
    capitale: "Capitale investito",
    rendimento: "Rendimento atteso",
    prossima: "Prossima distribuzione",
    operazioni: "Le tue operazioni",
    colOperazione: "Operazione",
    colStato: "Stato",
    colCapitale: "Capitale",
    colRendimento: "Rendimento annuo",
    inCorso: "In corso",
    venduta: "Venduta",
    lavori: "Avanzamento lavori",
    lavoriNota: "Cantiere di Largo Prova 4",
    ultimoAggiornamento: "Ultimo aggiornamento",
    medio: "Media ponderata sulle quote",
    sottotitoloCliente: "La ristrutturazione di Via Campione 7 con Ragoni Renovation, aggiornata a oggi.",
    avanzamento: "Avanzamento lavori",
    previsto: "Previsto a oggi: 70%",
    pagato: "Pagato finora",
    suContratto: "Su 64.000 € del contratto",
    appuntamento: "Prossimo appuntamento",
    showroom: "Scelta delle piastrelle in showroom",
    fasi: "Fasi del cantiere",
    colFase: "Fase",
    colFine: "Fine",
    prevista: "prevista",
    fatta: "Fatta",
    corso: "In corso",
    dafare: "Da fare",
    pagamenti: "Pagamenti",
    colVoce: "Voce",
    colImporto: "Importo",
    colQuando: "Quando",
    statoPagato: "Pagato",
    statoDaPagare: "Da pagare",
    pagatoIl: "pagato il",
  },
  en: {
    titolo: "Overview",
    sottotitolo: "Your shares in Ragoni Group's investments, updated today.",
    capitale: "Capital invested",
    rendimento: "Expected return",
    prossima: "Next distribution",
    operazioni: "Your investments",
    colOperazione: "Investment",
    colStato: "Status",
    colCapitale: "Capital",
    colRendimento: "Annual return",
    inCorso: "In progress",
    venduta: "Sold",
    lavori: "Works progress",
    lavoriNota: "Building site in Largo Prova 4",
    ultimoAggiornamento: "Last update",
    medio: "Weighted average of your shares",
    sottotitoloCliente: "The renovation of Via Campione 7 with Ragoni Renovation, updated today.",
    avanzamento: "Works progress",
    previsto: "Planned by today: 70%",
    pagato: "Paid so far",
    suContratto: "Of €64,000 under contract",
    appuntamento: "Next appointment",
    showroom: "Choosing the tiles at the showroom",
    fasi: "Building site stages",
    colFase: "Stage",
    colFine: "End",
    prevista: "expected",
    fatta: "Done",
    corso: "In progress",
    dafare: "To do",
    pagamenti: "Payments",
    colVoce: "Item",
    colImporto: "Amount",
    colQuando: "When",
    statoPagato: "Paid",
    statoDaPagare: "To pay",
    pagatoIl: "paid on",
  },
} as const satisfies Record<Lingua, Record<string, string>>;

export default async function PaginaArea({ searchParams }: { searchParams: Promise<Parametri> }) {
  soloKit();
  const parametri = await searchParams;
  const lingua = parametroTra(parametri, "lingua", ["it", "en"] as const, "it");
  const ruolo = parametroTra(parametri, "ruolo", ["investitore", "cliente"] as const, "investitore");
  const testi = TESTI[lingua];
  const parole = paroleArea(lingua);
  const capitale = QUOTE.reduce((somma, quota) => somma + quota.capitale, 0);
  const medio = QUOTE.reduce((somma, quota) => somma + quota.capitale * quota.rendimento, 0) / capitale;

  const colonne: Colonna<Quota>[] = [
    {
      chiave: "operazione",
      titolo: testi.colOperazione,
      principale: true,
      larghezza: "larga",
      cella: (quota) => (
        <>
          {quota.immobile}
          <span className="grigio piccolo">
            <br />
            {quota.codice}
          </span>
        </>
      ),
    },
    {
      chiave: "stato",
      titolo: testi.colStato,
      telefono: "testa",
      cella: (quota) => (
        <EtichettaStato tono={quota.stato === "venduta" ? "positivo" : "neutro"}>{quota.stato === "venduta" ? testi.venduta : testi.inCorso}</EtichettaStato>
      ),
    },
    { chiave: "capitale", titolo: testi.colCapitale, tipo: "numero", cella: (quota) => <Importo valore={quota.capitale} decimali={0} lingua={lingua} /> },
    {
      chiave: "rendimento",
      titolo: testi.colRendimento,
      tipo: "numero",
      cella: (quota) => <Percentuale frazione={quota.rendimento} decimali={1} lingua={lingua} />,
    },
  ];

  return (
    <AreaGuscio
      persona={{ nome: ruolo === "cliente" ? "Famiglia Melis" : "Paolo Deiana", ruolo }}
      lingua={lingua}
      esci={esciDiProva}
      cambioLingua={`/kit/area?lingua={lingua}&ruolo=${ruolo}`}
      alias={{ "/kit/area": "/area" }}
    >
      <IntestazionePagina titolo={testi.titolo} sottotitolo={ruolo === "cliente" ? testi.sottotitoloCliente : testi.sottotitolo} />
      {ruolo === "cliente" ? (
        <RiepilogoCliente lingua={lingua} />
      ) : (
        <Pila spazio="sezioni">
          <GruppoKpi colonne={3}>
            <Kpi etichetta={testi.capitale} valore={<Importo valore={capitale} decimali={0} lingua={lingua} />} nota={`3 ${lingua === "en" ? "investments" : "operazioni"}`} />
            <Kpi etichetta={testi.rendimento} valore={<Percentuale frazione={medio} decimali={1} lingua={lingua} />} nota={testi.medio} stima={parole.stima} />
            <Kpi
              etichetta={testi.prossima}
              valore={<Data valore={giorno(24)} formato="breve" lingua={lingua} />}
              nota={<DataRelativa valore={giorno(24)} lingua={lingua} mostraData={false} />}
            />
          </GruppoKpi>
          <Sezione titolo={testi.operazioni}>
            <Tabella didascalia={testi.operazioni} colonne={colonne} righe={QUOTE} chiave={(quota) => quota.codice} />
          </Sezione>
          <Sezione titolo={testi.lavori}>
            <BarraAvanzamento etichetta={testi.lavoriNota} valore={0.62} riferimento={0.7} etichettaRiferimento={lingua === "en" ? "planned by today: 70%" : "previsto a oggi: 70%"} />
          </Sezione>
        </Pila>
      )}
    </AreaGuscio>
  );
}

/** Il riepilogo del cliente di Ragoni Renovation: il cantiere, i pagamenti, il prossimo appuntamento. */
function RiepilogoCliente({ lingua }: { lingua: Lingua }) {
  const testi = TESTI[lingua];
  const pagato = PAGAMENTI.filter((pagamento) => pagamento.pagato).reduce((somma, pagamento) => somma + pagamento.importo, 0);
  const totale = PAGAMENTI.reduce((somma, pagamento) => somma + pagamento.importo, 0);

  const colonneFasi: Colonna<Fase>[] = [
    { chiave: "fase", titolo: testi.colFase, principale: true, larghezza: "larga", cella: (fase) => fase.nome[lingua] },
    { chiave: "stato", titolo: testi.colStato, telefono: "testa", cella: (fase) => <EtichettaStato tono={TONI_FASE[fase.stato]}>{testi[fase.stato]}</EtichettaStato> },
    {
      chiave: "fine",
      titolo: testi.colFine,
      larghezza: "stretta",
      // Fatta: il giorno vero. Le altre: il giorno previsto, detto a parole.
      cella: (fase) => (
        <>
          <Data valore={fase.fine} formato="breve" lingua={lingua} />
          {fase.stato === "fatta" ? null : <span className="grigio"> {testi.prevista}</span>}
        </>
      ),
    },
  ];

  const colonnePagamenti: Colonna<Pagamento>[] = [
    { chiave: "voce", titolo: testi.colVoce, principale: true, larghezza: "larga", cella: (pagamento) => pagamento.voce[lingua] },
    {
      chiave: "stato",
      titolo: testi.colStato,
      telefono: "testa",
      cella: (pagamento) => (
        <EtichettaStato tono={pagamento.pagato ? "positivo" : "neutro"}>{pagamento.pagato ? testi.statoPagato : testi.statoDaPagare}</EtichettaStato>
      ),
    },
    {
      chiave: "quando",
      titolo: testi.colQuando,
      cella: (pagamento) =>
        pagamento.pagato ? (
          <span className="grigio">
            {testi.pagatoIl} <Data valore={pagamento.data} lingua={lingua} />
          </span>
        ) : (
          // Le scadenze vicine prendono il rombo ambra, quelle passate il triangolo rosso.
          <DataRelativa valore={pagamento.data} tipo="scadenza" lingua={lingua} />
        ),
    },
    { chiave: "importo", titolo: testi.colImporto, tipo: "numero", cella: (pagamento) => <Importo valore={pagamento.importo} decimali={0} lingua={lingua} /> },
  ];

  return (
    <Pila spazio="sezioni">
      <GruppoKpi colonne={3}>
        <Kpi etichetta={testi.avanzamento} valore={<Percentuale frazione={0.62} decimali={0} lingua={lingua} />} nota={testi.previsto} lingua={lingua} />
        <Kpi
          etichetta={testi.pagato}
          valore={<Importo valore={pagato} decimali={0} lingua={lingua} />}
          nota={testi.suContratto}
          lingua={lingua}
        />
        <Kpi
          etichetta={testi.appuntamento}
          valore={<Data valore={giorno(3)} formato="breve" lingua={lingua} />}
          nota={testi.showroom}
          lingua={lingua}
        />
      </GruppoKpi>
      <Sezione titolo={testi.fasi}>
        <Pila spazio="largo">
          <BarraAvanzamento etichetta={testi.avanzamento} valore={0.62} riferimento={0.7} etichettaRiferimento={testi.previsto} />
          <Tabella didascalia={testi.fasi} colonne={colonneFasi} righe={FASI} chiave={(fase) => fase.nome.it} />
        </Pila>
      </Sezione>
      <Sezione titolo={testi.pagamenti}>
        <Tabella
          didascalia={testi.pagamenti}
          colonne={colonnePagamenti}
          righe={PAGAMENTI}
          chiave={(pagamento) => pagamento.voce.it}
          totali={{ importo: <Importo valore={totale} decimali={0} lingua={lingua} /> }}
          etichettaTotali={lingua === "en" ? "Contract total" : "Totale del contratto"}
        />
      </Sezione>
    </Pila>
  );
}
