// La scheda di una fattura: righe, IVA e totali; cliente o fornitore, operazione e cantiere;
// scadenza e pagamento; per le emesse il controllo del file FatturaPA (sempre con le regole del
// generatore, con lo schema ufficiale a richiesta: ?controllo=schema), lo scaricamento del file e
// l'invio allo SDI (in sviluppo è una simulazione, e la pagina lo dice). Il comando principale è
// il passo successivo: emettere, inviare, chiedere l'esito, segnare il pagamento. Le azioni che
// non si annullano chiedono conferma. Solo interni.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { adesso, dataIso, formatoData, formatoEuro, formatoNumero, giorniTra } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { NATURE, TIPI_DOCUMENTO, type Natura } from "@/server/fatturapa";
import { messaggioDa } from "@/server/moduli/azioni";
import { controlloFatturaPA, schedaFattura, servizioSdi, type ControlloFatturaPA, type RigaDettaglio } from "@/server/moduli/fatture";
import {
  AreaTesto,
  Assente,
  Avviso,
  CampoData,
  Colonne,
  Data,
  DataRelativa,
  Dato,
  Dialogo,
  ElencoDati,
  EtichettaStato,
  EtichettaStima,
  Importo,
  IntestazionePagina,
  Numero,
  parametro,
  Pila,
  Pulsante,
  Riquadro,
  Sezione,
  Tabella,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Storico } from "../../_parti/Storico";
import {
  aggiornaEsitoAzione,
  annullaFatturaAzione,
  eliminaFatturaAzione,
  emettiFatturaAzione,
  inviaSdiAzione,
  preparaFileAzione,
  riportaInBozzaAzione,
  salvaNotaAzione,
  segnaPagataAzione,
  togliPagamentoAzione,
} from "../azioni";
import { eAperta, NOMI_DIREZIONI, NOMI_SOCIETA, NOMI_STATI_SDI, NOMI_STORICO_FATTURA, nomeStato, PERCORSO_FATTURE, TONI_STATI } from "../tipi";
import stili from "../fatture.module.css";

export const metadata: Metadata = { title: "Fattura" };

const COLONNE_RIGHE: Colonna<RigaDettaglio>[] = [
  { chiave: "descrizione", titolo: "Descrizione", principale: true, cella: (r) => <span className={stili.preformattato}>{r.descrizione}</span> },
  {
    chiave: "quantita",
    titolo: "Quantità",
    tipo: "numero",
    larghezza: "stretta",
    cella: (r) => <Numero valore={r.quantita} decimali={3} unita={r.unita_misura ?? undefined} />,
  },
  { chiave: "prezzo", titolo: "Prezzo", tipo: "numero", cella: (r) => <Importo valore={r.prezzo_unitario} /> },
  {
    chiave: "iva",
    titolo: "IVA",
    larghezza: "stretta",
    cella: (r) => (r.natura ? <span title={NATURE[r.natura as Natura] ?? r.natura}>{r.natura}</span> : `${formatoNumero(r.aliquota_iva, { decimali: 2 })}%`),
  },
  { chiave: "importo", titolo: "Importo", tipo: "numero", cella: (r) => <Importo valore={r.importo} /> },
];

/** Un comando che si fa con un clic, senza conferma: un modulo con il solo id della fattura. */
function Comando({ azione, fattura, children, variante = "secondario" }: { azione: (dati: FormData) => Promise<void>; fattura: string; children: string; variante?: "principale" | "secondario" }) {
  return (
    <form action={azione} className={stili.comando}>
      <input type="hidden" name="fattura" value={fattura} />
      <Pulsante type="submit" variante={variante}>
        {children}
      </Pulsante>
    </form>
  );
}

