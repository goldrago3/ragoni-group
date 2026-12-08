"use client";
// Il modulo «Nuovo immobile»: componente client solo per useActionState (errori e valori che
// tornano dal server). I campi sono quelli di @/ui; il controllo vero lo fa l'azione sul server.
import { useActionState, useEffect, useRef } from "react";
import {
  AreaTesto,
  Avviso,
  BarraAzioni,
  Campo,
  CampoData,
  CampoImporto,
  CampoNumero,
  CaricaFile,
  Casella,
  GrigliaCampi,
  Gruppo,
  Interruttore,
  Pila,
  Pulsante,
  Scelta,
  Selezione,
  type Opzione,
} from "@/ui";
import { salvaImmobile } from "./azioni";
import { NOMI_CAMPI, STATO_INIZIALE, type CampoImmobile } from "./tipi";
import stili from "./modulo.module.css";

const COMUNI = ["Cagliari", "Quartu Sant'Elena", "Selargius", "Monserrato", "Quartucciu"].map((nome) => ({ valore: nome, etichetta: nome }));
const TIPOLOGIE = ["Monolocale", "Bilocale", "Trilocale", "Quadrilocale", "Più grande"].map((nome) => ({ valore: nome.toLowerCase(), etichetta: nome }));
const CONDIZIONI = ["Da ristrutturare", "Da rinfrescare", "Buone", "Ristrutturato"].map((nome) => ({ valore: nome.toLowerCase(), etichetta: nome }));
const CLASSI = ["A4", "A3", "A2", "A1", "B", "C", "D", "E", "F", "G"].map((classe) => ({ valore: classe, etichetta: classe }));
const FONTI = ["Idealista", "Immobiliare.it", "Agenzia", "Passaparola", "Asta privata"].map((nome) => ({ valore: nome, etichetta: nome }));

/** Gli id dei campi: il riepilogo degli errori ci porta con un collegamento. */
const id = (campo: CampoImmobile) => `campo-${campo}`;

