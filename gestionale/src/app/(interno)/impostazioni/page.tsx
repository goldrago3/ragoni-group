// /impostazioni non ha una pagina sua: porta ai parametri, la prima parte.
import { redirect } from "next/navigation";
import { richiediInterno } from "@/server/contesto";

export default async function PaginaImpostazioni() {
  await richiediInterno();
  redirect("/impostazioni/parametri");
}
