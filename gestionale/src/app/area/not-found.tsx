// Una pagina dell'area che non c'è o non è della persona: la scheda di un'operazione dove non
// ha parte risponde 404 come quella di un id inventato, con lo stesso messaggio, nella sua
// lingua e dentro il guscio dell'area. Non dice mai se l'operazione di un altro esiste.
import { utenteCorrente } from "@/server/contesto";
import { IntestazionePagina, PERCORSI_AREA, Pila, Pulsante } from "@/ui";
import { testiArea } from "./_parti/testi";

export default async function NonTrovataArea() {
  const utente = await utenteCorrente();
  const t = testiArea(utente?.lingua ?? "it");
  return (
    <Pila spazio="largo">
      <IntestazionePagina titolo={t.nonTrovata.titolo} sottotitolo={t.nonTrovata.testo} />
      <div>
        <Pulsante href={PERCORSI_AREA.riepilogo} variante="secondario">
          {t.nonTrovata.torna}
        </Pulsante>
      </div>
    </Pila>
  );
}
