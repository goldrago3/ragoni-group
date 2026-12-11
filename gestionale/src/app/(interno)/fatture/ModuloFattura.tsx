"use client";
// Il modulo di una fattura: intestazione, cliente o fornitore, collegamenti e righe, con i totali
// che si aggiornano mentre si scrive (gli stessi conti del server e del file FatturaPA: _lib/totali).
// Le righe si aggiungono e si tolgono; senza IVA (aliquota 0) compaiono la natura e il riferimento
// normativo. Il modulo si invia senza svuotarsi: dopo un errore resta com'era, con i campi segnati.
// Le emesse si salvano in bozza (il numero vero lo prendono all'emissione); le ricevute si
// registrano con il numero del fornitore.
import Link from "next/link";
import { startTransition, useActionState, useId, useState, type FormEvent } from "react";
import { formatoEuro, formatoNumero } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import {
  AreaTesto,
  Assente,
  BarraAzioni,
  Campo,
  CampoData,
  CampoImporto,
  CampoNumero,
  Data,
  Dato,
  ElencoDati,
  EtichettaStima,
  GrigliaCampi,
  Gruppo,
  Importo,
  Pulsante,
  Scelta,
  Selezione,
  type Opzione,
} from "@/ui";
import { RiepilogoErrori } from "../_parti/RiepilogoErrori";
import { idCampo } from "../_parti/valori";
import { numeroScritto, rigaPerTotali } from "./_lib/modulo";
import { calcolaTotali, importoRiga, type RigaPerTotali } from "./_lib/totali";
import { scriviFatturaAzione } from "./azioni";
import { MASSIMO_RIGHE, NOMI_CAMPI_FATTURA, nomeCampoRiga, RIGA_VUOTA, type Direzione, type RigaModulo } from "./tipi";
import stili from "./fatture.module.css";

export interface ControparteModulo {
  id: string;
  nome: string;
  tipo: "persona" | "societa";
  partitaIva: string | null;
  codiceDestinatario: string | null;
  pec: string | null;
}

export interface ValoriFattura {
  /** L'id, se si corregge una fattura che c'è già. */
  fattura?: string;
  direzione: Direzione;
  societa: string;
  tipoDocumento: string;
  numero: string;
  data: string;
  scadenza: string;
  controparte: string;
  operazione: string;
  cantiere: string;
  descrizione: string;
  ritenuta: string;
  righe: RigaModulo[];
}

export interface ScelteModulo {
  controparti: ControparteModulo[];
  operazioni: Opzione[];
  cantieri: Opzione[];
  /** In percento, dai parametri: suggerimenti per il campo dell'aliquota. */
  aliquote: number[];
  nature: Opzione[];
  tipiDocumento: Opzione[];
  societa: (Opzione & { descrizione?: string })[];
}

export interface ModuloFatturaProps {
  valori: ValoriFattura;
  scelte: ScelteModulo;
  /** Per le emesse già salvate: «BOZZA-…» o il numero vero (scartate). */
  numeroAttuale?: string;
  annulla: string;
  /**
   * Una emessa scartata dallo SDI: si rimanda con lo stesso numero e la stessa data, e il numero è
   * della serie della società. Società e data si vedono ma non si cambiano.
   */
  scartata?: boolean;
}

type RigaConChiave = RigaModulo & { chiave: number };

/** Che cosa manca al cliente perché la fattura gli arrivi: si vede appena lo si sceglie. */
function NotaControparte({ k, direzione }: { k: ControparteModulo | undefined; direzione: Direzione }) {
  if (!k) return null;
  const dati = [k.partitaIva ? `P.IVA ${k.partitaIva}` : k.tipo === "persona" ? "Privato, senza partita IVA" : "Senza partita IVA"];
  if (direzione === "attiva") {
    if (k.codiceDestinatario) dati.push(`codice destinatario ${k.codiceDestinatario}`);
    else if (k.pec) dati.push(`PEC ${k.pec}`);
  }
  const avviso =
    direzione !== "attiva"
      ? null
      : !k.partitaIva
        ? "Nel file va il suo codice fiscale: lo legge solo l'amministratore, che scarica o invia la fattura."
        : !k.codiceDestinatario && !k.pec
          ? "Né codice destinatario né PEC: la fattura gli arriva nel cassetto fiscale (codice 0000000). Se li ha, scrivili nella sua scheda in rubrica."
          : null;
  return (
    <div className={stili.notaControparte}>
      <p className={stili.nota}>{dati.join(" · ")}</p>
      {avviso ? <p className={stili.nota}>{avviso}</p> : null}
    </div>
  );
}

