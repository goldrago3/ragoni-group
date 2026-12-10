"use client";
// I dati riservati della scheda (codice fiscale, IBAN, documento d'identità), solo per
// l'amministratore: la pagina lo mostra solo a lui, e comunque le azioni lo richiedono e la
// policy del database lo impone. Di norma sono mascherati; «Mostra» li decifra sul server (la
// lettura finisce nel registro attività) e li tiene solo nello stato di questo componente:
// «Nascondi» li toglie, e non restano nella pagina né nell'indirizzo. «Modifica» parte dai valori
// decifrati: un campo svuotato cancella quel dato.
import { useActionState, useState } from "react";
import { AreaTesto, Assente, Avviso, BarraAzioni, Campo, Dato, ElencoDati, GrigliaCampi, Pulsante } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { rivelaRiservatiAzione, salvaRiservatiAzione } from "../azioni";
import { NOMI_CAMPI_RISERVATI, STATO_RISERVATI, type PresenzaRiservati, type RiservatiInChiaro, type StatoRiservati } from "../tipi";
import { ibanAGruppi, MASCHERA, mascheraIban } from "../valori";
import stili from "../rubrica.module.css";

type Vista = "mascherati" | "in_chiaro" | "modifica";

const NESSUNO: RiservatiInChiaro = { codiceFiscale: null, iban: null, documento: null };

export interface DatiRiservatiProps {
  contattoId: string;
  /** Quali dati ci sono (senza il dato): da schedaContatto(), solo per l'amministratore. */
  presenza: PresenzaRiservati;
}

export function DatiRiservati({ contattoId, presenza }: DatiRiservatiProps) {
  const [vista, setVista] = useState<Vista>("mascherati");
  const [rivelati, setRivelati] = useState<RiservatiInChiaro | null>(null);
  // Ogni apertura del modulo riparte pulita (niente errori di un salvataggio di prima).
  const [apertura, setApertura] = useState(0);
  const [conferma, setConferma] = useState<string | null>(null);
  const ciSono = presenza.codiceFiscale || presenza.iban || presenza.documento;

  const [lettura, leggi, inLettura] = useActionState(async (prima: StatoRiservati, dati: FormData): Promise<StatoRiservati> => {
    const esito = await rivelaRiservatiAzione(prima, dati);
    if (!esito.ok || !esito.rivelati) return esito;
    // Il dato in chiaro resta qui, non nello stato dell'azione.
    setRivelati(esito.rivelati);
    setConferma(null);
    if (dati.get("modo") === "modifica") {
      setApertura((n) => n + 1);
      setVista("modifica");
    } else {
      setVista("in_chiaro");
    }
    return { ok: true };
  }, STATO_RISERVATI);

  function nascondi() {
    setRivelati(null);
    setVista("mascherati");
  }

  function apriModifica(valori: RiservatiInChiaro) {
    setRivelati(valori);
    setConferma(null);
    setApertura((n) => n + 1);
    setVista("modifica");
  }

  if (vista === "modifica") {
    return (
      <ModificaRiservati
        key={apertura}
        contattoId={contattoId}
        iniziali={rivelati ?? NESSUNO}
        annulla={nascondi}
        salvato={(testo) => {
          nascondi();
          setConferma(testo);
        }}
      />
    );
  }

  const inChiaro = vista === "in_chiaro" && rivelati ? rivelati : null;
  return (
    <div className={stili.moduloBreve}>
      {conferma ? <Avviso tipo="successo" ruolo="status" titolo={conferma} /> : null}
      {lettura.messaggio ? <Avviso tipo="errore" ruolo="alert" titolo={lettura.messaggio} /> : null}
      <ElencoDati etichetta="Dati riservati">
        <Dato termine="Codice fiscale">
          {inChiaro ? (
            inChiaro.codiceFiscale ? <span className={stili.riservato}>{inChiaro.codiceFiscale}</span> : <Assente />
          ) : presenza.codiceFiscale ? (
            <span className={stili.maschera}>{MASCHERA}</span>
          ) : (
            <Assente />
          )}
        </Dato>
        <Dato termine="IBAN">
          {inChiaro ? (
            inChiaro.iban ? <span className={stili.riservato}>{ibanAGruppi(inChiaro.iban)}</span> : <Assente />
          ) : presenza.iban ? (
            <span className={stili.maschera}>{mascheraIban(presenza.ibanFinale)}</span>
          ) : (
            <Assente />
          )}
        </Dato>
        <Dato termine="Documento d'identità">
          {inChiaro ? (
            inChiaro.documento ? <span className={stili.testo}>{inChiaro.documento}</span> : <Assente />
          ) : presenza.documento ? (
            <span className={stili.maschera}>{MASCHERA}</span>
          ) : (
            <Assente />
          )}
        </Dato>
      </ElencoDati>

      {inChiaro ? (
        <>
          <p className={stili.nota}>Decifrati ora: la lettura è segnata nel registro attività. Nascondili quando hai finito.</p>
          <div className={stili.comandi}>
            <Pulsante type="button" variante="secondario" onClick={nascondi}>
              Nascondi
            </Pulsante>
            <Pulsante type="button" variante="filo" icona="matita" onClick={() => apriModifica(inChiaro)}>
              Modifica
            </Pulsante>
          </div>
        </>
      ) : ciSono ? (
        <form action={leggi} className={stili.comandi}>
          <input type="hidden" name="contatto" value={contattoId} />
          <Pulsante type="submit" name="modo" value="mostra" variante="secondario" disabled={inLettura}>
            {inLettura ? "Decifro…" : "Mostra"}
          </Pulsante>
          <Pulsante type="submit" name="modo" value="modifica" variante="filo" icona="matita" disabled={inLettura}>
            Modifica
          </Pulsante>
        </form>
      ) : (
        <div className={stili.comandi}>
          <Pulsante type="button" variante="secondario" icona="piu" onClick={() => apriModifica(NESSUNO)}>
            Aggiungi
          </Pulsante>
        </div>
      )}
    </div>
  );
}

