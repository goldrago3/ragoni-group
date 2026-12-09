// Le regole pure che i moduli del gestionale condividono, senza JSX: stanno in un file .ts perché
// le usano i componenti (server e client) e le prove, che le chiamano senza React. Erano nel modulo
// mercato, ma sono convenzioni di tutto il gestionale: un campo si raggiunge sempre allo stesso modo
// dal riepilogo degli errori, un telefono diventa sempre lo stesso collegamento tel:. Chi le cambia
// qui le cambia per tutti i moduli.

/**
 * L'id di un campo nella pagina: «campo-prezzoRichiesto». RiepilogoErrori porta a ogni campo
 * sbagliato con un collegamento «#campo-…», quindi il modulo deve dare al campo proprio questo id
 * (`id={idCampo("prezzoRichiesto")}`), se no il collegamento non porta da nessuna parte.
 */
export function idCampo(campo: string): string {
  return `campo-${campo}`;
}

/**
 * Il numero da chiamare come collegamento tel: (solo cifre e il + iniziale); null se non sembra un
 * numero di telefono (meno di 6 o più di 15 cifre). Allora si mostra il numero com'è scritto:
 * meglio nessun collegamento che uno che chiama qualcun altro.
 */
export function collegamentoTelefono(telefono: string | null | undefined): string | null {
  if (!telefono) return null;
  const pulito = telefono.trim();
  const cifre = pulito.replace(/\D/g, "");
  if (cifre.length < 6 || cifre.length > 15) return null;
  return `tel:${pulito.startsWith("+") ? "+" : ""}${cifre}`;
}
