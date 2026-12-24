/** Opens Settings from the main menu, changes something there, and comes back. */
export async function changeSettings(page, change) {
  await page.locator("#show-settings").click();
  await change(page.locator("#settings-menu"));
  await page.getByRole("button", { name: "Done" }).click();
}

export const showStories = (page, shown) =>
  changeSettings(page, (settings) => settings.locator("#show-stories").setChecked(shown));
