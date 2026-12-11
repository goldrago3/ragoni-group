// Che cosa si cancella e che cosa resta quando l'amministratore cancella i dati di una persona:
// le stesse regole di cancella_dati_contatto (ultima versione 0041), dette con i numeri della
// persona. Puro, per provarlo senza la pagina (bilancio.test.ts).
import type { PersonaPrivacy } from "@/server/moduli/privacy";
import { durata } from "../valori";

/** Che cosa si cancella e che cosa resta, con i numeri della persona. */
export function bilancio(p: PersonaPrivacy): { siCancella: string[]; resta: string[] } {
  const siCancella: string[] = [];
  const resta: string[] = [];
  if (p.storico > 0) siCancella.push(`Lo storico dei contatti (${p.storico === 1 ? "una voce" : `${p.storico} voci`}: chiamate, incontri, note).`);
  if (p.clienteRenovation) siCancella.push("Profilo, richieste, zona, budget, prossimo passo, note e «come ci ha conosciuti» del cliente Renovation.");
  if (p.accessi.length > 0) siCancella.push("L'accesso al gestionale o all'area riservata: si sospende e non apre più niente.");
  // 0041: le stesse cose di cancella_dati_contatto, in tutti e due i casi.
  if (p.fatture > 0) siCancella.push("La nota interna delle sue fatture (solleciti, accordi): le fatture restano.");
  siCancella.push("Gli avvisi della sua area riservata, la scelta degli avvisi via email e le note AI scritte su di lei, se ci sono.");

  if (p.obblighi.length > 0) {
    siCancella.push("Telefono, email, PEC, LinkedIn, sito, nazionalità e note della scheda.");
    siCancella.push("IBAN e documento d'identità cifrati.");
    resta.push("Nome, azienda e ruolo, indirizzo e dati fiscali (codice fiscale compreso): servono alle fatture e ai contratti in corso.");
    resta.push(
      p.clienteRenovation
        ? "Fatture, posizioni, movimenti e documenti collegati; offerte e incarichi Renovation, con le note per il cliente."
        : "Fatture, posizioni, movimenti e documenti collegati.",
    );
    resta.push("Quando gli obblighi finiscono, si torna qui e si completa la cancellazione.");
  } else {
    // 0041: con il nome cambia anche il testo di ricerca delle sue fatture, che lo copiava.
    const nome = p.fatture > 0 ? "«Persona cancellata …» e il vecchio nome non trova più nemmeno le sue fatture" : "«Persona cancellata …»";
    siCancella.push(`Nome (la scheda diventa ${nome}), recapiti, azienda e ruolo, indirizzo, nazionalità e note.`);
    siCancella.push("Codice fiscale, IBAN e documento d'identità cifrati.");
    if (p.posizioni > 0) siCancella.push("Le note interne delle sue posizioni e dei loro pagamenti.");
    // 0041: testo libero che parla di lei; offerte e incarichi restano per il conto della fee.
    if (p.clienteRenovation) siCancella.push("Le note per il cliente delle sue offerte e dei suoi incarichi Renovation.");
    const conti = ["movimenti", `fatture più vecchie di ${durata(p.anniFatture, "anni")}`, "posizioni chiuse"];
    if (p.clienteRenovation) conti.push("offerte e incarichi Renovation");
    resta.push(`Le righe che servono ai conti (${conti.join(", ")}), legate alla scheda senza più i dati della persona; la scheda si archivia.`);
    resta.push("Partita IVA e codice destinatario, se ci sono: per il database sono dati pubblici d'impresa.");
  }
  if (p.accessi.length > 0) {
    resta.push("Nome ed email dell'accesso sospeso: per toglierli del tutto va eliminato l'account dal servizio d'accesso (oggi dal pannello di Supabase).");
  }
  if (p.documenti > 0) {
    resta.push(
      `${p.documenti === 1 ? "Un documento collegato" : `${p.documenti} documenti collegati`}, con i file: la cancellazione dei dati non li tocca. Quelli che non servono per legge si tolgono dall'archivio («Scegli i documenti da togliere», qui sotto).`,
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
  if (p.fatture > 0) nascosti.push("il testo delle note interne delle sue fatture");
  // Il testo delle note AI entra nel registro come «***» dalla 0041 (prima il trigger della 0005 non
  // nascondeva niente). Nel gestionale vero le note AI le scrive Claude dal server MCP, che si collega
  // dopo il lancio (DA_FARE 17), quindi dopo la 0041.
  nascosti.push("il testo delle note AI scritte su di lei, se ce ne sono");
  if (p.clienteRenovation) {
    resta.push("Del cliente Renovation: servizio, stato e date, che servono al conto della fee.");
    nascosti.push("profilo, richieste, zona, budget, prossimo passo e note del cliente Renovation");
    // Dalla 0041, come le note AI: il trigger della 0008 le scriveva in chiaro, ma offerte e
    // incarichi li scrivono le pagine di Renovation, che arrivano con la 0039 insieme alla 0041.
    nascosti.push("le note per il cliente delle sue offerte e dei suoi incarichi");
    leggibili.push("servizio, stato e date del cliente Renovation");
  }
  if (p.documenti > 0) leggibili.push("titolo e nome del file dei documenti");
  resta.push(`Il registro attività, che nessuno può modificare. Lì sono scritti come «nascosto»: ${nascosti.join("; ")}.`);
  resta.push(
    `Nelle voci del registro già scritte restano invece leggibili gli altri campi, per esempio: ${leggibili.join("; ")}. Il gestionale non può toglierli.`,
  );
  return { siCancella, resta };
}
