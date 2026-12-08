async function clickTool(page, selector) {
  const control = page.locator(selector);
  const inert = await control.evaluate(node=>Boolean(node.closest('[inert]')));
  if ((!await control.isVisible() || inert) && await page.locator('[data-workspace-menu-toggle]').count()) {
    await page.locator('[data-workspace-menu-toggle]').click();
  }
  await control.click();
}
module.exports = {clickTool};
