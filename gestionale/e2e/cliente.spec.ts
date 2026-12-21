// L'area del cliente di Ragoni Renovation nel browser, con la cliente di prova (in inglese): il
// cantiere con avanzamento, spesa, SAL e aggiornamenti, poi pagamenti e documenti. Quello che è
// solo nostro (le note interne del diario, il computo con i prezzi) non compare.
import { expect, test } from "@playwright/test";
import { entra, ipDiProva } from "./aiuto";

test.use(ipDiProva(42));

test("cliente: il cantiere, i pagamenti e i documenti, solo i suoi", async ({ page }) => {
  test.setTimeout(3 * 60_000);
  await entra(page, "cliente", "/area");
  await page.goto("/area");
  await expect(page).toHaveURL(/\/area\/cantiere$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/The works (are|have)/);
  await expect(page.getByRole("heading", { name: "Spending" })).toBeVisible();
  await expect(page.getByText("Approved quote")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Progress payments" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "From the site" })).toBeVisible();
  await expect(page.getByText("Screed drying.", { exact: false })).toBeVisible();
  // Le voci del diario non rese visibili alla cliente restano nostre.
  await expect(page.getByText("Impresa in ritardo", { exact: false })).toHaveCount(0);

  await page.getByRole("link", { name: "Payments and documents" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Payments and documents" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Payments to contractors" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Planimetria di progetto/ })).toBeVisible();
  await expect(page.getByText("Computo metrico")).toHaveCount(0);
});
