// Dati e squadra di un cantiere (solo amministratore e soci): stato, date, budget, descrizione,
// cliente; e chi ci lavora, con il suo ruolo. Un collaboratore assegnato trova il cantiere tra i
// suoi e ne vede quello che il ruolo gli permette (policy del database).
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { assegnazioniCantiere, collaboratoriAssegnabili, opzioniNuovoCantiere } from "@/server/moduli/cantieri";
import { BarraAzioni, Dialogo, EtichettaStato, Pulsante, Sezione, Selezione, Tabella, Vuoto, type Colonna, type Parametri } from "@/ui";
import { MessaggioFlash } from "@/ui/server";
import type { Assegnazione } from "@/server/moduli/cantieri";
import { NOMI_RUOLI_CANTIERE, RUOLI_CANTIERE } from "../../_lib/nomi";
import { apriCantiere } from "../../_parti/accesso";
import { ModuloCantiere } from "../../_parti/ModuloCantiere";
import { TestaParte } from "../../_parti/TestaCantiere";
import { assegnaAzione, togliAssegnazioneAzione } from "../../azioni";
import stili from "../../cantieri.module.css";

export const metadata: Metadata = { title: "Dati e squadra del cantiere" };

function colonne(cantiereId: string): Colonna<Assegnazione>[] {
  return [
    { chiave: "nome", titolo: "Persona", principale: true, cella: (a) => a.nome },
    { chiave: "ruolo", titolo: "Ruolo", cella: (a) => NOMI_RUOLI_CANTIERE[a.ruolo] },
    { chiave: "email", titolo: "Email", telefono: "nascondi", cella: (a) => a.email },
    {
      chiave: "attivo",
      titolo: "Accesso",
      telefono: "testa",
      cella: (a) => <EtichettaStato tono={a.attivo ? "positivo" : "spento"}>{a.attivo ? "Attivo" : "Disattivato"}</EtichettaStato>,
    },
    {
      chiave: "azioni",
      titolo: <span className="solo-lettori">Comandi</span>,
      etichetta: "Comandi",
      tipo: "azioni",
      cella: (a) => (
        <Dialogo
          titolo={`Togliere ${a.nome} dal cantiere?`}
          descrizione={`Non vedrà più il cantiere come ${NOMI_RUOLI_CANTIERE[a.ruolo].toLowerCase()}. Quello che ha scritto (diario, SAL) resta.`}
          apri={{ etichetta: "Togli", variante: "secondario" }}
          azioni={
            <Pulsante type="submit" form={`togli-${a.id}`} variante="pericolo">
              Togli dal cantiere
            </Pulsante>
          }
        >
          <form id={`togli-${a.id}`} action={togliAssegnazioneAzione}>
            <input type="hidden" name="cantiereId" value={cantiereId} />
            <input type="hidden" name="assegnazioneId" value={a.id} />
          </form>
        </Dialogo>
      ),
    },
  ];
}

export default async function PaginaModificaCantiere({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Parametri> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  const parametri = await searchParams;
  const aperto = await apriCantiere(utente, id);
  const c = aperto.cantiere;
  const [assegnazioni, collaboratori, opzioni] = await Promise.all([
    assegnazioniCantiere(utente, c.id),
    collaboratoriAssegnabili(utente),
    c.cliente_id ? opzioniNuovoCantiere(utente) : Promise.resolve(null),
  ]);

  return (
    <>
      <TestaParte aperto={aperto} parte="riepilogo" titolo="Dati e squadra" />
      <div className={stili.pagina}>
        <MessaggioFlash parametri={parametri} />
        <Sezione titolo="Dati del cantiere">
          <ModuloCantiere
            cantiereId={c.id}
            clienti={opzioni ? opzioni.clienti.map((k) => ({ valore: k.id, etichetta: k.nome })) : undefined}
            iniziali={{
              clienteId: c.cliente_id ?? "",
              stato: c.stato,
              inizioPrevisto: c.inizio_previsto ?? "",
              finePrevista: c.fine_prevista ?? "",
              inizioEffettivo: c.inizio_effettivo ?? "",
              fineEffettiva: c.fine_effettiva ?? "",
              budgetLavori: c.budget_lavori === null ? "" : String(c.budget_lavori).replace(".", ","),
              descrizione: c.descrizione ?? "",
            }}
            annulla={`/cantieri/${c.id}`}
          />
        </Sezione>

        <Sezione
          id="squadra"
          titolo="Squadra"
          descrizione="Tecnico, direttore dei lavori e impresa: ognuno vede il cantiere per il suo ruolo. L'impresa vede solo i suoi preventivi, SAL e pagamenti."
        >
          <Tabella
            didascalia="Persone assegnate al cantiere"
            colonne={colonne(c.id)}
            righe={assegnazioni}
            chiave={(a) => a.id}
            vuoto={
              <Vuoto titolo="Nessuno assegnato" compatto livello={3}>
                Assegna qui sotto chi lavora al cantiere.
              </Vuoto>
            }
          />
          {collaboratori.length === 0 ? (
            <p className={stili.nota}>Non ci sono collaboratori con l&apos;accesso attivo: si invitano da Impostazioni, Utenti.</p>
          ) : (
            <form action={assegnaAzione} className={stili.modulo}>
              <input type="hidden" name="cantiereId" value={c.id} />
              <Selezione
                etichetta="Persona"
                nome="utenteId"
                vuota="Scegli il collaboratore"
                opzioni={collaboratori.map((p) => ({ valore: p.id, etichetta: `${p.nome} (${p.email})` }))}
                required
              />
              <Selezione
                etichetta="Ruolo nel cantiere"
                nome="ruolo"
                vuota="Scegli il ruolo"
                opzioni={RUOLI_CANTIERE.map((r) => ({ valore: r, etichetta: NOMI_RUOLI_CANTIERE[r] }))}
                required
              />
              <BarraAzioni>
                <Pulsante type="submit" variante="secondario" icona="piu">
                  Assegna al cantiere
                </Pulsante>
              </BarraAzioni>
            </form>
          )}
        </Sezione>
      </div>
    </>
  );
}
