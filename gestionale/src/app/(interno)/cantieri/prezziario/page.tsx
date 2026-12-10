// Il prezziario: i prezzi unitari IVA esclusa di ogni lavorazione, impresa per impresa, con lo
// storico (un prezzo nuovo è una riga nuova con la sua data: niente si sovrascrive) e il
// Prezzario regionale come riferimento. Si cerca per lavorazione e si filtra per categoria,
// impresa e fonte; filtri e pagina stanno nell'indirizzo. Lo tengono amministratore e soci.
import type { Metadata } from "next";
import Link from "next/link";
import { richiediUtente } from "@/server/contesto";
import { elencoPrezziario, opzioniPrezziario } from "@/server/moduli/prezziario";
import { formatoEuro } from "@/lib/formato";
import { eInterno } from "@/server/ruoli";
import {
  Assente,
  conParametri,
  Data,
  Filtri,
  Importo,
  IntestazionePagina,
  Paginazione,
  PARAMETRO_ESITO,
  paginaDa,
  parametro,
  parametroTra,
  Percentuale,
  Pulsante,
  Selezione,
  Sparkline,
  Tabella,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { FONTI_PREZZO, indirizzoLavorazione, NOMI_FONTI_PREZZO } from "../_lib/nomi";
import { raggruppaPrezzi, type GruppoLavorazione, type SeriePrezzi } from "../_lib/prezzi";
import { RUOLI_CANTIERI } from "../_parti/accesso";
import stili from "../cantieri.module.css";

export const metadata: Metadata = { title: "Prezziario" };

const PERCORSO = "/cantieri/prezziario";
const PER_PAGINA = 15;

function colonne(gruppo: GruppoLavorazione): Colonna<SeriePrezzi>[] {
  return [
    { chiave: "impresa", titolo: "Impresa", principale: true, cella: (s) => s.impresaNome ?? "Impresa" },
    {
      chiave: "prezzo",
      titolo: `Ultimo prezzo al ${gruppo.unitaMisura}`,
      tipo: "numero",
      cella: (s) => (
        <span className={stili.cellaPrezzo}>
          <Importo valore={s.ultimo.prezzoUnitario} />
          {gruppo.imprese.length > 1 && s.ultimo.prezzoUnitario === gruppo.minimo ? <span className={stili.migliore}>Il più basso</span> : null}
        </span>
      ),
    },
    { chiave: "data", titolo: "Del", larghezza: "stretta", cella: (s) => <Data valore={s.ultimo.data} /> },
    {
      chiave: "andamento",
      titolo: "Andamento",
      tipo: "numero",
      telefono: "nascondi",
      cella: (s) =>
        s.variazione === null ? (
          <span className={stili.nota}>Un prezzo solo</span>
        ) : (
          <span className={stili.andamento}>
            <Sparkline
              valori={s.prezzi.map((p) => p.prezzoUnitario)}
              etichetta={`Da ${formatoEuro(s.prezzi[0]?.prezzoUnitario ?? s.ultimo.prezzoUnitario)} a ${formatoEuro(s.ultimo.prezzoUnitario)} in ${s.prezzi.length} prezzi`}
              larghezza={80}
              altezza={22}
            />
            <Percentuale frazione={s.variazione} decimali={1} segno />
          </span>
        ),
    },
    {
      chiave: "riferimento",
      titolo: "Rispetto al regionale",
      tipo: "numero",
      cella: (s) => (s.scartoRiferimento === null ? <Assente /> : <Percentuale frazione={s.scartoRiferimento} decimali={1} segno />),
    },
  ];
}

function Lavorazione({ gruppo }: { gruppo: GruppoLavorazione }) {
  const riferimento = gruppo.riferimento?.ultimo;
  return (
    <li className={stili.voce}>
      <div className={stili.voceTesta}>
        <Link href={indirizzoLavorazione(gruppo.chiave)} className={stili.voceData}>
          {gruppo.lavorazione}
        </Link>
        <span className={stili.voceChi}>
          {gruppo.categoria} · al {gruppo.unitaMisura} · aggiornato <Data valore={gruppo.aggiornato} />
        </span>
      </div>
      <p className={stili.riferimento}>
        {riferimento ? (
          <>
            Prezzario regionale{riferimento.codiceRegionale ? ` ${riferimento.codiceRegionale}` : ""}: <Importo valore={riferimento.prezzoUnitario} /> al{" "}
            {gruppo.unitaMisura} (<Data valore={riferimento.data} />)
          </>
        ) : (
          "Nessun prezzo del Prezzario regionale per questa lavorazione."
        )}
      </p>
      {gruppo.imprese.length > 0 ? (
        <Tabella
          didascalia={`Prezzi delle imprese per ${gruppo.lavorazione}`}
          colonne={colonne(gruppo)}
          righe={gruppo.imprese}
          chiave={(s) => s.impresaId ?? "regionale"}
          densa
        />
      ) : (
        <p className={stili.nota}>Nessun prezzo di impresa: solo il riferimento regionale.</p>
      )}
    </li>
  );
}

export default async function PaginaPrezziario({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const parametri = await searchParams;

  // I prezzi delle imprese sono riservati (RLS: solo interni): ai collaboratori si spiega dove guardare.
  if (!eInterno(utente.ruolo)) {
    return (
      <>
        <IntestazionePagina briciole={[{ etichetta: "Cantieri", href: "/cantieri" }]} titolo="Prezziario" />
        <div className={stili.pagina}>
          <Vuoto
            titolo="Il prezziario lo tengono amministratore e soci"
            azione={
              <Pulsante href="/cantieri" variante="secondario">
                Torna ai tuoi cantieri
              </Pulsante>
            }
          >
            Le lavorazioni e le quantità di un cantiere sono nel suo computo.
          </Vuoto>
        </div>
      </>
    );
  }

  const testo = parametro(parametri, "q");
  const fonte = parametroTra(parametri, "fonte", FONTI_PREZZO);
  const opzioni = await opzioniPrezziario(utente);
  const categoria = opzioni.categorie.find((k) => k === parametro(parametri, "categoria"));
  const impresa = opzioni.imprese.find((k) => k.id === parametro(parametri, "impresa"));
  const pagina = paginaDa(parametri);
  const { prezzi, lavorazioni } = await elencoPrezziario(utente, { testo, categoria, impresaId: impresa?.id, fonte, pagina, perPagina: PER_PAGINA });
  const gruppi = raggruppaPrezzi(prezzi);

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, [PARAMETRO_ESITO]: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(categoria ? [{ etichetta: `Categoria: ${categoria}`, rimuovi: togli("categoria") }] : []),
    ...(impresa ? [{ etichetta: `Impresa: ${impresa.nome}`, rimuovi: togli("impresa") }] : []),
    ...(fonte ? [{ etichetta: `Fonte: ${NOMI_FONTI_PREZZO[fonte]}`, rimuovi: togli("fonte") }] : []),
  ];
  const filtrato = attivi.length > 0;
  const azzera = conParametri(PERCORSO, parametri, { q: null, categoria: null, impresa: null, fonte: null, pagina: null, [PARAMETRO_ESITO]: null });

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Cantieri", href: "/cantieri" }]}
        titolo="Prezziario"
        sottotitolo="Prezzi unitari IVA esclusa per lavorazione e impresa, con lo storico: un prezzo nuovo non cancella quelli di prima."
        azionePrincipale={
          <Pulsante href={`${PERCORSO}/nuovo`} icona="piu">
            Nuovo prezzo
          </Pulsante>
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {opzioni.righe === 0 ? (
          <Vuoto
            titolo="Prezziario vuoto"
            azione={
              <Pulsante href={`${PERCORSO}/nuovo`} icona="piu">
                Registra il primo prezzo
              </Pulsante>
            }
          >
            Scrivi i prezzi a mano (anche quelli del Prezzario regionale, come riferimento), oppure registrali da un preventivo con le voci prezzate: dalla
            pagina del preventivo, «Registra i prezzi nel prezziario».
          </Vuoto>
        ) : (
          <>
            <Filtri
              azione={PERCORSO}
              etichetta="Filtra il prezziario"
              ricerca={{ nome: "q", etichetta: "Cerca una lavorazione", valore: testo, segnaposto: "Lavorazione, codice regionale o impresa" }}
              attivi={attivi}
              azzera={filtrato ? azzera : undefined}
              risultati={`${lavorazioni} ${lavorazioni === 1 ? "lavorazione" : "lavorazioni"}`}
            >
              <Selezione
                etichetta="Categoria"
                nome="categoria"
                vuota="Tutte le categorie"
                opzioni={opzioni.categorie.map((k) => ({ valore: k, etichetta: k }))}
                defaultValue={categoria ?? ""}
              />
              <Selezione
                etichetta="Impresa"
                nome="impresa"
                vuota="Tutte le imprese"
                opzioni={opzioni.imprese.map((k) => ({ valore: k.id, etichetta: k.nome }))}
                defaultValue={impresa?.id ?? ""}
              />
              <Selezione
                etichetta="Fonte"
                nome="fonte"
                vuota="Tutte le fonti"
                opzioni={FONTI_PREZZO.map((f) => ({ valore: f, etichetta: NOMI_FONTI_PREZZO[f] }))}
                defaultValue={fonte ?? ""}
              />
            </Filtri>
            {gruppi.length === 0 ? (
              <Vuoto titolo="Nessuna lavorazione con questi filtri" livello={2} azione={<Pulsante href={azzera} variante="secondario">Togli i filtri</Pulsante>}>
                Prova con meno parole o un&apos;altra categoria.
              </Vuoto>
            ) : (
              <ul className={stili.lavorazioni}>
                {gruppi.map((g) => (
                  <Lavorazione key={g.chiave} gruppo={g} />
                ))}
              </ul>
            )}
            <Paginazione pagina={pagina} totale={lavorazioni} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["lavorazione", "lavorazioni"]} />
          </>
        )}
      </div>
    </>
  );
}
