// Invita una persona (solo l'amministratore). ?contatto=ID (dalla Rubrica) sceglie già la scheda e
// riempie nome ed email. In dimostrazione nessuna email parte: il link si copia dalla pagina.
import type { Metadata } from "next";
import { modalitaDemo } from "@/server/ambiente";
import { richiediAdmin } from "@/server/contesto";
import { contattiInvitabili } from "@/server/moduli/impostazioni";
import { NOMI_RUOLI, RUOLI } from "@/server/ruoli";
import { Avviso, IntestazionePagina, parametro, Pila, type Parametri } from "@/ui";
import { DESCRIZIONI_RUOLI } from "../tipi";
import { ModuloInvito } from "./ModuloInvito";

export const metadata: Metadata = { title: "Invita una persona" };

export default async function PaginaInvita({ searchParams }: { searchParams: Promise<Parametri> }) {
  const utente = await richiediAdmin();
  const parametri = await searchParams;
  const contatti = await contattiInvitabili(utente);
  const scelto = contatti.find((k) => k.id === parametro(parametri, "contatto"));
  const demo = modalitaDemo();

  return (
    <>
      <IntestazionePagina
        briciole={[{ etichetta: "Utenti e inviti", href: "/impostazioni/utenti" }]}
        titolo="Invita una persona"
        sottotitolo="La persona riceve un link per scegliere la password; con il primo accesso nasce il suo profilo."
      />
      <Pila spazio="sezioni">
        {demo ? (
          <Avviso tipo="info" titolo="Modalità dimostrativa">
            Nessuna email parte: dopo l&apos;invito la pagina mostra il link da copiare.
          </Avviso>
        ) : null}
        <ModuloInvito
          ruoli={RUOLI.map((ruolo) => ({ valore: ruolo, etichetta: NOMI_RUOLI[ruolo], descrizione: DESCRIZIONI_RUOLI[ruolo] }))}
          contatti={contatti.map((k) => ({ valore: k.id, etichetta: k.azienda ? `${k.nome} · ${k.azienda}` : k.nome }))}
          iniziali={{
            nome: scelto?.nome ?? "",
            email: scelto?.email ?? "",
            contatto: scelto?.id ?? "",
            ruolo: scelto?.categorie.includes("investitore") ? "investitore" : scelto?.categorie.includes("cliente") ? "cliente" : "",
          }}
        />
      </Pila>
    </>
  );
}
