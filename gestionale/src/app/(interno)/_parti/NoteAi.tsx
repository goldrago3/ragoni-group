// Le Note AI di una scheda: scritte da Claude tramite il server MCP, sempre in coda, con data
// e autore (il nome del token). Nessuno le modifica: si leggono e basta. Le Note mie sono
// un'altra cosa (campo dell'immobile, solo amministratore).
import { formatoDataOra } from "@/lib/formato";
import type { Utente } from "@/server/contesto";
import { noteAiDi, type LegameNota } from "@/server/moduli/storico";
import { Sezione, Vuoto } from "@/ui";
import stili from "./parti.module.css";

export async function NoteAi({ utente, legame, titolo = "Note AI" }: { utente: Utente; legame: LegameNota; titolo?: string }) {
  const note = await noteAiDi(utente, legame);
  return (
    <Sezione titolo={titolo} descrizione="Scritte da Claude, in coda e con la data. Non si modificano.">
      {note.length === 0 ? (
        <Vuoto titolo="Nessuna nota" compatto livello={3}>
          Le note arrivano dalle routine di Claude (strumento aggiungi_nota_ai).
        </Vuoto>
      ) : (
        <ol className={stili.note}>
          {note.map((n) => (
            <li key={n.id} className={stili.nota}>
              <p className="piccolo grigio">
                <span className="cifre">{formatoDataOra(n.creato_il)}</span> · {n.autore}
              </p>
              <p className={stili.testoNota}>{n.testo}</p>
            </li>
          ))}
        </ol>
      )}
    </Sezione>
  );
}
