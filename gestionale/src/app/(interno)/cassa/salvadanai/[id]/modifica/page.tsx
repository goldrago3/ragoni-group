// Modifica di un salvadanaio: nome, budget (solo per le operazioni), aperto o chiuso, note. Di chi è
// (persona, operazione) non cambia: i movimenti già registrati dipendono da quello. Si cancella
// solo un salvadanaio senza movimenti; gli altri si chiudono.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { salvadanaioDaModificare } from "@/server/moduli/cassa";
import { Avviso, Dialogo, IntestazionePagina, Pulsante, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { ModuloModificaSalvadanaio } from "../../../_parti/ModuloSalvadanaio";
import { eliminaSalvadanaioAzione } from "../../../azioni";
import { eUuid, nomeSalvadanaio, NOMI_TIPI_SALVADANAIO, testoImporto } from "../../../valori";
import stili from "../../../cassa.module.css";

export const metadata: Metadata = { title: "Modifica il salvadanaio" };

export default async function PaginaModificaSalvadanaio({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const s = eUuid(id) ? await salvadanaioDaModificare(utente, id) : null;
  if (!s) notFound();
  const nome = nomeSalvadanaio(s);
  const idCancella = `cancella-${s.id}`;
  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Cassa", href: "/cassa" },
          { etichetta: "Salvadanai", href: "/cassa/salvadanai" },
          { etichetta: nome, href: `/cassa/salvadanai/${s.id}` },
        ]}
        sopratitolo={`Salvadanaio: ${NOMI_TIPI_SALVADANAIO[s.tipo].toLowerCase()}`}
        titolo="Modifica il salvadanaio"
        azioni={
          s.movimenti === 0 ? (
            <Dialogo
              titolo="Cancellare il salvadanaio?"
              apri={{ etichetta: "Cancella", variante: "secondario", icona: "chiudi" }}
              azioni={
                <Pulsante type="submit" form={idCancella} variante="pericolo">
                  Cancella il salvadanaio
                </Pulsante>
              }
            >
              <form id={idCancella} action={eliminaSalvadanaioAzione}>
                <input type="hidden" name="id" value={s.id} />
              </form>
              <p>«{nome}» non ha movimenti: si cancella e basta. Non si torna indietro.</p>
            </Dialogo>
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {s.movimenti > 0 ? (
          <Avviso tipo="info" variante="striscia">
            Ha {s.movimenti === 1 ? "1 movimento" : `${s.movimenti} movimenti`}: non si cancella. Se non serve più, togli «Aperto»: resta nello
            storico e non accetta movimenti nuovi.
          </Avviso>
        ) : null}
        <ModuloModificaSalvadanaio id={s.id} tipo={s.tipo} nome={s.nome} budget={testoImporto(s.budget)} attivo={s.attivo} note={s.note ?? ""} />
      </div>
    </>
  );
}
