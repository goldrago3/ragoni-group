// Modifica della scheda di una persona: tutti i campi insieme, un campo svuotato toglie il dato.
// I dati riservati (codice fiscale, IBAN, documento) non stanno qui: si modificano dalla scheda,
// solo l'amministratore. Chi ha avuto i dati cancellati (privacy) non si modifica più.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { richiediInterno, utenteCorrente } from "@/server/contesto";
import { nomeContatto, schedaContatto } from "@/server/moduli/rubrica";
import { eInterno } from "@/server/ruoli";
import { Avviso, IntestazionePagina, Pulsante } from "@/ui";
import { ModuloContatto } from "../../_parti/ModuloContatto";
import type { ValoriContatto } from "../../tipi";
import { eId } from "../../valori";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const utente = await utenteCorrente();
  if (!utente || !eInterno(utente.ruolo) || !eId(id)) return { title: "Modifica contatto" };
  const nome = await nomeContatto(utente, id);
  return { title: nome ? `Modifica: ${nome}` : "Modifica contatto" };
}

export default async function PaginaModificaContatto({ params }: { params: Promise<{ id: string }> }) {
  const utente = await richiediInterno();
  const { id } = await params;
  if (!eId(id)) notFound();
  const c = await schedaContatto(utente, id);
  if (!c) notFound();

  const briciole = [
    { etichetta: "Rubrica", href: "/rubrica" },
    { etichetta: c.nome, href: `/rubrica/${c.id}` },
  ];

  if (c.anonimizzato_il) {
    return (
      <>
        <IntestazionePagina briciole={briciole} titolo="Modifica contatto" />
        <Avviso
          tipo="info"
          titolo="I dati personali di questa persona sono stati cancellati"
          azioni={
            <Pulsante href={`/rubrica/${c.id}`} variante="secondario">
              Torna alla scheda
            </Pulsante>
          }
        >
          La scheda resta solo per ciò che la legge chiede di conservare (fatture, movimenti): non si modifica più.
        </Avviso>
      </>
    );
  }

  const iniziali: ValoriContatto = {
    tipo: c.tipo,
    nome: c.nome,
    categorie: c.categorie,
    telefono: c.telefono ?? "",
    email: c.email ?? "",
    pec: c.pec ?? "",
    sito: c.sito ?? "",
    linkedin: c.linkedin ?? "",
    azienda: c.azienda ?? "",
    ruoloAziendale: c.ruolo_aziendale ?? "",
    partitaIva: c.partita_iva ?? "",
    codiceDestinatario: c.codice_destinatario ?? "",
    indirizzo: c.indirizzo ?? "",
    cap: c.cap ?? "",
    comune: c.comune ?? "",
    provincia: c.provincia ?? "",
    nazione: c.nazione === "IT" ? "" : c.nazione,
    nazionalita: c.nazionalita ?? "",
    note: c.note ?? "",
  };

  return (
    <>
      <IntestazionePagina briciole={briciole} titolo={`Modifica: ${c.nome}`} sottotitolo="Un campo svuotato toglie il dato dalla scheda." />
      <ModuloContatto modo="modifica" contattoId={c.id} iniziali={iniziali} annulla={`/rubrica/${c.id}`} />
    </>
  );
}
