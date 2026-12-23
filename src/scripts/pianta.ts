// La pianta in home: quando entra nello schermo ripercorre una volta sola i lavori
// (prima, cantiere, dopo). Se la persona sceglie una fase, comanda lei.
// Senza JavaScript, o con le animazioni ridotte, si parte da «Dopo» e i tre comandi funzionano lo stesso.
const pianta = document.querySelector<HTMLElement>("[data-pianta]");

if (pianta && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const fase = (nome: string) => pianta.querySelector<HTMLInputElement>(`input[value="${nome}"]`);
  const metti = (nome: string) => {
    const scelta = fase(nome);
    if (scelta) scelta.checked = true;
  };
  const attese: number[] = [];
  const ferma = () => {
    attese.forEach(clearTimeout);
    osservatore.disconnect();
  };
  const osservatore = new IntersectionObserver(
    ([voce]) => {
      if (!voce.isIntersecting) return;
      osservatore.disconnect();
      attese.push(window.setTimeout(() => metti("cantiere"), 1100), window.setTimeout(() => metti("dopo"), 3600));
    },
    { threshold: 0.55 },
  );
  metti("prima");
  pianta.addEventListener("change", ferma);
  osservatore.observe(pianta.querySelector("svg") ?? pianta);
}
