// In home, su schermo largo: passando su un servizio (o arrivandoci con la tastiera)
// cambia la fotografia accanto. Senza JavaScript resta la prima.
document.querySelectorAll<HTMLElement>("[data-servizi]").forEach((blocco) => {
  const voci = Array.from(blocco.querySelectorAll<HTMLElement>("[data-servizio]"));
  const strati = Array.from(blocco.querySelectorAll<HTMLElement>("[data-per]"));

  const attiva = (chiave: string | undefined) => {
    for (const voce of voci) voce.toggleAttribute("data-attivo", voce.dataset.servizio === chiave);
    for (const strato of strati) strato.toggleAttribute("data-attiva", strato.dataset.per === chiave);
  };

  for (const voce of voci) {
    voce.addEventListener("pointerenter", () => attiva(voce.dataset.servizio));
    voce.addEventListener("focus", () => attiva(voce.dataset.servizio));
  }
});