export function ModuloFattura({ valori, scelte, numeroAttuale, annulla, scartata = false }: ModuloFatturaProps) {
  const [stato, invia, inAttesa] = useActionState(scriviFatturaAzione, STATO_VUOTO);
  const [righe, setRighe] = useState<RigaConChiave[]>(() => (valori.righe.length > 0 ? valori.righe : [RIGA_VUOTA]).map((r, i) => ({ ...r, chiave: i })));
  const [prossima, setProssima] = useState(() => Math.max(valori.righe.length, 1));
  const [controparte, setControparte] = useState(valori.controparte);
  const [ritenuta, setRitenuta] = useState(valori.ritenuta);
  const idAliquote = useId();
  const passiva = valori.direzione === "passiva";
  const errori = stato.errori ?? {};

  // I nomi leggibili dei campi sbagliati, anche quelli delle righe («Riga 2, prezzo»).
  const nomi: Record<string, string> = { ...NOMI_CAMPI_FATTURA };
  for (const nome of Object.keys(errori)) {
    const leggibile = nomeCampoRiga(nome);
    if (leggibile) nomi[nome] = leggibile;
  }

  const importoRitenuta = passiva ? numeroScritto(ritenuta) : undefined;
  const totali = calcolaTotali(
    righe.map(rigaPerTotali).filter((r): r is RigaPerTotali => r !== null),
    importoRitenuta !== undefined && Number.isFinite(importoRitenuta) ? importoRitenuta : 0,
  );

  function cambia(chiave: number, campo: keyof RigaModulo, valore: string) {
    setRighe((attuali) => attuali.map((r) => (r.chiave === chiave ? { ...r, [campo]: valore } : r)));
  }

  function aggiungi() {
    // La riga nuova riprende l'aliquota dell'ultima: di solito è la stessa.
    setRighe((attuali) => [...attuali, { ...RIGA_VUOTA, aliquotaIva: attuali.at(-1)?.aliquotaIva ?? "", natura: attuali.at(-1)?.natura ?? "", chiave: prossima }]);
    setProssima((n) => n + 1);
  }

  function togli(chiave: number) {
    setRighe((attuali) => (attuali.length > 1 ? attuali.filter((r) => r.chiave !== chiave) : attuali));
  }

  // Si invia senza il reset automatico del modulo: dopo un errore tutto resta come scritto.
  function invio(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const dati = new FormData(evento.currentTarget);
    startTransition(() => invia(dati));
  }

  const opzioniControparti: Opzione[] = scelte.controparti.map((k) => ({ valore: k.id, etichetta: k.partitaIva ? `${k.nome} · P.IVA ${k.partitaIva}` : k.nome }));
  const scelta = scelte.controparti.find((k) => k.id === controparte);
  const nomeSocieta = scelte.societa.find((s) => s.valore === valori.societa)?.etichetta ?? valori.societa;

  return (
    <form action={invia} onSubmit={invio} className={stili.modulo} noValidate>
      <RiepilogoErrori stato={stato} nomi={nomi} />
      <input type="hidden" name="direzione" value={valori.direzione} />
      {valori.fattura ? <input type="hidden" name="fattura" value={valori.fattura} /> : null}

      <Gruppo legenda="Intestazione">
        {scartata ? (
          <p className={stili.nota}>
            <input type="hidden" name="societa" value={valori.societa} />
            Società: <strong>{nomeSocieta}</strong>. Dopo uno scarto la fattura si rimanda con lo stesso numero, la stessa società e la stessa data:
            per cambiarle annullala e fanne una nuova.
          </p>
        ) : (
          <Scelta
            legenda="Società"
            nome="societa"
            opzioni={scelte.societa}
            valore={valori.societa}
            errore={errori.societa}
            inRiga
            obbligatorio
          />
        )}
        <GrigliaCampi>
          <Selezione
            id={idCampo("tipoDocumento")}
            etichetta="Tipo di documento"
            nome="tipoDocumento"
            opzioni={scelte.tipiDocumento}
            defaultValue={valori.tipoDocumento}
            errore={errori.tipoDocumento}
            larghezza="meta"
          />
          {passiva ? (
            <Campo
              id={idCampo("numero")}
              etichetta="Numero"
              nome="numero"
              defaultValue={valori.numero}
              errore={errori.numero}
              aiuto="Come l'ha scritto il fornitore."
              maxLength={20}
              larghezza="meta"
              required
            />
          ) : (
            <p className={`${stili.nota} ${stili.numero}`}>
              {numeroAttuale && !numeroAttuale.startsWith("BOZZA-")
                ? `Numero ${numeroAttuale}: non cambia.`
                : "Il numero lo prende quando la emetti, il primo libero della serie della società."}
            </p>
          )}
          {scartata ? (
            <p className={`${stili.nota} ${stili.numero}`}>
              <input type="hidden" name="data" value={valori.data} />
              Data <Data valore={valori.data} />: non cambia.
            </p>
          ) : (
            <CampoData id={idCampo("data")} etichetta="Data" nome="data" defaultValue={valori.data} errore={errori.data} required />
          )}
          <CampoData
            id={idCampo("scadenza")}
            etichetta="Scadenza del pagamento"
            nome="scadenza"
            defaultValue={valori.scadenza}
            errore={errori.scadenza}
            aiuto="Compare nello scadenzario."
            facoltativo
          />
        </GrigliaCampi>
      </Gruppo>

      <Gruppo legenda={passiva ? "Fornitore" : "Cliente"} descrizione="Dalla rubrica. Se non c'è, aggiungilo prima lì, con partita IVA e indirizzo.">
        <Selezione
          id={idCampo("controparte")}
          etichetta={passiva ? "Chi ha emesso la fattura" : "A chi la emettiamo"}
          nome="controparte"
          vuota="Scegli…"
          opzioni={opzioniControparti}
          value={controparte}
          onChange={(e) => setControparte(e.target.value)}
          errore={errori.controparte}
        />
        <NotaControparte k={scelta} direzione={valori.direzione} />
      </Gruppo>

      <Gruppo legenda="Collegamenti" descrizione="Così la fattura compare nell'operazione o nel cantiere, nei loro conti e nello scadenzario.">
        <GrigliaCampi>
          <Selezione
            id={idCampo("operazione")}
            etichetta="Operazione"
            nome="operazione"
            vuota="Nessuna"
            opzioni={scelte.operazioni}
            defaultValue={valori.operazione}
            errore={errori.operazione}
            larghezza="meta"
            facoltativo
          />
          <Selezione
            id={idCampo("cantiere")}
            etichetta="Cantiere"
            nome="cantiere"
            vuota="Nessuno"
            opzioni={scelte.cantieri}
            defaultValue={valori.cantiere}
            errore={errori.cantiere}
            larghezza="meta"
            facoltativo
          />
        </GrigliaCampi>
        <AreaTesto
          id={idCampo("descrizione")}
          etichetta="Causale"
          nome="descrizione"
          defaultValue={valori.descrizione}
          errore={errori.descrizione}
          aiuto={passiva ? undefined : "Va nel file della fattura: per esempio «SAL 2 lavori di ristrutturazione»."}
          maxLength={1000}
          righe={2}
          facoltativo
        />
      </Gruppo>

      <Gruppo legenda="Righe" descrizione="Che cosa si fattura: descrizione, quantità, prezzo senza IVA e aliquota. Uno sconto è una riga con il prezzo negativo.">
        {errori.righe ? (
          <p id={idCampo("righe")} className={stili.errore} tabIndex={-1}>
            {errori.righe}
          </p>
        ) : null}
        <datalist id={idAliquote}>
          {[...scelte.aliquote, 0].map((a) => (
            <option key={a} value={formatoNumero(a, { decimali: 2 })} />
          ))}
        </datalist>
        <ol className={stili.righe}>
          {righe.map((r, i) => {
            const nome = (campo: keyof RigaModulo) => `righe.${i}.${campo}`;
            const calcolata = rigaPerTotali(r);
            const senzaIva = numeroScritto(r.aliquotaIva) === 0;
            return (
              <li key={r.chiave} className={stili.riga}>
                <fieldset className={stili.rigaCampi}>
                  <legend className={stili.rigaTitolo}>Riga {i + 1}</legend>
                  <AreaTesto
                    id={idCampo(nome("descrizione"))}
                    etichetta="Descrizione"
                    nome={nome("descrizione")}
                    value={r.descrizione}
                    onChange={(e) => cambia(r.chiave, "descrizione", e.target.value)}
                    errore={errori[nome("descrizione")]}
                    maxLength={1000}
                    righe={2}
                  />
                  <GrigliaCampi>
                    <CampoNumero
                      id={idCampo(nome("quantita"))}
                      etichetta="Quantità"
                      nome={nome("quantita")}
                      value={r.quantita}
                      onChange={(e) => cambia(r.chiave, "quantita", e.target.value)}
                      errore={errori[nome("quantita")]}
                      larghezza="quarto"
                    />
                    <Campo
                      id={idCampo(nome("unitaMisura"))}
                      etichetta="Unità"
                      nome={nome("unitaMisura")}
                      value={r.unitaMisura}
                      onChange={(e) => cambia(r.chiave, "unitaMisura", e.target.value)}
                      errore={errori[nome("unitaMisura")]}
                      maxLength={10}
                      larghezza="quarto"
                      facoltativo
                    />
                    <CampoImporto
                      id={idCampo(nome("prezzoUnitario"))}
                      etichetta="Prezzo unitario"
                      nome={nome("prezzoUnitario")}
                      value={r.prezzoUnitario}
                      onChange={(e) => cambia(r.chiave, "prezzoUnitario", e.target.value)}
                      errore={errori[nome("prezzoUnitario")]}
                      aiuto="Senza IVA."
                      larghezza="quarto"
                    />
                    <CampoNumero
                      id={idCampo(nome("aliquotaIva"))}
                      etichetta="IVA"
                      nome={nome("aliquotaIva")}
                      value={r.aliquotaIva}
                      onChange={(e) => cambia(r.chiave, "aliquotaIva", e.target.value)}
                      errore={errori[nome("aliquotaIva")]}
                      list={idAliquote}
                      suffisso="%"
                      aiuto="0 se senza IVA."
                      larghezza="quarto"
                    />
                    {senzaIva ? (
                      <Selezione
                        id={idCampo(nome("natura"))}
                        etichetta="Perché senza IVA (natura)"
                        nome={nome("natura")}
                        vuota="Scegli…"
                        opzioni={scelte.nature}
                        value={r.natura}
                        onChange={(e) => cambia(r.chiave, "natura", e.target.value)}
                        errore={errori[nome("natura")]}
                        larghezza="meta"
                      />
                    ) : null}
                    {senzaIva ? (
                      <Campo
                        id={idCampo(nome("riferimentoNormativo"))}
                        etichetta="Riferimento normativo"
                        nome={nome("riferimentoNormativo")}
                        value={r.riferimentoNormativo}
                        onChange={(e) => cambia(r.chiave, "riferimentoNormativo", e.target.value)}
                        errore={errori[nome("riferimentoNormativo")]}
                        aiuto="L'articolo di legge, se il commercialista lo indica."
                        maxLength={100}
                        larghezza="meta"
                        facoltativo
                      />
                    ) : null}
                  </GrigliaCampi>
                  <div className={stili.rigaPiede}>
                    <span>
                      Importo della riga: {calcolata ? <Importo valore={importoRiga(calcolata)} /> : <Assente />}
                    </span>
                    {righe.length > 1 ? (
                      <Pulsante variante="filo" dimensione="piccolo" onClick={() => togli(r.chiave)}>
                        Togli la riga {i + 1}
                      </Pulsante>
                    ) : null}
                  </div>
                </fieldset>
              </li>
            );
          })}
        </ol>
        <div>
          <Pulsante variante="secondario" icona="piu" onClick={aggiungi} disabled={righe.length >= MASSIMO_RIGHE}>
            Aggiungi una riga
          </Pulsante>
        </div>
      </Gruppo>

      {passiva ? (
        <Gruppo legenda="Ritenuta d'acconto" descrizione="Solo se il fornitore l'ha scritta in fattura (professionisti): l'importo, che si versa al fisco al posto suo.">
          <CampoImporto
            id={idCampo("ritenuta")}
            etichetta="Importo della ritenuta"
            nome="ritenuta"
            value={ritenuta}
            onChange={(e) => setRitenuta(e.target.value)}
            errore={errori.ritenuta}
            larghezza="terzo"
            facoltativo
          />
        </Gruppo>
      ) : null}

      <section className={stili.totali} aria-label="Totali della fattura" aria-live="polite">
        <ElencoDati etichetta="Totali">
          {totali.riepiloghi.map((g) => (
            <Dato
              key={`${g.aliquota}|${g.natura ?? ""}|${g.riferimentoNormativo ?? ""}`}
              termine={g.natura ? `Senza IVA (${g.natura}) su ${formatoEuro(g.imponibile)}` : `IVA ${formatoNumero(g.aliquota, { decimali: 2 })}% su ${formatoEuro(g.imponibile)}`}
              numero
            >
              <Importo valore={g.imposta} />
            </Dato>
          ))}
          <Dato termine="Imponibile" numero>
            <Importo valore={totali.imponibile} />
          </Dato>
          <Dato termine="IVA" numero nota={<EtichettaStima />}>
            <Importo valore={totali.iva} />
          </Dato>
          <Dato termine="Totale" numero totale>
            <Importo valore={totali.totale} />
          </Dato>
          {passiva && totali.ritenuta > 0 ? (
            <Dato termine="Netto da pagare, tolta la ritenuta" numero totale>
              <Importo valore={totali.nettoAPagare} />
            </Dato>
          ) : null}
        </ElencoDati>
        {totali.riepiloghi.length === 0 ? <p className={stili.nota}>I totali compaiono appena scrivi prezzo e aliquota di una riga.</p> : null}
      </section>

      <BarraAzioni nota={<>Totale: {formatoEuro(totali.totale)}</>}>
        <Link href={annulla} className={stili.collegamento}>
          Annulla
        </Link>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : valori.fattura ? "Salva le modifiche" : passiva ? "Registra la fattura" : "Salva la bozza"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
