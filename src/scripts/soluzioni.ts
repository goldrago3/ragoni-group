// Scheda immobile: scegliendo una soluzione cambiano il prezzo e il messaggio già scritto nel modulo.
const scelta = document.querySelector<HTMLElement>("[data-soluzioni]");
const messaggio = document.querySelector<HTMLTextAreaElement>("[data-messaggio]");

if (scelta) {
  let ultimo = messaggio?.value ?? "";
  scelta.addEventListener("change", (evento) => {
    if (!(evento.target instanceof HTMLInputElement)) return;
    const { prezzo, frase } = evento.target.dataset;
    document.querySelectorAll("[data-prezzo-scelto]").forEach((riga) => (riga.textContent = prezzo ?? ""));
    // Se la persona ha già scritto di suo, il messaggio non si tocca.
    if (messaggio && frase && messaggio.value === ultimo) {
      messaggio.value = frase;
      ultimo = frase;
    }
  });
}
