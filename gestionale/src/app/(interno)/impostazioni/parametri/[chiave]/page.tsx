// Un gruppo di parametri: i valori della versione in vigore (o di quella scelta con ?versione=),
// che cosa è cambiato rispetto alla precedente e lo storico di tutte le versioni.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { formatoDataEstesa, maiuscolaIniziale } from "@/lib/formato";
import { richiediInterno } from "@/server/contesto";
import { storicoParametri, type VersioneParametri } from "@/server/moduli/impostazioni";
import {
  Assente,
  Avviso,
  Data,
  Dato,
  ElencoDati,
  EtichettaStato,
  EtichettaStima,
  IntestazionePagina,
  parametro,
  Pila,
  Pulsante,
  Sezione,
  Tabella,
  type Colonna,
  type Parametri,
} from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import { CambiVersione } from "../CambiVersione";
import { eGruppoNoto, formaDi, nomeDelGruppo } from "../forme";
import { differenze, prossimaVersione, statoVersione, versioneInVigore, type StatoVersione } from "../valori";
import { ValoriGruppo } from "../ValoriGruppo";
import stili from "../../impostazioni.module.css";

const CHIAVE = /^[a-z][a-z0-9_]{0,59}$/;

export async function generateMetadata({ params }: { params: Promise<{ chiave: string }> }): Promise<Metadata> {
  const { chiave } = await params;
  return { title: CHIAVE.test(chiave) ? `Parametri: ${nomeDelGruppo(chiave)}` : "Parametri" };
}

const STATI: Record<StatoVersione, { nome: string; tono: "positivo" | "neutro" | "spento" }> = {
  in_vigore: { nome: "In vigore", tono: "positivo" },
  futura: { nome: "Futura", tono: "neutro" },
  superata: { nome: "Superata", tono: "spento" },
};

/** Dalla più vecchia alla più recente: a pari data vale l'ultima inserita. */
function cronologico(a: VersioneParametri, b: VersioneParametri): number {
  return a.validoDal.localeCompare(b.validoDal) || Date.parse(a.creatoIl) - Date.parse(b.creatoIl);
}

