"use client";
// Il modulo di una versione nuova, generato dalla forma del gruppo: percentuali con «%», importi in
// euro, numeri con l'unità, soglie per zona e scaglioni come righe (due vuote in più per
// aggiungerne). «Mostra le differenze» chiede all'azione l'anteprima; «Salva» compare dopo.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  Avviso,
  BarraAzioni,
  Campo,
  CampoData,
  CampoImporto,
  CampoNumero,
  Casella,
  Gruppo,
  Pulsante,
  Selezione,
  Sezione,
  AreaTesto,
} from "@/ui";
import { RiepilogoErrori } from "../../../../_parti/RiepilogoErrori";
import { idCampo } from "../../../../_parti/valori";
import { versioneAzione } from "../../azioni";
import { CambiVersione } from "../../CambiVersione";
import type { CampoForma, CampoSemplice, FormaGruppo } from "../../forme";
import { PREFISSO, righeDelModulo } from "../../righe";
import type { StatoVersione } from "../../tipi";
import stili from "../../../impostazioni.module.css";

interface Contesto {
  valori: Readonly<Record<string, string>>;
  errori: Readonly<Record<string, string>>;
}

function CampoDelGruppo({ definizione, nome, etichetta, contesto, facoltativo }: { definizione: CampoSemplice; nome: string; etichetta: string; contesto: Contesto; facoltativo: boolean }) {
  const comune = {
    id: idCampo(nome),
    nome,
    etichetta,
    errore: contesto.errori[nome],
    aiuto: definizione.aiuto,
  };
  const valore = contesto.valori[nome] ?? "";
  switch (definizione.tipo) {
    case "percentuale":
      return <CampoNumero {...comune} defaultValue={valore} suffisso="%" facoltativo={facoltativo} larghezza="terzo" />;
    case "importo":
      return (
        <CampoImporto
          {...comune}
          defaultValue={valore}
          facoltativo={facoltativo || definizione.vuoto !== undefined}
          aiuto={definizione.aiuto ?? (definizione.vuoto ? `Vuoto = ${definizione.vuoto}.` : undefined)}
          larghezza="terzo"
        />
      );
    case "numero":
      return (
        <CampoNumero
          {...comune}
          defaultValue={valore}
          suffisso={definizione.unita}
          facoltativo={facoltativo || definizione.vuoto !== undefined}
          aiuto={definizione.aiuto ?? (definizione.vuoto ? `Vuoto = ${definizione.vuoto}.` : undefined)}
          larghezza="terzo"
        />
      );
    case "intero":
      return <CampoNumero {...comune} defaultValue={valore} decimali={false} suffisso={definizione.unita} facoltativo={facoltativo} larghezza="terzo" />;
    case "testo":
      return <Campo {...comune} defaultValue={valore} maxLength={definizione.massimo} facoltativo={facoltativo || Boolean(definizione.facoltativo)} />;
    case "si_no":
      return <Casella id={comune.id} nome={nome} etichetta={etichetta} aiuto={definizione.aiuto} errore={comune.errore} defaultChecked={valore === "1"} />;
    case "scelta":
      return (
        <Selezione
          {...comune}
          defaultValue={valore}
          opzioni={definizione.opzioni.map((opzione) => ({ valore: opzione.valore, etichetta: opzione.etichetta }))}
          vuota="Scegli…"
        />
      );
  }
}

