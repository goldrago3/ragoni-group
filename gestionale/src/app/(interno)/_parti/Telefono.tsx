// Il telefono di una persona come collegamento tel:, da toccare per chiamare: dal telefono è il
// comando che si usa di più (Chiamate del mercato, scheda immobile, rubrica). Sta qui perché ogni
// modulo che mostra una persona deve mostrare il numero allo stesso modo; la regola che lo
// trasforma in collegamento è collegamentoTelefono (valori.ts), pura e provata a parte.
import { classi } from "@/ui";
import { collegamentoTelefono } from "./valori";
import stili from "./parti.module.css";

/**
 * Il telefono come collegamento tel: (si chiama con un tocco); il numero scritto se non si può.
 * `grande` è il pulsante delle Chiamate: alto quanto un pollice, con la parola «Chiama».
 * `className` lascia alla pagina il posto nel suo impaginato (per esempio a tutta riga sul telefono).
 */
export function Telefono({ numero, grande = false, className }: { numero: string | null; grande?: boolean; className?: string }) {
  if (!numero) return null;
  const collegamento = collegamentoTelefono(numero);
  if (!collegamento) return <span className="cifre">{numero}</span>;
  return (
    <a href={collegamento} className={classi(grande ? stili.telefonoGrande : stili.telefono, className)}>
      <span className={grande ? undefined : "solo-lettori"}>Chiama </span>
      <span className="cifre">{numero}</span>
    </a>
  );
}