export default async function PaginaGruppo({ params, searchParams }: { params: Promise<{ chiave: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { chiave } = await params;
  if (!CHIAVE.test(chiave)) notFound();
  const parametri = await searchParams;
  const { oggi, versioni } = await storicoParametri(utente, chiave);
  if (versioni.length === 0 && !eGruppoNoto(chiave)) notFound();

  const inVigore = versioneInVigore(versioni, oggi);
  const prossima = prossimaVersione(versioni, oggi);
  const scelta = parametro(parametri, "versione");
  const mostrata = versioni.find((v) => v.id === scelta) ?? inVigore ?? prossima ?? versioni[0] ?? null;
  const forma = formaDi(chiave, mostrata?.valore);
  const nome = maiuscolaIniziale(forma.nome);
  const percorso = `/impostazioni/parametri/${chiave}`;

  const ordinate = [...versioni].sort(cronologico);
  const posizione = mostrata ? ordinate.findIndex((v) => v.id === mostrata.id) : -1;
  const precedente = posizione > 0 ? (ordinate[posizione - 1] ?? null) : null;
  const confronto = mostrata && precedente ? differenze(forma.campi, precedente.valore, mostrata.valore) : null;
  const statoMostrata = mostrata ? statoVersione(mostrata, inVigore, oggi) : null;

  const colonne: Colonna<VersioneParametri>[] = [
    {
      chiave: "dal",
      titolo: "Valida dal",
      principale: true,
      larghezza: "stretta",
      cella: (v) => <Data valore={v.validoDal} />,
    },
    {
      chiave: "stato",
      titolo: "Stato",
      telefono: "testa",
      cella: (v) => {
        const stato = STATI[statoVersione(v, inVigore, oggi)];
        return (
          <>
            <EtichettaStato tono={stato.tono}>{stato.nome}</EtichettaStato> {v.esempio ? <EtichettaStato tono="attenzione">Esempio</EtichettaStato> : null}
          </>
        );
      },
    },
    { chiave: "nota", titolo: "Nota", larghezza: "larga", cella: (v) => v.nota ?? <Assente /> },
    {
      chiave: "inserita",
      titolo: "Inserita",
      cella: (v) => (
        <>
          <Data valore={v.creatoIl} formato="data-ora" />
          <span className={stili.descrizione}>{v.autore ?? (v.esempio ? "installazione" : "—")}</span>
        </>
      ),
    },
  ];

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Impostazioni", href: "/impostazioni/parametri" },
          { etichetta: "Parametri", href: "/impostazioni/parametri" },
        ]}
        titolo={nome}
        sottotitolo={forma.descrizione}
        azionePrincipale={
          utente.eAdmin ? (
            <Pulsante href={`${percorso}/nuova`} icona="piu">
              Nuova versione
            </Pulsante>
          ) : undefined
        }
      />
      <Pila spazio="sezioni">
        <MessaggioFlash parametri={parametri} />
        {!inVigore ? (
          <Avviso tipo="errore" titolo="Nessuna versione in vigore">
            Oggi questo gruppo non ha valori: i conti che lo usano si fermano.{" "}
            {utente.eAdmin ? "Crea la prima versione." : "La crea l'amministratore."}
          </Avviso>
        ) : inVigore.esempio ? (
          <Avviso tipo="attenzione" titolo="Valori di esempio">
            Sono i valori messi all&apos;installazione, non quelli veri.{" "}
            {utente.eAdmin ? "Crea una versione nuova con i valori veri, anche uguali: diventano veri." : "Li sostituisce l'amministratore."}
          </Avviso>
        ) : null}
        {prossima ? (
          <Avviso tipo="info" titolo={`Dal ${formatoDataEstesa(prossima.validoDal)} cambia`}>
            C&apos;è già una versione futura{prossima.nota ? `: «${prossima.nota}»` : ""}.{" "}
            <Pulsante href={`${percorso}?versione=${prossima.id}`} variante="filo">
              Vedi la versione futura
            </Pulsante>
          </Avviso>
        ) : null}
        {forma.fiscale ? (
          <p className={stili.nota}>
            <EtichettaStima /> I conti fatti con aliquote, imposte e IVA di questo gruppo restano una stima.
          </p>
        ) : null}

        {mostrata && statoMostrata ? (
          <Sezione
            titolo={statoMostrata === "in_vigore" ? "Valori in vigore" : statoMostrata === "futura" ? "Versione futura" : "Versione superata"}
            descrizione={
              <>
                Valida dal <Data valore={mostrata.validoDal} formato="estesa" />
                {mostrata.esempio ? " · valori di esempio" : ""}
              </>
            }
            azioni={
              statoMostrata !== "in_vigore" && inVigore ? (
                <Pulsante href={percorso} variante="secondario">
                  Torna a quella in vigore
                </Pulsante>
              ) : undefined
            }
          >
            <Pila>
              <ValoriGruppo campi={forma.campi} valore={mostrata.valore} />
              <ElencoDati>
                <Dato termine="Nota">{mostrata.nota ?? <Assente />}</Dato>
                <Dato termine="Inserita">
                  <Data valore={mostrata.creatoIl} formato="data-ora" /> · {mostrata.autore ?? (mostrata.esempio ? "installazione" : "—")}
                </Dato>
              </ElencoDati>
            </Pila>
          </Sezione>
        ) : null}

        {confronto && precedente ? (
          <Sezione titolo="Che cosa è cambiato" descrizione={<>Rispetto alla versione valida dal <Data valore={precedente.validoDal} />.</>}>
            {confronto.cambi.length === 0 ? (
              <p className={stili.nota}>Gli stessi valori della versione precedente.</p>
            ) : (
              <>
                <CambiVersione cambi={confronto.cambi} />
                <p className={stili.nota}>{confronto.invariati} voci restano uguali.</p>
              </>
            )}
          </Sezione>
        ) : null}

        <Sezione titolo="Storico delle versioni" descrizione="Nessuna versione si cancella o si modifica: ogni cambio ne aggiunge una.">
          <Tabella
            didascalia={`Versioni di ${nome}`}
            colonne={colonne}
            righe={versioni}
            chiave={(v) => v.id}
            collegamento={(v) => `${percorso}?versione=${v.id}`}
            evidenzia={(v) => (v.id === mostrata?.id ? "versione mostrata sopra" : false)}
            vuoto="Ancora nessuna versione."
          />
        </Sezione>
      </Pila>
    </>
  );
}
