"use client";
// Il modulo della scheda di una persona o società, per «Nuovo contatto» e «Modifica». È client
// solo per useActionState (errori, valori e doppione che tornano dal server): i controlli veri,
// doppioni compresi, li fa l'azione. Una colonna sul telefono (GrigliaCampi), i campi più usati
// in alto: nome, categorie, telefono, email. Basta il nome; il resto si completa quando serve.
import { useActionState } from "react";
import { AreaTesto, BarraAzioni, Campo, Casella, GrigliaCampi, Gruppo, Pila, Pulsante, Scelta } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { creaContattoAzione, modificaContattoAzione } from "../azioni";
import { NOMI_CAMPI_CONTATTO, STATO_CONTATTO, type ValoriContatto } from "../tipi";
import { AIUTI_CATEGORIE, CATEGORIE, NOMI_CATEGORIE, NOMI_TIPI_CONTATTO, TIPI_CONTATTO } from "../valori";
import stili from "../rubrica.module.css";

const OPZIONI_TIPI = TIPI_CONTATTO.map((t) => ({ valore: t, etichetta: NOMI_TIPI_CONTATTO[t] }));

export interface ModuloContattoProps {
  modo: "nuovo" | "modifica";
  /** La persona da modificare (solo in modifica). */
  contattoId?: string;
  /** I valori di partenza: vuoti, o presi dall'indirizzo («?categoria=agente»), o la scheda da modificare. */
  iniziali: ValoriContatto;
  /** Dove porta «Annulla». */
  annulla: string;
}

