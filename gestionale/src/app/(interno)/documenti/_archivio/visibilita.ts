// Chi vede un documento, in parole, dalle stesse regole delle policy del database (0005, 0036,
// 0040): gli interni sempre (i documenti d'identità solo l'amministratore); i collaboratori e il
// cliente solo attraverso un cantiere; gli investitori attraverso un'operazione o la loro persona.
// Una casella spuntata che non porta a nessuno (per esempio «cliente» senza cantiere) si dice,
// perché chi la spunta crede di aver condiviso il documento e invece no. Puro, con le prove.

export interface DocumentoPerVisibilita {
  tipo: string;
  visibile_cliente: boolean;
  visibile_investitori: boolean;
  visibile_collaboratori: boolean;
  operazione_id: string | null;
  operazione_codice: string | null;
  cantiere_id: string | null;
  cantiere_codice: string | null;
  contatto_id: string | null;
  contatto_nome: string | null;
}

export interface ChiLoVede {
  /** Chi lo vede davvero, una frase per gruppo. */
  vedono: string[];
  /** Caselle spuntate che non bastano: a chi non arriva e perché. */
  avvisi: string[];
  /** Solo amministratore e soci (o solo l'amministratore). */
  soloInterni: boolean;
}

export function chiLoVede(d: DocumentoPerVisibilita): ChiLoVede {
  if (d.tipo === "identita") {
    return { vedono: ["Solo l'amministratore: è un documento d'identità."], avvisi: [], soloInterni: true };
  }
  const vedono = ["L'amministratore e i soci."];
  const avvisi: string[] = [];
  const cantiere = d.cantiere_codice ?? "legato";

  if (d.visibile_collaboratori && d.cantiere_id) vedono.push(`I collaboratori assegnati al cantiere ${cantiere}.`);

  if (d.visibile_cliente) {
    if (d.cantiere_id) vedono.push(`Il cliente del cantiere ${cantiere}, nella sua area.`);
    else avvisi.push("È segnato per il cliente, ma il cliente vede solo i documenti dei suoi cantieri: legalo a un cantiere.");
  }

  if (d.visibile_investitori) {
    const persona = d.contatto_nome ?? "la persona legata";
    if (d.operazione_id && d.contatto_id) {
      vedono.push(`Solo ${persona} tra gli investitori dell'operazione ${d.operazione_codice ?? ""}`.trimEnd() + ", nella sua area.");
    } else if (d.operazione_id) {
      vedono.push(`Gli investitori dell'operazione ${d.operazione_codice ?? ""}`.trimEnd() + ", nella loro area.");
    } else if (d.contatto_id) {
      vedono.push(`${persona}, se è un investitore, nella sua area.`);
    } else {
      avvisi.push("È segnato per gli investitori, ma non è legato a un'operazione né a una persona: nessun investitore lo vede.");
    }
  }

  return { vedono, avvisi, soloInterni: vedono.length === 1 };
}
