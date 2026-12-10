"use client";
// Il modulo dell'invito: email, nome, ruolo, lingua e scheda in rubrica. Se l'azione restituisce
// il link (dimostrazione), al posto del modulo compare il link da copiare.
import { useActionState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { BarraAzioni, Campo, Pulsante, Riquadro, Scelta, Selezione, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../../../_parti/RiepilogoErrori";
import { idCampo } from "../../../_parti/valori";
import { CopiaTesto } from "../../_parti/CopiaTesto";
import { invitaAzione } from "../azioni";
import { NOMI_CAMPI_INVITO, type StatoModuloInvito } from "../tipi";
import stili from "../../impostazioni.module.css";

export function ModuloInvito({
  ruoli,
  contatti,
  iniziali,
}: {
  ruoli: (Opzione & { descrizione: string })[];
  contatti: Opzione[];
  iniziali: { nome: string; email: string; contatto: string; ruolo: string };
}) {
  const [stato, invia, inAttesa] = useActionState<StatoModuloInvito, FormData>(invitaAzione, STATO_VUOTO);

  if (stato.invito) {
    return (
      <Riquadro titolo="Invito pronto" variante="carta">
        <div className={stili.modulo}>
          <p className={stili.nota}>
            Manda questo link a {stato.invito.email} come preferisci. Vale 7 giorni e si usa una volta sola: chi lo apre sceglie la password.
          </p>
          <CopiaTesto testo={stato.invito.link} etichetta="Link dell'invito" />
          <BarraAzioni>
            <Pulsante href="/impostazioni/utenti">Torna a Utenti e inviti</Pulsante>
          </BarraAzioni>
        </div>
      </Riquadro>
    );
  }

  const valori = stato.valori ?? {};
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <RiepilogoErrori stato={stato} nomi={NOMI_CAMPI_INVITO} />
      <Campo
        id={idCampo("email")}
        nome="email"
        etichetta="Email"
        tipo="email"
        autoComplete="off"
        defaultValue={valori.email ?? iniziali.email}
        errore={stato.errori?.email}
        maxLength={254}
        aiuto="Il link arriva qui; è anche il nome per entrare."
      />
      <Campo
        id={idCampo("nome")}
        nome="nome"
        etichetta="Nome e cognome"
        autoComplete="off"
        defaultValue={valori.nome ?? iniziali.nome}
        errore={stato.errori?.nome}
        maxLength={120}
      />
      <Scelta legenda="Ruolo" nome="ruolo" opzioni={ruoli} valore={valori.ruolo ?? iniziali.ruolo} errore={stato.errori?.ruolo} obbligatorio />
      <Selezione
        id={idCampo("lingua")}
        nome="lingua"
        etichetta="Lingua"
        defaultValue={valori.lingua ?? "it"}
        errore={stato.errori?.lingua}
        opzioni={[
          { valore: "it", etichetta: "Italiano" },
          { valore: "en", etichetta: "English" },
        ]}
        aiuto="Per l'area riservata e le email."
        larghezza="meta"
      />
      <Selezione
        id={idCampo("contatto")}
        nome="contatto"
        etichetta="Scheda in rubrica"
        defaultValue={valori.contatto ?? iniziali.contatto}
        errore={stato.errori?.contatto}
        opzioni={contatti}
        vuota="Nessuna scheda"
        facoltativo
        aiuto="Serve a investitori e clienti (vedono i dati legati alla loro scheda) e alle imprese. Qui ci sono le schede non ancora collegate a un accesso."
      />
      <BarraAzioni>
        <Pulsante href="/impostazioni/utenti" variante="secondario">
          Annulla
        </Pulsante>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Invio…" : "Manda l'invito"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
