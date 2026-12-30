// The "What's new" tab: the owner's changelog.json (SPEC section 7d) in the dialog, against the fake API.
// Runs on the desktop and phone projects.
import { test, expect, hostUrl } from './support/servers.mjs'

const panel = (page) => page.locator('#arghbox-root .panel')
const tab = (page, name) => panel(page).getByRole('tab', { name })
const NOTES = [
  { version: '15', date: '2026-12-24', title: { cy: 'Excel-Dateien', en: 'Excel files' }, items: [
    { type: 'new', text: 'Open .xlsx files: https://example.com/excel' },
    { type: 'improved', text: { en: 'Faster maps', cy: 'Schnellere Karten' } },
    { type: 'fixed', text: '<b>Bold</b> stays text' },
    { type: '', text: '[Contour map](https://example.com/contours) draws lines, [this](javascript:alert(1)) does nothing' },
  ] },
  { version: '14', date: '2026-12-07', title: null, items: [{ type: 'new', text: 'The very first notes' }] },
]

test('without notes there is no What\'s new tab and nothing asks for them', async ({ page, servers, api }) => {
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox'))
  await expect(tab(page, 'Ideas')).toBeVisible()
  await expect(panel(page).getByRole('tab')).toHaveCount(2)
  expect(api.requests('changelog')).toHaveLength(0)
})

test('the tab shows the notes newest first, as text, and hides what only fits the list', async ({ page, servers, api }) => {
  api.set({ changelog: NOTES, welcome: 'Hello there' })
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox'))
  await expect(panel(page).getByText('Hello there')).toBeVisible()
  expect(api.requests('changelog')).toHaveLength(0) // fetched when the tab is opened, not before
  await tab(page, "What's new").click()

  const first = panel(page).locator('.nw').first()
  await expect(panel(page).locator('.nw')).toHaveCount(2)
  await expect(first.locator('h3')).toHaveText('Excel files')
  await expect(first.locator('time')).toHaveAttribute('datetime', '2026-12-24')
  await expect(first).toContainText('Version 15')
  await expect(first.locator('.bd')).toHaveText(['New', 'Improved', 'Fixed'])
  await expect(first.getByRole('link', { name: 'https://example.com/excel' })).toHaveAttribute('target', '_blank')
  await expect(first).toContainText('<b>Bold</b> stays text')
  const named = first.getByRole('link', { name: 'Contour map', exact: true })
  await expect(named).toHaveAttribute('href', 'https://example.com/contours')
  await expect(named).toHaveAttribute('title', 'https://example.com/contours')
  await expect(first).toContainText('Contour map draws lines, [this](javascript:alert(1)) does nothing')
  await expect(first.getByRole('link')).toHaveCount(2)
  await expect(panel(page).locator('.nw').nth(1).locator('h3')).toHaveText('Version 14') // no title: the version is the heading

  await expect(panel(page).getByRole('searchbox')).toBeHidden()
  await expect(panel(page).getByRole('group', { name: 'Sort by' })).toBeHidden()
  await expect(panel(page).getByRole('group', { name: 'Filter by tag' })).toBeHidden()
  await expect(panel(page).getByText('Hello there')).toBeHidden()
  await expect(panel(page).getByRole('button', { name: 'Add an idea, bug or question' })).toBeVisible()

  await tab(page, 'Ideas').click()
  await expect(panel(page).getByRole('searchbox')).toBeVisible()
  await expect(panel(page).getByText('Dark mode', { exact: true })).toBeVisible()
  await tab(page, "What's new").click()
  await expect(panel(page).locator('.nw')).toHaveCount(2)
  expect(api.requests('changelog')).toHaveLength(1)
})

test('arrow keys, Home and End move through the visible tabs', async ({ page, servers, api }) => {
  api.set({ changelog: NOTES })
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox'))
  await tab(page, 'Ideas').focus()
  for (const [key, name] of [['ArrowRight', 'Bugs'], ['ArrowRight', "What's new"], ['ArrowRight', "What's new"], ['ArrowLeft', 'Bugs'], ['End', "What's new"], ['Home', 'Ideas'], ['ArrowLeft', 'Ideas']]) {
    await page.keyboard.press(key)
    await expect(tab(page, name)).toBeFocused()
    await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true')
  }
  api.set({ changelog: undefined })
  await page.goto(hostUrl(servers, 'plain', { again: 1 }, '#arghbox'))
  await tab(page, 'Ideas').focus()
  await page.keyboard.press('End')
  await expect(tab(page, 'Bugs')).toBeFocused()
})

