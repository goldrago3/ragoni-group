// Scheda immobile: le fotografie si aprono a tutto schermo, una alla volta. Si passa dall'una
// all'altra con il dito, con le frecce a schermo o con quelle della tastiera; Esc chiude (lo fa il
// browser, è un <dialog>), come il tasto in alto e un tocco fuori dalla fotografia.
const visore = document.querySelector<HTMLDialogElement>("[data-visore]");
const striscia = visore?.querySelector<HTMLElement>("[data-visore-striscia]");

if (visore && striscia) {
  const conto = visore.querySelector<HTMLElement>("[data-visore-conto]");
  const frecce = visore.querySelectorAll<HTMLButtonElement>("[data-visore-va]");
  const quante = striscia.children.length;
  const quale = () => Math.round(striscia.scrollLeft / striscia.clientWidth);
  const vai = (indice: number, subito = false) =>
    striscia.scrollTo({
      left: Math.max(0, Math.min(quante - 1, indice)) * striscia.clientWidth,
      behavior: subito ? "instant" : "auto",
    });
  const aggiorna = () => {
    const indice = quale();
    if (conto) conto.textContent = `${indice + 1} / ${quante}`;
    frecce.forEach((freccia) => (freccia.disabled = freccia.dataset.visoreVa === "-1" ? indice === 0 : indice === quante - 1));
  };

  document.querySelectorAll<HTMLElement>("[data-apri-foto]").forEach((bottone) =>
    bottone.addEventListener("click", () => {
      visore.showModal();
      vai(Number(bottone.dataset.apriFoto), true);
      aggiorna();
    }),
  );
  striscia.addEventListener("scroll", aggiorna, { passive: true });
  visore.addEventListener("click", (evento) => {
    if (!(evento.target instanceof Element)) return;
    const freccia = evento.target.closest<HTMLElement>("[data-visore-va]");
    if (freccia) vai(quale() + Number(freccia.dataset.visoreVa));
    else if (evento.target.tagName === "FIGURE") visore.close();
  });
  visore.addEventListener("keydown", (evento) => {
    if (evento.key === "ArrowRight") vai(quale() + 1);
    if (evento.key === "ArrowLeft") vai(quale() - 1);
  });
}
