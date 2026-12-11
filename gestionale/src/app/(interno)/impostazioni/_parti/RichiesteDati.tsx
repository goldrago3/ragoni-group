// Il filtro rapido dell'amministratore nel registro: le richieste dei propri dati (GDPR, articoli
// 15 e 20) che gli investitori mandano dalla loro area, in «Profilo e sicurezza». Non parte nessuna
// email (src/server/moduli/area.ts): le richieste si trovano solo qui, e la risposta va data entro
// 30 giorni (articolo 12). Il filtro è l'evento nell'indirizzo, come gli altri: la vista si salva.
import { Avviso, conParametri, Pulsante } from "@/ui";
import { EVENTO_RICHIESTA_DATI } from "./valori";
import stili from "../impostazioni.module.css";

export function RichiesteDati({ eAdmin, evento, percorso }: { eAdmin: boolean; evento: string | undefined; percorso: string }) {
  if (!eAdmin) return null;
  if (evento === EVENTO_RICHIESTA_DATI) {
    return (
      <Avviso
        tipo="info"
        titolo="Richieste dei propri dati: da evadere entro 30 giorni"
        azioni={
          <Pulsante href="/impostazioni/privacy" variante="secondario">
            Vai a Privacy
          </Pulsante>
        }
      >
        Le manda un investitore dalla sua area, in «Profilo e sicurezza»: non arriva nessuna email, c&apos;è solo questa voce. Entro 30 giorni
        dalla richiesta esporta i suoi dati da Impostazioni › Privacy e consegnaglieli in modo sicuro.
      </Avviso>
    );
  }
  return (
    <div className={stili.comandi}>
      <Pulsante href={conParametri(percorso, {}, { evento: EVENTO_RICHIESTA_DATI })} variante="secondario" icona="filtri">
        Richieste dei propri dati
      </Pulsante>
    </div>
  );
}
