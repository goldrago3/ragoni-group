// Nuovo sopralluogo, davanti alla porta: un tocco su «Inizia» segna l'ora di inizio e apre il
// sopralluogo. Intanto si vede quello che serve sul posto: com'è l'immobile, chi chiamare se non
// apre nessuno, la check list documentale, i sopralluoghi già fatti e le note di Claude. Se un
// sopralluogo sull'immobile è già in corso, si riprende quello invece di iniziarne un secondo.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { immobilePerSopralluogo, nuovaChiaveSopralluogo } from "@/server/moduli/sopralluogo";
import { Avviso, Data, IntestazionePagina, parametro, Pila, Pulsante, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { NoteAi } from "../../_parti/NoteAi";
import { eUuid } from "../../immobili/valori";
import { AllaPorta, ChecklistDocumentale } from "../_parti/AllaPorta";
import { CampoPresentiLibero } from "../_parti/CampoPresenti";
import { Precedenti } from "../_parti/Precedenti";
import { iniziaSopralluogoAzione } from "../azioni";
import stili from "../sopralluogo.module.css";

export const metadata: Metadata = { title: "Nuovo sopralluogo" };

const MODULO = "inizia-sopralluogo";

export default async function PaginaNuovoSopralluogo({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const beneId = parametro(parametri, "bene");
  if (!beneId) redirect("/sopralluogo");
  if (!eUuid(beneId)) notFound();
  const immobile = await immobilePerSopralluogo(utente, beneId);
  if (!immobile) notFound();
  const { bene, inCorso } = immobile;
  const riprendi = inCorso ? `/sopralluogo/${inCorso.id}` : null;

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Sopralluogo", href: "/sopralluogo" }]}
        sopratitolo={<NomeImmobile beneId={bene.id} codice={bene.codice} nome={bene.nome} />}
        titolo={inCorso ? "Sopralluogo già in corso" : "Nuovo sopralluogo"}
        azionePrincipale={
          riprendi ? (
            <Pulsante href={riprendi} icona="sopralluogo">
              Riprendi il sopralluogo
            </Pulsante>
          ) : (
            <Pulsante type="submit" form={MODULO} icona="sopralluogo">
              Inizia il sopralluogo
            </Pulsante>
          )
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        {inCorso && riprendi ? (
          <Avviso tipo="attenzione" titolo="Sull'immobile c'è un sopralluogo non concluso">
            Iniziato <Data valore={inCorso.quando} formato="data-ora" />
            {inCorso.autore ? ` da ${inCorso.autore}` : ""}: foto e note vanno lì. Se la visita è finita, aprilo e concludilo, poi si
            inizia il prossimo.
          </Avviso>
        ) : (
          <form id={MODULO} action={iniziaSopralluogoAzione} className={stili.campi}>
            <input type="hidden" name="chiave" value={nuovaChiaveSopralluogo()} />
            <input type="hidden" name="bene" value={bene.id} />
            <CampoPresentiLibero iniziale={utente.nome} persone={immobile.persone} />
            <p className={stili.schedaRiga}>L&apos;ora di inizio è quella del tocco su «Inizia»: alla fine si corregge, se serve.</p>
          </form>
        )}
        <AllaPorta contesto={immobile} />
        <ChecklistDocumentale beneId={bene.id} checklist={immobile.checklist} />
        <Precedenti sopralluoghi={immobile.precedenti} />
        <NoteAi utente={utente} legame={{ beneId: bene.id }} />
      </Pila>
    </>
  );
}
