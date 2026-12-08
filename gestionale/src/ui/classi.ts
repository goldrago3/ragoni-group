// Unisce i nomi di classe, saltando quelli vuoti: classi(stili.riga, attiva && stili.attiva).
export function classi(...nomi: (string | false | null | undefined)[]): string {
  return nomi.filter(Boolean).join(" ");
}
