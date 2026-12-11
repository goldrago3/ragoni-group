"use client";
// Il modulo di un cliente: chi è (una persona già in rubrica o una nuova, solo alla creazione), la
// trattativa (primo contatto, come ci ha conosciuti, partner, stato, servizio, budget, zona), il
// prossimo passo, il profilo con quello che cerca e le note interne. Client per useActionState
// (errori e valori che tornano dal server) e per mostrare i campi della persona scelta.
import { useActionState, useState, type FormEvent } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  AreaTesto,
  BarraAzioni,
  Campo,
  CampoData,
  CampoImporto,
  Dato,
  ElencoDati,
  GrigliaCampi,
  Gruppo,
  Pila,
  Pulsante,
  Scelta,
  Selezione,
  type GruppoOpzioni,
  type Opzione,
} from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaClienteAzione } from "../azioni";
import { NOMI_CAMPI_CLIENTE } from "../tipi";
import { NOMI_SERVIZI, NOMI_STATI_CLIENTE, SERVIZI_CLIENTE, STATI_CLIENTE } from "../valori";
import stili from "../renovation.module.css";

const OPZIONI_MODO = [
  { valore: "esistente", etichetta: "È già in rubrica", descrizione: "La scegli dall'elenco: prende anche la categoria «cliente»." },
  { valore: "nuova", etichetta: "Persona nuova", descrizione: "Entra in rubrica con i recapiti che scrivi qui." },
];
const OPZIONI_STATI: Opzione[] = STATI_CLIENTE.map((s) => ({ valore: s, etichetta: NOMI_STATI_CLIENTE[s] }));
const OPZIONI_SERVIZI: Opzione[] = SERVIZI_CLIENTE.map((s) => ({ valore: s, etichetta: NOMI_SERVIZI[s] }));

/** Il valore di un gruppo di scelte quando cambia (l'evento sale dal pulsante di scelta). */
function sceltaDa(evento: FormEvent<HTMLDivElement>, nome: string): string | null {
  const bersaglio = evento.target;
  return bersaglio instanceof HTMLInputElement && bersaglio.name === nome ? bersaglio.value : null;
}

export interface ModuloClienteProps {
  /** C'è in modifica: il cliente da salvare. */
  clienteId?: string;
  /** Solo per un cliente nuovo: chi in rubrica non è ancora cliente. */
  persone: readonly (Opzione | GruppoOpzioni)[];
  partner: readonly Opzione[];
  /** In modifica la persona non cambia: nome e collegamento alla rubrica per i recapiti. */
  persona?: { nome: string; rubrica: string };
  iniziali: Readonly<Record<string, string>>;
  annulla: string;
}

