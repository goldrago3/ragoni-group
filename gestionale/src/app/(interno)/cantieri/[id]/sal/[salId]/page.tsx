// Un SAL. Indirizzo «nuovo»: l'impresa del cantiere prepara il suo (presenta_sal), un interno lo
// prepara per l'impresa scelta. Un SAL esistente: voci, importi, pagato e residuo; il direttore
// dei lavori (o un interno) lo approva o lo rimanda con una nota; l'impresa riapre un SAL
// rimandato (riapri_sal) e lo corregge. Le regole stanno nel database: qui si mostrano solo i
// comandi che chi guarda può usare.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { sommaImporti } from "@/conti";
import { richiediUtente } from "@/server/contesto";
import {
  baseSal,
  contattiCantiere,
  impreseOpzioni,
  leggiSal,
  pagamentiDi,
  prossimoNumeroSal,
  vociSal,
  type Pagamento,
  type VoceSal,
} from "@/server/moduli/cantieri";
import {
  Assente,
  Avviso,
  BarraAzioni,
  Data,
  Dato,
  ElencoDati,
  Importo,
  Percentuale,
  Pulsante,
  Sezione,
  Selezione,
  Tabella,
  Vuoto,
  parametro,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { inCampo, righeSal } from "../../../_lib/campi";
import { indirizzoCantiere, NOMI_STATI_PAGAMENTO, NOMI_STATI_SAL, SAL_APPROVATI } from "../../../_lib/nomi";
import { residuoSal } from "../../../_lib/sal";
import { apriCantiere, idDallIndirizzo, oggi, RUOLI_CANTIERI, type CantiereAperto } from "../../../_parti/accesso";
import { ModuloDecisioneSal, ModuloRitenuta, ModuloSal } from "../../../_parti/ModuliSal";
import { Conferma, Consulente, Stato } from "../../../_parti/parti";
import { TestaParte } from "../../../_parti/TestaCantiere";
import { eliminaSalAzione, riapriSalAzione, salApprovatoAzione, salPagatoAzione } from "../../../azioni";
import stili from "../../../cantieri.module.css";

export const metadata: Metadata = { title: "SAL" };

const COLONNE_VOCI: Colonna<VoceSal>[] = [
  { chiave: "descrizione", titolo: "Lavorazione", principale: true, larghezza: "larga", cella: (v) => v.descrizione },
  {
    chiave: "percentuale",
    titolo: "Avanzamento totale",
    tipo: "numero",
    cella: (v) => (v.percentuale === null ? <Assente /> : <Percentuale frazione={v.percentuale / 100} decimali={2} minimiDecimali={0} />),
  },
  { chiave: "importo", titolo: "Matura in questo SAL", tipo: "numero", cella: (v) => <Importo valore={v.importo} /> },
];

const COLONNE_PAGAMENTI: Colonna<Pagamento>[] = [
  { chiave: "descrizione", titolo: "Pagamento", principale: true, cella: (g) => g.descrizione },
  { chiave: "beneficiario", titolo: "A chi", cella: (g) => g.beneficiario_nome ?? <Assente /> },
  { chiave: "data", titolo: "Quando", cella: (g) => <Data valore={g.data_pagamento ?? g.data_prevista} /> },
  { chiave: "importo", titolo: "Importo", tipo: "numero", cella: (g) => <Importo valore={g.importo} /> },
  { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (g) => <Stato nome={NOMI_STATI_PAGAMENTO[g.stato]} /> },
];

/** Un SAL nuovo: chi lo prepara e per quale impresa. */
async function NuovoSal({ aperto, parametri }: { aperto: CantiereAperto; parametri: Parametri }) {
  const { utente, cantiere: c, interno, impresa } = aperto;
  const elenco = indirizzoCantiere(c.id, "sal");
  const testa = <TestaParte aperto={aperto} parte="sal" titolo="Nuovo SAL" />;

  if (!interno && !impresa) {
    return (
      <>
        {testa}
        <div className={stili.pagina}>
          <Avviso
            tipo="info"
            titolo="Il SAL lo prepara l'impresa"
            azioni={
              <Pulsante href={elenco} variante="secondario">
                Torna ai SAL
              </Pulsante>
            }
          >
            Il direttore dei lavori lo approva o lo rimanda quando l&apos;impresa lo presenta.
          </Avviso>
        </div>
      </>
    );
  }

  let scelta: { id: string; nome: string } | null = null;
  if (interno) {
    const imprese = await impreseOpzioni(utente, c.id);
    const richiesta = parametro(parametri, "impresa");
    scelta = imprese.find((k) => k.id === richiesta) ?? null;
    if (!scelta) {
      return (
        <>
          {testa}
          <div className={stili.pagina}>
            <MessaggioFlash parametri={parametri} />
            <Sezione titolo="Di quale impresa?" descrizione="Il SAL è dell'impresa che ha fatto i lavori: l'avanzamento matura sui suoi preventivi scelti.">
              {imprese.length === 0 ? (
                <Vuoto titolo="Nessuna impresa" livello={3} azione={<Pulsante href="/rubrica">Apri la rubrica</Pulsante>}>
                  Aggiungi l&apos;impresa in rubrica, con la categoria «impresa» o «impiantista».
                </Vuoto>
              ) : (
                <form action={`${elenco}/nuovo`} method="get" className={stili.modulo}>
                  <Selezione
                    etichetta="Impresa"
                    nome="impresa"
                    vuota="Scegli l'impresa"
                    opzioni={imprese.map((k) => ({ valore: k.id, etichetta: k.nome }))}
                    required
                  />
                  <BarraAzioni>
                    <Pulsante href={elenco} variante="secondario">
                      Annulla
                    </Pulsante>
                    <Pulsante type="submit">Continua</Pulsante>
                  </BarraAzioni>
                </form>
              )}
            </Sezione>
          </div>
        </>
      );
    }
  } else if (utente.contattoId) {
    // La sua scheda in rubrica l'impresa non la legge: il nome viene dalle persone del cantiere.
    const persone = await contattiCantiere(utente, c.id);
    scelta = { id: utente.contattoId, nome: persone.find((p) => p.contatto_id === utente.contattoId)?.nome ?? "la tua impresa" };
  } else {
    return (
      <>
        {testa}
        <div className={stili.pagina}>
          <Avviso tipo="attenzione" titolo="Accesso non collegato a un'impresa">
            Il tuo accesso non è collegato alla scheda della tua impresa in rubrica: chiedi a Ragoni di collegarlo, poi prepara il SAL.
          </Avviso>
        </div>
      </>
    );
  }

  const [numero, base] = await Promise.all([prossimoNumeroSal(utente, c.id, scelta.id), baseSal(utente, c.id, scelta.id)]);
  const senzaContratto = base.length > 0 && base.every((b) => b.contratto === null);
  return (
    <>
      <TestaParte aperto={aperto} parte="sal" titolo={`Nuovo SAL di ${scelta.nome}`} />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {senzaContratto ? (
          <Avviso tipo="attenzione" titolo="Nessun preventivo scelto con le voci del computo">
            Gli importi non maturano dall&apos;avanzamento: scrivi l&apos;importo di ogni lavorazione fatta.
          </Avviso>
        ) : null}
        <ModuloSal
          cantiereId={c.id}
          interno={interno}
          impresa={scelta}
          numeroFisso={false}
          iniziali={{ numero: String(numero), data: oggi() }}
          righe={righeSal(base)}
          annulla={elenco}
        />
        <Consulente />
      </div>
    </>
  );
}

export default async function PaginaUnSal({ params, searchParams }: { params: Promise<{ id: string; salId: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id, salId } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  if (salId === "nuovo") return <NuovoSal aperto={aperto} parametri={parametri} />;

  const { cantiere: c, interno, impresa, direttore } = aperto;
  const sid = idDallIndirizzo(salId);
  const [sal, voci, pagamenti] = await Promise.all([leggiSal(utente, c.id, sid), vociSal(utente, c.id, sid), pagamentiDi(utente, c.id)]);
  if (!sal) notFound();

  const elenco = indirizzoCantiere(c.id, "sal");
  const suoi = pagamenti.filter((g) => g.sal_id === sal.id);
  const conto = residuoSal(sal, suoi);
  const mio = impresa && sal.impresa_id === utente.contattoId;
  const decide = sal.stato === "presentato" && (interno || direttore);
  const correggibile = sal.stato === "bozza" && (interno || mio);
  const riapribile = sal.stato === "respinto" && (interno || mio);
  const approvato = SAL_APPROVATI.includes(sal.stato);
  const modifica = `${elenco}/${sal.id}/modifica`;

  return (
    <>
      <TestaParte
        aperto={aperto}
        parte="sal"
        titolo={`SAL n. ${sal.numero} di ${sal.impresa_nome ?? "impresa"}`}
        sottotitolo={<Stato nome={NOMI_STATI_SAL[sal.stato]} />}
        azionePrincipale={
          correggibile ? (
            <Pulsante href={modifica} icona="matita">
              Continua il SAL
            </Pulsante>
          ) : undefined
        }
        azioni={
          interno ? (
            <Conferma
              id="elimina-sal"
              titolo={`Eliminare il SAL n. ${sal.numero}?`}
              descrizione="Si tolgono il SAL e le sue voci. I pagamenti collegati restano, senza SAL."
              apri={{ etichetta: "Elimina", variante: "secondario" }}
              conferma="Elimina il SAL"
              azione={eliminaSalAzione}
              campi={{ cantiereId: c.id, salId: sal.id }}
            />
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {sal.stato === "respinto" ? (
          <Avviso
            tipo="errore"
            titolo="Rimandato all'impresa dal direttore dei lavori"
            azioni={
              riapribile ? (
                <form action={riapriSalAzione}>
                  <input type="hidden" name="cantiereId" value={c.id} />
                  <input type="hidden" name="salId" value={sal.id} />
                  <Pulsante type="submit" icona="matita">
                    Riapri e correggi
                  </Pulsante>
                </form>
              ) : undefined
            }
          >
            {sal.nota_direttore ?? "Senza nota."}
          </Avviso>
        ) : null}
        {sal.stato === "presentato" && !decide ? (
          <Avviso tipo="info" titolo="In attesa del direttore dei lavori">
            Presentato {sal.presentato_il ? <Data valore={sal.presentato_il} formato="data-ora" /> : null}: il direttore dei lavori lo approva o lo rimanda con una nota.
          </Avviso>
        ) : null}
        {decide ? (
          <Sezione titolo="Approva o rimanda" descrizione="Controlla le voci qui sotto. Approvato, il SAL conta nell'avanzamento e il committente lo può pagare.">
            <ModuloDecisioneSal cantiereId={c.id} salId={sal.id} />
          </Sezione>
        ) : null}

        <ElencoDati colonne={2}>
          <Dato termine="Impresa">{sal.impresa_nome ?? <Assente />}</Dato>
          <Dato termine="Data">
            <Data valore={sal.data} />
          </Dato>
          <Dato termine="Lavori">
            {sal.periodo_dal || sal.periodo_al ? (
              <>
                dal <Data valore={sal.periodo_dal} /> al <Data valore={sal.periodo_al} />
              </>
            ) : (
              <Assente />
            )}
          </Dato>
          <Dato termine="Importo (IVA esclusa)" numero>
            <Importo valore={sal.importo} />
          </Dato>
          <Dato termine="Ritenuta di garanzia" numero>
            <Importo valore={sal.ritenuta} />
          </Dato>
          <Dato termine="Da pagare all'impresa" numero nota="Importo meno ritenuta.">
            <Importo valore={conto.netto} />
          </Dato>
          <Dato termine="Pagato" numero>
            <Importo valore={conto.pagato} />
          </Dato>
          <Dato termine="Previsto" numero>
            <Importo valore={conto.previsto} />
          </Dato>
          <Dato termine="Residuo" numero nota={approvato ? undefined : "Conta quando il SAL è approvato."}>
            {approvato ? <Importo valore={conto.residuo} tono={conto.residuo > 0 ? "attenzione" : "positivo"} /> : <Assente />}
          </Dato>
          <Dato termine="Presentato">{sal.presentato_il ? <Data valore={sal.presentato_il} formato="data-ora" /> : <Assente />}</Dato>
          {sal.approvato_il ? (
            <Dato termine="Approvato">
              <Data valore={sal.approvato_il} formato="data-ora" />
              {sal.approvato_da_nome ? ` da ${sal.approvato_da_nome}` : null}
            </Dato>
          ) : null}
          {sal.nota_direttore && sal.stato !== "respinto" ? (
            <Dato termine="Nota del direttore dei lavori" largo>
              {sal.nota_direttore}
            </Dato>
          ) : null}
          {sal.note ? (
            <Dato termine="Note" largo>
              {sal.note}
            </Dato>
          ) : null}
        </ElencoDati>

        <Sezione titolo="Voci" descrizione="L'avanzamento è quello totale raggiunto dalla lavorazione; l'importo è quanto matura in questo SAL.">
          <Tabella
            didascalia={`Voci del SAL n. ${sal.numero}`}
            colonne={COLONNE_VOCI}
            righe={voci}
            chiave={(v) => v.id}
            totali={{ importo: <Importo valore={sommaImporti(voci.map((v) => v.importo))} /> }}
            etichettaTotali="Somma delle voci"
            vuoto={
              <Vuoto titolo="Nessuna voce" compatto livello={3}>
                Il SAL ha solo l&apos;importo totale.
              </Vuoto>
            }
          />
        </Sezione>

        <Sezione
          titolo="Pagamenti"
          descrizione="Li fa il committente all'impresa."
          azioni={
            interno && approvato ? (
              <Pulsante href={`${indirizzoCantiere(c.id, "pagamenti")}/nuovo?sal=${sal.id}`} variante="secondario" icona="piu">
                Registra un pagamento
              </Pulsante>
            ) : undefined
          }
        >
          <Tabella
            didascalia={`Pagamenti del SAL n. ${sal.numero}`}
            colonne={COLONNE_PAGAMENTI}
            righe={suoi}
            chiave={(g) => g.id}
            vuoto={
              <Vuoto titolo="Nessun pagamento" compatto livello={3}>
                {approvato ? "Il SAL è approvato: registra il pagamento quando il committente lo fissa o lo fa." : "Si paga dopo l'approvazione del direttore dei lavori."}
              </Vuoto>
            }
          />
        </Sezione>

        {interno ? (
          <Sezione titolo="Ritenuta e note" livello={2}>
            <ModuloRitenuta cantiereId={c.id} salId={sal.id} iniziali={{ ritenuta: inCampo(sal.ritenuta), note: sal.note ?? "" }} />
            {sal.stato === "approvato" ? (
              <form action={salPagatoAzione} className={stili.modulo}>
                <input type="hidden" name="cantiereId" value={c.id} />
                <input type="hidden" name="salId" value={sal.id} />
                <BarraAzioni nota="Quando il committente ha pagato all'impresa tutto il dovuto per questo SAL.">
                  <Pulsante type="submit" variante="secondario">
                    Segna il SAL come pagato
                  </Pulsante>
                </BarraAzioni>
              </form>
            ) : sal.stato === "pagato" ? (
              <form action={salApprovatoAzione} className={stili.modulo}>
                <input type="hidden" name="cantiereId" value={c.id} />
                <input type="hidden" name="salId" value={sal.id} />
                <BarraAzioni nota="Se è stato segnato pagato per errore: i pagamenti registrati non cambiano.">
                  <Pulsante type="submit" variante="secondario">
                    Rimetti tra gli approvati
                  </Pulsante>
                </BarraAzioni>
              </form>
            ) : null}
          </Sezione>
        ) : null}
        <Consulente />
      </div>
    </>
  );
}
