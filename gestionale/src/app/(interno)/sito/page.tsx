// Il sito pubblico nel gestionale: si parte dalle richieste, il lavoro di ogni giorno.
import { redirect } from "next/navigation";
import { richiediInterno } from "@/server/contesto";

export default async function PaginaSito() {
  await richiediInterno();
  redirect("/sito/richieste");
}
