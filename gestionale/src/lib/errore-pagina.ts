// Il codice di un errore delle pagine: l'impronta (digest) che Next scrive anche nel registro del
// server. Si mostra solo se ha la forma attesa; il messaggio dell'errore non si mostra mai.
export function codiceErrore(errore: unknown): string | null {
  if (typeof errore !== "object" || errore === null || !("digest" in errore)) return null;
  const { digest } = errore as { digest: unknown };
  return typeof digest === "string" && /^[\w-]{1,64}$/.test(digest) ? digest : null;
}