export function ModuloContatto({ modo, contattoId, iniziali, annulla }: ModuloContattoProps) {
  const azione = modo === "nuovo" ? creaContattoAzione : modificaContattoAzione;
  const [stato, invia, inAttesa] = useActionState(azione, STATO_CONTATTO);
  // Dopo un errore il modulo riparte dai valori inviati; le categorie tornano come righe.
  const valori: Record<string, string | undefined> = stato.valori ?? { ...iniziali, categorie: undefined };
  const scelte = stato.valori ? (stato.valori.categorie?.split("\n") ?? []) : iniziali.categorie;
  const errori = stato.errori ?? {};
  const doppione = stato.doppione;

  return (
    <form action={invia} noValidate className={stili.modulo}>
      {contattoId ? <input type="hidden" name="contatto" value={contattoId} /> : null}
      <RiepilogoErrori
        stato={stato}
        nomi={NOMI_CAMPI_CONTATTO}
        tipo={doppione ? "attenzione" : "errore"}
        azioni={
          doppione ? (
            <div className={stili.comandi}>
              <Pulsante href={`/rubrica/${doppione.id}`} variante="secondario" icona="destra" iconaDopo>
                Apri la scheda di {doppione.nome}
              </Pulsante>
              <Pulsante type="submit" name="ancheSeDoppione" value="1" variante="filo" disabled={inAttesa}>
                È un&apos;altra persona: crea comunque
              </Pulsante>
            </div>
          ) : undefined
        }
      />

      <Pila spazio="sezioni">
        <Gruppo legenda="Chi è">
          <GrigliaCampi>
            <Scelta legenda="Persona o società" nome="tipo" opzioni={OPZIONI_TIPI} valore={valori.tipo || "persona"} errore={errori.tipo} inRiga obbligatorio />
            <Campo
              id={idCampo("nome")}
              etichetta="Nome"
              nome="nome"
              defaultValue={valori.nome}
              errore={errori.nome}
              maxLength={160}
              aiuto="Nome e cognome, o la ragione sociale della società."
              autoComplete="off"
              required
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Categorie" descrizione="Che cosa fa per noi: anche più di una. Decide i comandi della scheda (posizioni, aste, Pipeline).">
          <div id={idCampo("categorie")} tabIndex={-1} className={stili.caselle}>
            {CATEGORIE.map((c) => (
              <Casella key={c} etichetta={NOMI_CATEGORIE[c]} nome="categorie" valore={c} aiuto={AIUTI_CATEGORIE[c]} defaultChecked={scelte.includes(c)} />
            ))}
          </div>
          {errori.categorie ? <p className={stili.erroreGruppo}>{errori.categorie}</p> : null}
        </Gruppo>

        <Gruppo legenda="Recapiti" descrizione="Il telefono si chiama con un tocco dalla scheda; i doppioni si riconoscono da email e telefono.">
          <GrigliaCampi>
            <Campo
              id={idCampo("telefono")}
              etichetta="Telefono"
              nome="telefono"
              tipo="tel"
              inputMode="tel"
              larghezza="meta"
              defaultValue={valori.telefono}
              errore={errori.telefono}
              maxLength={40}
              placeholder="+39 000 000 0000"
              autoComplete="off"
              facoltativo
            />
            <Campo
              id={idCampo("email")}
              etichetta="Email"
              nome="email"
              tipo="email"
              inputMode="email"
              larghezza="meta"
              defaultValue={valori.email}
              errore={errori.email}
              maxLength={254}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              facoltativo
            />
            <Campo
              id={idCampo("pec")}
              etichetta="PEC"
              nome="pec"
              tipo="email"
              inputMode="email"
              larghezza="meta"
              defaultValue={valori.pec}
              errore={errori.pec}
              maxLength={254}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              facoltativo
            />
            <Campo
              id={idCampo("sito")}
              etichetta="Sito"
              nome="sito"
              tipo="url"
              inputMode="url"
              larghezza="meta"
              defaultValue={valori.sito}
              errore={errori.sito}
              maxLength={300}
              placeholder="www.esempio.it"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              facoltativo
            />
            <Campo
              id={idCampo("linkedin")}
              etichetta="LinkedIn"
              nome="linkedin"
              tipo="url"
              inputMode="url"
              defaultValue={valori.linkedin}
              errore={errori.linkedin}
              maxLength={300}
              placeholder="https://www.linkedin.com/in/…"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Lavoro">
          <GrigliaCampi>
            <Campo
              id={idCampo("azienda")}
              etichetta="Azienda o studio"
              nome="azienda"
              larghezza="meta"
              defaultValue={valori.azienda}
              errore={errori.azienda}
              maxLength={160}
              aiuto="Per una persona: l'agenzia, lo studio o l'impresa per cui lavora."
              autoComplete="off"
              facoltativo
            />
            <Campo
              id={idCampo("ruoloAziendale")}
              etichetta="Ruolo"
              nome="ruoloAziendale"
              larghezza="meta"
              defaultValue={valori.ruoloAziendale}
              errore={errori.ruoloAziendale}
              maxLength={80}
              placeholder="Titolare, geometra, commerciale…"
              autoComplete="off"
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Dati per le fatture" descrizione="Servono per intestare e inviare le fatture. Codice fiscale e IBAN stanno nei dati riservati della scheda.">
          <GrigliaCampi>
            <Campo
              id={idCampo("partitaIva")}
              etichetta="Partita IVA"
              nome="partitaIva"
              inputMode="numeric"
              larghezza="meta"
              defaultValue={valori.partitaIva}
              errore={errori.partitaIva}
              maxLength={20}
              aiuto="11 cifre; «IT» davanti e gli spazi si tolgono da soli."
              autoComplete="off"
              facoltativo
            />
            <Campo
              id={idCampo("codiceDestinatario")}
              etichetta="Codice destinatario"
              nome="codiceDestinatario"
              larghezza="meta"
              defaultValue={valori.codiceDestinatario}
              errore={errori.codiceDestinatario}
              maxLength={7}
              aiuto="7 caratteri, per la fattura elettronica. Senza, la fattura va alla PEC."
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              facoltativo
            />
            <Campo
              id={idCampo("indirizzo")}
              etichetta="Indirizzo"
              nome="indirizzo"
              defaultValue={valori.indirizzo}
              errore={errori.indirizzo}
              maxLength={200}
              placeholder="Via delle Prove 1"
              autoComplete="off"
              facoltativo
            />
            <Campo
              id={idCampo("cap")}
              etichetta="CAP"
              nome="cap"
              inputMode="numeric"
              larghezza="quarto"
              defaultValue={valori.cap}
              errore={errori.cap}
              maxLength={10}
              autoComplete="off"
              facoltativo
            />
            <Campo
              id={idCampo("comune")}
              etichetta="Comune"
              nome="comune"
              larghezza="meta"
              defaultValue={valori.comune}
              errore={errori.comune}
              maxLength={80}
              autoComplete="off"
              facoltativo
            />
            <Campo
              id={idCampo("provincia")}
              etichetta="Provincia"
              nome="provincia"
              larghezza="quarto"
              defaultValue={valori.provincia}
              errore={errori.provincia}
              maxLength={40}
              placeholder="CA"
              autoComplete="off"
              facoltativo
            />
            <Campo
              id={idCampo("nazione")}
              etichetta="Nazione"
              nome="nazione"
              larghezza="quarto"
              defaultValue={valori.nazione}
              errore={errori.nazione}
              maxLength={2}
              aiuto="Due lettere: IT se vuoto."
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              facoltativo
            />
            <Campo
              id={idCampo("nazionalita")}
              etichetta="Nazionalità"
              nome="nazionalita"
              larghezza="meta"
              defaultValue={valori.nazionalita}
              errore={errori.nazionalita}
              maxLength={60}
              aiuto="Serve per gli investitori (antiriciclaggio)."
              autoComplete="off"
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Note">
          <AreaTesto
            id={idCampo("note")}
            etichetta="Note"
            nome="note"
            righe={5}
            defaultValue={valori.note}
            errore={errori.note}
            maxLength={8000}
            aiuto="Come lavora, quando chiamarlo, chi ce l'ha presentato. Le chiamate vanno nello storico della scheda."
            facoltativo
          />
        </Gruppo>
      </Pila>

      <BarraAzioni nota={modo === "nuovo" ? "Basta il nome: il resto si aggiunge quando serve." : "Un campo svuotato toglie il dato dalla scheda."}>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? (modo === "nuovo" ? "Controllo e salvataggio…" : "Salvataggio…") : modo === "nuovo" ? "Aggiungi alla rubrica" : "Salva la scheda"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
