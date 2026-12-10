// Nuovo contatto in rubrica. Prima di salvare si controlla se la persona c'è già, con la stessa
// regola degli annunci e dello strumento MCP (stessa email, poi stesso telefono, poi stesso
// nome): se c'è, si apre la sua scheda invece di crearne un'altra. Dall'indirizzo si possono
// avere categoria, nome, telefono ed email già scritti (?categoria=agente): li usano gli altri
// moduli quando manca una persona.
import type { Metadata } from "next";
import { richiediInterno } from "@/server/contesto";
import { IntestazionePagina, parametro, parametroTra, type Parametri } from "@/ui";
import { ModuloContatto } from "../_parti/ModuloContatto";
import type { ValoriContatto } from "../tipi";
import { CATEGORIE, TIPI_CONTATTO } from "../valori";

export const metadata: Metadata = { title: "Nuovo contatto" };

export default async function PaginaNuovoContatto({ searchParams }: { searchParams: Promise<Parametri> }) {
  await richiediInterno();
  const parametri = await searchParams;
  const categoria = parametroTra(parametri, "categoria", CATEGORIE);
  const testo = (nome: string, massimo: number) => parametro(parametri, nome)?.trim().slice(0, massimo) ?? "";

  const iniziali: ValoriContatto = {
    tipo: parametroTra(parametri, "tipo", TIPI_CONTATTO, "persona"),
    nome: testo("nome", 160),
    categorie: categoria ? [categoria] : [],
    telefono: testo("telefono", 40),
    email: testo("email", 254),
    pec: "",
    sito: "",
    linkedin: "",
    azienda: testo("azienda", 160),
    ruoloAziendale: "",
    partitaIva: "",
    codiceDestinatario: "",
    indirizzo: "",
    cap: "",
    comune: "",
    provincia: "",
    nazione: "",
    nazionalita: "",
    note: "",
  };

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Rubrica", href: "/rubrica" }]}
        titolo="Nuovo contatto"
        sottotitolo="Basta il nome. Se la persona c'è già (stessa email, stesso telefono o stesso nome) te lo diciamo prima di salvare."
      />
      <ModuloContatto modo="nuovo" iniziali={iniziali} annulla={categoria ? `/rubrica?categoria=${categoria}` : "/rubrica"} />
    </>
  );
}
