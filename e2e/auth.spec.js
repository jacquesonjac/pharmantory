import { expect, test } from "@playwright/test";

test("renders Supabase sign-in, registration, and recovery flows", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.goto("/");

  await expect(page.getByPlaceholder("Email")).toBeVisible();
  await expect(page.getByPlaceholder("Password", { exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Password123");

  await page.getByRole("button", { name: "Sign Up" }).click();
  await expect(page.getByPlaceholder("Admin Email *")).toBeVisible();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByPlaceholder("Account email")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
