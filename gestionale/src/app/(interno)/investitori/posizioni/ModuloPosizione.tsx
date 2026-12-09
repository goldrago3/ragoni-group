"use client";
// Il modulo di una posizione (nuova o da modificare): persona e operazione, formula e le sue
// condizioni, capitale, inizio e durata, contratto, note. Client per useActionState (errori e
// valori che tornano dal server) e per mostrare solo i campi della formula scelta: quelli di
// un'altra formula non si mandano, e comunque il server li svuota.
import { useActionState, useState, type FormEvent } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  AreaTesto,
  Avviso,
  BarraAzioni,
  CampoData,
  CampoImporto,
  CampoNumero,
  Dato,
  ElencoDati,
  GrigliaCampi,
  Gruppo,
  Pila,
  Pulsante,
  Scelta,
  Selezione,
  type Opzione,
} from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaPosizioneAzione } from "../azioni";
import { NOMI_CAMPI_POSIZIONE } from "../tipi";
import { FORMULE, NOMI_FORMULE, NOMI_PERIODICITA, PERIODICITA_INTERESSI, type Formula } from "../valori";
import stili from "../investitori.module.css";

const DESCRIZIONI_FORMULE: Record<Formula, string> = {
  prestito: "Ci presta il capitale a tasso fisso: interessi alle date del contratto, capitale alla scadenza.",
  quota_utile: "Mette capitale nell'operazione e riceve una percentuale dell'utile, oltre al capitale.",
  conto_investitore: "L'operazione è sua: la gestiamo noi e tratteniamo il compenso di gestione dalla sua quota dell'utile.",
};

const OPZIONI_FORMULE = FORMULE.map((formula) => ({ valore: formula, etichetta: NOMI_FORMULE[formula], descrizione: DESCRIZIONI_FORMULE[formula] }));
const OPZIONI_PERIODICITA: Opzione[] = PERIODICITA_INTERESSI.map((p) => ({ valore: p, etichetta: NOMI_PERIODICITA[p] }));
const OPZIONI_COMPENSO = [
  { valore: "percentuale", etichetta: "In percentuale dell'utile" },
  { valore: "fisso", etichetta: "Fisso, in euro" },
];

function eFormula(valore: string | undefined): valore is Formula {
  return (FORMULE as readonly string[]).includes(valore ?? "");
}

/** Il valore di un gruppo di scelte quando cambia (l'evento sale dal pulsante di scelta). */
function sceltaDa(evento: FormEvent<HTMLDivElement>, nome: string): string | null {
  const bersaglio = evento.target;
  return bersaglio instanceof HTMLInputElement && bersaglio.name === nome ? bersaglio.value : null;
}

export interface ModuloPosizioneProps {
  /** C'è in modifica: la posizione da salvare. */
  posizioneId?: string;
  /** Solo per una posizione nuova: le persone e le operazioni tra cui scegliere. */
  persone: readonly Opzione[];
  operazioni: readonly Opzione[];
  /** Solo in modifica: i contratti della persona o dell'operazione. */
  contratti: readonly Opzione[];
  /** In modifica persona e operazione non cambiano: si mostrano e basta. Firmata, anche la formula. */
  fisse?: { persona: string; operazione: string; formula?: Formula };
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
  /** Un avviso in cima (per esempio una scadenza che non cade a mesi interi). */
  avviso?: string | null;
}

