// Le parti delle Impostazioni in testa a ogni pagina, per passare dall'una all'altra senza menu.
import { Schede } from "@/ui";
import { schedeImpostazioni } from "./valori";

export function SchedeImpostazioni({ attiva, eAdmin }: { attiva: string; eAdmin: boolean }) {
  return <Schede etichetta="Parti delle impostazioni" schede={schedeImpostazioni(eAdmin)} attiva={attiva} />;
}
