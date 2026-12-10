// Cancellare i dati di una persona (diritto alla cancellazione, art. 17 del GDPR), solo
// l'amministratore. È la prima conferma: la pagina spiega prima, con i dati veri della persona,
// che cosa si cancella e che cosa resta per obblighi di legge (cancellazione completa o parziale,
// la stessa regola di cancella_dati_contatto); la seconda è il modulo in fondo (casella e nome).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediAdmin } from "@/server/contesto";
import { personaPrivacy, type PersonaPrivacy } from "@/server/moduli/privacy";
import { NOMI_RUOLI } from "@/server/ruoli";
import { Avviso, Colonne, Data, IntestazionePagina, parametro, Pila, Pulsante, Riquadro, Sezione, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { durata, paginaPrivacy } from "../valori";
import { ModuloCancellazione } from "./ModuloCancellazione";
import stili from "../../impostazioni.module.css";

export const metadata: Metadata = { title: "Cancellare i dati di una persona" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Che cosa si cancella e che cosa resta, con i numeri della persona. */
function bilancio(p: PersonaPrivacy): { siCancella: string[]; resta: string[] } {
  const siCancella: string[] = [];
  const resta: string[] = [];
  if (p.storico > 0) siCancella.push(`Lo storico dei contatti (${p.storico === 1 ? "una voce" : `${p.storico} voci`}: chiamate, incontri, note).`);
  if (p.clienteRenovation) siCancella.push("Profilo, richieste, zona, budget, prossimo passo, note e «come ci ha conosciuti» del cliente Renovation.");
  if (p.accessi.length > 0) siCancella.push("L'accesso al gestionale o all'area riservata: si sospende e non apre più niente.");

  if (p.obblighi.length > 0) {
    siCancella.push("Telefono, email, PEC, LinkedIn, sito, nazionalità e note della scheda.");
    siCancella.push("IBAN e documento d'identità cifrati.");
    resta.push("Nome, azienda e ruolo, indirizzo e dati fiscali (codice fiscale compreso): servono alle fatture e ai contratti in corso.");
    resta.push("Fatture, posizioni, movimenti e documenti collegati.");
    resta.push("Quando gli obblighi finiscono, si torna qui e si completa la cancellazione.");
  } else {
    siCancella.push("Nome (la scheda diventa «Persona cancellata …»), recapiti, azienda e ruolo, indirizzo, nazionalità e note.");
    siCancella.push("Codice fiscale, IBAN e documento d'identità cifrati.");
    if (p.posizioni > 0) siCancella.push("Le note interne delle sue posizioni e dei loro pagamenti.");
    resta.push(
      `Le righe che servono ai conti (movimenti, fatture più vecchie di ${durata(p.anniFatture, "anni")}, posizioni chiuse), legate alla scheda senza più i dati della persona; la scheda si archivia.`,
    );
    resta.push("Partita IVA e codice destinatario, se ci sono: per il database sono dati pubblici d'impresa.");
  }
  if (p.accessi.length > 0) {
    resta.push("Nome ed email dell'accesso sospeso: per toglierli del tutto va eliminato l'account dal servizio d'accesso (oggi dal pannello di Supabase).");
  }
  if (p.documenti > 0) {
    resta.push(
      `${p.documenti === 1 ? "Un documento collegato" : `${p.documenti} documenti collegati`}: il gestionale non cancella ancora i file. Se non servono per legge, vanno tolti a mano dall'archivio.`,
    );
  }
  // Il registro nasconde le colonne «personali» dei trigger (registra_modifica, 0024) e tiene il
  // resto in chiaro, per sempre: va detto, perché chi cancella sappia che cosa resta leggibile.
  const nascosti = [
    "nome, recapiti, azienda e ruolo, sito, indirizzo con CAP, comune e provincia, nazionalità e note della scheda",
    "i dati cifrati",
    "il testo dello storico",
  ];
  const leggibili = ["tipo, categorie, nazione, partita IVA e codice destinatario della scheda"];
  if (p.posizioni > 0) nascosti.push("il testo delle note interne delle sue posizioni");
  if (p.clienteRenovation) {
    resta.push("Del cliente Renovation: servizio, stato e date, che servono al conto della fee.");
    nascosti.push("profilo, richieste, zona, budget, prossimo passo e note del cliente Renovation");
    leggibili.push("servizio, stato e date del cliente Renovation");
  }
  if (p.documenti > 0) leggibili.push("titolo e nome del file dei documenti");
  resta.push(`Il registro attività, che nessuno può modificare. Lì sono scritti come «nascosto»: ${nascosti.join("; ")}.`);
  resta.push(
    `Nelle voci del registro già scritte restano invece leggibili gli altri campi, per esempio: ${leggibili.join("; ")}. Il gestionale non può toglierli.`,
  );
  return { siCancella, resta };
}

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
            Nessuna fattura degli ultimi {durata(persona.anniFatture, "anni")} e nessun investimento in corso: i dati della persona si cancellano tutti.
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

        <Sezione titolo="Conferma" livello={2}>
          <ModuloCancellazione contattoId={persona.id} nome={persona.nome} parziale={parziale} indietro={indietro} />
        </Sezione>
      </Pila>
    </>
  );
}
