// La scheda di un cantiere, parte Riepilogo. In testa il quadro economico: per gli interni
// margine e scostamenti in tempo reale (budget, computo, preventivi scelti, varianti, SAL,
// pagato); per tecnico e direttore dei lavori l'avanzamento dei lavori; per l'impresa i suoi
// numeri. Poi i comandi rapidi del telefono, i SAL che aspettano qualcuno, i dati, la squadra,
// le prossime attività e le ultime voci del diario.
import type { Metadata } from "next";
import Link from "next/link";
import { richiediUtente } from "@/server/contesto";
import { contattiCantiere, riepilogoCantiere, type Attivita, type Sal } from "@/server/moduli/cantieri";
import { incarichiDelCantiere } from "@/server/moduli/renovation";
import { NOMI_SERVIZI, NOMI_STATI_INCARICO } from "../../renovation/valori";
import {
  Assente,
  Avviso,
  Data,
  Dato,
  ElencoDati,
  Importo,
  Percentuale,
  Pulsante,
  Sezione,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeImmobile } from "../../_parti/NomeImmobile";
import { NoteAi } from "../../_parti/NoteAi";
import { Storico } from "../../_parti/Storico";
import { indirizzoCantiere, NOMI_RUOLI_CANTIERE, NOMI_STATI_ATTIVITA } from "../_lib/nomi";
import { margineCantiere } from "../_lib/quadro";
import { apriCantiere, oggi, RUOLI_CANTIERI } from "../_parti/accesso";
import { Squadra, Stato } from "../_parti/parti";
import { RiquadroAvanzamento, RiquadroMargine } from "../_parti/RiquadroMargine";
import { TestaCantiere } from "../_parti/TestaCantiere";
import stili from "../cantieri.module.css";

export const metadata: Metadata = { title: "Cantiere" };

const COLONNE_ATTIVITA: Colonna<Attivita>[] = [
  { chiave: "titolo", titolo: "Attività", principale: true, cella: (a) => a.titolo },
  { chiave: "inizio", titolo: "Inizio", larghezza: "stretta", cella: (a) => <Data valore={a.inizio} formato="breve" /> },
  { chiave: "fine", titolo: "Fine", larghezza: "stretta", cella: (a) => <Data valore={a.fine} formato="breve" /> },
  { chiave: "completamento", titolo: "Avanzamento", tipo: "numero", cella: (a) => <Percentuale frazione={a.completamento / 100} decimali={0} /> },
  { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (a) => <Stato nome={NOMI_STATI_ATTIVITA[a.stato]} /> },
];

function SalDaGuardare({ sal, cantiereId, testo }: { sal: readonly Sal[]; cantiereId: string; testo: (s: Sal) => string }) {
  return (
    <ul className={stili.righe}>
      {sal.map((s) => (
        <li key={s.id}>
          <Link href={`/cantieri/${cantiereId}/sal/${s.id}`}>
            SAL n. {s.numero} di {s.impresa_nome ?? "impresa"}
          </Link>{" "}
          · <Importo valore={s.importo} /> · {testo(s)}
        </li>
      ))}
    </ul>
  );
}

