async function clickTool(page, selector) {
  const control = page.locator(selector);
  if (!await control.isVisible() && await page.locator('[data-workspace-menu-toggle]').count()) {
    await page.locator('[data-workspace-menu-toggle]').click();
  }
  await control.click();
}
module.exports = {clickTool};
