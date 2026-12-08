// Il guscio dell'area riservata, in italiano e in inglese, con una pagina di riepilogo d'esempio.
// /kit/area?lingua=en&ruolo=cliente mostra l'inglese e il menu del cliente di Ragoni Renovation.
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
      <IntestazionePagina titolo={testi.titolo} sottotitolo={testi.sottotitolo} />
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
    </AreaGuscio>
  );
}
