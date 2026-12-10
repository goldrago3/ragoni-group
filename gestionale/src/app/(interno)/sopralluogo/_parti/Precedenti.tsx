// I sopralluoghi già fatti sull'immobile, dal più recente: un tocco apre il riepilogo con foto,
// check list e note. Tutta la riga è il collegamento.
import Link from "next/link";
import type { SopralluogoBreve } from "@/server/moduli/sopralluogo";
import { Assente, Data, EtichettaStato, Sezione } from "@/ui";
import { eGiudizio, INFO_GIUDIZI, quanteFoto } from "../valori";
import stili from "../sopralluogo.module.css";

export function Giudizio({ giudizio, inCorso = false }: { giudizio: string | null; inCorso?: boolean }) {
  if (inCorso) return <EtichettaStato tono="attenzione">In corso</EtichettaStato>;
  if (!eGiudizio(giudizio)) return <EtichettaStato tono="spento">Senza giudizio</EtichettaStato>;
  const info = INFO_GIUDIZI[giudizio];
  return (
    <EtichettaStato tono={info.tono} descrizione={info.descrizione}>
      {info.nome}
    </EtichettaStato>
  );
}

export function Precedenti({ sopralluoghi }: { sopralluoghi: readonly SopralluogoBreve[] }) {
  if (sopralluoghi.length === 0) return null;
  return (
    <Sezione titolo={sopralluoghi.length === 1 ? "Il sopralluogo precedente" : "Sopralluoghi precedenti"}>
      <ul className={stili.precedenti}>
        {sopralluoghi.map((s) => (
          <li key={s.id}>
            <Link href={`/sopralluogo/${s.id}`} className={stili.precedente}>
              <span className={stili.fotoTesto}>
                <strong>
                  <Data valore={s.quando} formato="estesa" />
                </strong>
                <span className={stili.schedaRiga}>
                  {s.autore ?? <Assente />} · {quanteFoto(s.foto)}
                </span>
              </span>
              <Giudizio giudizio={s.giudizio} inCorso={s.inCorso} />
            </Link>
          </li>
        ))}
      </ul>
    </Sezione>
  );
}
