// La scheda di un iscritto agli avvisi: email, che cosa cerca, quando ha dato il consenso e con
// quale informativa; stato e note per seguirlo; la revoca del consenso (con conferma). Se la sua
// email è in rubrica, il collegamento alla persona. In fondo lo storico delle modifiche.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { schedaIscritto } from "@/server/moduli/sito";
import { Assente, Avviso, Data, Dato, Dialogo, ElencoDati, EtichettaStato, IntestazionePagina, Pulsante, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Storico } from "../../../_parti/Storico";
import { EmailCollegata } from "../../../rubrica/_parti/parti";
import { disiscriviAzione, lavoraIscrittoAzione } from "../../azioni";
import { ModuloLavora } from "../../ModuloLavora";
import { NOMI_CERCO, NOMI_LINGUE, NOMI_STATI_ISCRITTO, STATI_ISCRITTO, TONI_STATI_ISCRITTO } from "../../valori";
import stili from "../../sito.module.css";

export const metadata: Metadata = { title: "Iscritto agli avvisi" };

const BRICIOLE = [{ etichetta: "Sito" }, { etichetta: "Iscritti", href: "/sito/iscritti" }];
const NOMI_STORICO: Readonly<Record<string, string>> = { stato: "Stato", note: "Note", disiscritto_il: "Disiscritto il" };

export default async function PaginaIscritto({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const [{ id }, parametri] = await Promise.all([params, searchParams]);
  const i = await schedaIscritto(utente, id);
  if (!i) notFound();

  return (
    <>
      <IntestazionePagina titolo={i.email} sopratitolo="Iscritto agli avvisi del sito" briciole={BRICIOLE} />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {i.disiscritto_il ? (
          <Avviso tipo="info" titolo="Disiscritto">
            Ha revocato il consenso: non riceve più gli avvisi. Si cancella da solo dopo il periodo scritto nei Parametri.
          </Avviso>
        ) : null}
        <ElencoDati colonne={2} etichetta="Dati dell'iscritto">
          <Dato termine="Email">
            <EmailCollegata indirizzo={i.email} />
          </Dato>
          <Dato termine="Stato">
            <EtichettaStato tono={TONI_STATI_ISCRITTO[i.stato]}>{NOMI_STATI_ISCRITTO[i.stato]}</EtichettaStato>
          </Dato>
          <Dato termine="Cerca">{NOMI_CERCO[i.cerco] ?? i.cerco}</Dato>
          <Dato termine="Lingua">{NOMI_LINGUE[i.lingua] ?? i.lingua}</Dato>
          <Dato termine="Consenso dato il">
            <Data valore={i.consenso_il} formato="data-ora" />
          </Dato>
          <Dato termine="Informativa">{i.informativa_versione ?? <Assente />}</Dato>
          <Dato termine="Disiscritto il">{i.disiscritto_il ? <Data valore={i.disiscritto_il} formato="data-ora" /> : <Assente />}</Dato>
          <Dato termine="In rubrica">{i.contatto ? <Link href={`/rubrica/${i.contatto.id}`}>{i.contatto.nome}</Link> : <Assente />}</Dato>
        </ElencoDati>

        <Sezione titolo="Seguilo" descrizione="Lo stato dice a che punto siamo; le note restano qui, solo per noi.">
          <ModuloLavora
            id={i.id}
            stato={i.stato}
            note={i.note ?? ""}
            stati={STATI_ISCRITTO.map((s) => ({ valore: s, etichetta: NOMI_STATI_ISCRITTO[s] }))}
            azione={lavoraIscrittoAzione}
          />
        </Sezione>

        {i.disiscritto_il ? null : (
          <Sezione titolo="Consenso" descrizione="Se chiede di non ricevere più gli avvisi (per telefono, per email), revoca il consenso da qui.">
            <Dialogo
              titolo={`Disiscrivere ${i.email}?`}
              apri={{ etichetta: "Revoca il consenso", variante: "pericolo" }}
              descrizione="Non riceve più gli avvisi. La riga resta per il periodo dei Parametri, poi si cancella da sola."
              azioni={
                <Pulsante type="submit" form="disiscrivi" variante="pericolo">
                  Disiscrivi
                </Pulsante>
              }
            >
              <form id="disiscrivi" action={disiscriviAzione}>
                <input type="hidden" name="id" value={i.id} />
              </form>
            </Dialogo>
          </Sezione>
        )}

        <Storico utente={utente} tabella="iscritti" rigaId={i.id} nomi={NOMI_STORICO} />
      </div>
    </>
  );
}