test('#arghbox-news, ArghBox.open({view: "news"}) and app.html?view=news open the notes; the plain box opens the list', async ({ page, servers, api }) => {
  api.set({ changelog: NOTES, slowMs: 300 })
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox-news'))
  await expect(panel(page).locator('.nw').first()).toBeVisible()
  await expect(tab(page, "What's new")).toHaveAttribute('aria-selected', 'true')
  await expect(page).toHaveURL(/plain\.html(\?[^#]*)?$/) // the hash is removed
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.ArghBox.open())
  await expect(tab(page, 'Ideas')).toHaveAttribute('aria-selected', 'true')
  await page.evaluate(() => window.ArghBox.open({ view: 'news' }))
  await expect(panel(page).locator('.nw').first()).toBeVisible()

  await page.goto(`${servers.siteUrl}/arghbox/app.html?view=news&platform=ios`)
  await expect(panel(page).locator('.nw').first()).toBeVisible()
})

test('a news link on a site without notes shows the list', async ({ page, servers }) => {
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox-news'))
  await expect(tab(page, 'Ideas')).toHaveAttribute('aria-selected', 'true')
  await expect(panel(page).getByText('Dark mode', { exact: true })).toBeVisible()
})

test('a failed load says so and Try again gets the notes', async ({ page, servers, api }) => {
  api.set({ changelog: NOTES })
  api.failNext('changelog', 'server_error')
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox-news'))
  await expect(panel(page).getByText('Something went wrong on our side.')).toBeVisible()
  await panel(page).getByRole('button', { name: 'Try again' }).click()
  await expect(panel(page).locator('.nw')).toHaveCount(2)
})

test('without a bug type the box has the Ideas and What\'s new tabs', async ({ page, servers, api }) => {
  api.set({ changelog: NOTES, types: [{ id: 'idea' }] })
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox'))
  await expect(panel(page).getByRole('tab')).toHaveText(['Ideas', "What's new"])
})

test('the three tabs and the notes fit a 320 px phone', async ({ page, servers, api }) => {
  api.set({ changelog: NOTES })
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox'))
  await expect(tab(page, "What's new")).toBeVisible()
  const heights = await panel(page).getByRole('tab').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
  for (const height of heights) expect(height).toBeLessThan(50) // one line each
  await tab(page, "What's new").click()
  await expect(panel(page).locator('.nw')).toHaveCount(2)
  const overflow = await panel(page).locator('.sc').evaluate((e) => e.scrollWidth - e.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
})

const selected = (page, name) => expect(tab(page, name)).toHaveAttribute('aria-selected', 'true')
const scroller = (page) => panel(page).locator('.sc')

test('the owner\'s texts follow the page\'s language, also one the dialog has no translation for', async ({ page, servers, api }) => {
  api.set({ changelog: NOTES, types: [{ id: 'idea' }, { id: 'region', label: { en: 'Region', cy: 'Gebiet' }, title: { en: 'Suggest a region', cy: 'Gebiet vorschlagen' } }] })
  const first = panel(page).locator('.nw').first()
  for (const [n, params, title, item] of [
    [1, { htmllang: 'cy' }, 'Excel-Dateien', 'Schnellere Karten'],
    [2, { 'data-lang': 'cy-GB' }, 'Excel-Dateien', 'Schnellere Karten'],
    [3, { htmllang: 'cy_GB' }, 'Excel-Dateien', 'Schnellere Karten'],
    [4, { htmllang: 'cy', 'data-lang': 'en' }, 'Excel files', 'Faster maps'], // data-lang wins
    [5, { htmllang: 'gd' }, 'Excel files', 'Faster maps'], // not there: English
  ]) {
    await page.goto(hostUrl(servers, 'plain', { n, ...params }, '#arghbox-news'))
    await expect(first.locator('h3')).toHaveText(title)
    await expect(first).toContainText(item)
    await expect(first.locator('.bd').first()).toHaveText('New') // the dialog itself stays English
  }
  // the same other codes as for the dialog: zh-HK gets the zh-TW text, not the zh one
  api.set({ changelog: [{ ...NOTES[0], title: { en: 'Excel files', zh: 'Excel 文件', 'zh-tw': 'Excel 檔案' } }] })
  await page.goto(hostUrl(servers, 'plain', { htmllang: 'zh-HK' }, '#arghbox-news'))
  await expect(first.locator('h3')).toHaveText('Excel 檔案')
  api.set({ changelog: NOTES })
  await page.goto(hostUrl(servers, 'plain', { htmllang: 'cy' }, '#arghbox-add-region'))
  await expect(panel(page).locator('h2')).toHaveText('Gebiet vorschlagen')
  await expect(panel(page).getByLabel('Gebiet')).toBeChecked()
})

test('What\'s new opens at the top, whatever was scrolled in the list before', async ({ page, servers, api }) => {
  const many = Array.from({ length: 25 }, (_, i) => ({ version: String(40 - i), date: '2026-12-01', title: null, items: [{ type: 'new', text: 'Something new' }] }))
  api.set({ changelog: many })
  await page.setViewportSize({ width: 400, height: 560 })
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox'))
  await tab(page, "What's new").click()
  await expect(panel(page).locator('.nw')).toHaveCount(25)
  await tab(page, 'Ideas').click()

  // scroll down, open an entry, and leave the box from there
  const openScrolled = async () => {
    await scroller(page).evaluate((e) => { e.scrollTop = 200 })
    const at = await scroller(page).evaluate((e) => e.scrollTop)
    expect(at).toBeGreaterThan(50)
    await panel(page).locator('[data-open]').last().evaluate((e) => e.click())
    await expect(panel(page).getByRole('button', { name: 'Back', exact: true })).toBeVisible()
    return at
  }
  const at = await openScrolled()
  await panel(page).getByRole('button', { name: 'Back', exact: true }).click()
  expect(await scroller(page).evaluate((e) => e.scrollTop)).toBe(at) // the list itself still comes back where it was

  await openScrolled()
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.ArghBox.open({ view: 'news' }))
  await expect(panel(page).locator('.nw')).toHaveCount(25)
  expect(await scroller(page).evaluate((e) => e.scrollTop)).toBe(0)

  // the same through the tab, then Add and Back
  await tab(page, 'Ideas').click()
  await openScrolled()
  await panel(page).getByRole('button', { name: 'Back', exact: true }).click()
  await tab(page, "What's new").evaluate((e) => e.click())
  await panel(page).getByRole('button', { name: 'Add an idea, bug or question' }).click()
  await panel(page).getByRole('button', { name: 'Back', exact: true }).click()
  await selected(page, "What's new")
  expect(await scroller(page).evaluate((e) => e.scrollTop)).toBe(0)
})

test('after a post from What\'s new, "Back to the list" shows the list that has it', async ({ page, servers, api }) => {
  api.set({ changelog: NOTES, moderation: 'publish' })
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox-news'))
  for (const [type, send, title, name] of [['Idea', 'Send idea', 'Show the notes as a feed', 'Ideas'], ['Bug', 'Send bug report', 'The notes flicker at night', 'Bugs']]) {
    await tab(page, "What's new").click()
    await panel(page).getByRole('button', { name: 'Add an idea, bug or question' }).click()
    await panel(page).getByLabel(type, { exact: true }).check()
    await panel(page).getByLabel('Title', { exact: true }).fill(title)
    await panel(page).getByRole('button', { name: send }).click()
    await expect(panel(page).locator('h2')).toHaveText('Thanks, it is listed.')
    await panel(page).getByRole('button', { name: 'Back to the list' }).click()
    await selected(page, name)
    await expect(panel(page).locator('.it', { hasText: title })).toBeVisible()
    await expect(panel(page).getByText('Your posts')).toBeVisible()
  }
})

test('opening the bugs on a site without a bug type selects Ideas, and the keyboard reaches the tabs', async ({ page, servers, api }) => {
  api.set({ changelog: NOTES, types: [{ id: 'idea' }] })
  await page.goto(hostUrl(servers, 'plain'))
  for (let i = 0; i < 2; i++) { // before the list is loaded, and after
    await page.evaluate(() => window.ArghBox.open({ type: 'bug' }))
    await expect(panel(page).getByRole('tab')).toHaveText(['Ideas', "What's new"])
    await selected(page, 'Ideas')
    await expect(tab(page, 'Ideas')).toHaveAttribute('tabindex', '0')
    await tab(page, 'Ideas').focus()
    await page.keyboard.press('ArrowRight')
    await expect(tab(page, "What's new")).toBeFocused()
    await page.keyboard.press('Escape')
  }
})

test('a news link when the list cannot load keeps its tab, and Try again shows the notes', async ({ page, servers, api }) => {
  api.set({ changelog: NOTES })
  api.failNext('list', 'server_error', { times: 2 })
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox-news'))
  await expect(panel(page).getByText('Something went wrong on our side.')).toBeVisible()
  await selected(page, "What's new")
  await expect(tab(page, "What's new")).toHaveAttribute('tabindex', '0')
  await panel(page).getByRole('button', { name: 'Try again' }).click()
  await expect(panel(page).getByText('Something went wrong on our side.')).toBeVisible()

  // the other tabs work meanwhile
  await tab(page, "What's new").focus()
  await page.keyboard.press('Home')
  await expect(tab(page, 'Ideas')).toBeFocused()
  await selected(page, 'Ideas')
  await page.evaluate(() => window.ArghBox.open({ view: 'news' }))
  await selected(page, "What's new")
  await panel(page).getByRole('button', { name: 'Try again' }).click()
  await expect(panel(page).locator('.nw')).toHaveCount(2)
  await selected(page, "What's new")
})