export function ModuloPosizione({ posizioneId, persone, operazioni, contratti, fisse, iniziali, annulla, avviso }: ModuloPosizioneProps) {
  const [stato, invia, inAttesa] = useActionState(salvaPosizioneAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  const [formula, setFormula] = useState<Formula | null>(fisse?.formula ?? (eFormula(valori.formula) ? valori.formula : null));
  const [compenso, setCompenso] = useState(valori.tipoCompenso === "fisso" ? "fisso" : "percentuale");
  const modifica = posizioneId !== undefined;

  return (
    <form action={invia} noValidate className={stili.modulo}>
      {posizioneId ? <input type="hidden" name="id" value={posizioneId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_POSIZIONE} />

      <Pila spazio="sezioni">
        {avviso ? <Avviso tipo="attenzione">{avviso}</Avviso> : null}

        <Gruppo legenda="Chi e dove" descrizione={modifica ? "Persona e operazione non cambiano: per un'altra, si apre una posizione nuova." : undefined}>
          {fisse ? (
            <ElencoDati colonne={2}>
              <Dato termine="Persona">{fisse.persona}</Dato>
              <Dato termine="Operazione">{fisse.operazione}</Dato>
            </ElencoDati>
          ) : (
            <GrigliaCampi>
              <Selezione
                id={idCampo("contattoId")}
                etichetta="Persona"
                nome="contattoId"
                larghezza="meta"
                vuota="Scegli la persona"
                opzioni={persone}
                defaultValue={valori.contattoId ?? ""}
                errore={errori.contattoId}
                aiuto="Soci e investitori della rubrica. Manca qualcuno? Dagli la categoria in rubrica."
                required
              />
              <Selezione
                id={idCampo("operazioneId")}
                etichetta="Operazione"
                nome="operazioneId"
                larghezza="meta"
                vuota="Scegli l'operazione"
                opzioni={operazioni}
                defaultValue={valori.operazioneId ?? ""}
                errore={errori.operazioneId}
                aiuto="Le operazioni non chiuse né abbandonate."
                required
              />
            </GrigliaCampi>
          )}
        </Gruppo>

        {fisse?.formula ? (
          <Gruppo legenda="Formula" descrizione="La posizione è firmata: la formula è quella del contratto e non cambia.">
            <input type="hidden" name="formula" value={fisse.formula} />
            <p className={stili.nota}>{NOMI_FORMULE[fisse.formula]}</p>
          </Gruppo>
        ) : (
          <div
            id={idCampo("formula")}
            onChange={(evento) => {
              const scelta = sceltaDa(evento, "formula");
              if (eFormula(scelta ?? undefined)) setFormula(scelta as Formula);
            }}
          >
            <Scelta legenda="Formula" nome="formula" opzioni={OPZIONI_FORMULE} valore={valori.formula} errore={errori.formula} obbligatorio />
          </div>
        )}

        <Gruppo legenda="Capitale e durata" descrizione="La scadenza si conta dalla data di inizio: 18 mesi dal 15/03/2026 fanno il 15/09/2027.">
          <GrigliaCampi>
            <CampoImporto
              id={idCampo("capitale")}
              etichetta="Capitale"
              nome="capitale"
              larghezza="terzo"
              defaultValue={valori.capitale}
              errore={errori.capitale}
              placeholder="50.000"
              required
            />
            <CampoData
              id={idCampo("dataInizio")}
              etichetta="Data di inizio"
              nome="dataInizio"
              larghezza="terzo"
              defaultValue={valori.dataInizio}
              errore={errori.dataInizio}
              aiuto="Se manca, alla firma vale la data della firma."
              facoltativo
            />
            <CampoNumero
              id={idCampo("durataMesi")}
              etichetta="Durata"
              nome="durataMesi"
              larghezza="terzo"
              suffisso="mesi"
              decimali={false}
              defaultValue={valori.durataMesi}
              errore={errori.durataMesi}
              placeholder="18"
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        {formula === "prestito" ? (
          <Gruppo legenda="Interessi" descrizione="Il tasso è annuo e fisso. Il piano delle rate lo calcola il motore dei conti.">
            <GrigliaCampi>
              <CampoNumero
                id={idCampo("tassoAnnuo")}
                etichetta="Tasso annuo"
                nome="tassoAnnuo"
                larghezza="terzo"
                suffisso="%"
                defaultValue={valori.tassoAnnuo}
                errore={errori.tassoAnnuo}
                placeholder="8"
                required
              />
              <Selezione
                id={idCampo("periodicitaInteressi")}
                etichetta="Quando si pagano gli interessi"
                nome="periodicitaInteressi"
                larghezza="due-terzi"
                opzioni={OPZIONI_PERIODICITA}
                defaultValue={valori.periodicitaInteressi || "scadenza"}
                errore={errori.periodicitaInteressi}
              />
            </GrigliaCampi>
          </Gruppo>
        ) : null}

        {formula === "quota_utile" ? (
          <Gruppo legenda="Quota dell'utile" descrizione="La sua percentuale dell'utile dell'operazione, oltre al capitale che rientra.">
            <GrigliaCampi>
              <CampoNumero
                id={idCampo("quotaUtile")}
                etichetta="Quota dell'utile"
                nome="quotaUtile"
                larghezza="terzo"
                suffisso="%"
                defaultValue={valori.quotaUtile}
                errore={errori.quotaUtile}
                placeholder="30"
                required
              />
            </GrigliaCampi>
          </Gruppo>
        ) : null}

        {formula === "conto_investitore" ? (
          <Gruppo legenda="Utile e compenso di gestione" descrizione="Il compenso è nostro e si trattiene dalla sua quota dell'utile.">
            <GrigliaCampi>
              <CampoNumero
                id={idCampo("quotaUtile")}
                etichetta="Sua quota dell'utile"
                nome="quotaUtile"
                larghezza="terzo"
                suffisso="%"
                defaultValue={valori.quotaUtile}
                errore={errori.quotaUtile}
                aiuto="Vuoto: tutto l'utile dell'operazione è suo."
                facoltativo
              />
            </GrigliaCampi>
            <div
              id={idCampo("tipoCompenso")}
              onChange={(evento) => {
                const scelta = sceltaDa(evento, "tipoCompenso");
                if (scelta === "percentuale" || scelta === "fisso") setCompenso(scelta);
              }}
            >
              <Scelta legenda="Compenso di gestione" nome="tipoCompenso" opzioni={OPZIONI_COMPENSO} valore={compenso} errore={errori.tipoCompenso} inRiga />
            </div>
            <GrigliaCampi>
              {compenso === "percentuale" ? (
                <CampoNumero
                  id={idCampo("compensoPercentuale")}
                  etichetta="Compenso in percentuale dell'utile"
                  nome="compensoPercentuale"
                  larghezza="terzo"
                  suffisso="%"
                  defaultValue={valori.compensoPercentuale}
                  errore={errori.compensoPercentuale}
                  placeholder="20"
                  required
                />
              ) : (
                <CampoImporto
                  id={idCampo("compensoFisso")}
                  etichetta="Compenso fisso"
                  nome="compensoFisso"
                  larghezza="terzo"
                  defaultValue={valori.compensoFisso}
                  errore={errori.compensoFisso}
                  placeholder="5.000"
                  required
                />
              )}
            </GrigliaCampi>
          </Gruppo>
        ) : null}

        {modifica ? (
          <Gruppo legenda="Contratto" descrizione="I documenti di tipo «contratto» della persona o dell'operazione. Si caricano dalla vista della persona.">
            <GrigliaCampi>
              <Selezione
                id={idCampo("contrattoId")}
                etichetta="Contratto firmato"
                nome="contrattoId"
                vuota={contratti.length > 0 ? "Nessun contratto collegato" : "Nessun contratto caricato"}
                opzioni={contratti}
                defaultValue={valori.contrattoId ?? ""}
                errore={errori.contrattoId}
                facoltativo
              />
            </GrigliaCampi>
          </Gruppo>
        ) : null}

        <Gruppo legenda="Note">
          <GrigliaCampi>
            <AreaTesto
              id={idCampo("note")}
              etichetta="Note"
              nome="note"
              righe={3}
              maxLength={2000}
              defaultValue={valori.note}
              errore={errori.note}
              aiuto="Per chi lavora nel gestionale: la persona non le vede."
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
      </Pila>

      <BarraAzioni nota={modifica ? "Le stime e i flussi non cambiano: si aggiornano dalla scheda." : "La posizione nasce in bozza: la persona la vede dopo la firma."}>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : modifica ? "Salva le condizioni" : "Crea la bozza"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
