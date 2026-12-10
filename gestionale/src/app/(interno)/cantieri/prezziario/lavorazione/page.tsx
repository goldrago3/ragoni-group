// Lo storico di una lavorazione del prezziario: per ogni impresa (e per il Prezzario regionale)
// tutti i prezzi con la loro data, dal più recente, l'andamento e da dove vengono (preventivo,
// fattura, cantiere). Un prezzo scritto per sbaglio si toglie; uno cambiato si aggiunge.
import type { Metadata } from "next";
import Link from "next/link";
import { formatoData, formatoEuro } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { storicoLavorazione, type PrezzoRegistrato } from "@/server/moduli/prezziario";
import {
  Assente,
  Data,
  Importo,
  IntestazionePagina,
  Percentuale,
  Pulsante,
  Sezione,
  Sparkline,
  Tabella,
  Vuoto,
  parametro,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { indirizzoCantiere, NOMI_FONTI_PREZZO } from "../../_lib/nomi";
import { raggruppaPrezzi, type SeriePrezzi } from "../../_lib/prezzi";
import { Conferma } from "../../_parti/parti";
import { eliminaPrezzoAzione } from "../../azioni";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "Storico di una lavorazione" };

const COLONNE: Colonna<PrezzoRegistrato>[] = [
  { chiave: "data", titolo: "Data", larghezza: "stretta", principale: true, cella: (p) => <Data valore={p.data} /> },
  { chiave: "prezzo", titolo: "Prezzo unitario", tipo: "numero", cella: (p) => <Importo valore={p.prezzoUnitario} /> },
  {
    chiave: "fonte",
    titolo: "Da dove viene",
    cella: (p) => (
      <span className={stili.rigaVoce}>
        <span>
          {NOMI_FONTI_PREZZO[p.fonte]}
          {p.codiceRegionale ? ` ${p.codiceRegionale}` : ""}
        </span>
        {p.cantiereId && p.cantiereCodice ? (
          <span className={stili.rigaDettaglio}>
            <Link href={p.preventivoId ? `${indirizzoCantiere(p.cantiereId, "preventivi")}/${p.preventivoId}` : indirizzoCantiere(p.cantiereId)}>
              Cantiere {p.cantiereCodice}
            </Link>
          </span>
        ) : null}
      </span>
    ),
  },
  { chiave: "note", titolo: "Note", telefono: "nascondi", cella: (p) => p.note ?? <Assente /> },
  {
    chiave: "comandi",
    titolo: <span className="solo-lettori">Comandi</span>,
    etichetta: "Comandi",
    tipo: "azioni",
    cella: (p) => (
      <Conferma
        id={`elimina-${p.id}`}
        titolo="Togliere questo prezzo dallo storico?"
        descrizione={`${formatoEuro(p.prezzoUnitario)} del ${formatoData(p.data)}. Si toglie solo un prezzo scritto per sbaglio: un prezzo cambiato si aggiunge come prezzo nuovo.`}
        apri={{ etichetta: "Togli", variante: "filo", dimensione: "piccolo" }}
        conferma="Togli il prezzo"
        azione={eliminaPrezzoAzione}
        campi={{ prezzoId: p.id }}
      />
    ),
  },
];

function Serie({ serie, perId, unita }: { serie: SeriePrezzi; perId: ReadonlyMap<string, PrezzoRegistrato>; unita: string }) {
  const righe = serie.prezzi.flatMap((p) => perId.get(p.id) ?? []).reverse();
  const nome = serie.impresaId === null ? "Prezzario regionale" : (serie.impresaNome ?? "Impresa");
  return (
    <Sezione
      titolo={nome}
      livello={2}
      descrizione={
        <>
          Ultimo prezzo <Importo valore={serie.ultimo.prezzoUnitario} /> al {unita}
          {serie.variazione !== null ? (
            <>
              {" "}
              · dal primo <Percentuale frazione={serie.variazione} decimali={1} segno />
            </>
          ) : null}
          {serie.scartoRiferimento !== null ? (
            <>
              {" "}
              · rispetto al regionale <Percentuale frazione={serie.scartoRiferimento} decimali={1} segno />
            </>
          ) : null}
        </>
      }
      azioni={
        serie.prezzi.length > 1 ? (
          <Sparkline
            valori={serie.prezzi.map((p) => p.prezzoUnitario)}
            etichetta={`${nome}: da ${formatoEuro(serie.prezzi[0]?.prezzoUnitario ?? 0)} a ${formatoEuro(serie.ultimo.prezzoUnitario)}`}
          />
        ) : undefined
      }
    >
      <Tabella didascalia={`Prezzi di ${nome}`} colonne={COLONNE} righe={righe} chiave={(p) => p.id} densa />
    </Sezione>
  );
}

export default async function PaginaLavorazione({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const chiave = parametro(parametri, "chiave") ?? "";
  const storico = await storicoLavorazione(utente, chiave);
  const gruppo = raggruppaPrezzi(storico)[0];
  const briciole = [
    { etichetta: "Cantieri", href: "/cantieri" },
    { etichetta: "Prezziario", href: "/cantieri/prezziario" },
  ];

  if (!gruppo) {
    return (
      <>
        <IntestazionePagina briciole={briciole} titolo="Lavorazione" />
        <div className={stili.pagina}>
          <MessaggioFlash parametri={parametri} />
          <Vuoto
            titolo="Nessun prezzo per questa lavorazione"
            azione={
              <Pulsante href="/cantieri/prezziario" variante="secondario">
                Torna al prezziario
              </Pulsante>
            }
          >
            Forse l&apos;ultimo prezzo è stato tolto.
          </Vuoto>
        </div>
      </>
    );
  }

  const perId = new Map(storico.map((p) => [p.id, p]));
  const ultimo = [...storico].reverse()[0];
  return (
    <>
      <IntestazionePagina
        briciole={briciole}
        titolo={gruppo.lavorazione}
        sottotitolo={`${gruppo.categoria} · prezzi al ${gruppo.unitaMisura}, IVA esclusa`}
        azionePrincipale={
          <Pulsante href={`/cantieri/prezziario/nuovo${ultimo ? `?da=${ultimo.id}` : ""}`} icona="piu">
            Nuovo prezzo
          </Pulsante>
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {gruppo.riferimento ? <Serie serie={gruppo.riferimento} perId={perId} unita={gruppo.unitaMisura} /> : null}
        {gruppo.imprese.map((s) => (
          <Serie key={s.impresaId ?? "regionale"} serie={s} perId={perId} unita={gruppo.unitaMisura} />
        ))}
      </div>
    </>
  );
}
