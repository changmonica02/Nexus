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

  const calendarManagers = ['行程', '重要日期', '任務', '習慣', 'Tasks'];
  const recordModules = { '我的清單': '自訂清單' };
  const target = calendarManagers.includes(name) || ['日曆', '月曆', 'Calendar'].includes(name)
    ? (name==='Tasks'||name==='Calendar'?'Calendar':'行事曆') : Object.hasOwn(recordModules, name) ? '生活紀錄' : name === '總覽' ? '今日' : name === '健康管理' ? '健康紀錄' : name;
  const desktop = page.getByRole('tab', { name: target, exact: true }).filter({ visible: true });
  const mobile = page.getByRole('navigation', { name: /生活主要導覽|Life navigation/ })
    .getByRole('button', { name: target, exact: true }).filter({ visible: true });
  await desktop.or(mobile).first().click();

  if (Object.hasOwn(recordModules, name)) {
    await page.getByRole('region',{name:'生活紀錄'}).getByRole('button', { name: new RegExp('^' + recordModules[name]) }).click();
  }
  if (calendarManagers.includes(name)) {
    if (!await page.getByRole('region', { name: '跨日期事項', exact: true }).isVisible()) {
      await page.getByRole('button', { name: '清單檢視', exact: true }).click();
    }
    const filter = name === '習慣' ? '任務' : name;
    await page.getByRole('group', { name: '事項類型', exact: true }).getByRole('button', { name: filter, exact: true }).click();
  }
}
module.exports = { navigateLife };
