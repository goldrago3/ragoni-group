// Il diario del cantiere: giorno per giorno che cosa si è fatto, chi c'era, il meteo e le foto
// scattate dal telefono (salvate tra i documenti del cantiere, mostrate con link firmati che
// scadono). Ci scrivono tutti quelli assegnati al cantiere; ognuno corregge le sue voci, gli
// interni tutte. Le voci più recenti in alto, dieci per pagina.
import type { Metadata } from "next";
import { formatoData } from "@/lib/formato";
import { linkFoto } from "@/server/documenti";
import { richiediUtente } from "@/server/contesto";
import { diarioDi, fotoDiario, type FotoDiario } from "@/server/moduli/cantieri";
import { Data, EtichettaStato, Galleria, Paginazione, paginaDa, Pulsante, Vuoto, type Foto, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { indirizzoCantiere } from "../../_lib/nomi";
import { apriCantiere, RUOLI_CANTIERI } from "../../_parti/accesso";
import { Conferma } from "../../_parti/parti";
import { TestaCantiere } from "../../_parti/TestaCantiere";
import { eliminaVoceDiarioAzione } from "../../azioni";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "Diario di cantiere" };

const PER_PAGINA = 10;

export default async function PaginaDiario({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno } = aperto;
  const pagina = paginaDa(parametri);
  const { voci, totale } = await diarioDi(utente, c.id, { pagina, perPagina: PER_PAGINA });
  const foto = await fotoDiario(
    utente,
    c.id,
    voci.filter((v) => v.foto > 0).map((v) => v.id),
  );
  const immagini = foto.filter((f) => f.mime.startsWith("image/"));
  const link = await linkFoto(immagini);
  const perVoce = new Map<string, FotoDiario[]>();
  for (const f of immagini) perVoce.set(f.diario_id, [...(perVoce.get(f.diario_id) ?? []), f]);
  const percorso = indirizzoCantiere(c.id, "diario");
  const nuova = `${percorso}/nuova`;

  return (
    <>
      <TestaCantiere
        aperto={aperto}
        attiva="diario"
        azionePrincipale={
          <Pulsante href={nuova} icona="piu">
            Scrivi nel diario
          </Pulsante>
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {totale === 0 ? (
          <Vuoto
            titolo="Diario vuoto"
            azione={
              <Pulsante href={nuova} icona="piu">
                Scrivi la prima voce
              </Pulsante>
            }
          >
            Ogni giorno di lavoro: che cosa si è fatto, chi c&apos;era, il meteo e qualche foto dal telefono.
          </Vuoto>
        ) : (
          <ol className={stili.diario}>
            {voci.map((v) => {
              const sue: Foto[] = (perVoce.get(v.id) ?? []).flatMap((f) => {
                const src = link.get(f.id);
                return src ? [{ src, alt: f.titolo, larghezza: 1200, altezza: 900, didascalia: f.titolo }] : [];
              });
              const mia = v.autore_id === utente.id;
              return (
                <li key={v.id} id={`voce-${v.id}`} className={stili.voce}>
                  <div className={stili.voceTesta}>
                    <span className={stili.voceData}>
                      <Data valore={v.data} formato="estesa" />
                    </span>
                    <span className={stili.voceChi}>
                      {v.autore_nome ?? "Autore non indicato"}
                      {v.meteo ? ` · ${v.meteo}` : ""}
                      {interno && v.visibile_cliente ? (
                        <>
                          {" "}
                          <EtichettaStato tono="neutro">Visibile al cliente</EtichettaStato>
                        </>
                      ) : null}
                      {interno && v.visibile_investitori ? (
                        <>
                          {" "}
                          <EtichettaStato tono="neutro">Visibile agli investitori</EtichettaStato>
                        </>
                      ) : null}
                    </span>
                  </div>
                  <p className={stili.voceTesto}>{v.testo}</p>
                  {v.presenze ? <p className={stili.voceChi}>Presenti: {v.presenze}</p> : null}
                  {sue.length > 0 ? <Galleria foto={sue} etichetta={`Foto del ${formatoData(v.data)}`} fitta /> : null}
                  {v.foto > sue.length ? (
                    <p className={stili.nota}>
                      {v.foto - sue.length === 1 ? "1 file non si può mostrare qui" : `${v.foto - sue.length} file non si possono mostrare qui`}: è tra i documenti del
                      cantiere.
                    </p>
                  ) : null}
                  {interno || mia ? (
                    <div className={stili.voceComandi}>
                      <Pulsante href={`${percorso}/${v.id}`} variante="secondario" dimensione="piccolo" icona="matita">
                        {mia ? "Correggi o aggiungi foto" : "Modifica"}
                      </Pulsante>
                      {interno ? (
                        <Conferma
                          id={`elimina-${v.id}`}
                          titolo="Togliere la voce dal diario?"
                          descrizione="Le sue foto restano tra i documenti del cantiere."
                          apri={{ etichetta: "Togli", variante: "filo", dimensione: "piccolo" }}
                          conferma="Togli la voce"
                          azione={eliminaVoceDiarioAzione}
                          campi={{ cantiereId: c.id, diarioId: v.id }}
                        />
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}
        <Paginazione pagina={pagina} totale={totale} perPagina={PER_PAGINA} percorso={percorso} parametri={parametri} cosa={["voce", "voci"]} />
      </div>
    </>
  );
}