export function ModuloImmobile({ zone }: { zone: readonly Opzione[] }) {
  const [stato, invia, inAttesa] = useActionState(salvaImmobile, STATO_INIZIALE);
  const riepilogo = useRef<HTMLDivElement>(null);
  const { errori, valori } = stato;
  const sbagliati = Object.entries(errori) as [CampoImmobile, string][];

  // Dopo un invio con errori il fuoco va sul riepilogo: chi usa la tastiera parte da lì.
  useEffect(() => {
    if (Object.keys(stato.errori).length > 0) riepilogo.current?.focus();
  }, [stato]);

  return (
    <form action={invia} noValidate className={stili.modulo}>
      {sbagliati.length > 0 ? (
        <div ref={riepilogo} tabIndex={-1} className={stili.riepilogo}>
          <Avviso tipo="errore" ruolo="alert" titolo={sbagliati.length === 1 ? "C'è un campo da correggere" : `Ci sono ${sbagliati.length} campi da correggere`}>
            <ul className={stili.errori}>
              {sbagliati.map(([campo, messaggio]) => (
                <li key={campo}>
                  <a href={`#${id(campo)}`}>
                    {NOMI_CAMPI[campo]}: {messaggio}
                  </a>
                </li>
              ))}
            </ul>
          </Avviso>
        </div>
      ) : null}

      <Pila spazio="sezioni">
        <Gruppo legenda="Dove si trova">
          <GrigliaCampi>
            <Campo
              id={id("indirizzo")}
              etichetta="Indirizzo"
              nome="indirizzo"
              larghezza="due-terzi"
              defaultValue={valori.indirizzo}
              errore={errori.indirizzo}
              aiuto="Via e numero civico, come nell'annuncio."
              autoComplete="off"
              required
            />
            <Selezione id={id("comune")} etichetta="Comune" nome="comune" larghezza="terzo" opzioni={COMUNI} defaultValue={valori.comune} />
            <Selezione
              id={id("zona")}
              etichetta="Zona"
              nome="zona"
              larghezza="terzo"
              vuota="Scegli la zona"
              opzioni={zone}
              defaultValue={valori.zona ?? ""}
              errore={errori.zona}
              required
            />
            <Campo id={id("piano")} etichetta="Piano" nome="piano" larghezza="terzo" defaultValue={valori.piano} placeholder="Es. 2°, terra, attico" facoltativo />
            <Casella id={id("ascensore")} etichetta="C'è l'ascensore" nome="ascensore" larghezza="terzo" defaultChecked={valori.ascensore === "1"} />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Com'è" descrizione="Bastano i dati dell'annuncio: il sopralluogo li correggerà.">
          <GrigliaCampi>
            <Scelta
              legenda="Tipologia"
              nome="tipologia"
              opzioni={TIPOLOGIE}
              valore={valori.tipologia}
              errore={errori.tipologia}
              inRiga
              obbligatorio
            />
            <CampoNumero
              id={id("superficie")}
              etichetta="Superficie commerciale"
              nome="superficie"
              larghezza="terzo"
              suffisso="m²"
              decimali={false}
              defaultValue={valori.superficie}
              errore={errori.superficie}
              required
            />
            <Selezione id={id("condizioni")} etichetta="Condizioni" nome="condizioni" larghezza="terzo" opzioni={CONDIZIONI} defaultValue={valori.condizioni} />
            <Selezione
              id={id("classe")}
              etichetta="Classe energetica"
              nome="classe"
              larghezza="quarto"
              vuota="Non nota"
              opzioni={CLASSI}
              defaultValue={valori.classe ?? ""}
              facoltativo
            />
            <CampoNumero
              id={id("anno")}
              etichetta="Anno di costruzione"
              nome="anno"
              larghezza="quarto"
              decimali={false}
              defaultValue={valori.anno}
              errore={errori.anno}
              placeholder="1962"
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Prezzo e conti" descrizione="Il prezzo max e il limite li calcola il motore dei conti appena salvi.">
          <GrigliaCampi>
            <CampoImporto
              id={id("prezzo")}
              etichetta="Prezzo richiesto"
              nome="prezzo"
              larghezza="terzo"
              decimali={false}
              defaultValue={valori.prezzo}
              errore={errori.prezzo}
              placeholder="185.000"
              required
            />
            <CampoImporto
              id={id("rivendita")}
              etichetta="Rivendita stimata"
              nome="rivendita"
              larghezza="terzo"
              decimali={false}
              defaultValue={valori.rivendita}
              errore={errori.rivendita}
              aiuto="Dai comparabili della zona, a lavori finiti."
              facoltativo
            />
            <CampoImporto
              id={id("lavori")}
              etichetta="Costo dei lavori"
              nome="lavori"
              larghezza="terzo"
              decimali={false}
              defaultValue={valori.lavori}
              aiuto="Preventivo, oppure m² per il costo al m² del listino."
              facoltativo
            />
            <CampoNumero
              id={id("mesi")}
              etichetta="Durata prevista"
              nome="mesi"
              larghezza="terzo"
              suffisso="mesi"
              decimali={false}
              defaultValue={valori.mesi}
              placeholder="8"
              facoltativo
            />
            <CampoData id={id("dataAnnuncio")} etichetta="Data dell'annuncio" nome="dataAnnuncio" defaultValue={valori.dataAnnuncio} facoltativo />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Fonte e contatti">
          <GrigliaCampi>
            <Selezione id={id("fonte")} etichetta="Fonte" nome="fonte" larghezza="terzo" opzioni={FONTI} defaultValue={valori.fonte} />
            <Campo
              id={id("link")}
              etichetta="Annuncio"
              nome="link"
              tipo="url"
              larghezza="due-terzi"
              defaultValue={valori.link}
              errore={errori.link}
              placeholder="https://"
              inputMode="url"
              facoltativo
            />
            <Campo id={id("referente")} etichetta="Referente" nome="referente" larghezza="meta" defaultValue={valori.referente} aiuto="Agenzia o proprietario." facoltativo />
            <Campo id={id("telefono")} etichetta="Telefono" nome="telefono" tipo="tel" larghezza="meta" defaultValue={valori.telefono} autoComplete="off" facoltativo />
            <AreaTesto id={id("note")} etichetta="Note" nome="note" defaultValue={valori.note} aiuto="Che cosa ti ha colpito, che cosa va verificato." facoltativo />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo legenda="Foto e avvisi">
          <GrigliaCampi>
            <CaricaFile nome="foto" etichetta="Foto" accetta="image/*" multiplo fotocamera aiuto="Dal telefono si apre la fotocamera. Fino a 4 MB per foto." facoltativo />
            <Interruttore
              id={id("avvisoPrezzo")}
              etichetta="Avvisami se il prezzo scende"
              nome="avvisoPrezzo"
              aiuto="Ricevi un'email quando l'annuncio cambia prezzo."
              defaultChecked={valori.avvisoPrezzo === "1"}
            />
          </GrigliaCampi>
        </Gruppo>
      </Pila>

      <BarraAzioni nota="I campi senza «(facoltativo)» sono obbligatori.">
        <Pulsante href="/kit/pipeline" variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : "Salva immobile"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
