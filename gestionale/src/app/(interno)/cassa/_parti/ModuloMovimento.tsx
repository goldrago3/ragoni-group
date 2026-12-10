"use client";
// Il modulo di un movimento, nuovo o da modificare. È un componente client per due motivi: mostra
// solo i campi che servono al tipo scelto (verso quale salvadanaio solo per gli spostamenti, la voce
// solo per spese e incassi, chi ha pagato di tasca solo se è di tasca) e dice, mentre si scrive, che
// cosa succede alla banca, col motore dei conti. Il server poi controlla tutto da capo.
import { useActionState, useState, type ChangeEvent, type FormEvent } from "react";
import { effettoBanca } from "@/conti";
import { formatoEuro, leggiNumero } from "@/lib/formato";
import { STATO_VUOTO } from "@/lib/moduli";
import { AreaTesto, Avviso, BarraAzioni, CaricaFile, Campo, CampoData, CampoImporto, GrigliaCampi, Gruppo, Pila, Pulsante, Scelta, Selezione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { salvaMovimentoAzione } from "../azioni";
import { NOMI_CAMPI_MOVIMENTO, type ValoriMovimento } from "../tipi";
import {
  campiPerTipo,
  DESCRIZIONI_TIPI,
  DIMENSIONE_MASSIMA_FILE,
  gruppiSalvadanai,
  NOMI_TIPI,
  NOMI_TIPI_DOCUMENTO_MOVIMENTO,
  OPZIONI_VOCI,
  PAGAMENTI,
  TIPI_DOCUMENTO_MOVIMENTO,
  TIPI_MOVIMENTO,
  type CampiMovimento,
  type OpzioneSalvadanaio,
  type TipoMovimento,
} from "../valori";
import stili from "../cassa.module.css";

const OPZIONI_TIPI = TIPI_MOVIMENTO.map((t) => ({ valore: t, etichetta: NOMI_TIPI[t], descrizione: DESCRIZIONI_TIPI[t] }));
const OPZIONI_DOCUMENTO = TIPI_DOCUMENTO_MOVIMENTO.map((t) => ({ valore: t, etichetta: NOMI_TIPI_DOCUMENTO_MOVIMENTO[t] }));

export interface ModuloMovimentoProps {
  salvadanai: readonly OpzioneSalvadanaio[];
  persone: readonly { id: string; nome: string }[];
  iniziali: ValoriMovimento;
  /** Il movimento che si modifica; senza, se ne registra uno nuovo. */
  id?: string;
  /** La riga della banca da cui nasce il movimento nuovo: si registra e si abbina insieme, o niente. */
  riga?: string;
  /** Dove tornare dopo il salvataggio (solo pagine della cassa: lo controlla il server). */
  torna?: string;
  annulla: string;
  /** Il documento già allegato. */
  documento?: { id: string; titolo: string } | null;
  /** Abbinato a una riga della banca: tipo e importo devono restare d'accordo con la banca. */
  abbinato?: boolean;
}

interface Effetto {
  testo: string;
  dettaglio?: string;
  tono: "neutro" | "positivo" | "negativo" | "attenzione";
}

/** Le parole del riquadro «Che cosa succede»: i numeri li dà il motore (effettoBanca). */
function descriviEffetto(
  tipo: TipoMovimento | undefined,
  importo: number | null,
  campi: CampiMovimento,
  nomi: { da?: string; arrivo?: string; persona?: string },
): Effetto {
  if (!tipo || importo === null) {
    return { testo: "Scegli il tipo e scrivi l'importo: qui vedi che cosa succede alla banca.", tono: "neutro" };
  }
  if (importo <= 0) return { testo: "L'importo è sempre positivo: il segno lo dà il tipo.", tono: "attenzione" };
  const euro = formatoEuro(importo);
  const da = nomi.da ? `«${nomi.da}»` : "il salvadanaio";
  if (campi.scelto === "previsto") {
    return tipo === "incasso"
      ? { testo: "La banca per ora non cambia.", dettaglio: `Conta quando arrivano i soldi: abbina la riga della banca e diventa incassato.`, tono: "neutro" }
      : {
          testo: "La banca per ora non cambia.",
          dettaglio: `${euro} restano bloccati in ${da} finché non si pagano. Quando arriva la riga della banca, abbinala: diventa pagata.`,
          tono: "attenzione",
        };
  }
  const effetto = effettoBanca({ tipo, importo, fuoriBanca: campi.scelto === "tasca" });
  if (effetto === null) return { testo: "Questo movimento non si può contare: controlla tipo e importo.", tono: "attenzione" };
  if (campi.scelto === "tasca") {
    return {
      testo: "La banca non cambia: è un prestito all'operazione.",
      dettaglio: `${nomi.persona ?? "Chi l'ha pagata"} anticipa ${euro}: conta tra i soldi che ha messo nell'operazione e gli vanno restituiti.`,
      tono: "attenzione",
    };
  }
  if (effetto === 0) {
    return {
      testo: "La banca non cambia.",
      dettaglio: `${euro} escono da ${da} ed entrano ${nomi.arrivo ? `in «${nomi.arrivo}»` : "nel salvadanaio scelto"}.`,
      tono: "neutro",
    };
  }
  const banca = formatoEuro(effetto, { segno: true });
  return effetto > 0
    ? { testo: `In banca: ${banca}.`, dettaglio: `${da.charAt(0).toUpperCase()}${da.slice(1)} sale di ${euro}.`, tono: "positivo" }
    : { testo: `In banca: ${banca}.`, dettaglio: `${da.charAt(0).toUpperCase()}${da.slice(1)} scende di ${euro}.`, tono: "negativo" };
}

export function ModuloMovimento({ salvadanai, persone, iniziali, id, riga, torna, annulla, documento, abbinato = false }: ModuloMovimentoProps) {
  const [stato, invia, inAttesa] = useActionState(salvaMovimentoAzione, STATO_VUOTO);
  const valori: ValoriMovimento = { ...iniziali, ...stato.valori };
  const errori = stato.errori ?? {};
  // Quello che decide quali campi mostrare e che cosa dice il riquadro dell'effetto.
  const [tipo, setTipo] = useState(iniziali.tipo);
  const [salvadanaio, setSalvadanaio] = useState(iniziali.salvadanaio);
  const [verso, setVerso] = useState(iniziali.verso);
  const [pagamento, setPagamento] = useState(iniziali.pagamento);
  const [persona, setPersona] = useState(iniziali.persona);
  const [importo, setImporto] = useState(iniziali.importo);
  const [fileGrande, setFileGrande] = useState(false);

  const tipoScelto = TIPI_MOVIMENTO.find((t) => t === tipo);
  const da = salvadanai.find((s) => s.id === salvadanaio);
  const arrivo = verso && verso !== salvadanaio ? salvadanai.find((s) => s.id === verso) : undefined;
  const campi = campiPerTipo(
    tipoScelto,
    da?.tipo,
    PAGAMENTI.find((p) => p === pagamento),
  );
  const effetto = descriviEffetto(tipoScelto, leggiNumero(importo), campi, {
    da: da?.nome,
    arrivo: arrivo?.nome,
    persona: persone.find((p) => p.id === persona)?.nome,
  });

  // Per i tipi che non chiedono la persona, quella già scritta (l'impresa, l'acquirente) resta al
  // movimento: la conserva il server, e qui si dice, perché non sembri sparita.
  const controparte =
    id && iniziali.persona && !campi.persona && !campi.personaDelSalvadanaio ? (persone.find((p) => p.id === iniziali.persona)?.nome ?? null) : null;

  const scegliRadio = (imposta: (valore: string) => void, nome: string) => (evento: ChangeEvent<HTMLDivElement>) => {
    const bersaglio = evento.target;
    if (bersaglio instanceof HTMLInputElement && bersaglio.name === nome) imposta(bersaglio.value);
  };

  // Un file troppo grande non parte nemmeno: il server lo rifiuterebbe senza dire perché.
  function controllaFile(evento: FormEvent<HTMLFormElement>) {
    const campo = evento.currentTarget.elements.namedItem("file");
    const file = campo instanceof HTMLInputElement ? campo.files?.[0] : undefined;
    const troppo = file !== undefined && file.size > DIMENSIONE_MASSIMA_FILE;
    setFileGrande(troppo);
    if (troppo && campo instanceof HTMLInputElement) {
      evento.preventDefault();
      campo.focus();
    }
  }

  return (
    <form action={invia} onSubmit={controllaFile} noValidate className={stili.modulo}>
      {id ? <input type="hidden" name="id" value={id} /> : null}
      {riga ? <input type="hidden" name="riga" value={riga} /> : null}
      {torna ? <input type="hidden" name="torna" value={torna} /> : null}
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_MOVIMENTO} />

      {/* Dopo un invio con errori i campi ripartono dai valori mandati: anche le tendine, che il
          browser altrimenti riporterebbe alla prima scelta. */}
      <Pila spazio="sezioni" key={JSON.stringify(stato.valori ?? null)}>
        <Gruppo legenda="Che movimento è">
          {abbinato ? (
            <Avviso tipo="info" variante="striscia">
              È abbinato a una riga della banca: tipo e importo devono restare nello stesso verso della banca.
            </Avviso>
          ) : null}
          <div id={idCampo("tipo")} onChange={scegliRadio(setTipo, "tipo")}>
            <Scelta legenda="Tipo" nome="tipo" opzioni={OPZIONI_TIPI} valore={tipo} errore={errori.tipo} obbligatorio />
          </div>
        </Gruppo>

        <Gruppo legenda="Quando e quanto">
          <GrigliaCampi>
            <CampoData id={idCampo("data")} etichetta="Data" nome="data" defaultValue={valori.data} errore={errori.data} required />
            <CampoImporto
              id={idCampo("importo")}
              etichetta="Importo"
              nome="importo"
              larghezza="terzo"
              defaultValue={importo}
              onChange={(evento) => setImporto(evento.currentTarget.value)}
              errore={errori.importo}
              aiuto="Sempre positivo: il segno lo dà il tipo."
              required
            />
          </GrigliaCampi>
          <p className={stili.effetto} data-tono={effetto.tono}>
            <span className={stili.effettoTitolo}>{effetto.testo}</span>
            {effetto.dettaglio ? <span>{effetto.dettaglio}</span> : null}
          </p>
        </Gruppo>

        <Gruppo legenda="Di chi sono i soldi">
          <GrigliaCampi>
            <Selezione
              id={idCampo("salvadanaio")}
              etichetta={campi.etichettaSalvadanaio}
              nome="salvadanaio"
              aiuto={campi.aiutoSalvadanaio}
              opzioni={gruppiSalvadanai(salvadanai, { includi: [iniziali.salvadanaio] })}
              vuota="Scegli il salvadanaio"
              defaultValue={salvadanaio}
              onChange={(evento) => setSalvadanaio(evento.currentTarget.value)}
              errore={errori.salvadanaio}
              required
            />
            {campi.verso ? (
              <Selezione
                id={idCampo("verso")}
                etichetta="Verso quale salvadanaio"
                nome="verso"
                aiuto="Il salvadanaio in cui entrano i soldi."
                opzioni={gruppiSalvadanai(salvadanai, { includi: [iniziali.verso], escludi: salvadanaio })}
                vuota="Scegli il salvadanaio"
                defaultValue={arrivo ? verso : ""}
                onChange={(evento) => setVerso(evento.currentTarget.value)}
                errore={errori.verso}
                required
              />
            ) : null}
          </GrigliaCampi>
          {campi.pagamento ? (
            // La chiave cambia con le scelte possibili: il pallino giusto è sempre acceso.
            <div id={idCampo("pagamento")} onChange={scegliRadio(setPagamento, "pagamento")} key={campi.pagamento.map((o) => o.valore).join()}>
              <Scelta
                legenda={tipoScelto === "incasso" ? "Incassato?" : "Come è pagata"}
                nome="pagamento"
                opzioni={campi.pagamento}
                valore={campi.scelto}
                errore={errori.pagamento}
              />
            </div>
          ) : null}
          {campi.persona ? (
            <Selezione
              id={idCampo("persona")}
              etichetta={campi.persona.etichetta}
              nome="persona"
              aiuto={persone.length > 0 ? campi.persona.aiuto : "In rubrica non c'è nessun socio o investitore: aggiungi la categoria alla persona."}
              opzioni={persone.map((p) => ({ valore: p.id, etichetta: p.nome }))}
              vuota="Scegli la persona"
              defaultValue={persona}
              onChange={(evento) => setPersona(evento.currentTarget.value)}
              errore={errori.persona}
              required
            />
          ) : null}
          {campi.personaDelSalvadanaio ? <p className="piccolo grigio">La persona è quella del salvadanaio.</p> : null}
          {controparte ? <p className="piccolo grigio">Controparte: {controparte}. Resta collegata al movimento.</p> : null}
        </Gruppo>

        <Gruppo legenda="Che cosa è">
          <GrigliaCampi>
            <Campo
              id={idCampo("descrizione")}
              etichetta="Descrizione"
              nome="descrizione"
              defaultValue={valori.descrizione}
              errore={errori.descrizione}
              maxLength={300}
              aiuto="Come nell'estratto conto: «Bonifico del socio», «Fattura del notaio»."
              required
            />
            {campi.voce ? (
              <Selezione
                id={idCampo("voce")}
                etichetta="Voce"
                nome="voce"
                aiuto="Le stesse voci del Calcolo ROI: servono al consuntivo dell'operazione."
                opzioni={OPZIONI_VOCI}
                vuota="Scegli la voce"
                defaultValue={valori.voce}
                errore={errori.voce}
                required
              />
            ) : null}
            <AreaTesto id={idCampo("note")} etichetta="Note" nome="note" defaultValue={valori.note} errore={errori.note} maxLength={2000} righe={3} facoltativo />
          </GrigliaCampi>
        </Gruppo>

        <Gruppo
          legenda="Documento"
          descrizione="La ricevuta, la contabile o la fattura. Va nell'archivio dei documenti, con l'operazione o la persona del movimento, e la vedono solo gli interni."
        >
          {documento ? (
            <p className={stili.documentoAttuale}>
              <a href={`/documenti/${documento.id}/apri`}>Apri «{documento.titolo}»</a>
            </p>
          ) : null}
          <div id={idCampo("file")}>
            <CaricaFile
              nome="file"
              etichetta={documento ? "Sostituisci il documento" : "File"}
              aiuto="PDF o foto, fino a 4 MB."
              accetta=".pdf,image/*"
              errore={fileGrande ? "Il documento supera i 4 MB: scegline uno più leggero, per esempio un PDF compresso o una foto più piccola." : errori.file}
              facoltativo
            />
          </div>
          <GrigliaCampi>
            <Selezione
              id={idCampo("tipoDocumento")}
              etichetta="Tipo di documento"
              nome="tipoDocumento"
              opzioni={OPZIONI_DOCUMENTO}
              defaultValue={stato.valori?.tipoDocumento ?? "ricevuta"}
              errore={errori.tipoDocumento}
              larghezza="meta"
            />
          </GrigliaCampi>
        </Gruppo>
      </Pila>

      <BarraAzioni>
        <Pulsante href={annulla} variante="secondario">
          Annulla
        </Pulsante>
        {id ? null : (
          <Pulsante type="submit" name="dopo" value="nuovo" variante="secondario" disabled={inAttesa}>
            Salva e registra un altro
          </Pulsante>
        )}
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Salvataggio…" : id ? "Salva il movimento" : "Registra il movimento"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
