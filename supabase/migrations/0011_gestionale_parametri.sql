-- Ragoni Group · Gestionale, parametri iniziali.
--
-- I parametri dei conti, del listino di Ragoni Renovation, delle aste, della conservazione dei
-- dati e delle due società che fatturano. Non si modificano mai: chi li cambia dal gestionale
-- (Impostazioni > Parametri) aggiunge una versione con la sua data di validità e lo storico resta.
--
-- Il repository è pubblico (DECISIONI.md, D-002): provvigioni, soglie, obiettivi e listino qui
-- sono valori di ESEMPIO, segnati con esempio = true. Il gestionale mostra un avviso finché ne
-- resta in vigore anche uno solo. Le imposte d'acquisto e le regole delle aste sono invece
-- quelle di legge (esempio = false), comunque da validare col commercialista e con l'avvocato.
--
-- I valori dei conti coincidono con gestionale/src/conti/parametri-esempio.ts: lo controlla la
-- prova gestionale/test/db/parametri.test.ts.

insert into public.parametri (chiave, valore, valido_dal, esempio, nota) values (
  'calcolo',
  $json${
    "provvigioneAcquisto": 0.03,
    "provvigioneVendita": 0.02,
    "tassoDenaroAnnuo": 0.035,
    "accontoOpere": {
      "tipo": "percentuale",
      "valore": 0.8
    },
    "roiOffertaMax": 0.22,
    "roiPrezzoLimite": 0.18,
    "impostaUtile": 0.24,
    "sogliaLavoriEuroMq": 750,
    "obiettivoRoi": 0.22,
    "obiettivoRoeAnnuo": 0.35
  }$json$::jsonb,
  '2026-01-01', true,
  'Valori di esempio (il repository è pubblico): da sostituire con quelli veri.'
);

insert into public.parametri (chiave, valore, valido_dal, esempio, nota) values (
  'vendite',
  $json${
    "coefficientePeggiore": 0.93,
    "arrotondamentoPeggiore": 2500,
    "coefficienteListino": 1.03,
    "arrotondamentoListino": 2500
  }$json$::jsonb,
  '2026-01-01', true,
  'Valori di esempio (il repository è pubblico): da sostituire con quelli veri.'
);

insert into public.parametri (chiave, valore, valido_dal, esempio, nota) values (
  'imposte',
  $json${
    "regimi": {
      "privato_seconda_casa": {
        "descrizione": "Registro 9% sul prezzo-valore (rendita × 126), minimo 1.000 €, più ipotecaria e catastale fisse",
        "base": "valore_catastale",
        "aliquota": 0.09,
        "coefficienteCatastale": 126,
        "minimo": 1000,
        "fisse": [
          {
            "nome": "Ipotecaria",
            "importo": 50
          },
          {
            "nome": "Catastale",
            "importo": 50
          }
        ],
        "iva": 0
      },
      "privato_prima_casa": {
        "descrizione": "Registro 2% sul prezzo-valore (rendita × 115,5), minimo 1.000 €, più ipotecaria e catastale fisse",
        "base": "valore_catastale",
        "aliquota": 0.02,
        "coefficienteCatastale": 115.5,
        "minimo": 1000,
        "fisse": [
          {
            "nome": "Ipotecaria",
            "importo": 50
          },
          {
            "nome": "Catastale",
            "importo": 50
          }
        ],
        "iva": 0
      },
      "impresa_iva": {
        "descrizione": "IVA sul prezzo, più registro, ipotecaria e catastale fisse",
        "base": "prezzo",
        "aliquota": 0,
        "coefficienteCatastale": null,
        "minimo": 0,
        "fisse": [
          {
            "nome": "Registro",
            "importo": 200
          },
          {
            "nome": "Ipotecaria",
            "importo": 200
          },
          {
            "nome": "Catastale",
            "importo": 200
          }
        ],
        "iva": 0.1
      },
      "societa": {
        "descrizione": "Registro 9% sul prezzo (niente prezzo-valore), minimo 1.000 €, più ipotecaria e catastale fisse",
        "base": "prezzo",
        "aliquota": 0.09,
        "coefficienteCatastale": null,
        "minimo": 1000,
        "fisse": [
          {
            "nome": "Ipotecaria",
            "importo": 50
          },
          {
            "nome": "Catastale",
            "importo": 50
          }
        ],
        "iva": 0
      }
    }
  }$json$::jsonb,
  '2026-01-01', false,
  'Imposte d''acquisto di legge: stima, da validare col commercialista.'
);

