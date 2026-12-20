import { expect, test } from "@playwright/test";

test("principal signs in and reaches the school dashboard", async ({ page }) => {
  await page.goto("/login");
  await page
    .getByLabel("Email")
    .fill("principal@tk-ceria.test");
  await page.getByLabel("Kata sandi").fill("SandiAman123!");
  await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("heading", { level: 1, name: /^Dashboard / }),
  ).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: /^Dashboard / }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Keluar" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
});

test("anonymous visitor cannot open the school dashboard", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
});

test("seeded teacher cannot see Finance navigation or content", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("teacher@tk-ceria.test");
  await page.getByLabel("Kata sandi").fill("SandiGuru123!");
  await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1, name: /^Dashboard / })).toBeVisible();
  await expect(page.getByRole("link", { name: "Keuangan" })).toHaveCount(0);
  await expect(page.getByText("Keuangan", { exact: true })).toHaveCount(0);
});

test("principal sees Pengaturan and the opened mobile menu fits a 390px viewport", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email").fill("principal@tk-ceria.test");
  await page.getByLabel("Kata sandi").fill("SandiAman123!");
  await page.getByRole("button", { name: "Masuk ke Dashboard" }).click();

  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("button", { name: "Keluar" })).toBeVisible();
  await page.getByText("Menu", { exact: true }).click();
  await expect(page.locator("details[open]")).toBeVisible();
  const mobileNavigation = page.getByRole("navigation", {
    name: "Navigasi mobile",
  });
  await expect(
    mobileNavigation.getByRole("link", { name: "Pengaturan" }),
  ).toBeVisible();
  await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(390);
});
