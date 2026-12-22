async function navigateLife(page, name) {
  if (name === '計時工具') {
    await page.waitForFunction(() => typeof window.showLifeTools === 'function');
    await page.evaluate(() => window.showLifeTools());
    return;
  }

  if (name === '財務') {
    await page.locator("[data-life-workspace], [data-workspace-header], [data-page-header]").first().waitFor();
    if (await page.evaluate(() => typeof window.openLegacyLife === 'function')) {
      await page.evaluate(() => window.openLegacyLife('finance'));
    } else {
      await page.getByRole('button',{name:'開啟導覽',exact:true}).first().click();
      await page.getByRole('dialog',{name:'開啟導覽',exact:true}).getByRole('button',{name:'財務',exact:true}).click();
    }
    await page.getByRole('region',{name:'財務',exact:true}).waitFor();
    return;
  }
  if (await page.locator('[data-finance-workspace]').count() &&
      await page.evaluate(() => typeof window.openLegacyLife === 'function')) {
    await page.evaluate(() => window.openLegacyLife('overview'));
  }

  const destinations = { '日曆': '行事曆', '月曆': '行事曆', '我的清單': '生活紀錄', '總覽': '今日', '健康管理': '健康紀錄' };
  const target = destinations[name] ?? name;
  const desktop = page.getByRole('tab', { name: target, exact: true }).filter({ visible: true });
  const mobile = page.getByRole('navigation', { name: /生活主要導覽|Life navigation/ })
    .getByRole('button', { name: target, exact: true }).filter({ visible: true });
  await desktop.or(mobile).first().click();

  if (name === '我的清單') {
    await page.getByRole('region',{name:'生活紀錄'}).getByRole('button', { name: /^自訂清單/ }).click();
  }
}
module.exports = { navigateLife };