export default async function PaginaCantiere({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno, tecnico, direttore, impresa, vedeTutto } = aperto;
  const giorno = oggi();
  const [dati, persone, incarichi] = await Promise.all([
    riepilogoCantiere(utente, c.id),
    contattiCantiere(utente, c.id),
    // L'incarico di Ragoni Renovation di questo cantiere, se c'è: solo per gli interni.
    interno ? incarichiDelCantiere(utente, c.id) : [],
  ]);

  // L'impresa vede solo i suoi numeri: il budget non lo legge (cantieri_impresa) e le varianti,
  // come preventivi, SAL e pagamenti, le arrivano solo sue (policy varianti_collaboratori, 0020).
  const soloImpresa = impresa && !vedeTutto;
  const margine = margineCantiere(soloImpresa ? { ...c, budget_lavori: null } : c, dati, giorno);

  const daApprovare = dati.sal.filter((s) => s.stato === "presentato");
  const rimandati = dati.sal.filter((s) => s.stato === "respinto");
  const prossime = dati.attivita
    .filter((a) => a.stato !== "fatta")
    .sort((a, b) => (a.inizio ?? "9999").localeCompare(b.inizio ?? "9999"))
    .slice(0, 5);
  const diario = indirizzoCantiere(c.id, "diario");

  return (
    <>
      <TestaCantiere
        aperto={aperto}
        attiva="riepilogo"
        azionePrincipale={
          interno ? (
            <Pulsante href={`/cantieri/${c.id}/modifica`} icona="matita">
              Modifica
            </Pulsante>
          ) : (
            <Pulsante href={`${diario}/nuova`} icona="piu">
              Scrivi nel diario
            </Pulsante>
          )
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        {interno ? (
          <RiquadroMargine margine={margine} computo={dati.computo} modifica={`/cantieri/${c.id}/modifica`} />
        ) : (
          <RiquadroAvanzamento margine={margine} impresa={soloImpresa} />
        )}

        {!interno ? (
          <div className={stili.rapidi}>
            {impresa ? (
              <Pulsante href={`${indirizzoCantiere(c.id, "sal")}/nuovo`} variante="secondario" pieno>
                Prepara un SAL
              </Pulsante>
            ) : null}
            {direttore ? (
              <Pulsante href={indirizzoCantiere(c.id, "sal")} variante={daApprovare.length > 0 ? "principale" : "secondario"} pieno>
                {daApprovare.length === 0 ? "SAL del cantiere" : daApprovare.length === 1 ? "1 SAL da approvare" : `${daApprovare.length} SAL da approvare`}
              </Pulsante>
            ) : null}
            <Pulsante href={indirizzoCantiere(c.id, "cronoprogramma")} variante="secondario" pieno>
              Aggiorna le attività
            </Pulsante>
            <Pulsante href={indirizzoCantiere(c.id, "documenti")} variante="secondario" pieno>
              Documenti
            </Pulsante>
          </div>
        ) : null}

        {(interno || direttore) && daApprovare.length > 0 ? (
          <Avviso tipo="attenzione" titolo={daApprovare.length === 1 ? "Un SAL aspetta l'approvazione" : `${daApprovare.length} SAL aspettano l'approvazione`}>
            <SalDaGuardare sal={daApprovare} cantiereId={c.id} testo={() => (direttore ? "approvalo o rimandalo" : "lo approva il direttore dei lavori")} />
          </Avviso>
        ) : null}
        {(interno || impresa) && rimandati.length > 0 ? (
          <Avviso tipo="attenzione" titolo={rimandati.length === 1 ? "Un SAL è stato rimandato" : `${rimandati.length} SAL sono stati rimandati`}>
            <SalDaGuardare sal={rimandati} cantiereId={c.id} testo={(s) => (s.nota_direttore ? `nota: «${s.nota_direttore}»` : "riaprilo e correggilo")} />
          </Avviso>
        ) : null}

        <Sezione titolo="Dati del cantiere">
          <ElencoDati colonne={2}>
            <Dato termine="Immobile">
              {c.bene_codice ? <NomeImmobile beneId={c.bene_id} codice={c.bene_codice} nome={c.nome} collegamento={interno} /> : c.nome}
            </Dato>
            <Dato termine="Per chi">
              {c.operazione_id ? (
                interno ? (
                  <Link href={`/operazioni/${c.operazione_id}`}>Operazione {c.operazione_codice}</Link>
                ) : (
                  `Operazione ${c.operazione_codice ?? ""}`
                )
              ) : c.cliente_id ? (
                interno ? (
                  <Link href={`/rubrica/${c.cliente_id}`}>{c.cliente_nome}</Link>
                ) : (
                  c.cliente_nome
                )
              ) : (
                <Assente />
              )}
            </Dato>
            {incarichi.length > 0 ? (
              <Dato termine={incarichi.length === 1 ? "Incarico Renovation" : "Incarichi Renovation"}>
                <span className={stili.voceTesto}>
                  {incarichi.map((i, n) => (
                    <span key={i.id}>
                      {n > 0 ? " · " : null}
                      <Link href={`/renovation/incarichi/${i.id}`}>
                        {NOMI_SERVIZI[i.servizio]} ({NOMI_STATI_INCARICO[i.stato].toLocaleLowerCase("it-IT")})
                      </Link>
                    </span>
                  ))}
                </span>
              </Dato>
            ) : null}
            <Dato termine="Inizio" nota={c.inizio_effettivo ? "Effettivo" : "Previsto"}>
              <Data valore={c.inizio_effettivo ?? c.inizio_previsto} />
            </Dato>
            <Dato termine="Fine" nota={c.fine_effettiva ? "Effettiva" : "Prevista"}>
              <Data valore={c.fine_effettiva ?? c.fine_prevista} />
            </Dato>
            {vedeTutto ? (
              <Dato termine="Budget lavori" numero nota="Approvato dal cliente, IVA esclusa">
                <Importo valore={c.budget_lavori} decimali={0} />
              </Dato>
            ) : null}
            <Dato termine="Il tuo ruolo">{interno ? "Ragoni (gestione)" : c.miei_ruoli.map((r) => NOMI_RUOLI_CANTIERE[r]).join(", ")}</Dato>
            <Dato termine="Descrizione dei lavori" largo>
              {c.descrizione ? <span className={stili.voceTesto}>{c.descrizione}</span> : <Assente />}
            </Dato>
          </ElencoDati>
        </Sezione>

        <Sezione
          titolo="Squadra"
          descrizione="Chi lavora al cantiere: tocca il numero per chiamare."
          azioni={
            interno ? (
              <Pulsante href={`/cantieri/${c.id}/modifica#squadra`} variante="secondario" dimensione="piccolo">
                Assegna persone
              </Pulsante>
            ) : undefined
          }
        >
          {persone.length === 0 ? (
            <Vuoto titolo="Nessuna persona" compatto livello={3}>
              {interno ? "Assegna tecnico, direttore dei lavori e impresa: trovano il cantiere tra i loro, anche dal telefono." : "La squadra la assegna Ragoni."}
            </Vuoto>
          ) : (
            <Squadra persone={persone} rubrica={interno} />
          )}
        </Sezione>

        <Sezione
          titolo="Prossime attività"
          azioni={
            <Pulsante href={indirizzoCantiere(c.id, "cronoprogramma")} variante="filo" dimensione="piccolo">
              Cronoprogramma
            </Pulsante>
          }
        >
          <Tabella
            didascalia="Le prossime attività del cronoprogramma"
            colonne={COLONNE_ATTIVITA}
            righe={prossime}
            chiave={(a) => a.id}
            collegamento={(a) => `${indirizzoCantiere(c.id, "cronoprogramma")}/${a.id}`}
            evidenzia={(a) => (a.fine && a.fine < giorno ? "Doveva essere finita" : null)}
            densa
            vuoto={
              <Vuoto titolo="Nessuna attività da fare" compatto livello={3}>
                {interno ? "Scrivi le attività con inizio e fine: il cronoprogramma mostra se i lavori sono in tempo." : "Il cronoprogramma lo prepara Ragoni."}
              </Vuoto>
            }
          />
        </Sezione>

        <Sezione
          titolo="Ultime voci del diario"
          azioni={
            <Pulsante href={diario} variante="filo" dimensione="piccolo">
              Tutto il diario
            </Pulsante>
          }
        >
          {dati.diario.length === 0 ? (
            <Vuoto
              titolo="Diario vuoto"
              compatto
              livello={3}
              azione={
                <Pulsante href={`${diario}/nuova`} icona="piu" variante="secondario">
                  Scrivi la prima voce
                </Pulsante>
              }
            >
              Un paragrafo al giorno, con le foto dal telefono: chi c&apos;era, che cosa si è fatto, che cosa non va.
            </Vuoto>
          ) : (
            <ul className={stili.diario}>
              {dati.diario.map((d) => (
                <li key={d.id} className={stili.voce}>
                  <div className={stili.voceTesta}>
                    <Link href={`${diario}#voce-${d.id}`} className={stili.voceData}>
                      <Data valore={d.data} formato="giorno" />
                    </Link>
                    <span className={stili.voceChi}>
                      {d.autore_nome ?? "Autore non indicato"}
                      {d.foto > 0 ? ` · ${d.foto} foto` : ""}
                    </span>
                  </div>
                  <p className={stili.voceTesto}>{d.testo.length > 280 ? `${d.testo.slice(0, 277)}…` : d.testo}</p>
                </li>
              ))}
            </ul>
          )}
        </Sezione>

        {interno ? (
          <>
            <NoteAi utente={utente} legame={{ cantiereId: c.id }} />
            <Storico
              utente={utente}
              tabella="cantieri"
              rigaId={c.id}
              nomi={{
                stato: "Stato",
                budget_lavori: "Budget lavori",
                inizio_previsto: "Inizio previsto",
                fine_prevista: "Fine prevista",
                inizio_effettivo: "Inizio effettivo",
                fine_effettiva: "Fine effettiva",
                descrizione: "Descrizione",
                cliente_id: "Cliente",
              }}
            />
          </>
        ) : null}
        {tecnico && !direttore ? <p className={stili.nota}>Da tecnico vedi preventivi, SAL e pagamenti del cantiere; i SAL li approva il direttore dei lavori.</p> : null}
      </div>
    </>
  );
}
