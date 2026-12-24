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
  await page.locator('[data-life-workspace], [data-finance-workspace], [data-workspace-header]').first().waitFor();
  const fixture = await page.evaluate(() => typeof window.openLegacyLife === 'function');
  // The overview and old module routes are retained for focused component regressions,
  // but are no longer primary calendar navigation destinations.
  const legacyRoutes = { '今日':'overview', '總覽':'overview', '健康管理':'health', '健康紀錄':'health', '任務':'tasks', '行程':'schedule' };
  if (fixture && legacyRoutes[name]) {
    await page.evaluate(tab => window.openLegacyLife(tab), legacyRoutes[name]);
    const label = {overview:'今日',health:'健康紀錄',tasks:'任務',schedule:'行程'}[legacyRoutes[name]];
    await page.getByRole('tabpanel',{name:label,exact:true}).waitFor();
    return;
  }
  if (await page.locator('[data-finance-workspace]').count() || await page.getByRole('tabpanel',{name:'健康紀錄',exact:true}).count()) {
    if (fixture) await page.evaluate(() => window.openLegacyLife('calendar'));
    else {
      await page.getByRole('button',{name:'開啟導覽',exact:true}).first().click();
      await page.getByRole('dialog',{name:'開啟導覽',exact:true}).getByRole('button',{name:'行事曆',exact:true}).click();
    }
    await page.getByRole('tabpanel',{name:'行事曆',exact:true}).waitFor();
  }

  const destinations = { '日曆': '行事曆', '月曆': '行事曆', '我的清單': '生活紀錄', '總覽': '今日', '健康管理': '健康紀錄' };
  const target = destinations[name] ?? name;
  const desktop = page.getByRole('tab', { name: target, exact: true }).filter({ visible: true });
  const mobile = page.getByRole('navigation', { name: /行事曆主要導覽|Calendar navigation/ })
    .getByRole('button', { name: target, exact: true }).filter({ visible: true });
  const destination = desktop.or(mobile).first();
  if (!(await destination.isVisible())) {
    const switcher = page.getByRole('button',{name:/切換行事曆分頁/}).filter({visible:true});
    if (await switcher.count()) await switcher.first().click();
  }
  await destination.click();

  if (name === '我的清單') {
    await page.getByRole('region',{name:'生活紀錄'}).getByRole('button', { name: /^自訂清單/ }).click();
  }
}
async function navigateHealth(page,name) {
      const main=page.getByRole("navigation",{name:"健康功能"});
      if(["身體","活動與休息","照護"].includes(name)){
        await main.getByRole("button",{name:"紀錄",exact:true}).click();
        await page.getByRole("navigation",{name:"健康紀錄分類"}).getByRole("button",{name,exact:true}).click();
      }else await main.getByRole("button",{name:name==="總覽"?"今日":name,exact:true}).click();
}
module.exports = { navigateLife, navigateHealth };
