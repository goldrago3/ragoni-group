// Impostazioni › Chiavi di cifratura (solo l'amministratore con la seconda verifica): quante righe
// dei dati riservati delle persone (codice fiscale, IBAN, documento) usano ciascuna versione di
// chiave, quale è l'attiva, e il comando che riscrive con l'attiva i dati cifrati con una più
// vecchia. È il passo 3 della rotazione descritta in src/server/cifratura.ts e in SICUREZZA.md.
import type { Metadata } from "next";
import { ErroreCifratura } from "@/server/cifratura";
import { richiediAdmin } from "@/server/contesto";
import { statoChiavi, type StatoChiavi, type VersioneChiave } from "@/server/riservati";
import {
  Avviso,
  Dialogo,
  EtichettaStato,
  GruppoKpi,
  IntestazionePagina,
  Kpi,
  Numero,
  Pulsante,
  Sezione,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { SchedeImpostazioni } from "../_parti/SchedeImpostazioni";
import { ricifraAzione } from "./azioni";
import stili from "../impostazioni.module.css";

export const metadata: Metadata = { title: "Chiavi di cifratura" };

function statoVersione(v: VersioneChiave, attiva: number) {
  if (!v.configurata) return <EtichettaStato tono="negativo">Manca sul server</EtichettaStato>;
  if (v.versione === attiva) return <EtichettaStato tono="positivo">Attiva</EtichettaStato>;
  if (v.righe > 0) return <EtichettaStato tono="attenzione">Da ricifrare</EtichettaStato>;
  return <EtichettaStato tono="spento">Non usata: si può togliere</EtichettaStato>;
}

function colonne(attiva: number): Colonna<VersioneChiave>[] {
  return [
    { chiave: "versione", titolo: "Chiave", principale: true, cella: (v) => `Versione ${v.versione}` },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (v) => statoVersione(v, attiva) },
    { chiave: "righe", titolo: "Righe cifrate", tipo: "numero", cella: (v) => <Numero valore={v.righe} /> },
  ];
}

/** Le versioni usate da qualche riga ma senza chiave sul server: quelle righe non si leggono. */
function senzaChiave(stato: StatoChiavi): VersioneChiave[] {
  return stato.versioni.filter((v) => !v.configurata && v.righe > 0);
}

export default async function PaginaChiavi({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediAdmin();
  const parametri = await searchParams;
  let stato: StatoChiavi | null = null;
  let problema: string | null = null;
  try {
    stato = await statoChiavi(utente);
  } catch (errore) {
    // Chiavi mancanti o scritte male nella configurazione: lo si dice qui, senza la pagina d'errore.
    if (!(errore instanceof ErroreCifratura)) throw errore;
    problema = errore.message;
  }

  return (
    <>
      <IntestazionePagina
        titolo="Chiavi di cifratura"
        sottotitolo="Codice fiscale, IBAN e documento delle persone li cifra il server prima di salvarli. Qui vedi con quale chiave, e riscrivi con quella attiva i dati cifrati con una più vecchia."
      >
        <SchedeImpostazioni attiva="/impostazioni/chiavi" eAdmin={utente.eAdmin} />
      </IntestazionePagina>
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {problema || !stato ? (
          <Avviso tipo="errore" titolo="Le chiavi di cifratura non si leggono">
            {problema} Controlla la variabile GESTIONALE_CHIAVI_CIFRATURA sul server («1:BASE64,2:BASE64», chiavi di 32 byte).
          </Avviso>
        ) : (
          <>
            <GruppoKpi colonne={3} etichetta="In breve">
              <Kpi etichetta="Chiave attiva" valore={`Versione ${stato.attiva}`} nota="la più alta configurata" />
              <Kpi
                etichetta="Righe con la chiave attiva"
                valore={<Numero valore={stato.versioni.find((v) => v.versione === stato.attiva)?.righe ?? 0} />}
              />
              <Kpi
                etichetta="Righe da ricifrare"
                valore={<Numero valore={stato.daRicifrare} />}
                tono={stato.daRicifrare > 0 ? "attenzione" : "positivo"}
                giudizio={stato.daRicifrare > 0 ? "chiave vecchia" : "tutte aggiornate"}
              />
            </GruppoKpi>
            {senzaChiave(stato).length > 0 ? (
              <Avviso tipo="errore" titolo="Ci sono dati cifrati con una chiave che il server non ha">
                {senzaChiave(stato)
                  .map((v) => `versione ${v.versione}: ${v.righe === 1 ? "1 riga" : `${v.righe} righe`}`)
                  .join(", ")}
                . Quelle righe non si leggono finché la chiave non torna in GESTIONALE_CHIAVI_CIFRATURA.
              </Avviso>
            ) : null}
            <Sezione titolo="Righe per chiave" descrizione="Ogni riga dei dati riservati di una persona è cifrata con una sola versione di chiave.">
              <Tabella
                didascalia="Versioni delle chiavi di cifratura"
                colonne={colonne(stato.attiva)}
                righe={stato.versioni}
                chiave={(v) => String(v.versione)}
                vuoto={<Vuoto titolo="Nessuna chiave configurata" />}
              />
            </Sezione>
            <Sezione
              titolo="Rotazione"
              descrizione="Per cambiare chiave: aggiungi la nuova, con una versione più alta, a GESTIONALE_CHIAVI_CIFRATURA e rilascia; da quel momento i dati nuovi usano lei. Poi ricifra qui i vecchi. Quando nessuna riga usa più la chiave vecchia, toglila dalla variabile."
            >
              {stato.daRicifrare > 0 ? (
                <Dialogo
                  titolo="Ricifrare con la chiave attiva?"
                  apri={{ etichetta: "Ricifra con la chiave attiva", variante: "principale" }}
                  descrizione={`${stato.daRicifrare === 1 ? "1 riga" : `${stato.daRicifrare} righe`} verranno riscritte con la chiave versione ${stato.attiva}. Se una non si apre, non cambia niente. L'operazione resta nel registro attività.`}
                  azioni={
                    <Pulsante type="submit" form="ricifra" variante="principale">
                      Ricifra
                    </Pulsante>
                  }
                >
                  <form id="ricifra" action={ricifraAzione}>
                    <input type="hidden" name="versione" value={stato.attiva} />
                  </form>
                </Dialogo>
              ) : (
                <p className={stili.nota}>Niente da ricifrare: tutte le righe usano la chiave attiva.</p>
              )}
            </Sezione>
          </>
        )}
      </div>
    </>
  );
}
