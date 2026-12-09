// Dati inventati per le prove e per l'invio finto allo SDI: nessuna società o persona vera.
// Partite IVA e codici fiscali hanno il carattere di controllo giusto ma non possono esistere:
// le partite IVA hanno un codice d'ufficio inesistente (cifre 8-10: 890 e 210), i codici fiscali
// un codice di comune inesistente (A000). L'IBAN è quello d'esempio dello standard IBAN.

import type { Cedente, Cliente, FatturaAttiva } from "./tipi";

export const IBAN_DI_PROVA = "IT60X0542811101000000123456";

/**
 * Un orologio fermo al 31 dicembre 2026, mezzogiorno in Italia: le date delle fatture di prova
 * (dicembre 2026) non diventano «nel futuro» a seconda del giorno in cui girano le prove.
 */
export const OROLOGIO_DI_PROVA = (): Date => new Date("2026-12-31T11:00:00.000Z");

export const SOCIETA_DI_PROVA: Cedente = {
  denominazione: "Società di Prova Srl",
  partitaIva: "12345678903",
  regimeFiscale: "RF01",
  sede: {
    indirizzo: "Via dell'Esempio",
    numeroCivico: "1",
    cap: "09100",
    comune: "Cagliari",
    provincia: "CA",
    nazione: "IT",
  },
  rea: { ufficio: "CA", numero: "000000", capitaleSociale: "10000.00", socioUnico: false, inLiquidazione: false },
  contatti: { telefono: "070 000 0000", email: "amministrazione@societa-di-prova.example" },
};

/** Persona fisica italiana senza partita IVA: niente codice destinatario. */
export const CLIENTE_PRIVATO: Cliente = {
  nome: "Mario",
  cognome: "Esempio",
  codiceFiscale: "SMPMRA80A01A000R",
  sede: { indirizzo: "Via delle Prove 2", cap: "09100", comune: "Cagliari", provincia: "CA", nazione: "IT" },
};

/** Società italiana con codice destinatario. */
export const CLIENTE_SOCIETA: Cliente = {
  denominazione: "Cliente Esempio Spa",
  partitaIva: "98765432103",
  sede: { indirizzo: "Corso dei Test 10", cap: "20100", comune: "Milano", provincia: "MI", nazione: "IT" },
  codiceDestinatario: "ESEMPIO",
};

/** Società francese: codice destinatario XXXXXXX, identificativo IVA del suo paese. */
export const CLIENTE_ESTERO: Cliente = {
  denominazione: "Exemple Sarl",
  partitaIva: "FR12345678901",
  sede: { indirizzo: "Rue de l'Exemple 3", cap: "75001", comune: "Paris", nazione: "FR" },
};

/** Una fattura semplice al cliente privato: lavori al 10% e un sopralluogo al 22%, bonifico. */
export function fatturaDiProva(modifiche: Partial<FatturaAttiva> = {}): FatturaAttiva {
  return {
    tipoDocumento: "TD01",
    numero: "1/2026",
    data: "2026-12-07",
    progressivoInvio: "00001",
    cliente: CLIENTE_PRIVATO,
    righe: [
      {
        descrizione: "Ristrutturazione del bagno: demolizioni e rifacimento dell'impianto idraulico",
        quantita: 1,
        unitaMisura: "corpo",
        prezzoUnitario: "3500.00",
        aliquotaIva: 10,
      },
      { descrizione: "Sopralluogo tecnico", quantita: 2, unitaMisura: "h", prezzoUnitario: 45.5, aliquotaIva: 22 },
    ],
    causale: "Lavori nell'appartamento di Via delle Prove 2",
    pagamento: {
      condizioni: "TP02",
      modalita: "MP05",
      iban: IBAN_DI_PROVA,
      scadenze: [{ data: "2027-01-06" }],
    },
    ...modifiche,
  };
}
