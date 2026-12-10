"use client";
// L'importazione di un estratto conto in due passi: «Leggi il file» mostra che cosa si è capito
// (colonne, anteprima, righe scartate e già importate) senza salvare niente; «Importa» salva le
// righe nuove. Il server non tiene niente tra un passo e l'altro: il file si rimanda ogni volta.
// Per questo il modulo non si azzera dopo l'invio (si manda con onSubmit, non con action): il file
// scelto e le colonne scelte a mano restano. Le colonne si ripropongono solo se cambiano separatore
// o riga delle intestazioni, cioè se le colonne stesse sono cambiate. Cambiata una scelta, «Importa»
// si spegne finché non si rilegge: si importa solo quello che si è visto in anteprima (il server lo
// controlla di nuovo con l'impronta della lettura).
import { startTransition, useActionState, useState, type ChangeEvent, type FormEvent } from "react";
import { Assente, Avviso, BarraAzioni, Campo, CampoImporto, CaricaFile, Data, Dato, ElencoDati, GrigliaCampi, Gruppo, Importo, Numero, Pila, Pulsante, Selezione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { importaEstrattoAzione } from "../azioni";
import {
  CAMPI_COLONNA,
  CAMPI_MAPPATURA,
  chiaveLettura,
  codiceSeparatore,
  improntaLettura,
  NOMI_CAMPI_IMPORTA,
  NOMI_MAPPATURA,
  NOMI_SEPARATORI,
  SEPARATORI,
  STATO_IMPORTA,
  type AnalisiEstratto,
  type CampoMappatura,
} from "../tipi";
import { DIMENSIONE_MASSIMA_FILE, letteraColonna, testoImporto } from "../valori";
import stili from "../cassa.module.css";

const AIUTI_MAPPATURA: Partial<Record<CampoMappatura, string>> = {
  importo: "Con il segno: le uscite col meno. Se il file ha due colonne, lascia «Non c'è» e usa Dare e Avere.",
  dettagli: "Si aggiunge alla descrizione: per esempio la causale.",
  saldo: "Il saldo dopo ogni movimento: serve per il saldo finale.",
};
const FACOLTATIVI: readonly CampoMappatura[] = ["valuta", "dettagli", "saldo"];

function Mappatura({ analisi, errori }: { analisi: AnalisiEstratto; errori: Record<string, string> }) {
  const opzioni = analisi.colonne.map((nome, i) => ({ valore: String(i), etichetta: `${letteraColonna(i)} · ${nome}` }));
  const righe = [
    { valore: "-1", etichetta: "Nessuna: il file comincia con i movimenti" },
    ...analisi.righeIniziali.map((r) => ({ valore: String(r.indice), etichetta: `${r.indice + 1}ª riga: ${r.testo}` })),
  ];
  return (
    <Pila spazio="largo">
      <Gruppo legenda="Come è scritto il file" descrizione="Di solito va bene così. Se le colonne sembrano sbagliate, cambia qui e rileggi.">
        <GrigliaCampi>
          <Selezione
            id={idCampo("separatore")}
            etichetta="Separatore"
            nome="separatore"
            opzioni={SEPARATORI.map((s) => ({ valore: s, etichetta: NOMI_SEPARATORI[s] }))}
            defaultValue={codiceSeparatore(analisi.separatore)}
            errore={errori.separatore}
            larghezza="meta"
          />
          <Selezione
            id={idCampo("intestazione")}
            etichetta="Riga delle intestazioni"
            nome="intestazione"
            opzioni={righe}
            defaultValue={String(analisi.intestazione)}
            errore={errori.intestazione}
            aiuto="La riga con i nomi delle colonne: quelle sopra si saltano."
            larghezza="meta"
          />
        </GrigliaCampi>
      </Gruppo>
      <Gruppo legenda="Dove sono i dati" descrizione="Le colonne che servono: data, descrizione e importo (oppure dare e avere).">
        <GrigliaCampi>
          {CAMPI_MAPPATURA.map((c) => {
            const scelta = analisi.mappatura[c];
            return (
              <Selezione
                key={c}
                id={idCampo(CAMPI_COLONNA[c])}
                etichetta={NOMI_MAPPATURA[c]}
                nome={CAMPI_COLONNA[c]}
                opzioni={opzioni}
                vuota="Non c'è"
                defaultValue={scelta === null ? "" : String(scelta)}
                errore={errori[CAMPI_COLONNA[c]]}
                aiuto={AIUTI_MAPPATURA[c]}
                facoltativo={FACOLTATIVI.includes(c)}
                larghezza="meta"
              />
            );
          })}
        </GrigliaCampi>
      </Gruppo>
    </Pila>
  );
}

function Anteprima({ analisi }: { analisi: AnalisiEstratto }) {
  const { conteggi } = analisi;
  if (analisi.anteprima.length === 0) {
    return <p>Nessuna riga letta: scegli le colonne segnate e rileggi il file.</p>;
  }
  return (
    <Pila spazio="medio">
      <ElencoDati colonne={2} etichetta="Che cosa c'è nel file">
        <Dato termine="Movimenti letti" numero>
          <Numero valore={conteggi.lette} />
        </Dato>
        <Dato termine="Da importare" numero>
          <Numero valore={conteggi.nuove} />
        </Dato>
        <Dato termine="Già importati, si saltano" numero>
          <Numero valore={conteggi.doppioni} />
        </Dato>
        <Dato termine="Periodo">
          {conteggi.dal && conteggi.al ? (
            <>
              <Data valore={conteggi.dal} /> – <Data valore={conteggi.al} />
            </>
          ) : (
            <Assente />
          )}
        </Dato>
        <Dato termine="Entrate" numero>
          <Importo valore={conteggi.entrate} />
        </Dato>
        <Dato termine="Uscite" numero>
          <Importo valore={conteggi.uscite} />
        </Dato>
      </ElencoDati>
      <div className={stili.scorri}>
        <table className={stili.anteprima}>
          <caption className="solo-lettori">
            Anteprima: le prime {analisi.anteprima.length} righe di {conteggi.lette}
          </caption>
          <thead>
            <tr>
              <th scope="col">Data</th>
              <th scope="col">Descrizione</th>
              <th scope="col" className={stili.numero}>
                Importo
              </th>
              <th scope="col" className={stili.numero}>
                Saldo
              </th>
            </tr>
          </thead>
          <tbody>
            {analisi.anteprima.map((r) => (
              <tr key={r.numero} data-doppione={r.doppione ? "" : undefined}>
                <td>
                  <Data valore={r.data} />
                </td>
                <td data-largo="">
                  {r.descrizione}
                  <span className={stili.dettagli}>
                    Riga {r.numero} del file
                    {r.valuta && r.valuta !== r.data ? (
                      <>
                        {" "}
                        · valuta <Data valore={r.valuta} />
                      </>
                    ) : null}
                    {r.doppione ? " · già importata, si salta" : ""}
                  </span>
                </td>
                <td className={stili.numero}>
                  <Importo valore={r.importo} segno tono={r.importo > 0 ? "positivo" : "negativo"} conSegno={false} />
                </td>
                <td className={stili.numero}>
                  <Importo valore={r.saldo} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {conteggi.lette > analisi.anteprima.length ? (
        <p className="piccolo grigio">
          Qui ci sono le prime {analisi.anteprima.length} righe: si importano tutte le {conteggi.nuove} nuove.
        </p>
      ) : null}
      {conteggi.scartate > 0 ? (
        <details>
          <summary className={stili.riassunto}>
            {conteggi.scartate === 1
              ? "1 riga del file non è un movimento: non si importa"
              : `${conteggi.scartate} righe del file non sono movimenti: non si importano`}
          </summary>
          <ul className={stili.scartate}>
            {analisi.scartate.map((s) => (
              <li key={s.numero}>
                Riga {s.numero}: {s.motivo}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </Pila>
  );
}

export function ModuloImporta() {
  const [stato, azione, inAttesa] = useActionState(importaEstrattoAzione, STATO_IMPORTA);
  // Scelto un altro file, la lettura mostrata non vale più: si nasconde (e non si rimanda).
  const [fileCambiato, setFileCambiato] = useState(false);
  // Un file troppo grande non parte nemmeno: il server lo rifiuterebbe senza dire perché.
  const [fileGrande, setFileGrande] = useState(false);
  // Separatore, intestazioni o colonne cambiati dopo l'ultima lettura: l'anteprima non vale più.
  const [scelteCambiate, setScelteCambiate] = useState(false);
  const errori = stato.errori ?? {};
  const analisi = fileCambiato ? undefined : stato.analisi;
  const conErrori = Object.keys(errori).length > 0;

  function invia(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dati = new FormData(evento.currentTarget);
    const file = dati.get("file");
    const troppo = file instanceof File && file.size > DIMENSIONE_MASSIMA_FILE;
    setFileGrande(troppo);
    if (troppo) return;
    // Il pulsante premuto dice il passo: «Leggi il file» o «Importa».
    const pulsante = (evento.nativeEvent as SubmitEvent).submitter;
    if (pulsante instanceof HTMLButtonElement && pulsante.name) dati.set(pulsante.name, pulsante.value);
    setFileCambiato(false);
    setScelteCambiate(false);
    startTransition(() => azione(dati));
  }

  function cambiaFile(evento: ChangeEvent<HTMLDivElement>) {
    if (evento.target instanceof HTMLInputElement && evento.target.type === "file") {
      setFileCambiato(true);
      setFileGrande(false);
    }
  }

  return (
    <form onSubmit={invia} noValidate className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_IMPORTA} />
      <Pila spazio="sezioni">
        <Gruppo legenda="Il file">
          <div id={idCampo("file")} onChange={cambiaFile}>
            <CaricaFile
              nome="file"
              etichetta="Estratto conto in CSV"
              aiuto="Scaricalo dall'home banking come CSV, fino a 4 MB. Le righe già importate si riconoscono e si saltano."
              accetta=".csv,.txt,text/csv,text/plain"
              errore={fileGrande ? "Il file supera i 4 MB: esporta dall'home banking un periodo più corto." : errori.file}
              obbligatorio
            />
          </div>
          <GrigliaCampi>
            <Campo
              id={idCampo("banca")}
              etichetta="Banca"
              nome="banca"
              maxLength={80}
              aiuto="Per riconoscere l'estratto nell'elenco."
              errore={errori.banca}
              larghezza="meta"
              facoltativo
            />
          </GrigliaCampi>
        </Gruppo>

        {analisi ? (
          <section key={`${analisi.nomeFile}|${chiaveLettura(analisi.separatore, analisi.intestazione)}`} className={stili.sezione}>
            <h2 className={stili.titoloSezione}>Che cosa ho letto in «{analisi.nomeFile}»</h2>
            <input type="hidden" name="chiave" value={chiaveLettura(analisi.separatore, analisi.intestazione)} />
            <input type="hidden" name="mostrata" value={improntaLettura(analisi)} />
            <div onChange={() => setScelteCambiate(true)}>
              <Mappatura analisi={analisi} errori={errori} />
            </div>
            <Anteprima analisi={analisi} />
            <GrigliaCampi>
              <CampoImporto
                id={idCampo("saldoFinale")}
                etichetta="Saldo finale"
                nome="saldoFinale"
                larghezza="terzo"
                defaultValue={analisi.conteggi.saldoFinale !== null ? testoImporto(analisi.conteggi.saldoFinale) : (stato.valori?.saldoFinale ?? "")}
                errore={errori.saldoFinale}
                aiuto="Il saldo dopo l'ultimo movimento: serve per la quadratura. Se il file non lo dice, copialo dall'home banking."
                facoltativo
              />
            </GrigliaCampi>
            {analisi.conteggi.lette > 0 && analisi.conteggi.nuove === 0 ? (
              <Avviso tipo="info" titolo="Niente di nuovo">
                Tutte le righe di questo file sono già state importate.
              </Avviso>
            ) : null}
          </section>
        ) : null}
      </Pila>

      <BarraAzioni
        nota={
          inAttesa ? (
            <span role="status">Leggo il file…</span>
          ) : analisi && scelteCambiate ? (
            <span role="status">Hai cambiato le scelte: rileggi il file e controlla l&apos;anteprima, poi importa.</span>
          ) : undefined
        }
      >
        <Pulsante href="/cassa/estratti" variante="secondario">
          Annulla
        </Pulsante>
        {analisi ? (
          <>
            <Pulsante type="submit" name="passo" value="analizza" variante="secondario" disabled={inAttesa}>
              Rileggi con queste scelte
            </Pulsante>
            <Pulsante type="submit" name="passo" value="importa" disabled={inAttesa || conErrori || scelteCambiate || analisi.conteggi.nuove === 0}>
              {analisi.conteggi.nuove === 1 ? "Importa 1 riga" : `Importa ${analisi.conteggi.nuove} righe`}
            </Pulsante>
          </>
        ) : (
          <Pulsante type="submit" name="passo" value="analizza" disabled={inAttesa}>
            Leggi il file
          </Pulsante>
        )}
      </BarraAzioni>
    </form>
  );
}
