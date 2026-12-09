// Nuova versione di un Calcolo ROI: il modulo parte dai dati del calcolo salvato. Un calcolo
// salvato non cambia mai: al salvataggio nasce la versione successiva (preventivo o definitivo),
// ricalcolata dal server con i parametri in vigore oggi.
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { richiediInterno } from "@/server/contesto";
import { calcoloDaId, parametriConti, versioniDelBene, type ParametriModulo } from "@/server/moduli/conti";
import { messaggioDa } from "@/server/moduli/azioni";
import { Avviso, Data, IntestazionePagina, Pila, Pulsante } from "@/ui";
import { NomeImmobile } from "../../../_parti/NomeImmobile";
import { valoriDaDatiSalvati } from "../../modulo";
import { nomeCalcolo } from "../../tipi";
import { ModuloCalcolo } from "../../_parti/ModuloCalcolo";
import { prossimeVersioni } from "../../valori";

export const metadata: Metadata = { title: "Nuova versione del calcolo" };

export default async function PaginaNuovaVersione({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const calcolo = await calcoloDaId(utente, id);
  if (!calcolo) notFound();
  // Un max veloce non ha versioni da modificare: si rifà dal suo calcolatore.
  if (calcolo.tipo === "veloce") redirect(`/conti/max-veloce?bene=${calcolo.beneId}`);

  let parametri: ParametriModulo | null = null;
  let problema: string | null = null;
  try {
    parametri = await parametriConti(utente);
  } catch (errore) {
    problema = messaggioDa(errore);
  }
  const versioni = await versioniDelBene(utente, calcolo.beneId);
  const tipo = calcolo.tipo;
  const iniziali = valoriDaDatiSalvati(calcolo.dati, { beneId: calcolo.beneId, tipo, titolo: calcolo.titolo });
  // Il nome dell'immobile si prende sempre da quello di oggi: l'indirizzo può essere cambiato.
  iniziali.immobile = calcolo.nome;
  const percorso = `/conti/${calcolo.id}`;

  return (
    <>
      <IntestazionePagina
        briciole={[
          { etichetta: "Calcolo ROI", href: "/conti" },
          { etichetta: nomeCalcolo(calcolo.tipo, calcolo.versione), href: percorso },
        ]}
        sopratitolo={<NomeImmobile beneId={calcolo.beneId} codice={calcolo.codice} nome={calcolo.nome} />}
        titolo="Nuova versione"
        sottotitolo={
          <>
            Parte da {nomeCalcolo(calcolo.tipo, calcolo.versione)} del <Data valore={calcolo.creatoIl} formato="breve" />. Quella resta
            com&apos;è: salvando nasce la versione successiva.
          </>
        }
      />
      <Pila spazio="sezioni">
        {parametri ? (
          <ModuloCalcolo
            iniziali={iniziali}
            parametri={parametri.calcoloRoi}
            parametriEsempio={parametri.esempio.calcoloRoi}
            prossime={prossimeVersioni(versioni)}
            annulla={percorso}
          />
        ) : (
          <Avviso
            tipo="errore"
            titolo="Il calcolo non si può fare"
            azioni={
              <Pulsante href={percorso} variante="secondario">
                Torna al calcolo
              </Pulsante>
            }
          >
            {problema}
          </Avviso>
        )}
      </Pila>
    </>
  );
}
