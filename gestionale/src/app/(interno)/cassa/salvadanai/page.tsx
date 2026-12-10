// I salvadanai: uno per ogni operazione (budget, bloccato, saldo, disponibile, budget residuo,
// margine) e uno per ogni persona (i soldi non ancora messi in un'operazione). La somma dei saldi
// deve essere uguale al saldo della banca: lo si controlla nella Quadratura. In fondo «chi ha
// messo cosa», per operazione o per persona. Tutti i numeri vengono dal motore dei conti.
import type { Metadata } from "next";
import Link from "next/link";
import { richiediInterno } from "@/server/contesto";
import { apportiPerPersona, panoramicaCassa, type ApportoTotalePersona, type ApportoVisibile, type StatoSalvadanaio } from "@/server/moduli/cassa";
import {
  Assente,
  Avviso,
  Data,
  EtichettaStato,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  Numero,
  parametroTra,
  Pulsante,
  Schede,
  Sezione,
  Tabella,
  Vuoto,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { NomeOperazione, SchedeCassa } from "../_parti/parti";
import stili from "../cassa.module.css";

export const metadata: Metadata = { title: "Salvadanai" };

const PERCORSO = "/cassa/salvadanai";

function Chiuso({ s }: { s: StatoSalvadanaio }) {
  return s.attivo ? null : <EtichettaStato tono="spento">Chiuso</EtichettaStato>;
}

const COLONNE_OPERAZIONI: Colonna<StatoSalvadanaio>[] = [
  {
    chiave: "nome",
    titolo: "Operazione",
    principale: true,
    larghezza: "larga",
    cella: (s) => (
      <span className={stili.etichette}>
        {s.operazione_id && s.operazione_codice ? (
          <NomeOperazione id={s.operazione_id} codice={s.operazione_codice} nome={s.operazione_nome ?? s.nome} collegamento={false} />
        ) : (
          s.nomeVisibile
        )}
        <Chiuso s={s} />
      </span>
    ),
  },
  { chiave: "saldo", titolo: "Saldo", tipo: "numero", cella: (s) => <Importo valore={s.saldo} /> },
  { chiave: "bloccato", titolo: "Bloccato", tipo: "numero", telefono: "nascondi", cella: (s) => <Importo valore={s.stato?.bloccato} /> },
  { chiave: "disponibile", titolo: "Disponibile", tipo: "numero", cella: (s) => <Importo valore={s.stato?.disponibile} /> },
  { chiave: "budget", titolo: "Budget", tipo: "numero", telefono: "nascondi", cella: (s) => <Importo valore={s.stato?.budget} decimali={0} /> },
  { chiave: "residuo", titolo: "Budget residuo", tipo: "numero", cella: (s) => <Importo valore={s.stato?.budgetResiduo} /> },
  {
    chiave: "margine",
    titolo: "Margine",
    tipo: "numero",
    cella: (s) => (
      <Importo
        valore={s.stato?.margine}
        segno
        tono={s.stato?.margine == null ? undefined : s.stato.serveCapitale ? "negativo" : "positivo"}
        descrizione={s.stato?.serveCapitale ? "serve capitale" : undefined}
      />
    ),
  },
  { chiave: "ultimo", titolo: "Ultimo movimento", telefono: "nascondi", cella: (s) => <Data valore={s.ultimo} /> },
];

const COLONNE_PERSONE: Colonna<StatoSalvadanaio>[] = [
  {
    chiave: "nome",
    titolo: "Salvadanaio",
    principale: true,
    larghezza: "larga",
    cella: (s) => (
      <span className={stili.etichette}>
        {s.nomeVisibile}
        <Chiuso s={s} />
      </span>
    ),
  },
  { chiave: "saldo", titolo: "Saldo", tipo: "numero", cella: (s) => <Importo valore={s.saldo} /> },
  { chiave: "ultimo", titolo: "Ultimo movimento", cella: (s) => <Data valore={s.ultimo} /> },
];

/** Le colonne dei soldi di chi ha messo cosa: le stesse nelle due viste. */
function colonneSoldi<T extends Omit<ApportoTotalePersona, "persona" | "personaNome" | "operazioni">>(): Colonna<T>[] {
  return [
    { chiave: "versamenti", titolo: "Versati", tipo: "numero", cella: (a) => <Importo valore={a.versamenti} /> },
    { chiave: "dentro", titolo: "Spostati dal suo salvadanaio", tipo: "numero", telefono: "nascondi", cella: (a) => <Importo valore={a.spostamentiDentro} /> },
    { chiave: "tasca", titolo: "Spese di tasca", tipo: "numero", cella: (a) => <Importo valore={a.speseFuoriBanca} /> },
    { chiave: "restituzioni", titolo: "Restituiti", tipo: "numero", cella: (a) => <Importo valore={a.restituzioni} /> },
    { chiave: "fuori", titolo: "Tornati al suo salvadanaio", tipo: "numero", telefono: "nascondi", cella: (a) => <Importo valore={a.spostamentiFuori} /> },
    { chiave: "incassi", titolo: "Incassi tenuti", tipo: "numero", telefono: "nascondi", cella: (a) => <Importo valore={a.incassiFuoriBanca} /> },
    { chiave: "netto", titolo: "Netto", tipo: "numero", cella: (a) => <strong><Importo valore={a.netto} /></strong> },
  ];
}

const Persona = ({ id, nome }: { id: string; nome: string }) => <Link href={`/rubrica/${id}`}>{nome}</Link>;

const COLONNE_APPORTI: Colonna<ApportoVisibile>[] = [
  {
    chiave: "operazione",
    titolo: "Operazione",
    larghezza: "larga",
    cella: (a) =>
      a.operazioneId && a.operazioneCodice ? <NomeOperazione id={a.operazioneId} codice={a.operazioneCodice} nome={a.operazioneNome ?? ""} /> : a.operazioneNome,
  },
  { chiave: "persona", titolo: "Persona", cella: (a) => <Persona id={a.persona} nome={a.personaNome} /> },
  ...colonneSoldi<ApportoVisibile>(),
];

const COLONNE_APPORTI_PERSONA: Colonna<ApportoVisibile>[] = [
  { chiave: "persona", titolo: "Persona", cella: (a) => <Persona id={a.persona} nome={a.personaNome} /> },
  {
    chiave: "operazione",
    titolo: "Operazione",
    larghezza: "larga",
    cella: (a) =>
      a.operazioneId && a.operazioneCodice ? <NomeOperazione id={a.operazioneId} codice={a.operazioneCodice} nome={a.operazioneNome ?? ""} /> : a.operazioneNome,
  },
  ...colonneSoldi<ApportoVisibile>(),
];

const COLONNE_TOTALI_PERSONA: Colonna<ApportoTotalePersona>[] = [
  { chiave: "persona", titolo: "Persona", larghezza: "larga", cella: (a) => <Persona id={a.persona} nome={a.personaNome} /> },
  { chiave: "operazioni", titolo: "Operazioni", tipo: "numero", cella: (a) => <Numero valore={a.operazioni} /> },
  ...colonneSoldi<ApportoTotalePersona>(),
];

const NOTA_NETTO =
  "Netto = versati + spostati dal suo salvadanaio + spese di tasca − restituiti − tornati al suo salvadanaio − incassi tenuti. Le spese di tasca non passano dalla banca: sono un prestito della persona all'operazione.";

export default async function PaginaSalvadanai({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const parametri = await searchParams;
  const perPersona = parametroTra(parametri, "chi", ["persona"] as const) === "persona";
  const conti = await panoramicaCassa(utente);

  // Aperti prima dei chiusi; dentro, l'ordine della lettura (codice dell'operazione, nome).
  const ordinati = [...conti.salvadanai].sort((a, b) => Number(b.attivo) - Number(a.attivo));
  const operazioni = ordinati.filter((s) => s.tipo === "operazione");
  const persone = ordinati.filter((s) => s.tipo === "persona");
  const generali = ordinati.filter((s) => s.tipo === "generale");
  const servonoCapitali = operazioni.filter((s) => s.attivo && s.stato?.serveCapitale).length;
  const ultima = conti.ultimaQuadratura;
  const apportiPersona = [...conti.apporti].sort(
    (a, b) => a.personaNome.localeCompare(b.personaNome, "it") || (a.operazioneCodice ?? "").localeCompare(b.operazioneCodice ?? "", "it"),
  );

  return (
    <>
      <IntestazionePagina
        titolo="Salvadanai"
        sottotitolo="Di chi sono i soldi che stanno in banca: di una persona, finché non li mette in un'operazione, o di un'operazione."
        azionePrincipale={
          <Pulsante href="/cassa/salvadanai/nuovo" icona="piu">
            Nuovo salvadanaio
          </Pulsante>
        }
      >
        <SchedeCassa attiva="/cassa/salvadanai" daAbbinare={conti.righeDaAbbinare} />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="I salvadanai in numeri">
          <Kpi
            etichetta="Somma dei salvadanai"
            valore={<Importo valore={conti.somma} />}
            nota={
              ultima ? (
                <>
                  Banca al <Data valore={ultima.data} />: <Importo valore={ultima.saldo_banca} />
                </>
              ) : (
                "Deve essere uguale al saldo della banca"
              )
            }
            href="/cassa/quadratura"
          />
          <Kpi
            etichetta="Ultima quadratura"
            valore={ultima ? <Importo valore={ultima.differenza} segno /> : <Assente />}
            tono={ultima ? (ultima.differenza === 0 ? "positivo" : "negativo") : "attenzione"}
            giudizio={ultima ? (ultima.differenza === 0 ? "quadra" : "non quadra") : "da fare"}
            nota={ultima ? "Differenza tra banca e salvadanai" : "Nessun controllo ancora"}
            href="/cassa/quadratura"
          />
          <Kpi
            etichetta="Operazioni che chiedono capitale"
            valore={<Numero valore={servonoCapitali} />}
            tono={servonoCapitali > 0 ? "negativo" : "neutro"}
            nota="Margine sotto zero: il saldo non basta per il budget residuo"
            href="#operazioni"
          />
          <Kpi
            etichetta="Spese pagate di tasca"
            valore={<Importo valore={conti.speseDiTasca} />}
            nota="Prestiti delle persone alle operazioni"
            href="#chi-ha-messo-cosa"
          />
        </GruppoKpi>

        {conti.avvisi.length > 0 ? (
          <Avviso tipo="attenzione" titolo="Movimenti che non contano">
            {conti.avvisi.join(" ")} Aprili dall&apos;elenco dei movimenti e correggili.
          </Avviso>
        ) : null}
        {conti.senzaSalvadanaio.length > 0 ? (
          <Avviso tipo="attenzione" titolo="Operazioni senza salvadanaio">
            I soldi di queste operazioni non si possono ancora segnare:{" "}
            {conti.senzaSalvadanaio.map((o, i) => (
              <span key={o.id}>
                {i > 0 ? ", " : ""}
                <Link href={`/cassa/salvadanai/nuovo?tipo=operazione&operazione=${o.id}`}>
                  {o.codice} · {o.nome}
                </Link>
              </span>
            ))}
            . Tocca un&apos;operazione per crearne il salvadanaio.
          </Avviso>
        ) : null}

        <Sezione id="operazioni" titolo="Operazioni" descrizione="Disponibile = saldo meno bloccato (spese previste). Margine = saldo meno budget residuo: sotto zero serve altro capitale.">
          <Tabella
            didascalia="Salvadanai delle operazioni"
            mostraDidascalia={false}
            colonne={COLONNE_OPERAZIONI}
            righe={operazioni}
            chiave={(s) => s.id}
            collegamento={(s) => `${PERCORSO}/${s.id}`}
            evidenzia={(s) => (s.attivo && s.stato?.serveCapitale ? "Serve altro capitale" : null)}
            larga
            vuoto={
              <Vuoto
                titolo="Nessuna operazione ha un salvadanaio"
                azione={
                  <Pulsante href="/cassa/salvadanai/nuovo?tipo=operazione" icona="piu" variante="secondario">
                    Crea il salvadanaio di un&apos;operazione
                  </Pulsante>
                }
              />
            }
          />
        </Sezione>

        <Sezione titolo="Persone" descrizione="I soldi versati da soci e investitori e non ancora spostati in un'operazione.">
          <Tabella
            didascalia="Salvadanai delle persone"
            mostraDidascalia={false}
            colonne={COLONNE_PERSONE}
            righe={persone}
            chiave={(s) => s.id}
            collegamento={(s) => `${PERCORSO}/${s.id}`}
            vuoto={
              <Vuoto
                titolo="Nessuna persona ha un salvadanaio"
                azione={
                  <Pulsante href="/cassa/salvadanai/nuovo?tipo=persona" icona="piu" variante="secondario">
                    Crea il salvadanaio di un socio
                  </Pulsante>
                }
              />
            }
          />
        </Sezione>

        {generali.length > 0 ? (
          <Sezione titolo="Generali" descrizione="Fondi che non sono di una persona né di un'operazione.">
            <Tabella
              didascalia="Salvadanai generali"
              mostraDidascalia={false}
              colonne={COLONNE_PERSONE}
              righe={generali}
              chiave={(s) => s.id}
              collegamento={(s) => `${PERCORSO}/${s.id}`}
            />
          </Sezione>
        ) : null}

        <Sezione id="chi-ha-messo-cosa" titolo="Chi ha messo cosa" descrizione={NOTA_NETTO}>
          <Schede
            etichetta="Come raggruppare"
            attiva={perPersona ? `${PERCORSO}?chi=persona#chi-ha-messo-cosa` : `${PERCORSO}#chi-ha-messo-cosa`}
            schede={[
              { etichetta: "Per operazione", href: `${PERCORSO}#chi-ha-messo-cosa` },
              { etichetta: "Per persona", href: `${PERCORSO}?chi=persona#chi-ha-messo-cosa` },
            ]}
          />
          {conti.apporti.length === 0 ? (
            <Vuoto
              titolo="Nessuno ha ancora messo soldi in un'operazione"
              azione={
                <Pulsante href="/cassa/nuovo?tipo=versamento" icona="piu" variante="secondario">
                  Registra un versamento
                </Pulsante>
              }
            />
          ) : perPersona ? (
            <>
              <Tabella
                didascalia="Totale per persona"
                colonne={COLONNE_TOTALI_PERSONA}
                righe={apportiPerPersona(conti.apporti)}
                chiave={(a) => a.persona}
                larga
              />
              <Tabella
                didascalia="Per persona e operazione"
                colonne={COLONNE_APPORTI_PERSONA}
                righe={apportiPersona}
                chiave={(a) => `${a.persona}|${a.salvadanaio}`}
                larga
              />
            </>
          ) : (
            <Tabella
              didascalia="Per operazione e persona"
              colonne={COLONNE_APPORTI}
              righe={conti.apporti}
              chiave={(a) => `${a.persona}|${a.salvadanaio}`}
              larga
            />
          )}
        </Sezione>
      </div>
    </>
  );
}
