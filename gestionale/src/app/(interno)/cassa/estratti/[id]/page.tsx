// Un estratto conto: le righe della banca, una scheda per riga. Per ogni riga da abbinare c'è la
// proposta automatica (stesso importo, data entro 3 giorni, movimento che va nello stesso verso in
// banca) da confermare; oppure si sceglie il movimento a mano, se ne crea uno nuovo già compilato
// con i dati della banca, o si ignora la riga (un giroconto, una riga doppia). Filtro per stato e
// pagina stanno nell'indirizzo; dopo ogni comando si torna qui, alla stessa riga.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import type { RigaMovimento } from "@/server/moduli/cassa";
import { schedaEstratto, type VoceEstratto } from "@/server/moduli/estratti";
import {
  Campo,
  conParametri,
  Data,
  Dialogo,
  EtichettaStato,
  Fila,
  GruppoKpi,
  Importo,
  IntestazionePagina,
  Kpi,
  Numero,
  paginaDa,
  Paginazione,
  parametro,
  parametroTra,
  Pulsante,
  Schede,
  Sezione,
  Vuoto,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { EtichettePagamento, EtichettaTipo } from "../../_parti/parti";
import { abbinaAzione, confermaProposteAzione, eliminaEstrattoAzione, ignoraRigaAzione, ripristinaRigaAzione, togliAbbinamentoAzione } from "../../azioni";
import { eUuid, GIORNI_ABBINAMENTO, GIORNI_CANDIDATI, NOMI_STATI_RIGA, STATI_RIGA, TONI_STATI_RIGA } from "../../valori";
import stili from "../../cassa.module.css";

export const metadata: Metadata = { title: "Estratto conto" };

const PER_PAGINA = 50;
const FILTRI_STATO = [...STATI_RIGA, "tutte"] as const;

/** Un movimento in breve, dentro la scheda di una riga: la descrizione porta alla sua scheda. */
function MovimentoBreve({ titolo, m, torna }: { titolo: string; m: RigaMovimento; torna: string }) {
  return (
    <div className={stili.movimento}>
      <p className={stili.movimentoTitolo}>{titolo}</p>
      <Link href={conParametri(`/cassa/${m.id}`, {}, { torna })} className={stili.descrizione}>
        {m.descrizione}
      </Link>
      <span className={stili.etichette}>
        <EtichettaTipo tipo={m.tipo} />
        <EtichettePagamento tipo={m.tipo} fuoriBanca={m.fuori_banca} previsto={m.previsto} />
      </span>
      <span className={stili.dettagli}>
        <Data valore={m.data} /> · {m.salvadanaio.nome} · <Importo valore={m.importo} />
      </span>
    </div>
  );
}

/** I campi nascosti di ogni comando su una riga: quale riga e dove tornare. */
function Nascosti({ riga, torna }: { riga: string; torna: string }) {
  return (
    <>
      <input type="hidden" name="riga" value={riga} />
      <input type="hidden" name="torna" value={torna} />
    </>
  );
}

function SchedaRiga({ voce, torna, scegli, scelta }: { voce: VoceEstratto; torna: string; scegli: string; scelta: boolean }) {
  const r = voce.riga;
  // Dopo un comando si torna alla stessa riga dell'elenco.
  const qui = `${torna}#riga-${r.id}`;
  const crea = conParametri("/cassa/nuovo", {}, { riga: r.id, torna });
  return (
    <li id={`riga-${r.id}`} className={stili.riga} data-scelta={scelta ? "" : undefined}>
      <div className={stili.rigaTesta}>
        <span className={stili.rigaData}>
          <Data valore={r.data} />
          {r.data_valuta && r.data_valuta !== r.data ? (
            <>
              {" "}
              · valuta <Data valore={r.data_valuta} />
            </>
          ) : null}
        </span>
        <EtichettaStato tono={TONI_STATI_RIGA[r.stato]}>{NOMI_STATI_RIGA[r.stato]}</EtichettaStato>
      </div>
      <div className={stili.rigaTesta}>
        <span className={stili.descrizione}>{r.descrizione}</span>
        <span className={stili.rigaImporto}>
          <Importo valore={r.importo} segno tono={r.importo > 0 ? "positivo" : "negativo"} conSegno={false} />
        </span>
      </div>

      {voce.movimento ? <MovimentoBreve titolo="Abbinata a" m={voce.movimento} torna={torna} /> : null}
      {voce.proposta ? <MovimentoBreve titolo={`Proposta: stesso importo, entro ${GIORNI_ABBINAMENTO} giorni`} m={voce.proposta} torna={torna} /> : null}
      {r.stato === "da_abbinare" && !voce.proposta ? (
        <p className="piccolo grigio">Nessun movimento con lo stesso importo entro {GIORNI_ABBINAMENTO} giorni: crealo, o sceglilo a mano.</p>
      ) : null}
      {r.stato === "ignorata" && r.note ? <p className="piccolo">Perché: {r.note}</p> : null}

      <div className={stili.comandi}>
        {r.stato === "da_abbinare" ? (
          <>
            {voce.proposta ? (
              <form action={abbinaAzione}>
                <Nascosti riga={r.id} torna={qui} />
                <input type="hidden" name="movimento" value={voce.proposta.id} />
                <Pulsante type="submit" dimensione="piccolo">
                  Conferma
                </Pulsante>
              </form>
            ) : null}
            <Pulsante href={crea} variante={voce.proposta ? "secondario" : "principale"} dimensione="piccolo" icona="piu">
              Crea movimento
            </Pulsante>
            <Pulsante href={scegli} variante="secondario" dimensione="piccolo">
              Scegli a mano
            </Pulsante>
            <details className={stili.ignora}>
              <summary>Ignora</summary>
              <form action={ignoraRigaAzione} className={stili.ignoraModulo}>
                <Nascosti riga={r.id} torna={qui} />
                <Campo etichetta="Perché" nome="note" maxLength={500} aiuto="Per esempio «Giroconto tra nostri conti»." facoltativo />
                <Pulsante type="submit" variante="secondario" dimensione="piccolo">
                  Ignora la riga
                </Pulsante>
              </form>
            </details>
          </>
        ) : null}
        {r.stato === "abbinata" ? (
          <form action={togliAbbinamentoAzione}>
            <Nascosti riga={r.id} torna={qui} />
            <Pulsante type="submit" variante="filo" dimensione="piccolo">
              Togli l&apos;abbinamento
            </Pulsante>
          </form>
        ) : null}
        {r.stato === "ignorata" ? (
          <form action={ripristinaRigaAzione}>
            <Nascosti riga={r.id} torna={qui} />
            <Pulsante type="submit" variante="filo" dimensione="piccolo">
              Rimetti da abbinare
            </Pulsante>
          </form>
        ) : null}
      </div>
    </li>
  );
}

export default async function PaginaEstratto({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const filtro = parametroTra(parametri, "stato", FILTRI_STATO) ?? "tutte";
  const pagina = paginaDa(parametri);
  const idRiga = parametro(parametri, "riga");
  const scheda = eUuid(id)
    ? await schedaEstratto(utente, id, { stato: filtro === "tutte" ? undefined : filtro, pagina, perPagina: PER_PAGINA, riga: eUuid(idRiga) ? idRiga : undefined })
    : null;
  if (!scheda) notFound();
  const { estratto: e, voci, scelta } = scheda;
  const base = `/cassa/estratti/${e.id}`;
  // L'elenco com'è ora (filtro e pagina), senza la scelta a mano: ci si torna dopo ogni comando.
  const torna = conParametri(base, parametri, { riga: null, esito: null });
  const idCancella = `cancella-${e.id}`;
  const quante = (s: (typeof FILTRI_STATO)[number]) => (s === "tutte" ? e.righe : s === "da_abbinare" ? e.da_abbinare : s === "abbinata" ? e.abbinate : e.ignorate);
  const etichetteFiltro = { da_abbinare: "Da abbinare", abbinata: "Abbinate", ignorata: "Ignorate", tutte: "Tutte" } as const;

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Cassa", href: "/cassa" },
          { etichetta: "Estratti conto", href: "/cassa/estratti" },
        ]}
        sopratitolo={
          <>
            {e.banca ? `${e.banca} · ` : ""}
            {e.dal && e.al ? (
              <>
                dal <Data valore={e.dal} /> al <Data valore={e.al} />
              </>
            ) : (
              "periodo non indicato"
            )}
          </>
        }
        titolo={e.nome_file}
        azionePrincipale={
          scheda.proposte > 0 ? (
            <form action={confermaProposteAzione}>
              <input type="hidden" name="estratto" value={e.id} />
              <input type="hidden" name="torna" value={torna} />
              <Pulsante type="submit">{scheda.proposte === 1 ? "Conferma 1 proposta" : `Conferma ${scheda.proposte} proposte`}</Pulsante>
            </form>
          ) : undefined
        }
        azioni={
          <Dialogo
            titolo="Cancellare l'estratto conto?"
            apri={{ etichetta: "Cancella", variante: "secondario", icona: "chiudi" }}
            azioni={
              <Pulsante type="submit" form={idCancella} variante="pericolo">
                Cancella l&apos;estratto
              </Pulsante>
            }
          >
            <form id={idCancella} action={eliminaEstrattoAzione}>
              <input type="hidden" name="estratto" value={e.id} />
            </form>
            <p>
              Le {e.righe} righe della banca di «{e.nome_file}» spariscono. I movimenti della cassa restano, senza il legame con la banca. Lo stesso file si
              può importare di nuovo.
            </p>
          </Dialogo>
        }
      >
        <Schede
          etichetta="Righe per stato"
          attiva={conParametri(base, {}, { stato: filtro })}
          schede={FILTRI_STATO.map((s) => ({ etichetta: etichetteFiltro[s], href: conParametri(base, {}, { stato: s }), conteggio: quante(s) }))}
        />
      </IntestazionePagina>

      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />

        <GruppoKpi etichetta="L'estratto in numeri">
          <Kpi
            etichetta="Da abbinare"
            valore={<Numero valore={e.da_abbinare} />}
            tono={e.da_abbinare > 0 ? "attenzione" : "positivo"}
            giudizio={e.da_abbinare > 0 ? undefined : "tutto fatto"}
            nota={e.da_abbinare > 0 ? `${scheda.proposte} con una proposta` : "Nessuna riga in sospeso"}
          />
          <Kpi etichetta="Entrate" valore={<Importo valore={e.entrate} />} nota={`${e.righe} righe in tutto`} />
          <Kpi etichetta="Uscite" valore={<Importo valore={e.uscite} />} />
          <Kpi etichetta="Saldo finale" valore={<Importo valore={e.saldo_finale} />} nota="Per la quadratura" href="/cassa/quadratura" />
        </GruppoKpi>

        {scelta ? (
          <Sezione
            id="scelta"
            titolo="Scegli il movimento"
            descrizione={`Movimenti che vanno nello stesso verso della riga, entro ${GIORNI_CANDIDATI} giorni, non ancora abbinati. Uno non ancora pagato diventa pagato, con la data della banca.`}
          >
            <div className={stili.movimento}>
              <p className={stili.movimentoTitolo}>Riga della banca</p>
              <span className={stili.descrizione}>{scelta.riga.descrizione}</span>
              <span className={stili.dettagli}>
                <Data valore={scelta.riga.data} /> ·{" "}
                <Importo valore={scelta.riga.importo} segno tono={scelta.riga.importo > 0 ? "positivo" : "negativo"} conSegno={false} />
              </span>
            </div>
            {scelta.candidati.length > 0 ? (
              <ul className={stili.candidati}>
                {scelta.candidati.map((c) => (
                  <li key={c.id} className={stili.candidato}>
                    <span>
                      <span className={stili.descrizione}>{c.descrizione}</span>
                      <span className={stili.dettagli}>
                        <Data valore={c.data} /> · {c.salvadanaio.nome} · <Importo valore={c.importo} />
                        {c.previsto ? " · non ancora pagato" : ""}
                      </span>
                    </span>
                    <form action={abbinaAzione}>
                      <Nascosti riga={scelta.riga.id} torna={`${torna}#riga-${scelta.riga.id}`} />
                      <input type="hidden" name="movimento" value={c.id} />
                      <Pulsante type="submit" dimensione="piccolo">
                        Abbina
                      </Pulsante>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <Vuoto titolo="Nessun movimento adatto" livello={3} compatto>
                Nessun movimento nello stesso verso entro {GIORNI_CANDIDATI} giorni: crealo con i dati della banca.
              </Vuoto>
            )}
            <Fila>
              <Pulsante href={conParametri("/cassa/nuovo", {}, { riga: scelta.riga.id, torna })} variante="secondario" icona="piu">
                Crea movimento
              </Pulsante>
              <Pulsante href={`${torna}#riga-${scelta.riga.id}`} variante="filo">
                Chiudi la scelta
              </Pulsante>
            </Fila>
          </Sezione>
        ) : null}

        {voci.length > 0 ? (
          <ol className={stili.righe} aria-label={`Righe della banca: ${etichetteFiltro[filtro].toLowerCase()}`}>
            {voci.map((v) => (
              <SchedaRiga
                key={v.riga.id}
                voce={v}
                torna={torna}
                scegli={`${conParametri(base, parametri, { riga: v.riga.id, esito: null })}#scelta`}
                scelta={scelta?.riga.id === v.riga.id}
              />
            ))}
          </ol>
        ) : filtro === "da_abbinare" ? (
          <Vuoto
            titolo="Nessuna riga da abbinare"
            azione={
              <Pulsante href="/cassa/quadratura" variante="secondario">
                Controlla la quadratura
              </Pulsante>
            }
          >
            Ogni riga di questo estratto è abbinata a un movimento o ignorata.
          </Vuoto>
        ) : (
          <Vuoto
            titolo="Nessuna riga qui"
            azione={
              <Pulsante href={conParametri(base, {}, { stato: "tutte" })} variante="secondario">
                Mostra tutte le righe
              </Pulsante>
            }
          />
        )}
        <Paginazione pagina={pagina} totale={scheda.totale} perPagina={PER_PAGINA} percorso={base} parametri={parametri} cosa={["riga", "righe"]} />
      </div>
    </>
  );
}
