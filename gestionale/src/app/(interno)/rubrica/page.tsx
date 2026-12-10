// La rubrica: persone e società con cui lavoriamo (investitori, agenti, imprese, tecnici,
// delegati, notai, fornitori…). Ricerca per nome, azienda, telefono, email o codice di un
// immobile, filtro per categoria (anche con le scorciatoie in alto, un tocco dal telefono),
// archiviati a parte. Filtri, ordine e pagina sono nell'indirizzo (GET): la vista si salva e si
// manda. Il telefono si chiama direttamente dalla riga.
import type { Metadata } from "next";
import Link from "next/link";
import { richiediInterno } from "@/server/contesto";
import { elencoRubrica, ORDINI, type Ordine, type RigaRubrica } from "@/server/moduli/rubrica";
import {
  Assente,
  conParametri,
  Data,
  EtichettaStato,
  Filtri,
  IntestazionePagina,
  leggiOrdinamento,
  MenuOrdina,
  Paginazione,
  paginaDa,
  parametro,
  parametroTra,
  Pulsante,
  Selezione,
  Tabella,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Telefono } from "../_parti/Telefono";
import { EmailCollegata, NomiCategorie } from "./_parti/parti";
import {
  CATEGORIE,
  NOMI_CATEGORIE,
  NOMI_STATI_ELENCO,
  NOMI_TIPI_CONTATTO,
  NOMI_TIPI_STORICO,
  PLURALI_CATEGORIE,
  STATI_ELENCO,
  TIPI_CONTATTO,
} from "./valori";
import stili from "./rubrica.module.css";

export const metadata: Metadata = { title: "Rubrica" };

const PERCORSO = "/rubrica";
const PER_PAGINA = 50;
const FILTRI = ["q", "categoria", "tipo", "stato"] as const;
const CHIAVI_ORDINE = Object.keys(ORDINI) as Ordine[];

const COLONNE: Colonna<RigaRubrica>[] = [
  {
    chiave: "nome",
    titolo: "Contatto",
    principale: true,
    ordinabile: true,
    primoVerso: "asc",
    cella: (r) => (
      <span className={stili.nome}>
        <span className={stili.nomeTesta}>
          {r.nome}
          {r.anonimizzato ? (
            <EtichettaStato tono="spento">Dati cancellati</EtichettaStato>
          ) : r.archiviato ? (
            <EtichettaStato tono="spento">Archiviato</EtichettaStato>
          ) : null}
        </span>
        {r.azienda || r.ruolo_aziendale ? (
          <span className={stili.sotto}>{[r.ruolo_aziendale, r.azienda].filter(Boolean).join(" · ")}</span>
        ) : null}
      </span>
    ),
  },
  { chiave: "categorie", titolo: "Categorie", cella: (r) => <NomiCategorie categorie={r.categorie} /> },
  {
    chiave: "telefono",
    titolo: "Telefono",
    larghezza: "stretta",
    cella: (r) => (r.telefono ? <Telefono numero={r.telefono} /> : <Assente />),
  },
  { chiave: "email", titolo: "Email", telefono: "nascondi", cella: (r) => <EmailCollegata indirizzo={r.email} /> },
  { chiave: "comune", titolo: "Comune", telefono: "nascondi", cella: (r) => r.comune ?? <Assente /> },
  {
    chiave: "sentito",
    titolo: "Ultimo contatto",
    ordinabile: true,
    primoVerso: "desc",
    larghezza: "stretta",
    cella: (r) =>
      r.ultimo_quando ? (
        <span className={stili.nome}>
          <Data valore={r.ultimo_quando} />
          {r.ultimo_tipo ? <span className={stili.sotto}>{NOMI_TIPI_STORICO[r.ultimo_tipo]}</span> : null}
        </span>
      ) : (
        <Assente />
      ),
  },
];

