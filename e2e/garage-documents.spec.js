import { Buffer } from "node:buffer";
import { expect, test } from "@playwright/test";

test("garage document name and replacement image persist in the demo", async ({ page }) => {
  await page.goto("/#garage/garage-01");
  const category = page.locator("summary").filter({ hasText: /^Документи$/ });
  await category.click();
  await page.getByRole("button", { name: "Змінити дані: Свідоцтво про право власності" }).click();
  const editor = page.getByRole("form", { name: "Редагувати документ" });
  await editor.getByLabel("Назва").fill("Оновлений зразок");
  await editor.getByLabel("Нове фото (за потреби)").setInputFiles({
    name: "test.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC",
      "base64",
    ),
  });
  await editor.getByRole("button", { name: "Зберегти" }).click();
  await expect(page.getByText("Документ оновлено.")).toBeVisible();

  await page.reload();
  await category.click();
  await page.getByRole("button", { name: "Відкрити: Оновлений зразок" }).click();
  const image = page.getByRole("img", { name: "Оновлений зразок" });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element) => element.naturalWidth)).toBe(1);
});
