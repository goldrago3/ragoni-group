// La scheda di un progetto della vetrina: online o in bozza (un tocco per cambiarlo), l'indirizzo
// della pagina sul sito, e il modulo per correggerlo. In fondo lo storico delle modifiche.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { elencoFotoVetrina } from "@/server/moduli/foto-vetrina";
import { schedaProgettoSito } from "@/server/moduli/vetrina";
import { Avviso, IntestazionePagina, Pulsante, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Storico } from "../../../_parti/Storico";
import { aggiornaSitoAzione, pubblicaVetrinaAzione } from "../../azioni-vetrina";
import { FotoVetrina } from "../../FotoVetrina";
import { ModuloProgettoSito } from "../../ModuloVetrina";
import { numeroNelCampo } from "../../valori";
import stili from "../../sito.module.css";

export const metadata: Metadata = { title: "Progetto sul sito" };

const NOMI_STORICO: Readonly<Record<string, string>> = { titolo: "Titolo", pubblicato: "Pubblicato", slug: "Indirizzo", intervento: "Intervento" };

export default async function PaginaProgettoSito({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const [{ id }, parametri] = await Promise.all([params, searchParams]);
  const s = await schedaProgettoSito(utente, id);
  if (!s) notFound();
  const valori = {
    id: s.id,
    slug: s.slug,
    pubblicato: s.pubblicato ? "1" : "",
    titolo: s.titolo,
    titoloEn: s.titolo_en ?? "",
    citta: s.citta,
    intervento: s.intervento,
    mq: numeroNelCampo(s.mq),
    durataMesi: numeroNelCampo(s.durata_mesi),
    anno: String(s.anno),
    unitaPrima: numeroNelCampo(s.unita_prima),
    unitaDopo: numeroNelCampo(s.unita_dopo),
    sintesi: s.sintesi,
    sintesiEn: s.sintesi_en ?? "",
    testo: s.testo ?? "",
    testoEn: s.testo_en ?? "",
  };
  return (
    <>
      <IntestazionePagina
        titolo={s.titolo}
        sopratitolo="Progetto sul sito"
        briciole={[{ etichetta: "Sito" }, { etichetta: "Progetti", href: "/sito/progetti" }]}
        azionePrincipale={
          <form action={pubblicaVetrinaAzione}>
            <input type="hidden" name="id" value={s.id} />
            <input type="hidden" name="tabella" value="progetti" />
            <input type="hidden" name="pubblicato" value={s.pubblicato ? "0" : "1"} />
            <Pulsante type="submit" variante={s.pubblicato ? "secondario" : undefined}>
              {s.pubblicato ? "Togli dal sito" : "Metti online"}
            </Pulsante>
          </form>
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <Avviso
          tipo={s.pubblicato ? "successo" : "info"}
          titolo={s.pubblicato ? "Online sul sito" : "In bozza"}
          azioni={
            s.pubblicato ? (
              <form action={aggiornaSitoAzione}>
                <input type="hidden" name="torna" value={`/sito/progetti/${s.id}`} />
                <Pulsante type="submit" variante="secondario" dimensione="piccolo">
                  Aggiorna il sito
                </Pulsante>
              </form>
            ) : undefined
          }
        >
          {s.pubblicato ? `Si vede sul sito alla pagina /progetti/${s.slug}` : `Non si vede sul sito. Quando è pronto, «Metti online»: la pagina sarà /progetti/${s.slug}`}
          {s.foto === 0 ? ". Ancora senza foto." : "."}
          {s.pubblicato ? " Dopo un cambio di testi o foto, «Aggiorna il sito»." : null}
        </Avviso>
        <Sezione titolo="Foto">
          <FotoVetrina tabella="progetti" scheda={s.id} foto={await elencoFotoVetrina(utente, "progetti", s.id)} />
        </Sezione>
        <Sezione titolo="Correggi">
          <ModuloProgettoSito valori={valori} annulla="/sito/progetti" />
        </Sezione>
        <Storico utente={utente} tabella="progetti" rigaId={s.id} nomi={NOMI_STORICO} />
      </div>
    </>
  );
}
