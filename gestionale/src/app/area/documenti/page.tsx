// Documenti: contratti, rendiconti, ricevute e riepilogo annuale, in quest'ordine (specifica
// §6.9), poi gli altri documenti che abbiamo reso visibili. Dal più recente. «Scarica» passa da
// /documenti/[id]/apri, che rilegge i permessi e manda a un link firmato che scade subito: mai un
// indirizzo pubblico. Il riepilogo annuale è un PDF fatto al momento dai movimenti registrati
// (/area/riepilogo?anno=AAAA) e porta sempre l'etichetta di bozza: lo conferma il commercialista.
// Il filtro per operazione sta nell'indirizzo (?operazione=OP-04), come in Movimenti.
import type { Metadata } from "next";
import { anniDelRiepilogo } from "@/app/(interno)/investitori/valori";
import { adesso, dataIso } from "@/lib/formato";
import { richiediUtente, utenteCorrente } from "@/server/contesto";
import { datiArea, documentiArea, type DocumentoArea, type GruppoDocumento } from "@/server/moduli/area";
import { conParametri, EtichettaStima, IntestazionePagina, parametroTra, PERCORSI_AREA, Pila, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { operazioniPerFiltro } from "../_parti/calcoli";
import { ElencoDocumenti, NonCollegato } from "../_parti/componenti";
import { FiltriScelte } from "../_parti/FiltriScelte";
import { riempi } from "../_parti/frasi";
import { testiArea } from "../_parti/testi";
import stili from "../_parti/area.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const utente = await utenteCorrente();
  return { title: testiArea(utente?.lingua ?? "it").documenti.titoloPagina };
}

/** Le sezioni con un elenco di file, nell'ordine della specifica; il riepilogo va dopo le ricevute. */
const GRUPPI_PRIMA = ["contratti", "rendiconti", "ricevute"] as const;

export default async function PaginaDocumenti({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: ["investitore"] }, PERCORSI_AREA.documenti);
  const parametri = await searchParams;
  const lingua = utente.lingua;
  const t = testiArea(lingua);
  const d = t.documenti;

  const dati = await datiArea(utente);
  if (!dati) return <NonCollegato t={t} titolo={d.titolo} />;
  const { partecipazioni, operazioni } = dati;

  const scelte = operazioniPerFiltro(partecipazioni, operazioni);
  const codice = parametroTra(
    parametri,
    "operazione",
    scelte.map((s) => s.codice),
  );
  const filtrata = codice ? Object.values(operazioni).find((o) => o.codice === codice) : undefined;
  const documenti = await documentiArea(utente, filtrata ? { operazioneId: filtrata.id } : {});
  const perGruppo = (gruppo: GruppoDocumento): DocumentoArea[] => documenti.filter((doc) => doc.gruppo === gruppo);
  const altri = perGruppo("altri");

  // Un riepilogo per anno, dall'anno in corso (provvisorio) al primo con un movimento registrato.
  const oggi = dataIso(adesso());
  const flussiFatti = partecipazioni.flatMap((p) => p.flussi).filter((f) => f.dataEffettiva !== null);
  const anni = flussiFatti.length > 0 ? anniDelRiepilogo(flussiFatti, oggi) : [];
  const annoInCorso = Number(oggi.slice(0, 4));

  return (
    <Pila spazio="sezioni">
      <IntestazionePagina titolo={d.titolo} sottotitolo={d.intro} />
      <MessaggioFlash parametri={parametri} />

      {scelte.length > 1 ? (
        <FiltriScelte
          azione={PERCORSI_AREA.documenti}
          invia={t.comune.mostra}
          gruppi={[
            {
              nome: "operazione",
              titolo: d.filtro,
              attivo: codice ?? "",
              scelte: [
                { etichetta: d.tutte, valore: "", href: PERCORSI_AREA.documenti },
                ...scelte.map((s) => ({ etichetta: s.etichetta, valore: s.codice, href: conParametri(PERCORSI_AREA.documenti, {}, { operazione: s.codice }) })),
              ],
            },
          ]}
        />
      ) : null}

      {GRUPPI_PRIMA.map((gruppo) => (
        <Sezione key={gruppo} titolo={d.gruppi[gruppo]}>
          <ElencoDocumenti documenti={perGruppo(gruppo)} t={t} lingua={lingua} vuoto={d.vuotoSezione} operazioni={operazioni} />
        </Sezione>
      ))}

      <Sezione titolo={d.gruppi.riepilogo} descrizione={d.riepilogoNota}>
        {anni.length === 0 ? (
          <p className={stili.vuotoSezione}>{d.vuotoSezione}</p>
        ) : (
          <ul className={stili.documenti}>
            {anni.map((anno) => {
              const nome = riempi(anno === annoInCorso ? d.provvisorio : d.riepilogoAnno, { anno });
              return (
                <li key={anno} className={stili.documento}>
                  <div className={stili.documentoTesto}>
                    <span className={stili.documentoNome}>{nome}</span>
                    <span className={stili.documentoMeta}>
                      <EtichettaStima className={stili.etichetta}>{t.comune.bozza}</EtichettaStima>
                    </span>
                  </div>
                  {/* Un <a> semplice: il PDF si prepara al clic, e ogni scaricamento va nel registro. */}
                  <a href={`${PERCORSI_AREA.riepilogoAnnuale}?anno=${anno}`} className={stili.scarica}>
                    {t.comune.scarica}
                    <span className="solo-lettori"> {nome}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </Sezione>

      {altri.length > 0 ? (
        <Sezione titolo={d.altri}>
          <ElencoDocumenti documenti={altri} t={t} lingua={lingua} vuoto={d.vuotoSezione} operazioni={operazioni} />
        </Sezione>
      ) : null}
    </Pila>
  );
}
