"use client";
// Il modulo del token nuovo: nome, permesso e durata. Dopo la creazione, al posto del modulo
// compare il token, da copiare subito (non si vede più), con il comando e la configurazione per
// collegare Claude. «Ho copiato il token» lo toglie dallo schermo e riporta il modulo.
import { useActionState, useState } from "react";
import { STATO_VUOTO } from "@/lib/moduli";
import { Avviso, BarraAzioni, Campo, Data, Pulsante, Riquadro, Scelta, type Opzione } from "@/ui";
import { RiepilogoErrori } from "../../_parti/RiepilogoErrori";
import { idCampo } from "../../_parti/valori";
import { CopiaTesto } from "../_parti/CopiaTesto";
import { creaTokenAzione } from "./azioni";
import { NOMI_CAMPI_TOKEN, type StatoModuloToken } from "./tipi";
import stili from "../impostazioni.module.css";

export function ModuloToken({ permessi, durate }: { permessi: (Opzione & { descrizione: string })[]; durate: Opzione[] }) {
  const [stato, invia, inAttesa] = useActionState<StatoModuloToken, FormData>(creaTokenAzione, STATO_VUOTO);
  const [chiuso, setChiuso] = useState<StatoModuloToken | null>(null);

  if (stato.creato && chiuso !== stato) {
    const creato = stato.creato;
    return (
      <Riquadro titolo={`Token «${creato.nome}» creato`} variante="carta">
        <div className={stili.modulo}>
          <Avviso tipo="attenzione" titolo="Copialo adesso: non si vede più" ruolo="status">
            Nel gestionale resta solo un&apos;impronta, da cui il token non si ricava. Trattalo come una password: chi lo ha entra come te.
            Scade il <Data valore={creato.scadeIl} formato="estesa" />.
          </Avviso>
          <CopiaTesto testo={creato.token} etichetta="Token" />
          <h3 className={stili.titoloBozza}>Collegare Claude Code</h3>
          <p className={stili.nota}>Nel terminale, una volta sola:</p>
          <CopiaTesto testo={creato.comando} etichetta="Comando" multiriga />
          <h3 className={stili.titoloBozza}>Collegare un altro programma (Claude Desktop, altri client MCP)</h3>
          <p className={stili.nota}>
            Indirizzo del server MCP: <code>{creato.url}</code>. Ogni richiesta porta l&apos;intestazione <code>Authorization: Bearer</code> seguita
            dal token. Nei programmi che leggono un file di configurazione:
          </p>
          <CopiaTesto testo={creato.configurazione} etichetta="Configurazione" multiriga />
          <BarraAzioni>
            <Pulsante type="button" onClick={() => setChiuso(stato)}>
              Ho copiato il token
            </Pulsante>
          </BarraAzioni>
        </div>
      </Riquadro>
    );
  }

  const valori = stato.creato ? {} : (stato.valori ?? {});
  return (
    <form action={invia} noValidate className={stili.modulo}>
      <RiepilogoErrori stato={stato.creato ? STATO_VUOTO : stato} nomi={NOMI_CAMPI_TOKEN} />
      <Campo
        id={idCampo("nome")}
        nome="nome"
        etichetta="Nome del token"
        autoComplete="off"
        defaultValue={valori.nome ?? ""}
        errore={stato.creato ? undefined : stato.errori?.nome}
        maxLength={80}
        aiuto="Per riconoscerlo nell'elenco: «Claude Code portatile», «Claude Desktop ufficio»."
      />
      <Scelta
        legenda="Che cosa può fare Claude"
        nome="permesso"
        opzioni={permessi}
        valore={valori.permesso ?? "lettura"}
        errore={stato.creato ? undefined : stato.errori?.permesso}
        obbligatorio
      />
      <Scelta
        legenda="Durata"
        nome="durata"
        opzioni={durate}
        valore={valori.durata ?? "90"}
        errore={stato.creato ? undefined : stato.errori?.durata}
        aiuto="Alla scadenza Claude non entra più: si crea un token nuovo."
        inRiga
        obbligatorio
      />
      <BarraAzioni>
        <Pulsante type="submit" disabled={inAttesa}>
          {inAttesa ? "Creazione…" : "Crea il token"}
        </Pulsante>
      </BarraAzioni>
    </form>
  );
}