function Campi({ campi, prefisso, contesto }: { campi: readonly CampoForma[]; prefisso: string; contesto: Contesto }) {
  return (
    <>
      {campi.map((definizione) => {
        const nome = `${prefisso}.${definizione.chiave}`;
        switch (definizione.tipo) {
          case "gruppo":
            return (
              <Gruppo key={nome} legenda={definizione.etichetta} descrizione={definizione.aiuto}>
                <Campi campi={definizione.campi} prefisso={nome} contesto={contesto} />
              </Gruppo>
            );
          case "importo_o_percentuale":
            return (
              <Gruppo key={nome} legenda={definizione.etichetta} descrizione={definizione.aiuto}>
                <div className={stili.riga}>
                  <Selezione
                    id={idCampo(`${nome}.tipo`)}
                    nome={`${nome}.tipo`}
                    etichetta="Come si calcola"
                    defaultValue={contesto.valori[`${nome}.tipo`] ?? ""}
                    errore={contesto.errori[`${nome}.tipo`]}
                    opzioni={[
                      { valore: "percentuale", etichetta: "Percentuale dei lavori" },
                      { valore: "importo", etichetta: "Importo fisso in euro" },
                    ]}
                    vuota="Scegli…"
                  />
                  <CampoNumero
                    id={idCampo(`${nome}.valore`)}
                    nome={`${nome}.valore`}
                    etichetta="Valore"
                    defaultValue={contesto.valori[`${nome}.valore`] ?? ""}
                    errore={contesto.errori[`${nome}.valore`]}
                    aiuto="In % o in euro, secondo la scelta."
                  />
                </div>
              </Gruppo>
            );
          case "righe":
            return (
              <Gruppo key={nome} legenda={definizione.etichetta} descrizione={definizione.aiuto ?? "Per togliere una riga, svuotala."}>
                {righeDelModulo(contesto.valori, nome).map((indice) => (
                  <div key={indice} className={stili.riga}>
                    <span className={stili.nomeRiga}>
                      {definizione.nomeRiga} {indice + 1}
                    </span>
                    {definizione.colonne.map((colonna) => (
                      <CampoDelGruppo
                        key={colonna.chiave}
                        definizione={colonna}
                        nome={`${nome}.${indice}.${colonna.chiave}`}
                        etichetta={colonna.etichetta}
                        contesto={contesto}
                        facoltativo
                      />
                    ))}
                  </div>
                ))}
              </Gruppo>
            );
          case "elenco":
            return (
              <Gruppo key={nome} legenda={definizione.etichetta} descrizione={definizione.aiuto ?? "Per togliere una voce, svuotala."}>
                <div className={stili.riga}>
                  {righeDelModulo(contesto.valori, nome).map((indice) => (
                    <CampoDelGruppo
                      key={indice}
                      definizione={definizione.elemento}
                      nome={`${nome}.${indice}`}
                      etichetta={`${definizione.nomeRiga} ${indice + 1}`}
                      contesto={contesto}
                      facoltativo
                    />
                  ))}
                </div>
              </Gruppo>
            );
          case "mappa":
            return (
              <Gruppo key={nome} legenda={definizione.etichetta} descrizione={definizione.aiuto}>
                {righeDelModulo(contesto.valori, nome).map((indice) => (
                  <div key={indice} className={stili.riga}>
                    <Campo
                      id={idCampo(`${nome}.${indice}.chiave`)}
                      nome={`${nome}.${indice}.chiave`}
                      etichetta={definizione.etichettaChiave}
                      defaultValue={contesto.valori[`${nome}.${indice}.chiave`] ?? ""}
                      errore={contesto.errori[`${nome}.${indice}.chiave`]}
                      maxLength={80}
                      facoltativo
                    />
                    <CampoDelGruppo definizione={definizione.valore} nome={`${nome}.${indice}.valore`} etichetta={definizione.valore.etichetta} contesto={contesto} facoltativo />
                  </div>
                ))}
              </Gruppo>
            );
          case "fisso":
            return (
              <Gruppo key={nome} legenda={definizione.etichetta} descrizione="Il modulo non sa scrivere questo valore: resta com'è nella versione nuova.">
                <span className={stili.nota}>Valore copiato dalla versione in vigore.</span>
              </Gruppo>
            );
          default:
            return <CampoDelGruppo key={nome} definizione={definizione} nome={nome} etichetta={definizione.etichetta} contesto={contesto} facoltativo={false} />;
        }
      })}
    </>
  );
}

