// Cancellare i dati di una persona (diritto alla cancellazione, art. 17 del GDPR), solo
// l'amministratore. È la prima conferma: la pagina spiega prima, con i dati veri della persona,
// che cosa si cancella e che cosa resta per obblighi di legge (cancellazione completa o parziale,
// la stessa regola di cancella_dati_contatto); la seconda è il modulo in fondo (casella e nome).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { indirizzoDocumentiDaTogliere } from "@/app/(interno)/documenti/_archivio/tipi";
import { richiediAdmin } from "@/server/contesto";
import { personaPrivacy } from "@/server/moduli/privacy";
import { NOMI_RUOLI } from "@/server/ruoli";
import { Avviso, Colonne, Data, IntestazionePagina, parametro, Pila, Pulsante, Riquadro, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { durata, paginaPrivacy } from "../valori";
import { bilancio } from "./bilancio";
import { ModuloCancellazione } from "./ModuloCancellazione";
import stili from "../../impostazioni.module.css";

export const metadata: Metadata = { title: "Cancellare i dati di una persona" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PaginaCancellazione({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediAdmin();
  const parametri = await searchParams;
  const id = parametro(parametri, "contatto");
  const persona = id && UUID.test(id) ? await personaPrivacy(utente, id) : null;
  if (!persona) notFound();

  const indietro = paginaPrivacy(persona.id);
  const tua = persona.accessi.some((a) => a.id === utente.id);
  const parziale = persona.obblighi.length > 0;
  const { siCancella, resta } = bilancio(persona);
  const briciole = [
    { etichetta: "Privacy", href: "/impostazioni/privacy" },
    { etichetta: persona.nome, href: indietro },
  ];

  if (persona.anonimizzatoIl || tua) {
    return (
      <>
        <IntestazionePagina briciole={briciole} titolo="Cancellare i dati" sottotitolo={persona.nome} />
        <Pila spazio="sezioni">
          {persona.anonimizzatoIl ? (
            <Avviso tipo="info" titolo="Dati già cancellati">
              I dati di questa persona sono stati cancellati il <Data valore={persona.anonimizzatoIl} formato="estesa" />: non c&apos;è altro da
              cancellare.
            </Avviso>
          ) : (
            <Avviso tipo="errore" titolo="È la scheda del tuo accesso">
              Cancellandola resteresti chiuso fuori dal gestionale: la cancellazione la fa un altro amministratore.
            </Avviso>
          )}
          <div className={stili.comandi}>
            <Pulsante href={indietro} variante="secondario">
              Torna alla Privacy
            </Pulsante>
          </div>
        </Pila>
      </>
    );
  }

  return (
    <>
      <IntestazionePagina
        briciole={briciole}
        sopratitolo="Diritto alla cancellazione"
        titolo={`Cancellare i dati di ${persona.nome}?`}
        sottotitolo="Prima leggi che cosa si cancella e che cosa resta: non si torna indietro."
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        {parziale ? (
          <Avviso tipo="attenzione" titolo="Cancellazione parziale: ci sono obblighi di legge">
            <ul className={stili.elenco}>
              {persona.obblighi.map((obbligo) => (
                <li key={obbligo}>{obbligo}</li>
              ))}
            </ul>
          </Avviso>
        ) : (
          <Avviso tipo="info" titolo="Cancellazione completa">
            Nessuna fattura degli ultimi {durata(persona.anniFatture, "anni")}, nessun investimento o incarico Renovation in corso e nessun cantiere aperto
            di cui è committente: i dati della persona si cancellano tutti.
          </Avviso>
        )}

        <Colonne schema="1-1">
          <Riquadro titolo="Si cancella">
            <ul className={stili.elenco}>
              {siCancella.map((voce) => (
                <li key={voce}>{voce}</li>
              ))}
            </ul>
          </Riquadro>
          <Riquadro titolo="Resta" variante="carta">
            <ul className={stili.elenco}>
              {resta.map((voce) => (
                <li key={voce}>{voce}</li>
              ))}
            </ul>
          </Riquadro>
        </Colonne>

        {persona.accessi.length > 0 ? (
          <Avviso tipo="attenzione" titolo="Si sospendono gli accessi">
            {persona.accessi.map((a) => `${a.nome} (${NOMI_RUOLI[a.ruolo].toLowerCase()}${a.attivo ? "" : ", già sospeso"})`).join(", ")}: dopo la
            cancellazione non entrano più.
          </Avviso>
        ) : null}

        <Sezione titolo="Prima, se serve, una copia" livello={2} descrizione="Se la persona ha chiesto anche i suoi dati, esportali adesso: dopo non ci sono più.">
          <form method="post" action="/impostazioni/privacy/esporta" className={stili.comandi}>
            <input type="hidden" name="contatto" value={persona.id} />
            <Pulsante type="submit" variante="secondario" icona="scarica">
              Esporta i dati (JSON)
            </Pulsante>
          </form>
        </Sezione>

        {persona.documenti > 0 ? (
          <Sezione
            titolo="Poi, se serve, i documenti"
            livello={2}
            descrizione="I documenti e i loro file non si cancellano con i dati. Dall'archivio scegli quelli da togliere: fatture, contratti e gli altri da conservare per legge partono non spuntati."
          >
            <div className={stili.comandi}>
              <Pulsante href={indirizzoDocumentiDaTogliere(persona.id)} variante="secondario" icona="documenti">
                Scegli i documenti da togliere
              </Pulsante>
            </div>
          </Sezione>
        ) : null}

        <Sezione titolo="Conferma" livello={2}>
          <ModuloCancellazione contattoId={persona.id} nome={persona.nome} parziale={parziale} indietro={indietro} />
        </Sezione>
      </Pila>
    </>
  );
}