interface ModificaRiservatiProps {
  contattoId: string;
  iniziali: RiservatiInChiaro;
  annulla: () => void;
  salvato: (conferma: string) => void;
}

function ModificaRiservati({ contattoId, iniziali, annulla, salvato }: ModificaRiservatiProps) {
  const [stato, salva, inAttesa] = useActionState(async (prima: StatoRiservati, dati: FormData): Promise<StatoRiservati> => {
    const esito = await salvaRiservatiAzione(prima, dati);
    if (esito.ok) salvato(esito.conferma ?? "Dati riservati salvati.");
    return esito;
  }, STATO_RISERVATI);
  // Dopo un errore si riparte da ciò che era scritto; all'inizio dai valori decifrati.
  const valori = stato.valori ?? {
    codiceFiscale: iniziali.codiceFiscale ?? "",
    iban: iniziali.iban ? ibanAGruppi(iniziali.iban) : "",
    documento: iniziali.documento ?? "",
  };
  const errori = stato.errori ?? {};

  return (
    <form action={salva} noValidate className={stili.moduloBreve} aria-label="Modifica i dati riservati">
      <input type="hidden" name="contatto" value={contattoId} />
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_RISERVATI} />
      <GrigliaCampi>
        <Campo
          id={idCampo("codiceFiscale")}
          etichetta="Codice fiscale"
          nome="codiceFiscale"
          larghezza="meta"
          defaultValue={valori.codiceFiscale}
          errore={errori.codiceFiscale}
          maxLength={24}
          aiuto="16 caratteri per una persona, 11 cifre per una società."
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          facoltativo
        />
        <Campo
          id={idCampo("iban")}
          etichetta="IBAN"
          nome="iban"
          defaultValue={valori.iban}
          errore={errori.iban}
          maxLength={50}
          aiuto="Gli spazi non contano: si controlla che sia un IBAN valido."
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          facoltativo
        />
        <AreaTesto
          id={idCampo("documento")}
          etichetta="Documento d'identità"
          nome="documento"
          righe={2}
          defaultValue={valori.documento}
          errore={errori.documento}
          maxLength={500}
          aiuto="Tipo, numero e scadenza. La copia del documento va nei documenti della scheda."
          autoComplete="off"
          facoltativo
        />
      </GrigliaCampi>
      <BarraAzioni nota="Un campo vuoto cancella quel dato. Si salvano cifrati.">
        <Pulsante type="button" variante="secondario" onClick={annulla}>
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