export default async function PaginaFattura({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const [{ id }, parametri] = await Promise.all([params, searchParams]);
  const f = await schedaFattura(utente, id);
  if (!f) notFound();

  const oggi = dataIso(adesso());
  const attiva = f.direzione === "attiva";
  const indirizzo = `${PERCORSO_FATTURE}/${f.id}`;
  const conSchema = parametro(parametri, "controllo") === "schema";

  // Il controllo del file serve finché la fattura non è partita: bozza, emessa, scartata.
  let controllo: ControlloFatturaPA | null = null;
  let erroreControllo: string | null = null;
  if (attiva && (f.stato === "bozza" || f.stato === "emessa" || f.stato === "scartata")) {
    try {
      controllo = await controlloFatturaPA(utente, f.id, { schema: conSchema });
    } catch (errore) {
      erroreControllo = messaggioDa(errore);
    }
  }
  const sdi = servizioSdi();

  const modificabile = attiva ? f.stato === "bozza" || f.stato === "scartata" : f.stato === "bozza" || f.stato === "ricevuta";
  const emettibile = attiva && f.stato === "bozza" && controllo !== null && controllo.errori.length === 0;
  const inviabile = attiva && ((f.stato === "emessa" && !f.sdi_identificativo) || f.stato === "scartata");
  const daChiedereEsito = attiva && Boolean(f.sdi_identificativo) && f.stato === "inviata";
  const pagabile = attiva ? ["emessa", "inviata", "consegnata"].includes(f.stato) : f.stato === "ricevuta";
  const conFile = attiva && f.stato !== "bozza" && f.stato !== "annullata";
  const riportabile = attiva && f.stato === "emessa" && !f.sdi_identificativo;
  const annullabile = attiva ? f.stato === "bozza" || f.stato === "scartata" || (f.stato === "emessa" && !f.sdi_identificativo) : f.stato === "bozza" || f.stato === "ricevuta";
  const eliminabile = attiva ? f.stato === "bozza" : f.stato !== "pagata";
  const scaduta = eAperta(f.stato) && f.scadenza !== null && f.scadenza < oggi;
  const numeroMostrato = f.stato === "bozza" ? "Bozza" : f.numero;
  const k = f.controparte;
  // Cliente privato senza partita IVA: nel file va il suo codice fiscale, che legge solo
  // l'amministratore. Agli altri niente file né invio: la rotta e l'invio li rifiuterebbero.
  const soloAmministratore = attiva && !k.partita_iva && !utente.eAdmin;
  const scaricabile = conFile && Boolean(f.sdi_progressivo) && !soloAmministratore;
  // Scartata ma senza i motivi: l'intermediario non ha dato le ricevute subito, si chiedono.
  const ricevuteDaChiedere = attiva && f.stato === "scartata" && Boolean(f.sdi_identificativo) && !f.sdi_messaggio;

  const dialogoPagamento = (
    <Dialogo
      titolo={attiva ? "Segnare la fattura incassata?" : "Segnare la fattura pagata?"}
      apri={{ etichetta: attiva ? "Segna incassata" : "Segna pagata", variante: "principale" }}
      descrizione={`Il giorno in cui ${attiva ? "sono arrivati" : "sono partiti"} i ${formatoEuro(f.totale - f.ritenuta)}.`}
      azioni={
        <Pulsante type="submit" form="segna-pagata">
          Segna
        </Pulsante>
      }
    >
      <form id="segna-pagata" action={segnaPagataAzione}>
        <input type="hidden" name="fattura" value={f.id} />
        <CampoData etichetta="Data del pagamento" nome="data" defaultValue={oggi} max={oggi} required />
      </form>
    </Dialogo>
  );

  let azionePrincipale: ReactNode = null;
  let pagamentoInTesta = false;
  if (attiva && f.stato === "bozza") {
    azionePrincipale = emettibile ? (
      <Dialogo
        titolo={`Emettere la fattura con il numero ${controllo?.numero ?? ""}?`}
        apri={{ etichetta: "Emetti la fattura", variante: "principale" }}
        descrizione={`Prende il numero ${controllo?.numero ?? ""} con la data ${formatoData(f.data)}. Poi non si modifica più: si può solo riportare in bozza finché non parte ed è l'ultima della serie.`}
        azioni={
          <Pulsante type="submit" form="emetti">
            Emetti
          </Pulsante>
        }
      >
        <form id="emetti" action={emettiFatturaAzione}>
          <input type="hidden" name="fattura" value={f.id} />
        </form>
        {f.data > oggi ? <Avviso tipo="attenzione">La data è nel futuro: lo SDI la scarterebbe. Correggila prima.</Avviso> : null}
      </Dialogo>
    ) : (
      <Pulsante href={`${indirizzo}/modifica`}>Correggi la bozza</Pulsante>
    );
  } else if (inviabile && sdi.disponibile && !soloAmministratore) {
    azionePrincipale = (
      <Dialogo
        titolo={`Inviare allo SDI la fattura ${f.numero}?`}
        apri={{ etichetta: sdi.simulato ? "Invia allo SDI (simulato)" : "Invia allo SDI", variante: "principale" }}
        descrizione={
          sdi.simulato
            ? "È una simulazione: non parte niente e nessuno la riceve. Lo SDI finto risponde come quello vero."
            : `Parte davvero verso ${k.nome}, tramite ${sdi.nome}. Prima il file si controlla con lo schema ufficiale.`
        }
        azioni={
          <Pulsante type="submit" form="invia-sdi">
            Invia
          </Pulsante>
        }
      >
        <form id="invia-sdi" action={inviaSdiAzione}>
          <input type="hidden" name="fattura" value={f.id} />
        </form>
      </Dialogo>
    );
  } else if (daChiedereEsito && sdi.disponibile) {
    azionePrincipale = (
      <Comando azione={aggiornaEsitoAzione} fattura={f.id} variante="principale">
        Controlla l&apos;esito
      </Comando>
    );
  } else if (pagabile) {
    azionePrincipale = dialogoPagamento;
    pagamentoInTesta = true;
  }

  return (
    <>
      <IntestazionePagina
        titolo={f.stato === "bozza" ? `Bozza di fattura per ${k.nome}` : `Fattura ${f.numero}`}
        sopratitolo={
          <>
            {NOMI_DIREZIONI[f.direzione]} · {NOMI_SOCIETA[f.societa]} ·{" "}
            <EtichettaStato tono={TONI_STATI[f.stato]}>{nomeStato(f.stato, f.direzione)}</EtichettaStato>
          </>
        }
        sottotitolo={`${attiva ? "A" : "Da"} ${k.nome}, del ${formatoData(f.data)}, ${formatoEuro(f.totale)}`}
        briciole={[{ etichetta: "Documenti" }, { etichetta: "Fatture", href: PERCORSO_FATTURE }]}
        azioni={
          <>
            {modificabile ? (
              <Pulsante href={`${indirizzo}/modifica`} variante="secondario" icona="matita">
                Modifica
              </Pulsante>
            ) : null}
            {scaricabile ? (
              <a href={`${indirizzo}/xml`} className={stili.scarica}>
                Scarica il file XML
              </a>
            ) : null}
          </>
        }
        azionePrincipale={azionePrincipale}
      />

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {f.stato === "scartata" ? (
          <Avviso
            tipo="errore"
            titolo="Lo SDI l'ha scartata"
            azioni={
              <Pulsante href={`${indirizzo}/modifica`} variante="secondario" dimensione="piccolo">
                Correggi
              </Pulsante>
            }
          >
            Correggila e inviala di nuovo: numero, società e data restano gli stessi, il file prende un progressivo nuovo.
            {f.sdi_messaggio ? <span className={`${stili.preformattato} ${stili.messaggioSdi}`}>{f.sdi_messaggio}</span> : null}
          </Avviso>
        ) : null}
        {scaduta && f.scadenza ? (
          <Avviso tipo="attenzione" titolo={`Scaduta da ${giorniTra(f.scadenza, oggi)} giorni`}>
            {attiva ? "Il cliente non ha ancora pagato: sollecitalo, o segnala incassata se i soldi sono arrivati." : "Da pagare: è oltre la scadenza."}
          </Avviso>
        ) : null}
        {controllo?.societaDiEsempio ? (
          <Avviso tipo="attenzione" titolo="I dati della società sono di esempio">
            Denominazione, partita IVA e IBAN di {NOMI_SOCIETA[f.societa]} nei parametri sono finti: il file si controlla e l&apos;invio simulato funziona, ma
            l&apos;invio vero è bloccato finché l&apos;amministratore non li sostituisce in Impostazioni, Parametri.
          </Avviso>
        ) : null}
        {erroreControllo ? <Avviso tipo="errore" titolo={erroreControllo} /> : null}

        <Colonne schema="2-1">
          <Pila spazio="sezioni">
            <Sezione titolo="Righe" descrizione={f.righe.length === 1 ? "Una riga." : `${f.righe.length} righe.`}>
              <Tabella
                didascalia="Righe della fattura"
                colonne={COLONNE_RIGHE}
                righe={f.righe}
                chiave={(r) => r.id}
                totali={{ importo: <Importo valore={f.imponibile} /> }}
                etichettaTotali="Imponibile"
                densa
              />
            </Sezione>

            <Sezione titolo="IVA e totali" descrizione="Calcolati come nel file FatturaPA: l'IVA una volta per ogni aliquota, sul totale delle sue righe.">
              <ElencoDati>
                {f.riepiloghi.map((g) => (
                  <Dato
                    key={`${g.aliquota}|${g.natura ?? ""}|${g.riferimentoNormativo ?? ""}`}
                    termine={
                      g.natura
                        ? `Senza IVA, ${g.natura}: ${NATURE[g.natura as Natura] ?? ""}`
                        : `IVA ${formatoNumero(g.aliquota, { decimali: 2 })}% su ${formatoEuro(g.imponibile)}`
                    }
                    nota={g.riferimentoNormativo ?? undefined}
                    numero
                  >
                    <Importo valore={g.imposta} />
                  </Dato>
                ))}
                <Dato termine="Imponibile" numero>
                  <Importo valore={f.imponibile} />
                </Dato>
                <Dato termine="IVA" numero nota={<EtichettaStima />}>
                  <Importo valore={f.iva} />
                </Dato>
                <Dato termine="Totale" numero totale>
                  <Importo valore={f.totale} />
                </Dato>
                {f.ritenuta > 0 ? (
                  <>
                    <Dato termine="Ritenuta d'acconto" numero nota="La versiamo noi al fisco, al posto del fornitore.">
                      <Importo valore={-f.ritenuta} />
                    </Dato>
                    <Dato termine={attiva ? "Netto da incassare" : "Netto da pagare"} numero totale>
                      <Importo valore={f.totale - f.ritenuta} />
                    </Dato>
                  </>
                ) : null}
              </ElencoDati>
            </Sezione>
          </Pila>

          <Riquadro titolo="Dati">
            <ElencoDati>
              <Dato termine="Numero" nota={f.stato === "bozza" ? "Il numero vero lo prende quando la emetti." : undefined}>
                {f.stato === "bozza" ? <Assente /> : f.numero}
              </Dato>
              <Dato termine="Data">
                <Data valore={f.data} />
              </Dato>
              <Dato termine="Tipo">{TIPI_DOCUMENTO[f.tipo_documento as keyof typeof TIPI_DOCUMENTO] ?? f.tipo_documento}</Dato>
              <Dato termine="Società">{NOMI_SOCIETA[f.societa]}</Dato>
              <Dato
                termine={attiva ? "Cliente" : "Fornitore"}
                nota={[
                  k.partita_iva ? `P.IVA ${k.partita_iva}` : k.tipo === "persona" ? "Privato, senza partita IVA" : "Senza partita IVA",
                  attiva ? (k.codice_destinatario ? `codice destinatario ${k.codice_destinatario}` : k.pec ? `PEC ${k.pec}` : "senza codice destinatario né PEC") : null,
                  attiva && !k.partita_iva ? (k.ha_codice_fiscale ? "codice fiscale tra i dati riservati" : "manca il codice fiscale") : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              >
                <Link href={`/rubrica/${k.id}`}>{k.nome}</Link>
              </Dato>
              {f.operazione_id ? (
                <Dato termine="Operazione">
                  <Link href={`/operazioni/${f.operazione_id}`} className={stili.forte}>
                    {f.operazione_codice}
                  </Link>{" "}
                  {f.operazione_nome}
                </Dato>
              ) : null}
              {f.cantiere_id ? (
                <Dato termine="Cantiere">
                  <Link href={`/cantieri/${f.cantiere_id}`} className={stili.forte}>
                    {f.cantiere_codice}
                  </Link>{" "}
                  {f.cantiere_nome}
                </Dato>
              ) : null}
              {f.descrizione ? <Dato termine="Causale">{f.descrizione}</Dato> : null}
              <Dato termine="Scadenza">
                {f.scadenza ? eAperta(f.stato) ? <DataRelativa valore={f.scadenza} tipo="scadenza" /> : <Data valore={f.scadenza} /> : <Assente />}
              </Dato>
              {f.pagata_il ? (
                <Dato termine={attiva ? "Incassata il" : "Pagata il"}>
                  <Data valore={f.pagata_il} />
                </Dato>
              ) : null}
            </ElencoDati>
          </Riquadro>
        </Colonne>

        {attiva ? (
          <Sezione titolo="File FatturaPA e SDI" id="sdi">
            <Pila>
              {!sdi.disponibile ? (
                <Avviso tipo="attenzione" titolo="L'invio allo SDI non è disponibile">
                  {sdi.messaggio}
                </Avviso>
              ) : sdi.simulato ? (
                <Avviso tipo="info" titolo="Invio simulato">
                  Siamo in sviluppo: nessuna fattura parte davvero. Lo SDI finto risponde come quello vero (la consegna arriva dopo circa un minuto: poi usa
                  «Controlla l&apos;esito»).
                </Avviso>
              ) : null}

              {soloAmministratore && conFile ? (
                <Avviso tipo="info" titolo={inviabile ? "Scaricare e inviare questa fattura tocca all'amministratore" : "Il file lo scarica l'amministratore"}>
                  {k.nome} è un privato senza partita IVA: nel file va il suo codice fiscale, che legge solo l&apos;amministratore.
                </Avviso>
              ) : null}

              {controllo ? <ControlloFile controllo={controllo} conSchema={conSchema} indirizzo={indirizzo} bozza={f.stato === "bozza"} /> : null}

              <ElencoDati colonne={2}>
                <Dato termine="Stato dell'invio">{f.sdi_stato ? (NOMI_STATI_SDI[f.sdi_stato] ?? f.sdi_stato) : "Non ancora inviata"}</Dato>
                <Dato termine="Ultimo aggiornamento">{f.sdi_aggiornato_il ? <Data valore={f.sdi_aggiornato_il} formato="data-ora" /> : <Assente />}</Dato>
                <Dato termine="Identificativo SDI">{f.sdi_identificativo ?? <Assente />}</Dato>
                <Dato termine="Progressivo d'invio" nota="Dà il nome al file; cambia a ogni nuovo invio dopo uno scarto.">
                  {f.sdi_progressivo ?? <Assente />}
                </Dato>
                {f.sdi_messaggio ? (
                  <Dato termine="Ricevute dello SDI" largo>
                    <span className={stili.preformattato}>{f.sdi_messaggio}</span>
                  </Dato>
                ) : null}
              </ElencoDati>

              <div className={stili.comandi}>
                {scaricabile ? (
                  <a href={`${indirizzo}/xml`} className={stili.scarica}>
                    Scarica il file XML
                  </a>
                ) : null}
                {conFile && !f.sdi_progressivo ? (
                  <Comando azione={preparaFileAzione} fattura={f.id}>
                    Prepara il file
                  </Comando>
                ) : null}
                {(ricevuteDaChiedere || (daChiedereEsito && azionePrincipale === null)) && sdi.disponibile ? (
                  <Comando azione={aggiornaEsitoAzione} fattura={f.id}>
                    Controlla l&apos;esito
                  </Comando>
                ) : null}
              </div>
            </Pila>
          </Sezione>
        ) : null}

        <Sezione titolo="Pagamento" id="pagamento">
          <Pila>
            <p className={stili.testo}>
              {f.stato === "pagata" && f.pagata_il
                ? `${attiva ? "Incassata" : "Pagata"} il ${formatoData(f.pagata_il)}: ${formatoEuro(f.totale - f.ritenuta)}.`
                : eAperta(f.stato)
                  ? `${attiva ? "Da incassare" : "Da pagare"}: ${formatoEuro(f.totale - f.ritenuta)}${f.scadenza ? `, entro il ${formatoData(f.scadenza)}` : ", senza scadenza"}.`
                  : f.stato === "bozza"
                    ? "Si incassa dopo l'emissione."
                    : "Annullata: niente da pagare."}
            </p>
            <div className={stili.comandi}>
              {pagabile && !pagamentoInTesta ? dialogoPagamento : null}
              {f.stato === "pagata" ? (
                <Dialogo
                  titolo="Togliere il pagamento?"
                  apri={{ etichetta: "Togli il pagamento", variante: "secondario" }}
                  descrizione="Per un pagamento segnato per errore: la fattura torna da pagare, come prima."
                  azioni={
                    <Pulsante type="submit" form="togli-pagamento" variante="pericolo">
                      Togli il pagamento
                    </Pulsante>
                  }
                >
                  <form id="togli-pagamento" action={togliPagamentoAzione}>
                    <input type="hidden" name="fattura" value={f.id} />
                  </form>
                </Dialogo>
              ) : null}
            </div>
          </Pila>
        </Sezione>

        <Sezione titolo="Nota interna" id="nota" descrizione="Solo per noi: il cliente non la vede e non va nel file.">
          <form action={salvaNotaAzione} className={stili.modulo}>
            <input type="hidden" name="fattura" value={f.id} />
            <AreaTesto etichetta="Nota" nome="nota" defaultValue={f.note ?? ""} maxLength={2000} righe={3} facoltativo />
            <div>
              <Pulsante type="submit" variante="secondario">
                Salva la nota
              </Pulsante>
            </div>
          </form>
        </Sezione>

        <Sezione titolo="Documenti">
          {f.xml_documento_id || f.pdf_documento_id || f.movimento_id ? (
            <ul className={stili.elenco}>
              {f.xml_documento_id ? (
                <li>
                  <Link href={`/documenti/${f.xml_documento_id}`}>Il file FatturaPA inviato</Link>, nell&apos;archivio dei documenti
                </li>
              ) : null}
              {f.pdf_documento_id ? (
                <li>
                  <Link href={`/documenti/${f.pdf_documento_id}`}>La copia in PDF</Link>
                </li>
              ) : null}
              {f.movimento_id ? (
                <li>
                  <Link href={`/cassa/${f.movimento_id}`}>Il movimento di cassa</Link> del pagamento
                </li>
              ) : null}
            </ul>
          ) : (
            <p className={stili.nota}>{attiva ? "Il file inviato allo SDI finisce qui, e nell'archivio dei documenti, da solo." : "Nessun file collegato."}</p>
          )}
        </Sezione>

        {riportabile || annullabile || eliminabile ? (
          <Sezione titolo="Altre azioni">
            <div className={stili.comandi}>
              {riportabile ? (
                <Dialogo
                  titolo="Riportare la fattura in bozza?"
                  apri={{ etichetta: "Riporta in bozza", variante: "secondario" }}
                  descrizione={`Il numero ${f.numero} torna libero. Si può solo se è l'ultima emessa della serie e non è mai partita.`}
                  azioni={
                    <Pulsante type="submit" form="riporta-bozza">
                      Riporta in bozza
                    </Pulsante>
                  }
                >
                  <form id="riporta-bozza" action={riportaInBozzaAzione}>
                    <input type="hidden" name="fattura" value={f.id} />
                  </form>
                </Dialogo>
              ) : null}
              {annullabile && f.stato !== "bozza" ? (
                <Dialogo
                  titolo={`Annullare la fattura ${numeroMostrato}?`}
                  apri={{ etichetta: "Annulla la fattura", variante: "pericolo" }}
                  descrizione={
                    attiva
                      ? "Resta nell'elenco, segnata annullata, e il suo numero non si riusa. Si fa solo se non è mai arrivata al cliente."
                      : "Resta nell'elenco, segnata annullata: non compare più tra quelle da pagare."
                  }
                  azioni={
                    <Pulsante type="submit" form="annulla-fattura" variante="pericolo">
                      Annulla la fattura
                    </Pulsante>
                  }
                >
                  <form id="annulla-fattura" action={annullaFatturaAzione}>
                    <input type="hidden" name="fattura" value={f.id} />
                  </form>
                </Dialogo>
              ) : null}
              {eliminabile ? (
                <Dialogo
                  titolo={attiva ? "Eliminare la bozza?" : `Eliminare la fattura ricevuta ${f.numero}?`}
                  apri={{ etichetta: attiva ? "Elimina la bozza" : "Elimina", variante: "pericolo" }}
                  descrizione="Sparisce con le sue righe e non si recupera. Resta solo nel registro attività."
                  azioni={
                    <Pulsante type="submit" form="elimina-fattura" variante="pericolo">
                      Elimina definitivamente
                    </Pulsante>
                  }
                >
                  <form id="elimina-fattura" action={eliminaFatturaAzione}>
                    <input type="hidden" name="fattura" value={f.id} />
                  </form>
                </Dialogo>
              ) : null}
            </div>
          </Sezione>
        ) : null}

        <Storico utente={utente} tabella={["fatture", "fatture_interne"]} rigaId={f.id} nomi={NOMI_STORICO_FATTURA} />
      </div>
    </>
  );
}

/** Il controllo del file FatturaPA: errori che bloccano, avvisi, e lo schema ufficiale a richiesta. */
function ControlloFile({ controllo, conSchema, indirizzo, bozza }: { controllo: ControlloFatturaPA; conSchema: boolean; indirizzo: string; bozza: boolean }) {
  const { errori, avvisi, cliente, schema } = controllo;
  return (
    <Pila spazio="stretto">
      {errori.length > 0 ? (
        <Avviso
          tipo="errore"
          titolo={bozza ? "Da correggere prima di emetterla" : "Da correggere prima di inviarla"}
          azioni={
            bozza ? (
              <Pulsante href={`${indirizzo}/modifica`} variante="secondario" dimensione="piccolo">
                Correggi
              </Pulsante>
            ) : null
          }
        >
          <ul className={stili.elenco}>
            {errori.map((e) => (
              <li key={`${e.campo}-${e.messaggio}`}>{e.messaggio}</li>
            ))}
          </ul>
        </Avviso>
      ) : (
        <Avviso tipo="successo" titolo="Le regole della fattura elettronica sono rispettate" />
      )}
      {avvisi.length > 0 ? (
        <Avviso tipo="attenzione" titolo="Da guardare">
          <ul className={stili.elenco}>
            {avvisi.map((a) => (
              <li key={`${a.campo}-${a.messaggio}`}>{a.messaggio}</li>
            ))}
          </ul>
        </Avviso>
      ) : null}
      {cliente.nome && cliente.cognome ? (
        <p className={stili.nota}>
          Nel file il cliente è una persona: nome «{cliente.nome}», cognome «{cliente.cognome}». Se è diviso male, scrivilo in rubrica come «Nome
          Cognome».
        </p>
      ) : null}
      {controllo.conSegnaposto ? (
        <p className={stili.nota}>
          Il controllo usa un codice fiscale di prova al posto di quello del cliente, che legge solo l&apos;amministratore: nel file scaricato o inviato va
          quello vero.
        </p>
      ) : null}
      {schema ? (
        schema.valida ? (
          <Avviso tipo="successo" titolo={`Il file supera il controllo con lo schema ${schema.ufficiale ? "ufficiale" : "di riserva"}${schema.versione ? ` (versione ${schema.versione})` : ""}`} />
        ) : (
          <Avviso tipo="errore" titolo="Il file non supera il controllo con lo schema">
            <ul className={stili.elenco}>
              {schema.errori.slice(0, 10).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Avviso>
        )
      ) : errori.length === 0 && !conSchema ? (
        <p className={stili.nota}>
          <Link href={`${indirizzo}?controllo=schema#sdi`}>Controlla anche con lo schema ufficiale</Link> (lo si fa comunque prima di ogni scaricamento e invio).
        </p>
      ) : null}
    </Pila>
  );
}
