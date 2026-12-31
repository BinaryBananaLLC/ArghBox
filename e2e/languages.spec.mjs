// Languages: right to left, the arrow keys there, and a page that changes <html lang> without a reload. The
// Arabic strings are served by the test itself, so it does not depend on the real translations.
import { test, expect, hostUrl } from './support/servers.mjs'

const panel = (page) => page.locator('#arghbox-root .panel')
const overlay = (page) => page.locator('#arghbox-root .ov')
const tabLabel = (page) => page.locator('#arghbox-root .t .l')
const tab = (page, name) => panel(page).getByRole('tab', { name })

const AR = {
  _meta: { lang: 'ar', name: 'العربية', version: '0.7.0' },
  'tab.label': 'ملاحظات',
  'dialog.title': 'أفكار وأخطاء وأسئلة',
  'tab.ideas': 'أفكار',
  'tab.bugs': 'أخطاء',
  'nav.back': 'رجوع',
}

test.beforeEach(async ({ page }) => {
  await page.route('**/arghbox/arghbox.js*', async (route) => {
    const r = await route.fetch()
    const body = (await r.text())
      .replace(/var LABELS = .*;/, `var LABELS = ${JSON.stringify({ en: 'Feedback', ar: AR['tab.label'] })};`)
      .replace(/var LANGS = .*;/, 'var LANGS = ["en","ar"];')
    await route.fulfill({ response: r, body, contentType: 'application/javascript; charset=utf-8' })
  })
  await page.route('**/arghbox/i18n/ar.json*', (route) => route.fulfill({ contentType: 'application/json; charset=utf-8', body: JSON.stringify(AR) }))
})

const padding = (locator) => locator.evaluate((e) => [getComputedStyle(e).paddingLeft, getComputedStyle(e).paddingRight])

test('Arabic is right to left, with mirrored paddings; English is left to right, also on a right to left page', async ({ page, servers }) => {
  await page.goto(hostUrl(servers, 'plain', { htmllang: 'ar' }, '#arghbox'))
  await expect(overlay(page)).toHaveAttribute('dir', 'rtl')
  await expect(overlay(page)).toHaveAttribute('lang', 'ar')
  await expect(panel(page).locator('h2')).toHaveText(AR['dialog.title'])
  expect(await padding(panel(page).locator('.hd'))).toEqual(['8px', '20px'])

  await page.goto(hostUrl(servers, 'plain', { n: 2 }, '#arghbox'))
  await page.evaluate(() => { document.documentElement.dir = 'rtl' })
  await expect(overlay(page)).toHaveAttribute('dir', 'ltr')
  await expect(panel(page).locator('h2')).toHaveText('Ideas, bugs and questions')
  expect(await padding(panel(page).locator('.hd'))).toEqual(['20px', '8px'])
})

test('in Arabic the left arrow goes to the next tab, which is on the left', async ({ page, servers }) => {
  await page.goto(hostUrl(servers, 'plain', { htmllang: 'ar' }, '#arghbox'))
  await tab(page, AR['tab.ideas']).focus()
  await page.keyboard.press('ArrowLeft')
  await expect(tab(page, AR['tab.bugs'])).toBeFocused()
  const [ideas, bugs] = await Promise.all([tab(page, AR['tab.ideas']).boundingBox(), tab(page, AR['tab.bugs']).boundingBox()])
  expect(bugs.x).toBeLessThan(ideas.x)
  await page.keyboard.press('ArrowRight')
  await expect(tab(page, AR['tab.ideas'])).toBeFocused()
})

test('a change of <html lang> without a reload changes the tab and the next opening', async ({ page, servers }) => {
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox'))
  await expect(panel(page).locator('h2')).toHaveText('Ideas, bugs and questions')
  await expect(panel(page).getByText('Dark mode', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.evaluate(() => { document.documentElement.lang = 'ar' })
  await expect(tabLabel(page)).toHaveText(AR['tab.label'])
  await page.evaluate(() => window.ArghBox.open())
  await expect(overlay(page)).toHaveAttribute('dir', 'rtl')
  await expect(panel(page).locator('h2')).toHaveText(AR['dialog.title'])
  await expect(panel(page).getByText('Dark mode', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  await page.evaluate(() => { document.documentElement.lang = 'en' })
  await expect(tabLabel(page)).toHaveText('Feedback')
  await page.evaluate(() => window.ArghBox.open())
  await expect(overlay(page)).toHaveAttribute('dir', 'ltr')
  await expect(panel(page).locator('h2')).toHaveText('Ideas, bugs and questions')
})

test('data-lang and data-label stay when the page changes its language', async ({ page, servers }) => {
  await page.goto(hostUrl(servers, 'plain', { 'data-lang': 'en', 'data-label': 'Say it' }))
  await page.evaluate(() => { document.documentElement.lang = 'ar' })
  await expect(tabLabel(page)).toHaveText('Say it')
  await page.evaluate(() => window.ArghBox.open())
  await expect(overlay(page)).toHaveAttribute('dir', 'ltr')
})

test('an English title in the Arabic dialog reads left to right, in the list and as the heading', async ({ page, servers }) => {
  await page.goto(hostUrl(servers, 'plain', { htmllang: 'ar' }, '#arghbox'))
  const title = panel(page).locator('.tt', { hasText: 'Dark mode' })
  await expect(title).toHaveAttribute('dir', 'auto')
  expect(await title.evaluate((e) => getComputedStyle(e).direction)).toBe('ltr')
  expect(await title.evaluate((e) => getComputedStyle(e).textAlign)).toBe('right') // beside its vote button
  await title.click()
  const heading = panel(page).locator('h2')
  await expect(heading).toHaveText('Dark mode')
  expect(await heading.evaluate((e) => getComputedStyle(e).direction)).toBe('ltr')
})

test('long vote words stay inside their button, and a vote changes the width of no button', async ({ page, servers }) => {
  await page.route('**/arghbox/i18n/en.json*', async (route) => {
    const r = await route.fetch()
    await route.fulfill({ response: r, json: { ...(await r.json()), 'vote.up': 'Abstimmen', 'vote.upped': 'Stimme gezählt' } })
  })
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox'))
  const buttons = panel(page).locator('.vote:visible') // the closed entries are folded away
  const boxes = () => buttons.evaluateAll((all) => all.map((b) => {
    const text = document.createRange()
    text.selectNodeContents(b.querySelector('.vl').firstChild)
    const [t, r] = [text.getBoundingClientRect(), b.getBoundingClientRect()]
    return { width: r.width, inside: t.left >= r.left && t.right <= r.right }
  }))
  await expect(buttons.first()).toContainText('Abstimmen')
  const before = await boxes()
  expect(before.every((b) => b.inside)).toBe(true)
  expect(before.map((b) => b.width)).toEqual(before.map(() => before[0].width))
  await buttons.first().click()
  await expect(buttons.first()).toContainText('Stimme gezählt')
  expect(await boxes()).toEqual(before)
})
