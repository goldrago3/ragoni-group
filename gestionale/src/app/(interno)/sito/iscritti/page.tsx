// Gli iscritti agli avvisi del sito: chi vuole sapere per primo quando un immobile arriva sul
// mercato (vendita, affitto o tutti e due). Per stato a un tocco, i disiscritti a parte; ricerca
// per email o note. Filtri e pagina nell'indirizzo (GET).
import type { Metadata } from "next";
import Link from "next/link";
import { richiediInterno } from "@/server/contesto";
import { elencoIscritti, type RigaIscritto } from "@/server/moduli/sito";
import {
  conParametri,
  Data,
  EtichettaStato,
  Filtri,
  IntestazionePagina,
  Paginazione,
  paginaDa,
  parametro,
  parametroTra,
  Selezione,
  Tabella,
  Vuoto,
  type Colonna,
  type FiltroAttivo,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { CERCO, CONSENSI, NOMI_CERCO, NOMI_CONSENSI, NOMI_LINGUE, NOMI_STATI_ISCRITTO, STATI_ISCRITTO, TONI_STATI_ISCRITTO } from "../valori";
import stili from "../sito.module.css";

export const metadata: Metadata = { title: "Iscritti agli avvisi" };

const PERCORSO = "/sito/iscritti";
const PER_PAGINA = 50;

const COLONNE: Colonna<RigaIscritto>[] = [
  {
    chiave: "email",
    titolo: "Email",
    principale: true,
    cella: (r) => (
      <span className={stili.nome}>
        <span className={stili.nomeTesta}>
          {r.email}
          {r.disiscritto_il ? <EtichettaStato tono="spento">Disiscritto</EtichettaStato> : null}
        </span>
        {r.note ? <span className={stili.sotto}>{r.note.slice(0, 120)}</span> : null}
      </span>
    ),
  },
  { chiave: "cerco", titolo: "Cerca", larghezza: "stretta", cella: (r) => NOMI_CERCO[r.cerco] ?? r.cerco },
  {
    chiave: "stato",
    titolo: "Stato",
    telefono: "testa",
    larghezza: "stretta",
    cella: (r) => <EtichettaStato tono={TONI_STATI_ISCRITTO[r.stato]}>{NOMI_STATI_ISCRITTO[r.stato]}</EtichettaStato>,
  },
  { chiave: "lingua", titolo: "Lingua", telefono: "nascondi", larghezza: "stretta", cella: (r) => NOMI_LINGUE[r.lingua] ?? r.lingua },
  { chiave: "consenso", titolo: "Iscritto il", larghezza: "stretta", cella: (r) => <Data valore={r.consenso_il} /> },
];

export default async function PaginaIscritti({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const testo = parametro(parametri, "q")?.trim().slice(0, 200) || undefined;
  const stato = parametroTra(parametri, "stato", STATI_ISCRITTO);
  const cerco = parametroTra(parametri, "cerco", CERCO);
  const consenso = parametroTra(parametri, "consenso", CONSENSI, "attivi");
  const pagina = paginaDa(parametri);
  const elenco = await elencoIscritti(utente, { testo, stato, cerco, consenso, pagina, perPagina: PER_PAGINA });

  const togli = (nome: string) => conParametri(PERCORSO, parametri, { [nome]: null, pagina: null, esito: null });
  const attivi: FiltroAttivo[] = [
    ...(testo ? [{ etichetta: `Testo: ${testo}`, rimuovi: togli("q") }] : []),
    ...(cerco ? [{ etichetta: `Cerca: ${NOMI_CERCO[cerco]}`, rimuovi: togli("cerco") }] : []),
    ...(consenso !== "attivi" ? [{ etichetta: NOMI_CONSENSI[consenso], rimuovi: togli("consenso") }] : []),
  ];
  const senzaFiltri = conParametri(PERCORSO, parametri, { q: null, cerco: null, consenso: null, stato: null, pagina: null, esito: null });
  const conStato = (s: string | null) => conParametri(PERCORSO, parametri, { stato: s, pagina: null, esito: null });
  const tutti = STATI_ISCRITTO.reduce((somma, s) => somma + (elenco.perStato[s] ?? 0), 0);
  const cosa = elenco.totale === 1 ? "iscritto" : "iscritti";

  return (
    <>
      <IntestazionePagina
        titolo="Iscritti agli avvisi"
        briciole={[{ etichetta: "Sito" }]}
        sottotitolo="Chi vuole sapere per primo quando un immobile arriva sul mercato. Il consenso si revoca dalla scheda; i disiscritti si cancellano da soli dopo il periodo dei Parametri."
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <nav aria-label="Stato degli iscritti">
          <ul className={stili.stati}>
            <li>
              <Link href={conStato(null)} className={stili.chip} aria-current={stato ? undefined : "page"}>
                Tutti <span className={stili.chipNumero}>{tutti}</span>
              </Link>
            </li>
            {STATI_ISCRITTO.map((s) => (
              <li key={s}>
                <Link href={conStato(s)} className={stili.chip} aria-current={s === stato ? "page" : undefined}>
                  {NOMI_STATI_ISCRITTO[s]} <span className={stili.chipNumero}>{elenco.perStato[s] ?? 0}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <section aria-labelledby="titolo-elenco">
          <h2 id="titolo-elenco" className="solo-lettori">
            Elenco degli iscritti
          </h2>
          <Filtri
            azione={PERCORSO}
            etichetta="Filtra gli iscritti"
            ricerca={{ etichetta: "Cerca per email o note", valore: testo, segnaposto: "Email o parola delle note" }}
            attivi={attivi}
            azzera={senzaFiltri}
            conservati={{ stato }}
            risultati={`${elenco.totale} ${cosa}`}
          >
            <Selezione etichetta="Cerca" nome="cerco" vuota="Tutto" defaultValue={cerco ?? ""} opzioni={CERCO.map((c) => ({ valore: c, etichetta: NOMI_CERCO[c] }))} />
            <Selezione etichetta="Quali" nome="consenso" defaultValue={consenso} opzioni={CONSENSI.map((c) => ({ valore: c, etichetta: NOMI_CONSENSI[c] }))} />
          </Filtri>
          <Tabella
            didascalia={`Iscritti agli avvisi: ${elenco.totale} ${cosa}, pagina ${pagina}`}
            colonne={COLONNE}
            righe={elenco.righe}
            chiave={(r) => r.id}
            collegamento={(r) => `${PERCORSO}/${r.id}`}
            vuoto={
              <Vuoto titolo={stato || attivi.length > 0 ? "Nessun iscritto con questi filtri" : "Ancora nessun iscritto"}>
                {stato || attivi.length > 0 ? "Prova a togliere un filtro." : "Gli iscritti arrivano dal modulo degli avvisi del sito."}
              </Vuoto>
            }
          />
          <Paginazione pagina={pagina} totale={elenco.totale} perPagina={PER_PAGINA} percorso={PERCORSO} parametri={parametri} cosa={["iscritto", "iscritti"]} />
        </section>
      </div>
    </>
  );
}