export function ModuloVersione({
  chiave,
  forma,
  iniziali,
  nomiIniziali,
  oggi,
}: {
  chiave: string;
  forma: FormaGruppo;
  iniziali: Record<string, string>;
  nomiIniziali: Record<string, string>;
  oggi: string;
}) {
  const [stato, invia, inAttesa] = useActionState<StatoVersione, FormData>(versioneAzione, STATO_VUOTO);
  const contesto: Contesto = { valori: stato.valori ?? iniziali, errori: stato.errori ?? {} };
  const anteprima = stato.anteprima;
  const salvabile = anteprima !== undefined && anteprima.errori.length === 0;

  return (
    <form action={invia} noValidate className={stili.modulo}>
      <input type="hidden" name="chiave" value={chiave} />
      {anteprima ? <input type="hidden" name="controllo" value={anteprima.impronta} /> : null}
      <RiepilogoErrori stato={stato} nomi={stato.nomi ?? nomiIniziali} />

      <Sezione titolo="Valori" livello={2}>
        <div className={stili.modulo}>
          <Campi campi={forma.campi} prefisso={PREFISSO} contesto={contesto} />
        </div>
      </Sezione>

      <Sezione titolo="Validità" livello={2}>
        <div className={stili.modulo}>
          <CampoData
            id={idCampo("validoDal")}
            nome="validoDal"
            etichetta="Valido dal"
            defaultValue={contesto.valori.validoDal ?? oggi}
            errore={contesto.errori.validoDal}
            aiuto="Il giorno da cui i conti usano questi valori. Le aliquote di legge valgono dalla data della legge."
          />
          <AreaTesto
            id={idCampo("nota")}
            nome="nota"
            etichetta="Nota"
            righe={2}
            maxLength={500}
            defaultValue={contesto.valori.nota ?? ""}
            errore={contesto.errori.nota}
            aiuto="Perché cambiano, in una riga: resta nello storico. Per esempio: provvigioni concordate con l'agenzia per il 2027."
          />
        </div>
      </Sezione>

      {anteprima ? (
        <Sezione titolo="Anteprima" livello={2} descrizione={anteprima.primaVersione ? "È la prima versione del gruppo." : "Rispetto alla versione in vigore oggi."}>
          <div className={stili.modulo}>
            {anteprima.errori.length > 0 ? (
              <Avviso tipo="errore" titolo="Da correggere prima di salvare" ruolo="alert">
                <ul className={stili.elenco}>
                  {anteprima.errori.map((testo) => (
                    <li key={testo}>{testo}</li>
                  ))}
                </ul>
              </Avviso>
            ) : null}
            {anteprima.avvisi.length > 0 ? (
              <Avviso tipo="attenzione" titolo="Da leggere">
                <ul className={stili.elenco}>
                  {anteprima.avvisi.map((testo) => (
                    <li key={testo}>{testo}</li>
                  ))}
                </ul>
              </Avviso>
            ) : null}
            {anteprima.cambi.length > 0 ? <CambiVersione cambi={anteprima.cambi} /> : <p className={stili.nota}>Nessun valore cambia.</p>}
            <p className={stili.nota}>{anteprima.invariati} voci restano uguali.</p>
          </div>
        </Sezione>
      ) : null}

      <BarraAzioni nota={salvabile ? "Salvando, la versione entra nello storico e non si modifica più." : "Prima di salvare controlli le differenze."}>
        <Pulsante href={`/impostazioni/parametri/${chiave}`} variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" name="intento" value="anteprima" variante={salvabile ? "secondario" : "principale"} disabled={inAttesa}>
          {anteprima ? "Aggiorna le differenze" : "Mostra le differenze"}
        </Pulsante>
        {salvabile ? (
          <Pulsante type="submit" name="intento" value="salva" disabled={inAttesa}>
            {inAttesa ? "Salvataggio…" : "Salva la versione"}
          </Pulsante>
        ) : null}
      </BarraAzioni>
    </form>
  );
}
