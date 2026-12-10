// I sopralluoghi dell'immobile, dal più recente: in corso o giudizio, orari, chi l'ha fatto e
// quante verifiche sono da guardare. Si fanno dal telefono, dalla pagina Sopralluogo.
import Link from "next/link";
import type { SopralluogoBreve } from "@/server/moduli/immobili";
import { Assente, Data, EtichettaStato, Pulsante, Sezione, Vuoto } from "@/ui";
import { orarioSopralluogo, statoSopralluogo } from "../valori";
import stili from "../scheda.module.css";

function riepilogo(s: SopralluogoBreve): string {
  if (s.verifiche === 0) return "Nessuna verifica";
  const verifiche = s.verifiche === 1 ? "1 verifica" : `${s.verifiche} verifiche`;
  return s.daGuardare > 0 ? `${verifiche}, ${s.daGuardare} da guardare` : verifiche;
}

export function Sopralluoghi({ beneId, sopralluoghi }: { beneId: string; sopralluoghi: SopralluogoBreve[] }) {
  const nuovo = `/sopralluogo/nuovo?bene=${beneId}`;
  return (
    <Sezione
      titolo="Sopralluoghi"
      azioni={
        <Pulsante href={nuovo} variante="filo" icona="sopralluogo">
          Nuovo sopralluogo
        </Pulsante>
      }
    >
      {sopralluoghi.length === 0 ? (
        <Vuoto
          titolo="Nessun sopralluogo"
          livello={3}
          compatto
          azione={
            <Pulsante href={nuovo} icona="sopralluogo">
              Inizia il sopralluogo
            </Pulsante>
          }
        >
          Verifiche, note e foto si raccolgono dal telefono durante la visita.
        </Vuoto>
      ) : (
        <ul className={stili.elenco}>
          {sopralluoghi.map((s) => {
            const stato = statoSopralluogo(s);
            const orario = orarioSopralluogo(s);
            return (
              <li key={s.id}>
                <span className={stili.voceCollegata}>
                  <Link href={`/sopralluogo/${s.id}`}>
                    Sopralluogo del <Data valore={s.quando} formato="estesa" />
                  </Link>
                  <span className={stili.sotto}>
                    {orario ? `${orario} · ` : null}
                    {s.autore ?? <Assente />} · {riepilogo(s)}
                  </span>
                  {s.note ? <span className={stili.sotto}>{s.note}</span> : null}
                </span>
                <EtichettaStato tono={stato.tono}>{stato.nome}</EtichettaStato>
              </li>
            );
          })}
        </ul>
      )}
    </Sezione>
  );
}
