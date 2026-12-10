// I preventivi del cantiere. Per interni, tecnico e direttore dei lavori: i preventivi arrivati
// affiancati voce per voce del computo, con il prezzo migliore evidenziato (in parola, non solo
// in colore), i totali per impresa e la scelta. Per l'impresa: solo i suoi preventivi (RLS).
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { formatoEuro } from "@/lib/formato";
import { richiediUtente } from "@/server/contesto";
import { computoDi, preventiviDi, vociPreventivi, type Preventivo, type VoceComputo } from "@/server/moduli/cantieri";
import { Assente, Data, Importo, Pulsante, Sezione, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { eConfrontabile, type RigaConfronto, type TotaleConfronto } from "../../_lib/confronto";
import { indirizzoCantiere, NOMI_STATI_PREVENTIVO } from "../../_lib/nomi";
import { confrontoCantiere } from "../../_lib/quadro";
import { apriCantiere, RUOLI_CANTIERI } from "../../_parti/accesso";
import { Consulente, Stato } from "../../_parti/parti";
import { TestaCantiere } from "../../_parti/TestaCantiere";
import { statoPreventivoAzione } from "../../azioni";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "Preventivi" };

function nomePreventivo(p: Preventivo): string {
  return `${p.impresa_nome ?? "Impresa"}${p.numero ? ` n. ${p.numero}` : ""}`;
}

/** Più caro del computo: da guardare; meno caro: bene. Senza prezzo nel computo: niente giudizio. */
function tonoDifferenza(differenza: number | null): "positivo" | "negativo" | "neutro" {
  if (differenza === null) return "neutro";
  return differenza > 0 ? "negativo" : differenza < 0 ? "positivo" : "neutro";
}

type RigaVista = { voce: VoceComputo; riga: RigaConfronto };
type TotaleVista = TotaleConfronto & { preventivo: Preventivo };

function colonneConfronto(colonne: readonly Preventivo[]): Colonna<RigaVista>[] {
  return [
    {
      chiave: "voce",
      titolo: "Lavorazione",
      principale: true,
      larghezza: "larga",
      cella: ({ voce }) => (
        <span className={stili.rigaVoce}>
          <span>{voce.descrizione}</span>
          <span className={stili.rigaDettaglio}>
            {voce.categoria} · {String(voce.quantita).replace(".", ",")} {voce.unita_misura}
          </span>
        </span>
      ),
    },
    {
      chiave: "computo",
      titolo: "Computo",
      tipo: "numero",
      cella: ({ voce }) => (voce.prezzo_riferimento === null ? <Assente /> : <Importo valore={voce.importo} />),
    },
    ...colonne.map(
      (p, i): Colonna<RigaVista> => ({
        chiave: p.id,
        titolo: nomePreventivo(p),
        tipo: "numero",
        cella: ({ voce, riga }) => {
          const cella = riga.celle[i];
          if (!cella) return <Assente />;
          return (
            <span className={stili.cellaPrezzo}>
              <Importo valore={cella.importo} />
              {cella.migliore ? <span className={stili.migliore}>Migliore</span> : null}
              <span className={stili.cellaSotto}>
                {cella.prezzoUnitario === null ? "—" : `${formatoEuro(cella.prezzoUnitario)} al ${voce.unita_misura}`}
                {cella.differenzaComputo === null ? null : (
                  <>
                    {" · "}
                    <Importo valore={cella.differenzaComputo} segno tono={tonoDifferenza(cella.differenzaComputo)} descrizione="rispetto al computo" />
                  </>
                )}
              </span>
            </span>
          );
        },
      }),
    ),
  ];
}

function colonneTotali(cantiereId: string, voci: number, interno: boolean): Colonna<TotaleVista>[] {
  const colonne: Colonna<TotaleVista>[] = [
    { chiave: "impresa", titolo: "Impresa", principale: true, cella: (t) => nomePreventivo(t.preventivo) },
    { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (t) => <Stato nome={NOMI_STATI_PREVENTIVO[t.preventivo.stato]} /> },
    {
      chiave: "dichiarato",
      titolo: "Totale",
      tipo: "numero",
      cella: (t) => (
        <span className={stili.cellaPrezzo}>
          <Importo valore={t.dichiarato} />
          {t.migliore ? <span className={stili.migliore}>Il più basso</span> : null}
        </span>
      ),
    },
    {
      chiave: "differenza",
      titolo: "Rispetto al computo",
      tipo: "numero",
      cella: (t) => <Importo valore={t.differenzaComputo} segno tono={tonoDifferenza(t.differenzaComputo)} />,
    },
    { chiave: "prezzate", titolo: "Voci prezzate", tipo: "numero", cella: (t) => `${t.vociPrezzate} di ${voci}` },
    {
      chiave: "fuori",
      titolo: "Fuori computo",
      tipo: "numero",
      telefono: "nascondi",
      cella: (t) => <Importo valore={t.fuoriComputo} />,
    },
  ];
  if (!interno) return colonne;
  return [
    ...colonne,
    {
      chiave: "comandi",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (t) =>
        t.preventivo.stato === "scelto" ? (
          <span className={stili.nota}>Scelto</span>
        ) : (
          <form action={statoPreventivoAzione}>
            <input type="hidden" name="cantiereId" value={cantiereId} />
            <input type="hidden" name="preventivoId" value={t.preventivo.id} />
            <input type="hidden" name="stato" value="scelto" />
            <Pulsante type="submit" variante="secondario" dimensione="piccolo">
              Scegli
            </Pulsante>
          </form>
        ),
    },
  ];
}

