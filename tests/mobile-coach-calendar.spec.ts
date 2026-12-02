/** [F008][S005] Phone regressions: complete month, accessible overflow, pinned week time gutter. */
import {test,expect} from '@playwright/test';
test.use({channel:process.env.SIGNATURE_TEST_BROWSER_CHANNEL,video:'off',timezoneId:'Asia/Hong_Kong'});

for(const width of [320,375,430]){
  test(`phone ${width}px: month fits and week keeps time visible`,async({page})=>{
    // [F007][S005] Isolated phone fixture never connects to customer API data.
    await page.setViewportSize({width,height:844});
    await page.clock.setFixedTime(new Date('2026-10-23T07:05:00Z'));
    await page.addInitScript(()=>localStorage.setItem('zomate_auth_session',JSON.stringify({token:'offline',role:'COACH',username:'qa'})));
    const sessions=Array.from({length:7},(_,i)=>({enrollment_id:i+1,student_id:i+1,student_name:`Mobile QA ${i}`,student_phone:'90000001',category_id:1,category_name:'Yoga',session_date:'2026-10-23',start_time:`${String(9+i).padStart(2,'0')}:00`,end_time:`${String(10+i).padStart(2,'0')}:00`,branch_name:'QA',checkin_pin:'00000',coach_time_confirmed:true,attendance_status:'未簽到',course_title:`Mobile Yoga ${i}`,remaining_lessons:i===6?0:2.5}));
    await page.route('**/api/**',route=>{
      // [F007][S005] Read-only fixture responses for each requested calendar range.
      const path=new URL(route.request().url()).pathname;
      if(path==='/api/coach/me')return route.fulfill({json:{id:7,full_name:'QA Coach',phone:'90000000'}});
      if(path==='/api/auth/me')return route.fulfill({json:{role:'COACH',username:'qa'}});
      if(path==='/api/coach/sessions')return route.fulfill({json:sessions});
      return route.fulfill({json:[]});
    });
    await page.goto('/coach-portal');
    const month=page.getByLabel('完整月曆');
    await expect(month.getByRole('button',{name:'2026年10月31日週六',exact:true})).toBeVisible();
    expect(await month.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
    // [F008][S005] The empty bottom of a date cell selects it, not only its date circle.
    const dateCell=month.getByRole('button',{name:'2026年10月24日週六',exact:true});
    const cellBox=await dateCell.boundingBox();
    await dateCell.click({position:{x:cellBox!.width/2,y:cellBox!.height-8}});
    await expect(dateCell).toHaveAttribute('aria-pressed','true');
    await expect(dateCell.locator('..')).toHaveClass(/bg-orange-200/);
    await month.getByRole('button',{name:'2026年10月23日週五全部課堂'}).click();
    const agenda=page.getByLabel('月曆當日課堂');
    await expect(agenda.getByRole('button')).toHaveCount(7);
    await expect(agenda.getByRole('button').filter({hasText:'Mobile QA 0'})).toContainText('餘下 2.5 堂');
    await expect(agenda.getByRole('button').filter({hasText:'Mobile QA 6'})).toContainText('餘下 0 堂');
    await agenda.getByRole('button').filter({hasText:'Mobile QA 6'}).click();
    await expect(page.getByRole('dialog',{name:'課堂詳情'})).toContainText('Mobile Yoga 6');
    await page.getByRole('button',{name:'關閉課堂詳情'}).click();
    // [F007][S005] Three columns fit phones and navigation advances three days.
    const calendar=page.getByLabel('教練排程日曆');
    await calendar.getByRole('button',{name:'3 日',exact:true}).click();
    const three=page.getByLabel('三日時間表');
    await expect(three.getByRole('button').filter({hasText:'Mobile QA'})).toHaveCount(7);
    expect(await three.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    if(width===375)await page.screenshot({animations:'disabled',path:'../output/verification/google-style-fixture-three-day.png'});
    await calendar.getByRole('button',{name:'下一段',exact:true}).click();
    await expect(three).toContainText('26');
    await expect(three.getByRole('button').filter({hasText:'Mobile QA'})).toHaveCount(0);
    await calendar.getByRole('button',{name:'上一段',exact:true}).click();
    // [F007][S005] Agenda retains all lessons; the date picker changes the selected date.
    await calendar.getByRole('button',{name:'行程',exact:true}).click();
    await expect(page.getByLabel('行程清單').getByRole('button').filter({hasText:'Mobile QA'})).toHaveCount(7);
    await calendar.getByRole('button',{name:'展開迷你月曆'}).click();
    if(width===375)await page.screenshot({animations:'disabled',path:'../output/verification/google-style-fixture-agenda.png',fullPage:true});
    const mini=page.getByLabel('迷你月曆');
    await expect(mini.getByRole('button',{name:'2026年10月23日週五',exact:true})).toHaveAttribute('aria-pressed','true');
    await mini.getByRole('button',{name:'2026年10月24日週六',exact:true}).click();
    await expect(mini.getByRole('button',{name:'2026年10月24日週六',exact:true})).toHaveAttribute('aria-pressed','true');
    await calendar.getByRole('button',{name:'展開迷你月曆'}).click();
    await calendar.getByRole('button',{name:'今天',exact:true}).click();
    await page.getByLabel('教練排程日曆').getByRole('button',{name:'週',exact:true}).click();
    const week=page.getByLabel('每週時間表');
    const gutter=page.getByLabel('固定時間欄',{exact:true});
    const before=await gutter.boundingBox();
    // [F007][S005] Simulate the reported rightward date scroll, then vertical movement.
    await week.evaluate(el=>{el.scrollLeft=el.scrollWidth;el.scrollTop=180;});
    expect(await week.evaluate(el=>el.scrollLeft)).toBeGreaterThan(200);
    const after=await gutter.boundingBox();
    expect(Math.abs(after!.x-before!.x)).toBeLessThan(2);
    expect(after!.x).toBeGreaterThanOrEqual(0);
    const header=await page.getByLabel('固定時間欄標題').boundingBox();
    expect(Math.abs(header!.x-after!.x)).toBeLessThan(2);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  });
}

test('private multi-day item cancels via block endpoint, never enrollment',async({page})=>{
  /** [F003][S009] Cancellation is mocked: no production calendar data is removed. */
  await page.setViewportSize({width:375,height:844});
  await page.clock.setFixedTime(new Date('2026-10-23T07:05:00Z'));
  await page.addInitScript(()=>localStorage.setItem('zomate_auth_session',JSON.stringify({token:'offline',role:'COACH',username:'qa'})));
  let removed=false;
  const writes:string[]=[];
  await page.route('**/api/**',route=>{
    const request=route.request();const path=new URL(request.url()).pathname;
    if(request.method()!=='GET')writes.push(`${request.method()} ${path}`);
    if(path==='/api/coach/me')return route.fulfill({json:{id:7,full_name:'QA Coach'}});
    if(path==='/api/auth/me')return route.fulfill({json:{role:'COACH',username:'qa'}});
    if(path==='/api/coach/personal-blocks/42'&&request.method()==='DELETE'){removed=true;return route.fulfill({json:{ok:true}});}
    if(path==='/api/coach/personal-blocks')return route.fulfill({json:removed?[]:[{id:42,title:'Travel',start_at:'2026-10-24T00:00:00',end_at:'2026-10-27T00:00:00',all_day:true}]});
    return route.fulfill({json:[]});
  });
  await page.goto('/coach-portal');
  await page.getByLabel('完整月曆').getByRole('button',{name:'2026年10月24日週六',exact:true}).click();
  await page.locator('summary').filter({hasText:'2026年10月24日'}).click();
  await page.getByRole('button',{name:'移除事項',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog).toContainText('整段日期');
  await expect(dialog).toContainText('2026-10-24 → 2026-10-26');
  await dialog.getByRole('button',{name:'移除整個事項',exact:true}).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual(['DELETE /api/coach/personal-blocks/42']);
});