insert into public.parametri (chiave, valore, valido_dal, esempio, nota) values (
  'max_veloce',
  $json${
    "roiMax": 0.22,
    "roiLimite": 0.18,
    "imprevisti": 0.12,
    "forfait": 2500,
    "provvigioneVendita": 0.02,
    "imposte": 0.09,
    "provvigioneAcquisto": 0.03,
    "lavoriEuroMq": {
      "minimo": 550,
      "massimo": 650
    },
    "uscitePerZona": {
      "Centro": 3200,
      "Semicentro": 2400,
      "Periferia": 1700,
      "Hinterland": 1400
    }
  }$json$::jsonb,
  '2026-01-01', true,
  'Valori di esempio (il repository è pubblico): da sostituire con quelli veri.'
);

insert into public.parametri (chiave, valore, valido_dal, esempio, nota) values (
  'renovation',
  $json${
    "iva": 0.22,
    "advisoryPreliminare": 300,
    "pacchettoPreventiviComputo": 650,
    "projectManagement": {
      "scaglioni": [
        {
          "fino": 120000,
          "aliquota": 0.09
        },
        {
          "fino": 320000,
          "aliquota": 0.06
        },
        {
          "fino": null,
          "aliquota": 0.04
        }
      ],
      "minimo": 8000
    },
    "tranche": [
      0.3,
      0.4,
      0.3
    ],
    "programmaInvestitori": 0.04,
    "partner": {
      "percentuale": 0.08,
      "mesi": 12
    }
  }$json$::jsonb,
  '2026-01-01', true,
  'Listino di esempio (il repository è pubblico): da sostituire con quello vero.'
);

-- Aste: l'offerta minima è il 75% del prezzo base e a ogni esperimento andato deserto il prezzo
-- può scendere fino a un quarto (artt. 571 e 591 c.p.c.). Servono al triage dei lotti.
insert into public.parametri (chiave, valore, valido_dal, esempio, nota) values (
  'aste',
  $json${
    "offertaMinima": 0.75,
    "ribasso": 0.25
  }$json$::jsonb,
  '2026-01-01', false,
  'Regole di legge delle vendite giudiziarie: da validare con l''avvocato.'
);

-- Conservazione dei dati (registro dei trattamenti, docs/PRIVACY): proposte da confermare.
insert into public.parametri (chiave, valore, valido_dal, esempio, nota) values (
  'conservazione',
  $json${
    "richiesteMesi": 24,
    "iscrittiDisiscrittiMesi": 1,
    "tentativiGiorni": 90,
    "fattureAnni": 10,
    "documentiOperazioneAnni": 10
  }$json$::jsonb,
  '2026-01-01', true,
  'Tempi di conservazione proposti: da confermare con l''avvocato.'
);

-- Le due società che emettono fatture: dati inventati, con partite IVA dal carattere di
-- controllo giusto ma con un codice d'ufficio che non esiste (890).
insert into public.parametri (chiave, valore, valido_dal, esempio, nota) values (
  'societa',
  $json${
    "group": {
      "denominazione": "Ragoni Group Esempio Srl",
      "partitaIva": "11111118904",
      "regimeFiscale": "RF01",
      "sede": { "indirizzo": "Via dell'Esempio", "numeroCivico": "1", "cap": "09100", "comune": "Cagliari", "provincia": "CA", "nazione": "IT" },
      "rea": { "ufficio": "CA", "numero": "000001", "capitaleSociale": "10000.00", "socioUnico": false, "inLiquidazione": false },
      "contatti": { "email": "amministrazione@esempio.test" },
      "pagamento": { "iban": "IT60X0542811101000000123456", "istitutoFinanziario": "Banca Esempio" },
      "prefissoNumero": "G"
    },
    "renovation": {
      "denominazione": "Ragoni Renovation Esempio Srl",
      "partitaIva": "22222228904",
      "regimeFiscale": "RF01",
      "sede": { "indirizzo": "Via dell'Esempio", "numeroCivico": "1", "cap": "09100", "comune": "Cagliari", "provincia": "CA", "nazione": "IT" },
      "rea": { "ufficio": "CA", "numero": "000002", "capitaleSociale": "10000.00", "socioUnico": false, "inLiquidazione": false },
      "contatti": { "email": "renovation@esempio.test" },
      "pagamento": { "iban": "IT60X0542811101000000123456", "istitutoFinanziario": "Banca Esempio" },
      "prefissoNumero": "R"
    }
  }$json$::jsonb,
  '2026-01-01', true,
  'Dati societari di esempio: da sostituire con quelli veri prima di emettere fatture.'
);