export function ModuloCliente({ clienteId, persone, partner, persona, iniziali, annulla }: ModuloClienteProps) {
  const [stato, invia, inAttesa] = useActionState(salvaClienteAzione, STATO_VUOTO);
  const valori = stato.valori ?? iniziali;
  const errori = stato.errori ?? {};
  const [modo, setModo] = useState(valori.modo === "nuova" ? "nuova" : valori.modo === "esistente" ? "esistente" : persone.length > 0 ? "esistente" : "nuova");
  const modifica = clienteId !== undefined;

  return (
    <form action={invia} noValidate className={stili.modulo}>
      {clienteId ? <input type="hidden" name="id" value={clienteId} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_CLIENTE} />

      <Pila spazio="sezioni">
        {persona ? (
          <Gruppo legenda="Chi è" descrizione="Telefono, email e LinkedIn stanno in rubrica: si cambiano lì, per tutto il gestionale.">
            <ElencoDati>
              <Dato termine="Persona">{persona.nome}</Dato>
            </ElencoDati>
            <p>
              <Pulsante href={persona.rubrica} variante="filo" icona="utente" dimensione="piccolo">
                Modifica i recapiti in rubrica
              </Pulsante>
            </p>
          </Gruppo>
        ) : (
          <>
            <div
              id={idCampo("modo")}
              onChange={(evento) => {
                const scelta = sceltaDa(evento, "modo");
                if (scelta === "esistente" || scelta === "nuova") setModo(scelta);
              }}
            >
              <Scelta legenda="Chi è" nome="modo" opzioni={OPZIONI_MODO} valore={modo} errore={errori.modo} inRiga obbligatorio />
            </div>
            {modo === "esistente" ? (
              <Gruppo legenda="Dalla rubrica">
                <GrigliaCampi>
                  <Selezione
                    id={idCampo("contattoId")}
                    etichetta="Persona"
                    nome="contattoId"
                    vuota="Scegli la persona"
                    opzioni={persone}
                    defaultValue={valori.contattoId ?? ""}
                    errore={errori.contattoId}
                    aiuto="Chi è in rubrica e non è ancora cliente Renovation: prima chi ha già la categoria «cliente»."
                    required
                  />
                </GrigliaCampi>
              </Gruppo>
            ) : (
              <Gruppo legenda="Persona nuova" descrizione="Se è già in rubrica (stessa email o stesso telefono) te lo diciamo, e la scegli da lì.">
                <GrigliaCampi>
                  <Campo
                    id={idCampo("nome")}
                    etichetta="Nome e cognome"
                    nome="nome"
                    larghezza="due-terzi"
                    defaultValue={valori.nome}
                    errore={errori.nome}
                    autoComplete="off"
                    required
                  />
                  <Campo
                    id={idCampo("nazionalita")}
                    etichetta="Nazionalità"
                    nome="nazionalita"
                    larghezza="terzo"
                    defaultValue={valori.nazionalita}
                    errore={errori.nazionalita}
                    facoltativo
                  />
                  <Campo
                    id={idCampo("telefono")}
                    tipo="tel"
                    etichetta="Telefono"
                    nome="telefono"
                    larghezza="terzo"
                    defaultValue={valori.telefono}
                    errore={errori.telefono}
                    placeholder="+39 000 000 0000"
                    autoComplete="off"
                    facoltativo
                  />
                  <Campo
                    id={idCampo("email")}
                    tipo="email"
                    etichetta="Email"
                    nome="email"
                    larghezza="terzo"
                    defaultValue={valori.email}
                    errore={errori.email}
                    autoComplete="off"
                    facoltativo
                  />
                  <Campo
                    id={idCampo("linkedin")}
                    tipo="url"
                    etichetta="LinkedIn"
                    nome="linkedin"
                    larghezza="terzo"
                    defaultValue={valori.linkedin}
                    errore={errori.linkedin}
                    placeholder="linkedin.com/in/nome"
                    facoltativo
                  />
                </GrigliaCampi>
              </Gruppo>
            )}
          </>
        )}

        <Gruppo legenda="Trattativa">
          <GrigliaCampi>
            <Selezione
              id={idCampo("stato")}
              etichetta="Stato"
              nome="stato"
              larghezza="terzo"
              opzioni={OPZIONI_STATI}
              defaultValue={valori.stato || "nuovo"}
              errore={errori.stato}
              required
            />
            <Selezione
              id={idCampo("servizio")}
              etichetta="Servizio"
              nome="servizio"
              larghezza="terzo"
              vuota="Da capire"
              opzioni={OPZIONI_SERVIZI}
              defaultValue={valori.servizio ?? ""}
              errore={errori.servizio}
              facoltativo
            />
            <CampoData
              id={idCampo("primoContatto")}
              etichetta="Primo contatto"
              nome="primoContatto"
              defaultValue={valori.primoContatto}
              errore={errori.primoContatto}
              aiuto="Conta anche per il compenso del partner."
              required
            />
            <Campo
              id={idCampo("comeCiHaConosciuti")}
              etichetta="Come ci ha conosciuti"
              nome="comeCiHaConosciuti"
              larghezza="meta"
              defaultValue={valori.comeCiHaConosciuti}
              errore={errori.comeCiHaConosciuti}
              placeholder="Passaparola, sito, LinkedIn…"
              facoltativo
            />
            <Selezione
              id={idCampo("partnerId")}
              etichetta="Partner che l'ha segnalato"
              nome="partnerId"
              larghezza="meta"
              vuota="Nessun partner"
              opzioni={partner}
              defaultValue={valori.partnerId ?? ""}
              errore={errori.partnerId}
              aiuto="Le persone in rubrica con la categoria «partner»."
              facoltativo
            />
            <CampoImporto
              id={idCampo("budget")}
              etichetta="Budget"
              nome="budget"
              larghezza="terzo"
              defaultValue={valori.budget}
              errore={errori.budget}
              placeholder="150.000"
              aiuto="Quello che ha detto il cliente."
              facoltativo
            />
            <Campo
              id={idCampo("zona")}
              etichetta="Zona"
              nome="zona"
              larghezza="due-terzi"
              defaultValue={valori.zona}
              errore={errori.zona}
              placeholder="Città o quartiere"
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Prossimo passo" descrizione="Con la data, il cliente compare tra i passi scaduti quando passa.">
          <GrigliaCampi>
            <Campo
              id={idCampo("prossimoPasso")}
              etichetta="Che cosa"
              nome="prossimoPasso"
              larghezza="due-terzi"
              defaultValue={valori.prossimoPasso}
              errore={errori.prossimoPasso}
              placeholder="Richiamare per fissare la call"
              facoltativo
            />
            <CampoData id={idCampo("quando")} etichetta="Quando" nome="quando" defaultValue={valori.quando} errore={errori.quando} facoltativo />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Profilo e richieste">
          <GrigliaCampi>
            <AreaTesto
              id={idCampo("profilo")}
              etichetta="Profilo"
              nome="profilo"
              larghezza="meta"
              righe={4}
              defaultValue={valori.profilo}
              errore={errori.profilo}
              aiuto="Chi è, che lavoro fa, chi decide."
              facoltativo
            />
            <AreaTesto
              id={idCampo("cosaCerca")}
              etichetta="Cosa cerca"
              nome="cosaCerca"
              larghezza="meta"
              righe={4}
              defaultValue={valori.cosaCerca}
              errore={errori.cosaCerca}
              aiuto="La casa, i lavori, i tempi."
              facoltativo
            />
            <AreaTesto
              id={idCampo("note")}
              etichetta="Note interne"
              nome="note"
              righe={4}
              defaultValue={valori.note}
              errore={errori.note}
              aiuto="Solo per noi: il cliente non le vede."
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>
      </Pila>

      <BarraAzioni nota={modifica ? undefined : "Il cliente nasce con la scheda di trattativa: offerte e incarichi si aggiungono dalla sua scheda."}>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : modifica ? "Salva la scheda" : "Aggiungi il cliente"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
