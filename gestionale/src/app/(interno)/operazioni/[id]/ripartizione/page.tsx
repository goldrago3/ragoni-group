// «Ripartizione»: il prospetto di chiusura. Prima rientrano i capitali (i prestiti con gli
// interessi e le spese pagate di tasca per primi), poi si divide l'utile per quote, con il
// compenso di gestione delle operazioni «per conto» (motore dei conti). Si calcola adesso dal
// libro cassa (o con una cassa scritta a mano), si salva come versione in bozza, si approva a
// operazione chiusa (l'approvazione la annulla solo l'amministratore) e si stampa.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { adesso, dataIso, leggiNumero } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { prospettoRipartizione, ripartizioniSalvate, testataOperazione, type RipartizioneSalvata } from "@/server/moduli/operazioni";
import {
  Avviso,
  CampoImporto,
  Data,
  Dialogo,
  EtichettaStato,
  GrigliaCampi,
  Importo,
  Pila,
  Pulsante,
  Riquadro,
  Sezione,
  Tabella,
  Vuoto,
  parametro,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { Prospetto, ProspettoStampa } from "../../_parti/Prospetto";
import { PulsanteStampa } from "../../_parti/PulsanteStampa";
import { Testata } from "../../_parti/Testata";
import { annullaApprovazioneAzione, approvaRipartizioneAzione, eliminaRipartizioneAzione, salvaRipartizioneAzione } from "../../azioni";
import { eUuid, leggiProspetto, PREFISSO_TASCA, prospettoDaSalvare, siSalvaIlProspetto, testoImporto } from "../../valori";
import stili from "../../operazioni.module.css";

export const metadata: Metadata = { title: "Prospetto di ripartizione" };

const NOMI_STATI_VERSIONE: Record<RipartizioneSalvata["stato"], string> = { bozza: "Bozza", approvata: "Approvata" };

function colonneVersioni(): readonly Colonna<RipartizioneSalvata>[] {
  return [
    { chiave: "versione", titolo: "Versione", principale: true, cella: (v) => `Versione ${v.versione}` },
    {
      chiave: "stato",
      titolo: "Stato",
      telefono: "testa",
      cella: (v) => <EtichettaStato tono={v.stato === "approvata" ? "positivo" : "neutro"}>{NOMI_STATI_VERSIONE[v.stato]}</EtichettaStato>,
    },
    {
      chiave: "creata",
      titolo: "Salvata",
      cella: (v) => (
        <>
          <Data valore={v.creatoIl} />
          {v.creatoDa ? <span className="grigio piccolo"> da {v.creatoDa}</span> : null}
        </>
      ),
    },
    { chiave: "ricavi", titolo: "Ricavi", tipo: "numero", telefono: "nascondi", cella: (v) => <Importo valore={v.ricavi} decimali={0} /> },
    { chiave: "costi", titolo: "Costi", tipo: "numero", telefono: "nascondi", cella: (v) => <Importo valore={v.costi} decimali={0} /> },
    { chiave: "utile", titolo: "Utile", tipo: "numero", cella: (v) => <Importo valore={v.utile} decimali={0} /> },
  ];
}

/** Un comando su una versione, con conferma: approva, annulla l'approvazione, elimina. */
function ComandoVersione({
  id,
  versione,
  azione,
  etichetta,
  titolo,
  descrizione,
  variante,
}: {
  id: string;
  versione: RipartizioneSalvata;
  azione: (dati: FormData) => Promise<void>;
  etichetta: string;
  titolo: string;
  descrizione: string;
  variante: "principale" | "secondario" | "pericolo";
}) {
  const modulo = `${etichetta.replace(/\W+/g, "-").toLowerCase()}-${versione.id}`;
  return (
    <Dialogo
      titolo={titolo}
      descrizione={descrizione}
      apri={{ etichetta, variante: variante === "principale" ? "principale" : variante === "pericolo" ? "filo" : "secondario" }}
      azioni={
        <Pulsante type="submit" form={modulo} variante={variante === "pericolo" ? "pericolo" : "principale"}>
          {etichetta}
        </Pulsante>
      }
    >
      <form id={modulo} action={azione}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="ripartizione" value={versione.id} />
      </form>
    </Dialogo>
  );
}

export default async function PaginaRipartizione({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  if (!eUuid(id)) notFound();
  const scheda = await testataOperazione(utente, id);
  if (!scheda) notFound();

  const testoCassa = parametro(parametri, "cassa");
  const cassaLetta = testoCassa ? leggiNumero(testoCassa) : null;
  const cassaScritta = cassaLetta !== null && Math.abs(cassaLetta) <= 1_000_000_000 ? Math.round(cassaLetta * 100) / 100 : null;
  const testoVersione = parametro(parametri, "versione");
  const numeroVersione = testoVersione && /^\d{1,6}$/.test(testoVersione) ? Number(testoVersione) : null;

  const [dati, salvate] = await Promise.all([prospettoRipartizione(utente, id, cassaScritta), ripartizioniSalvate(utente, id)]);
  if (!dati) notFound();
  const oggi = dataIso(adesso());

  // Dalla riga del prospetto alla scheda della persona: le posizioni e le spese di tasca.
  const contatti = new Map<string, string>();
  for (const p of dati.rendiconto.posizioni) contatti.set(p.posizione.id, p.posizione.contattoId);
  for (const p of dati.cassa.prestitiDiTasca) contatti.set(`${PREFISSO_TASCA}${p.contattoId}`, p.contattoId);

  const scelta = numeroVersione !== null ? (salvate.find((v) => v.versione === numeroVersione) ?? null) : null;
  const adessoCalcolato = leggiProspetto(
    prospettoDaSalvare(dati.calcolo, {
      libro: dati.cassa.libro,
      prestitiDiTasca: dati.cassa.prestitiDiTasca,
      parametriEsempio: dati.parametri.impostaDiEsempio,
      calcolatoIl: new Date().toISOString(),
    }),
  );
  const contornoAdesso = { ricavi: dati.calcolo.ricavi, costi: dati.calcolo.costi, utile: dati.calcolo.utileOperazione };
  const erroriAdesso = dati.calcolo.risultato?.controlli.filter((c) => c.livello === "errore") ?? [];
  const salvabile = siSalvaIlProspetto(scheda.stato) && dati.cassa.libro !== null && dati.calcolo.risultato !== null && erroriAdesso.length === 0 && dati.calcolo.risultato.righe.length > 0;
  const prossima = (salvate[0]?.versione ?? 0) + 1;

  const versioni = (
    <Sezione titolo="Versioni salvate" descrizione="Ogni salvataggio è una versione nuova: quella approvata vale per i pagamenti.">
      <Tabella
        didascalia={`Versioni del prospetto di ${scheda.codice}`}
        colonne={colonneVersioni()}
        righe={salvate}
        chiave={(v) => v.id}
        collegamento={(v) => `/operazioni/${id}/ripartizione?versione=${v.versione}`}
        vuoto={<Vuoto titolo="Nessuna versione salvata" compatto>Il prospetto si salva quando l&apos;operazione è in vendita o chiusa.</Vuoto>}
      />
    </Sezione>
  );

  // Una versione salvata, con i suoi comandi.
  if (numeroVersione !== null) {
    if (!scelta) {
      return (
        <>
          <Testata scheda={scheda} sezione="ripartizione" oggi={oggi} azionePrincipale={null} />
          <Pila spazio="sezioni">
            <Vuoto titolo={`La versione ${numeroVersione} non c'è`} azione={<Pulsante href={`/operazioni/${id}/ripartizione`}>Torna al prospetto</Pulsante>}>
              Forse è stata eliminata.
            </Vuoto>
            {versioni}
          </Pila>
        </>
      );
    }
    const p = leggiProspetto(scelta.prospetto);
    const contorno = { ricavi: scelta.ricavi, costi: scelta.costi, utile: scelta.utile };
    const erroriSalvati = p.risultato?.controlli.filter((c) => c.livello === "errore") ?? [];
    const altraApprovata = scheda.versioneApprovata !== null && scheda.versioneApprovata !== scelta.versione ? scheda.versioneApprovata : null;
    const motivoNonApprovabile =
      scheda.stato !== "chiusa"
        ? "Si approva a operazione chiusa."
        : altraApprovata !== null
          ? `È già approvata la versione ${altraApprovata}: per approvare questa l'amministratore deve prima annullare quell'approvazione.`
          : p.coerente === false || !p.risultato
            ? "Il motore dei conti oggi dà un risultato diverso: ricalcola e salva una nuova versione."
            : erroriSalvati.length > 0
              ? "Il prospetto ha errori: correggi i dati e salva una nuova versione."
              : null;

    return (
      <>
        <Testata scheda={scheda} sezione="ripartizione" oggi={oggi} azionePrincipale={<PulsanteStampa etichetta="Stampa il prospetto" />} />
        <div data-solo-schermo="">
          <Pila spazio="sezioni">
            <MessaggioFlash parametri={parametri} />
            <Riquadro
              titolo={
                <>
                  Versione {scelta.versione}{" "}
                  <EtichettaStato tono={scelta.stato === "approvata" ? "positivo" : "neutro"}>{NOMI_STATI_VERSIONE[scelta.stato]}</EtichettaStato>
                </>
              }
              azioni={
                <Pulsante href={`/operazioni/${id}/ripartizione`} variante="filo" icona="sinistra">
                  Calcolo di oggi
                </Pulsante>
              }
              piede={
                <div className={stili.comandi}>
                  {scelta.stato === "bozza" && motivoNonApprovabile === null ? (
                    <ComandoVersione
                      id={id}
                      versione={scelta}
                      azione={approvaRipartizioneAzione}
                      etichetta="Approva"
                      titolo={`Approvare la versione ${scelta.versione}?`}
                      descrizione="Diventa il prospetto che vale per i pagamenti e non si modifica più: solo l'amministratore può annullare l'approvazione."
                      variante="principale"
                    />
                  ) : null}
                  {scelta.stato === "approvata" && utente.eAdmin ? (
                    <ComandoVersione
                      id={id}
                      versione={scelta}
                      azione={annullaApprovazioneAzione}
                      etichetta="Annulla l'approvazione"
                      titolo={`Annullare l'approvazione della versione ${scelta.versione}?`}
                      descrizione="Torna una bozza: si potrà riaprire l'operazione o approvare un'altra versione. L'annullamento resta nello storico."
                      variante="secondario"
                    />
                  ) : null}
                  {scelta.stato === "bozza" ? (
                    <ComandoVersione
                      id={id}
                      versione={scelta}
                      azione={eliminaRipartizioneAzione}
                      etichetta="Elimina la versione"
                      titolo={`Eliminare la versione ${scelta.versione}?`}
                      descrizione="La bozza sparisce dall'elenco delle versioni. Non si può annullare."
                      variante="pericolo"
                    />
                  ) : null}
                </div>
              }
            >
              <p className={stili.note}>
                Salvata il <Data valore={scelta.creatoIl} formato="data-ora" />
                {scelta.creatoDa ? ` da ${scelta.creatoDa}` : ""}
                {scelta.approvataIl ? (
                  <>
                    {" "}
                    · approvata il <Data valore={scelta.approvataIl} formato="data-ora" />
                    {scelta.approvataDa ? ` da ${scelta.approvataDa}` : ""}
                  </>
                ) : null}
                .
              </p>
              {scelta.stato === "bozza" && motivoNonApprovabile ? <p className="grigio piccolo">{motivoNonApprovabile}</p> : null}
              {scelta.stato === "approvata" && !utente.eAdmin ? (
                <p className="grigio piccolo">Approvata: per cambiarla l&apos;amministratore deve annullare l&apos;approvazione.</p>
              ) : null}
            </Riquadro>
            {p.coerente === false ? (
              <Avviso tipo="errore" titolo="Il risultato salvato non è quello del motore di oggi">
                Rifatto oggi con gli stessi dati, il motore dei conti dà numeri diversi: non si approva. Ricalcola e salva una nuova versione.
              </Avviso>
            ) : null}
            <Prospetto p={p} contorno={contorno} contatti={contatti} />
            {versioni}
          </Pila>
        </div>
        <ProspettoStampa
          p={p}
          contorno={contorno}
          codice={scheda.codice}
          nome={scheda.nome}
          versione={scelta.versione}
          stato={NOMI_STATI_VERSIONE[scelta.stato]}
          approvataIl={scelta.approvataIl}
          approvataDa={scelta.approvataDa}
        />
      </>
    );
  }

  // Il prospetto calcolato adesso.
  return (
    <>
      <Testata scheda={scheda} sezione="ripartizione" oggi={oggi} azionePrincipale={<PulsanteStampa etichetta="Stampa il prospetto" />} />
      <div data-solo-schermo="">
        <Pila spazio="sezioni">
          <MessaggioFlash parametri={parametri} />
          {!siSalvaIlProspetto(scheda.stato) ? (
            <Avviso tipo="info" titolo="Simulazione">
              Il prospetto si salva quando l&apos;operazione è in vendita o chiusa. Quello qui sotto è una prova con la cassa di oggi.
            </Avviso>
          ) : null}
          {scheda.versioneApprovata !== null ? (
            <Avviso
              tipo="successo"
              titolo={`Approvata la versione ${scheda.versioneApprovata}`}
              azioni={
                <Pulsante href={`/operazioni/${id}/ripartizione?versione=${scheda.versioneApprovata}`} variante="secondario">
                  Apri la versione approvata
                </Pulsante>
              }
            >
              È quella che vale per i pagamenti. Qui sotto il calcolo con i numeri di oggi.
            </Avviso>
          ) : null}
          {testoCassa && cassaScritta === null ? (
            <Avviso tipo="attenzione" titolo="Cassa non valida">
              «{testoCassa}» non è un importo: il prospetto usa la cassa del libro cassa.
            </Avviso>
          ) : null}
          {!dati.cassa.libro ? (
            <Avviso
              tipo="attenzione"
              titolo="L'operazione non ha un salvadanaio"
              azioni={
                <Pulsante href={`/operazioni/${id}/cassa`} variante="secondario">
                  Cassa e soci
                </Pulsante>
              }
            >
              Senza libro cassa la cassa da ripartire la scrivi tu, e il prospetto non si salva.
            </Avviso>
          ) : null}
          {dati.differenzeCapitale.length > 0 ? (
            <Avviso tipo="attenzione" titolo="Posizioni e libro cassa non coincidono">
              Sistema prima di salvare, se no qualcuno riceve troppo o troppo poco:
              <ul>
                {dati.differenzeCapitale.map((d) => (
                  <li key={d.contattoId}>
                    {d.nome}: nelle posizioni <Importo valore={d.posizioni} />, nel libro cassa <Importo valore={d.libroCassa} />.
                  </li>
                ))}
              </ul>
            </Avviso>
          ) : null}
          {dati.bozze > 0 || dati.cassa.senzaPosizione.length > 0 ? (
            <Avviso
              tipo="info"
              titolo="Chi non entra nel prospetto"
              azioni={
                <Pulsante href={`/investitori/operazioni/${id}`} variante="secondario">
                  Soci e investitori
                </Pulsante>
              }
            >
              <ul>
                {dati.bozze > 0 ? <li>{dati.bozze === 1 ? "Una posizione è in bozza" : `${dati.bozze} posizioni sono in bozza`}: entrano quando sono firmate.</li> : null}
                {dati.cassa.senzaPosizione.map((s) => (
                  <li key={s.contattoId}>
                    {s.nome} ha versato <Importo valore={s.importo} /> senza una posizione firmata.
                  </li>
                ))}
              </ul>
            </Avviso>
          ) : null}

          <Riquadro titolo="Cassa da ripartire">
            <form method="get" action={`/operazioni/${id}/ripartizione`}>
              <GrigliaCampi>
                <CampoImporto
                  etichetta="Cassa da ripartire"
                  nome="cassa"
                  larghezza="meta"
                  defaultValue={testoCassa ?? ""}
                  placeholder={dati.cassa.libro ? testoImporto(dati.cassa.libro.disponibile) : undefined}
                  aiuto="Vuota: il disponibile del libro cassa (saldo meno impegni). Scrivila a mano solo per una rettifica, per esempio un debito ancora da registrare."
                  facoltativo
                />
              </GrigliaCampi>
              <div className={stili.comandi}>
                <Pulsante type="submit" variante="secondario">
                  Ricalcola
                </Pulsante>
                {cassaScritta !== null ? (
                  <Pulsante href={`/operazioni/${id}/ripartizione`} variante="filo">
                    Usa il libro cassa
                  </Pulsante>
                ) : null}
              </div>
            </form>
          </Riquadro>

          <Prospetto p={adessoCalcolato} contorno={contornoAdesso} contatti={contatti} />

          {siSalvaIlProspetto(scheda.stato) ? (
            salvabile ? (
              <form action={salvaRipartizioneAzione} className={stili.comandi}>
                <input type="hidden" name="id" value={id} />
                {cassaScritta !== null ? <input type="hidden" name="cassa" value={testoImporto(cassaScritta)} /> : null}
                <Pulsante type="submit">Salva come versione {prossima}</Pulsante>
                <span className="grigio piccolo">Si salva in bozza; si approva a operazione chiusa.</span>
              </form>
            ) : (
              <p className="grigio piccolo">
                Il prospetto non si salva finché ci sono errori, mancano i partecipanti o manca il libro cassa dell&apos;operazione.
              </p>
            )
          ) : null}

          {versioni}
        </Pila>
      </div>
      <ProspettoStampa p={adessoCalcolato} contorno={contornoAdesso} codice={scheda.codice} nome={scheda.nome} versione={null} stato="calcolo non salvato" />
    </>
  );
}