export default async function PaginaRubrica({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;

  // Filtri dall'indirizzo: solo valori permessi, il resto si ignora.
  const testo = parametro(parametri, "q")?.trim().slice(0, 200) || undefined;
  const categoria = parametroTra(parametri, "categoria", CATEGORIE);
  const tipo = parametroTra(parametri, "tipo", TIPI_CONTATTO);
  const stato = parametroTra(parametri, "stato", STATI_ELENCO, "attivi");
  const ordinamento = leggiOrdinamento(parametri, { percorso: PERCORSO, consentite: CHIAVI_ORDINE, predefinito: { chiave: "nome", verso: "asc" } });
  const ordina: Ordine = CHIAVI_ORDINE.find((c) => c === ordinamento.chiave) ?? "nome";
  const pagina = paginaDa(parametri);

  const elenco = await elencoRubrica(utente, { testo, categoria, tipo, stato, ordina, verso: ordinamento.verso, pagina, perPagina: PER_PAGINA });

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(categoria ? [{ etichetta: `Categoria: ${NOMI_CATEGORIE[categoria]}`, rimuovi: togli("categoria") }] : []),
    ...(tipo ? [{ etichetta: NOMI_TIPI_CONTATTO[tipo], rimuovi: togli("tipo") }] : []),
    ...(stato !== "attivi" ? [{ etichetta: NOMI_STATI_ELENCO[stato], rimuovi: togli("stato") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { ...Object.fromEntries(FILTRI.map((f) => [f, null])), pagina: null, esito: null });
  const cosa = elenco.totale === 1 ? "contatto" : "contatti";
  const nuovo = categoria ? `/rubrica/nuovo?categoria=${categoria}` : "/rubrica/nuovo";
  // Le scorciatoie: le categorie che hanno qualcuno, con gli altri filtri com'erano.
  const scorciatoie = CATEGORIE.filter((c) => (elenco.perCategoria[c] ?? 0) > 0 || c === categoria);
  const conCategoria = (c: string | null) => conParametri(PERCORSO, parametri, { categoria: c, pagina: null, esito: null });

  return (
    <>
      <IntestazionePagina
        titolo="Rubrica"
        sottotitolo="Le persone e le società con cui lavoriamo: recapiti, storico dei contatti e dove compaiono."
        azionePrincipale={
          <Pulsante href={nuovo} icona="piu">
            Nuovo contatto
          </Pulsante>
        }
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {scorciatoie.length > 0 ? (
          <nav aria-label="Categorie">
            <ul className={stili.categorie}>
              <li>
                <Link href={conCategoria(null)} className={stili.chip} aria-current={categoria ? undefined : "page"}>
                  Tutti <span className={stili.chipNumero}>{elenco.totaleSenzaCategoria}</span>
                </Link>
              </li>
              {scorciatoie.map((c) => (
                <li key={c}>
                  <Link href={conCategoria(c)} className={stili.chip} aria-current={c === categoria ? "page" : undefined}>
                    {PLURALI_CATEGORIE[c]} <span className={stili.chipNumero}>{elenco.perCategoria[c] ?? 0}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

        <section aria-labelledby="titolo-elenco">
          <h2 id="titolo-elenco" className="solo-lettori">
            Elenco dei contatti
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra la rubrica"
            ricerca={{
              etichetta: "Cerca per nome, azienda, telefono, email o codice",
              valore: testo,
              segnaposto: "Nome, azienda, telefono o codice (ML-031)",
            }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ ordina: parametro(parametri, "ordina"), verso: parametro(parametri, "verso") }}
            risultati={`${elenco.totale} ${cosa}`}
          >
            <Selezione
              etichetta="Categoria"
              nome="categoria"
              vuota="Tutte"
              defaultValue={categoria ?? ""}
              opzioni={CATEGORIE.map((c) => ({ valore: c, etichetta: `${NOMI_CATEGORIE[c]} (${elenco.perCategoria[c] ?? 0})` }))}
            />
            <Selezione
              etichetta="Persona o società"
              nome="tipo"
              vuota="Tutte e due"
              defaultValue={tipo ?? ""}
              opzioni={TIPI_CONTATTO.map((t) => ({ valore: t, etichetta: NOMI_TIPI_CONTATTO[t] }))}
            />
            <Selezione
              etichetta="Quali"
              nome="stato"
              defaultValue={stato}
              opzioni={STATI_ELENCO.map((s) => ({ valore: s, etichetta: NOMI_STATI_ELENCO[s] }))}
            />
          </Filtri>

          <MenuOrdina
            ordinamento={ordinamento}
            opzioni={[
              { chiave: "nome", verso: "asc", etichetta: "Nome, dalla A" },
              { chiave: "sentito", verso: "desc", etichetta: "Sentiti di recente" },
              { chiave: "aggiornato", verso: "desc", etichetta: "Schede aggiornate di recente" },
            ]}
          />

          <Tabella
            didascalia={`Rubrica: ${elenco.totale} ${cosa}, pagina ${pagina}`}
            colonne={COLONNE}
            righe={elenco.righe}
            chiave={(r) => r.id}
            ordinamento={ordinamento}
            collegamento={(r) => `/rubrica/${r.id}`}
            vuoto={
              elenco.totaleSenzaCategoria === 0 && attivi.length === 0 ? (
                <Vuoto
                  titolo="La rubrica è vuota"
                  azione={
                    <Pulsante href="/rubrica/nuovo" icona="piu">
                      Aggiungi il primo contatto
                    </Pulsante>
                  }
                >
                  Ci finiscono anche i contatti scritti negli annunci della Pipeline e quelli aggiunti da Claude.
                </Vuoto>
              ) : (
                <Vuoto
                  titolo="Nessun contatto con questi filtri"
                  azione={
                    <div className={stili.comandi}>
                      <Pulsante href={senzaFiltri} variante="secondario">
                        Azzera filtri
                      </Pulsante>
                      <Pulsante href={nuovo} variante="filo" icona="piu">
                        Nuovo contatto
                      </Pulsante>
                    </div>
                  }
                >
                  {stato === "attivi"
                    ? "Prova a cercare solo una parte del nome, o le ultime cifre del telefono. Chi è archiviato è sotto «Quali: Archiviati»."
                    : "Prova a cercare solo una parte del nome, o le ultime cifre del telefono."}
                </Vuoto>
              )
            }
          />

          <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["contatto", "contatti"]} />
        </section>
      </div>
    </>
  );
}