const COLONNE_PREVENTIVI: Colonna<Preventivo>[] = [
  { chiave: "impresa", titolo: "Preventivo", principale: true, cella: (p) => nomePreventivo(p) },
  { chiave: "data", titolo: "Data", larghezza: "stretta", cella: (p) => <Data valore={p.data} /> },
  { chiave: "importo", titolo: "Totale", tipo: "numero", cella: (p) => (p.stato === "richiesto" && p.importo === 0 ? <Assente /> : <Importo valore={p.importo} />) },
  { chiave: "voci", titolo: "Voci", tipo: "numero", telefono: "nascondi", cella: (p) => p.voci },
  { chiave: "stato", titolo: "Stato", telefono: "testa", cella: (p) => <Stato nome={NOMI_STATI_PREVENTIVO[p.stato]} /> },
];

export default async function PaginaPreventivi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediUtente({ ruoli: RUOLI_CANTIERI });
  const { id } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const { cantiere: c, interno, vedeTutto } = aperto;
  const [computo, preventivi, voci] = await Promise.all([computoDi(utente, c.id), preventiviDi(utente, c.id), vociPreventivi(utente, c.id)]);
  const confronto = confrontoCantiere({ computo, preventivi, vociPreventivi: voci });
  const perId = new Map(preventivi.map((p) => [p.id, p]));
  const confrontati = confronto.colonne.map((pid) => perId.get(pid)).filter((p): p is Preventivo => p !== undefined);
  const vociPerId = new Map(computo.map((v) => [v.id, v]));
  const righe: RigaVista[] = confronto.righe.flatMap((riga) => {
    const voce = vociPerId.get(riga.computoVoceId);
    return voce ? [{ voce, riga }] : [];
  });
  const totali: TotaleVista[] = confronto.totali.flatMap((t) => {
    const preventivo = perId.get(t.preventivoId);
    return preventivo ? [{ ...t, preventivo }] : [];
  });
  const totaliConfronto: Record<string, ReactNode> = { computo: <Importo valore={confronto.computo} /> };
  for (const t of totali) totaliConfronto[t.preventivoId] = <Importo valore={t.sommaVoci} />;
  const nuovo = `${indirizzoCantiere(c.id, "preventivi")}/nuovo`;
  const inAttesa = preventivi.filter((p) => !eConfrontabile(p.stato) && p.stato !== "scartato").length;

  return (
    <>
      <TestaCantiere
        aperto={aperto}
        attiva="preventivi"
        azionePrincipale={
          interno ? (
            <Pulsante href={nuovo} icona="piu">
              Nuovo preventivo
            </Pulsante>
          ) : undefined
        }
      />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        {preventivi.length === 0 ? (
          <Vuoto
            titolo="Nessun preventivo"
            azione={
              interno ? (
                <Pulsante href={nuovo} icona="piu">
                  Registra il primo preventivo
                </Pulsante>
              ) : undefined
            }
          >
            {interno
              ? "Registra i preventivi delle imprese, anche solo richiesti: quando arrivano, scrivi i prezzi voce per voce e li confronti qui."
              : vedeTutto
                ? "Ragoni non ha ancora registrato preventivi per questo cantiere."
                : "Non ci sono preventivi della tua impresa per questo cantiere."}
          </Vuoto>
        ) : null}

        {vedeTutto && confrontati.length > 0 ? (
          <Sezione
            titolo="Preventivi a confronto"
            descrizione="Solo i preventivi ricevuti o scelti. Per ogni voce del computo: importo dell'impresa, prezzo unitario e differenza dal computo. Prezzi IVA esclusa."
          >
            {righe.length > 0 ? (
              <Tabella
                didascalia="Prezzi delle imprese voce per voce"
                colonne={colonneConfronto(confrontati)}
                righe={righe}
                chiave={(r) => r.voce.id}
                suTelefono="scorri"
                densa
                larga
                totali={totaliConfronto}
                etichettaTotali="Somma delle voci"
              />
            ) : (
              <p className={stili.nota}>Il computo è vuoto: si confrontano solo i totali. Scrivi il computo per confrontare le imprese voce per voce.</p>
            )}
            <Tabella
              didascalia="Totali per impresa"
              colonne={colonneTotali(c.id, righe.length, interno)}
              righe={totali}
              chiave={(t) => t.preventivoId}
              collegamento={(t) => `${indirizzoCantiere(c.id, "preventivi")}/${t.preventivoId}`}
              evidenzia={(t) => (t.migliore ? "Il più basso" : false)}
              larga={interno}
              nota={
                confronto.vociSenzaPrezzo > 0
                  ? `Il totale è quello dichiarato dall'impresa. Il computo ha ${confronto.vociSenzaPrezzo === 1 ? "1 voce" : `${confronto.vociSenzaPrezzo} voci`} senza prezzo di riferimento: la differenza dal computo si vede voce per voce, sulle voci con il prezzo.`
                  : "Il totale è quello dichiarato dall'impresa; «fuori computo» sono le voci che non corrispondono a lavorazioni del computo."
              }
            />
          </Sezione>
        ) : null}

        {preventivi.length > 0 ? (
          <Sezione titolo={vedeTutto ? "Tutti i preventivi" : "I tuoi preventivi"} descrizione={inAttesa > 0 ? `${inAttesa} ancora da ricevere.` : undefined}>
            <Tabella
              didascalia="Preventivi del cantiere"
              colonne={COLONNE_PREVENTIVI}
              righe={preventivi}
              chiave={(p) => p.id}
              collegamento={(p) => `${indirizzoCantiere(c.id, "preventivi")}/${p.id}`}
            />
          </Sezione>
        ) : null}
        <Consulente />
      </div>
    </>
  );
}
