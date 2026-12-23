// Valori di ESEMPIO: il repository e' pubblico. I valori veri si impostano dal gestionale (Impostazioni > Parametri).
//
// Servono alle prove e ai dati dimostrativi. Provvigioni, soglie, obiettivi, listino e costanti del
// max veloce sono inventati. Le imposte d'acquisto invece sono quelle di legge (non sono un segreto):
// registro 9% sul prezzo-valore (rendita × 126), prima casa 2% (rendita × 115,5), minimo 1.000 €,
// ipotecaria e catastale 50 € (200 € con IVA), IVA 10%. Da validare col commercialista.
import type { ParametriConti } from "./parametri";

const VALIDI_DAL = "2026-01-01";

export const PARAMETRI_ESEMPIO: ParametriConti = {
  calcolo: {
    validiDal: VALIDI_DAL,
    provvigioneAcquisto: 0.03, // esempio
    provvigioneVendita: 0.02, // esempio
    tassoDenaroAnnuo: 0.035, // esempio
    accontoOpere: { tipo: "percentuale", valore: 0.8 }, // esempio
    roiOffertaMax: 0.22, // esempio
    roiPrezzoLimite: 0.18, // esempio
    impostaUtile: 0.24, // esempio
    sogliaLavoriEuroMq: 750, // esempio
    obiettivoRoi: 0.22, // esempio
    obiettivoRoeAnnuo: 0.35, // esempio
  },
  vendite: {
    validiDal: VALIDI_DAL,
    coefficientePeggiore: 0.93, // esempio: serve solo alle vendite delle operazioni
    arrotondamentoPeggiore: 2500, // esempio, per difetto
    coefficienteListino: 1.03, // esempio: il fattore del BEST
    arrotondamentoListino: 2500, // esempio: il BEST si arrotonda per eccesso a questo multiplo
  },
  imposte: {
    validiDal: VALIDI_DAL,
    regimi: {
      privato_seconda_casa: {
        descrizione: "Registro 9% sul prezzo-valore (rendita × 126), minimo 1.000 €, più ipotecaria e catastale fisse",
        base: "valore_catastale",
        aliquota: 0.09,
        coefficienteCatastale: 126,
        minimo: 1000,
        fisse: [
          { nome: "Ipotecaria", importo: 50 },
          { nome: "Catastale", importo: 50 },
        ],
        iva: 0,
      },
      privato_prima_casa: {
        // Il template dice «rendita × 110»; per legge 110 si applica alla rendita rivalutata del 5%:
        // rendita × 115,5. Vedi LEGGIMI.md, punto da validare col commercialista.
        descrizione: "Registro 2% sul prezzo-valore (rendita × 115,5), minimo 1.000 €, più ipotecaria e catastale fisse",
        base: "valore_catastale",
        aliquota: 0.02,
        coefficienteCatastale: 115.5,
        minimo: 1000,
        fisse: [
          { nome: "Ipotecaria", importo: 50 },
          { nome: "Catastale", importo: 50 },
        ],
        iva: 0,
      },
      impresa_iva: {
        descrizione: "IVA sul prezzo, più registro, ipotecaria e catastale fisse",
        base: "prezzo",
        aliquota: 0,
        coefficienteCatastale: null,
        minimo: 0,
        fisse: [
          { nome: "Registro", importo: 200 },
          { nome: "Ipotecaria", importo: 200 },
          { nome: "Catastale", importo: 200 },
        ],
        iva: 0.1,
      },
      impresa_iva_4: {
        descrizione: "IVA 4% sul prezzo, più registro, ipotecaria e catastale fisse",
        base: "prezzo",
        aliquota: 0,
        coefficienteCatastale: null,
        minimo: 0,
        fisse: [
          { nome: "Registro", importo: 200 },
          { nome: "Ipotecaria", importo: 200 },
          { nome: "Catastale", importo: 200 },
        ],
        iva: 0.04,
      },
      societa: {
        descrizione: "Registro 9% sul prezzo (niente prezzo-valore), minimo 1.000 €, più ipotecaria e catastale fisse",
        base: "prezzo",
        aliquota: 0.09,
        coefficienteCatastale: null,
        minimo: 1000,
        fisse: [
          { nome: "Ipotecaria", importo: 50 },
          { nome: "Catastale", importo: 50 },
        ],
        iva: 0,
      },
    },
  },
  maxVeloce: {
    validiDal: VALIDI_DAL,
    roiMax: 0.22, // esempio
    roiLimite: 0.18, // esempio
    imprevisti: 0.12, // esempio
    forfait: 2500, // esempio
    provvigioneVendita: 0.02, // esempio
    imposte: 0.09, // registro di legge sul prezzo
    provvigioneAcquisto: 0.03, // esempio
    lavoriEuroMq: { minimo: 550, massimo: 650 }, // esempio
    // Zone inventate, € al mq nello scenario TARGET.
    uscitePerZona: { Centro: 3200, Semicentro: 2400, Periferia: 1700, Hinterland: 1400 },
  },
  renovation: {
    validiDal: VALIDI_DAL,
    iva: 0.22, // aliquota ordinaria di legge
    advisoryPreliminare: 300, // esempio, più IVA
    pacchettoPreventiviComputo: 650, // esempio, più IVA
    projectManagement: {
      // Esempio: scaglioni progressivi marginali sul budget lavori approvato.
      scaglioni: [
        { fino: 120000, aliquota: 0.09 },
        { fino: 350000, aliquota: 0.06 },
        { fino: null, aliquota: 0.04 },
      ],
      minimo: 8000, // esempio, più IVA
    },
    tranche: [0.3, 0.4, 0.3], // esempio
    programmaInvestitori: 0.04, // esempio
    partner: { percentuale: 0.08, mesi: 12 }, // esempio
  },
};
