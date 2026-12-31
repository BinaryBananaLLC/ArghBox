// The site's own entry types (config.php "types", SPEC section 3, "Entry types") in the widget, the loader's #arghbox-add-<type>
// links and the mobile app page, against the fake API. Runs on the desktop and phone projects.
import { test, expect, hostUrl } from './support/servers.mjs'

const panel = (page) => page.locator('#arghbox-root .panel')
const card = (page, title) => page.locator('#arghbox-root .it', { hasText: title })
const REGION = {
  id: 'region', label: 'Region', title: 'Suggest a region', placeholder: 'Which region should we add?',
  details: 'Where is it? A map link helps.', submit: 'Suggest it',
}
const FLAG = { id: 'flag', label: { de: 'Flagge', fr: 'Drapeau' }, title: 'A flag is wrong' } // no English: the first one
const MAP_SITE = [{ id: 'idea' }, { id: 'bug' }, { id: 'question', label: 'Ask us' }, REGION, FLAG]

function region(o = {}) {
  return {
    id: 50, type: 'region', title: 'Add Greenland as its own region', body: '', votes: 7, status: 'open', status_at: null, tags: [],
    comments: [], similar: 0, aliases: [], source: 'visitor', state: 'published', created_at: '2026-11-04T10:00:00Z', ...o,
  }
}
async function openAdd(page, servers, hash = '#arghbox-add') {
  await page.goto(hostUrl(servers, 'plain', {}, hash))
  await expect(panel(page).locator('h2')).toBeVisible()
}

test('the add form offers the configured types in order, with the owner\'s texts', async ({ page, servers, api }) => {
  api.set({ types: MAP_SITE })
  await openAdd(page, servers)
  const group = panel(page).getByRole('radiogroup', { name: 'What is it?' })
  await expect(group.getByRole('radio')).toHaveCount(5)
  await expect(group.locator('.ty span')).toHaveText(['Idea', 'Bug', 'Ask us', 'Region', 'Flagge'])
  await expect(panel(page).locator('h2')).toHaveText('Suggest an idea') // built-ins keep their translations

  await group.getByLabel('Region').check()
  await expect(panel(page).locator('h2')).toHaveText('Suggest a region')
  await expect(panel(page).getByLabel('Title', { exact: true })).toHaveAttribute('placeholder', 'Which region should we add?')
  await expect(panel(page).getByLabel('Details (optional)')).toHaveAttribute('placeholder', 'Where is it? A map link helps.')
  await expect(panel(page).getByRole('button', { name: 'Suggest it' })).toBeVisible()

  // a custom type without its own button text says "Send", and no placeholders
  await group.getByLabel('Flagge').check()
  await expect(panel(page).locator('h2')).toHaveText('A flag is wrong')
  await expect(panel(page).getByLabel('Title', { exact: true })).toHaveAttribute('placeholder', '')
  await expect(panel(page).getByRole('button', { name: 'Send', exact: true })).toBeVisible()

  // five types wrap onto two rows instead of squeezing: every option keeps a 44px target inside the form
  const boxes = await group.locator('.ty span').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()))
  const form = await group.evaluate((e) => e.getBoundingClientRect())
  for (const b of boxes) {
    expect(b.height).toBeGreaterThanOrEqual(44)
    expect(b.right).toBeLessThanOrEqual(form.right + 1)
  }
})

test('sending a custom type posts its id; the arghbox:add event says it', async ({ page, servers, api }) => {
  api.set({ types: MAP_SITE, moderation: 'publish' })
  await page.addInitScript(() => { window.__adds = []; window.addEventListener('arghbox:add', (e) => window.__adds.push(e.detail)) })
  await openAdd(page, servers, '#arghbox-add-region')
  await expect(panel(page).locator('h2')).toHaveText('Suggest a region')
  await expect(panel(page).getByLabel('Region')).toBeChecked()
  await panel(page).getByLabel('Title', { exact: true }).fill('Add the Faroe Islands')
  await panel(page).getByRole('button', { name: 'Suggest it' }).click()
  await expect(panel(page).locator('h2')).toHaveText('Thanks, it is listed.')
  expect(api.last('add')).toMatchObject({ type: 'region', title: 'Add the Faroe Islands' })
  expect(await page.evaluate(() => window.__adds)).toEqual([{ type: 'region' }])
})

test('the list shows a custom type as a badge with its label, under Ideas; a renamed question keeps its badge', async ({ page, servers, api }) => {
  api.set({ types: MAP_SITE })
  api.entries.push(region())
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox'))
  await expect(card(page, 'Add Greenland')).toBeVisible()
  await expect(card(page, 'Add Greenland').locator('.bd.ct')).toHaveText('Region')
  await expect(card(page, 'How do I change the units?').locator('.bd.question')).toHaveText('Ask us')
  await expect(card(page, 'Dark mode').locator('.bd.ct, .bd.question')).toHaveCount(0)
  await panel(page).getByRole('tab', { name: 'Bugs' }).click()
  await expect(card(page, 'Add Greenland')).toHaveCount(0)
})

test('without a bug type there are no tabs and every entry is listed; one type hides the picker', async ({ page, servers, api }) => {
  api.set({ types: [REGION] })
  api.entries.push(region())
  await page.goto(hostUrl(servers, 'plain', {}, '#arghbox'))
  await expect(card(page, 'Add Greenland')).toBeVisible()
  await expect(panel(page).getByRole('tablist')).toBeHidden()
  await expect(card(page, 'KML export drops the altitude')).toBeVisible() // an old bug entry stays visible
  await expect(card(page, 'Dark mode')).toBeVisible()

  await panel(page).getByRole('button', { name: 'Add an idea, bug or question' }).click()
  await expect(panel(page).locator('h2')).toHaveText('Suggest a region') // #arghbox-add asks for idea: the first type instead
  await expect(panel(page).getByRole('radiogroup')).toBeHidden()
  await panel(page).getByLabel('Title', { exact: true }).fill('Add the Azores')
  await panel(page).getByRole('button', { name: 'Suggest it' }).click()
  await expect(panel(page).locator('h2')).toHaveText('Thanks, we got it.')
  expect(api.last('add')).toMatchObject({ type: 'region' })
})

test('a #arghbox-add-<type> link waits for a slow list; an unknown type falls back to the first one', async ({ page, servers, api }) => {
  api.set({ types: MAP_SITE, slowMs: 700 })
  await openAdd(page, servers, '#arghbox-add-region')
  await expect(panel(page).locator('h2')).toHaveText('Suggest a region')
  await expect(page).toHaveURL(/plain\.html(\?[^#]*)?$/) // the hash is removed

  api.set({ types: MAP_SITE, slowMs: 0 })
  await openAdd(page, servers, '#arghbox-add-nope')
  await expect(panel(page).locator('h2')).toHaveText('Suggest an idea')
  await expect(panel(page).getByLabel('Idea')).toBeChecked()
})

test('ArghBox.open({view: "add", type}) and in-page links pick a custom type', async ({ page, servers, api }) => {
  api.set({ types: MAP_SITE })
  await page.goto(hostUrl(servers, 'plain'))
  await page.evaluate(() => window.ArghBox.open({ view: 'add', type: 'flag' }))
  await expect(panel(page).locator('h2')).toHaveText('A flag is wrong')
  await page.keyboard.press('Escape')
  await page.evaluate(() => {
    const a = document.body.appendChild(document.createElement('a'))
    a.href = '#arghbox-add-region'
    a.id = 'suggest'
    a.textContent = 'Suggest a region'
  })
  await page.click('#suggest')
  await expect(panel(page).locator('h2')).toHaveText('Suggest a region')
})

test('the mobile app page opens the form of a custom type from ?type=', async ({ page, servers, api }) => {
  api.set({ types: MAP_SITE })
  await page.goto(`${servers.siteUrl}/arghbox/app.html?view=add&type=region&platform=ios`)
  await expect(panel(page).locator('h2')).toHaveText('Suggest a region')
  await page.goto(`${servers.siteUrl}/arghbox/app.html#arghbox-add-flag`)
  await expect(panel(page).locator('h2')).toHaveText('A flag is wrong')
})

// Link types: a type with a url leads to the site's own page or form.
const linkSite = (servers) => [
  { id: 'idea' },
  { id: 'region', label: 'Region', url: 'https://example.com/suggest-region' }, // another origin
  { id: 'bug' },
  { id: 'flag', label: 'Flag', url: '/plain.html?suggest=flag' }, // the same origin
]
const link = (page, name) => panel(page).getByRole('link', { name })
const watchLinks = (page, cancel) => page.addInitScript((cancel) => {
  window.__links = []
  window.addEventListener('arghbox:link', (e) => {
    window.__links.push(e.detail)
    if (cancel) e.preventDefault()
  })
}, cancel)

test('link types stand between the radios as real links, and the keyboard never navigates by choosing', async ({ page, servers, api }) => {
  api.set({ types: linkSite(servers) })
  await openAdd(page, servers)
  const row = panel(page).getByRole('group', { name: 'What is it?' })
  await expect(row.locator('.ty')).toHaveText(['Idea', 'Region', 'Bug', 'Flag'])
  await expect(panel(page).getByRole('radiogroup')).toHaveCount(0) // a radiogroup may hold only radios
  await expect(row.getByRole('radio')).toHaveCount(2)
  await expect(link(page, 'Region')).toHaveAttribute('href', 'https://example.com/suggest-region')
  await expect(link(page, 'Region')).toHaveAttribute('target', '_blank')
  await expect(link(page, 'Region')).toHaveAttribute('rel', 'noopener')
  await expect(link(page, 'Flag')).toHaveAttribute('href', '/plain.html?suggest=flag')
  await expect(link(page, 'Flag')).not.toHaveAttribute('target')
  await expect(link(page, 'Region').locator('svg')).toBeVisible()
  const heights = await row.locator('.ty>span').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
  for (const h of heights) expect(h).toBeGreaterThanOrEqual(44)

  // the arrow keys move between the radios and skip the link; Tab goes on to the links
  await panel(page).getByRole('radio', { name: 'Idea' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(panel(page).getByRole('radio', { name: 'Bug' })).toBeChecked()
  await expect(panel(page).locator('h2')).toHaveText('Report a bug')
  await page.keyboard.press('Tab')
  await expect(link(page, 'Flag')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  await expect(link(page, 'Region')).toBeFocused()
  await expect(page).toHaveURL(/plain\.html(\?[^#]*)?$/)
})

test('a page that cancels arghbox:link gets the box closed, keeps its focus, and the draft stays', async ({ page, servers, api }) => {
  api.set({ types: linkSite(servers) })
  await watchLinks(page, true)
  await openAdd(page, servers)
  await page.evaluate(() => window.addEventListener('arghbox:link', () => {
    const f = document.body.appendChild(document.createElement('input'))
    f.id = 'own-form'
    f.focus()
  }))
  const before = page.url()
  await panel(page).getByLabel('Title', { exact: true }).fill('Add the Faroe Islands')
  await link(page, 'Region').click()
  await expect(panel(page)).toHaveCount(0)
  await expect(page.locator('#own-form')).toBeFocused()
  expect(page.url()).toBe(before)
  expect(page.context().pages()).toHaveLength(1)
  expect(await page.evaluate(() => window.__links)).toEqual([{ type: 'region', url: 'https://example.com/suggest-region' }])

  await page.evaluate(() => window.ArghBox.open())
  await expect(panel(page).getByLabel('Title', { exact: true })).toHaveValue('Add the Faroe Islands')
})

test('else the browser follows the link: a new tab for another origin, the same tab for the same one', async ({ page, context, servers, api }) => {
  await context.route('https://example.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Suggest</title>' }))
  api.set({ types: linkSite(servers) })
  await watchLinks(page, false)
  await openAdd(page, servers)
  const [tab] = await Promise.all([context.waitForEvent('page'), link(page, 'Region').click()])
  await expect(tab).toHaveURL('https://example.com/suggest-region')
  expect(await tab.evaluate(() => window.opener)).toBeNull()
  await expect(panel(page)).toBeVisible()
  expect(await page.evaluate(() => window.__links.length)).toBe(1)
  await tab.close()

  // a modified click is the browser's own: no event
  const [other] = await Promise.all([context.waitForEvent('page'), link(page, 'Flag').click({ modifiers: ['Shift'] })])
  await other.close()
  expect(await page.evaluate(() => window.__links.length)).toBe(1)

  await link(page, 'Flag').click()
  await expect(page).toHaveURL(/plain\.html\?suggest=flag$/)
  expect(context.pages()).toHaveLength(1)
})

test('asking for a link type opens the form with the first real type and goes nowhere', async ({ page, servers, api }) => {
  api.set({ types: [{ id: 'region', label: 'Region', url: '/plain.html?gone=1' }, { id: 'bug' }, { id: 'idea' }] })
  await watchLinks(page, false)
  for (const hash of ['#arghbox-add-region', '#arghbox-add']) {
    await openAdd(page, servers, hash)
    await expect(panel(page).getByRole('radio', { name: hash === '#arghbox-add' ? 'Idea' : 'Bug' })).toBeChecked()
  }
  await page.evaluate(() => { window.ArghBox.close(); window.ArghBox.open({ view: 'add', type: 'region' }) })
  await expect(panel(page).getByRole('radio', { name: 'Bug' })).toBeChecked()
  await page.goto(`${servers.siteUrl}/arghbox/app.html?view=add&type=region`)
  await expect(panel(page).getByRole('radio', { name: 'Bug' })).toBeChecked()
  await expect(page).toHaveURL(/app\.html/)
  expect(await page.evaluate(() => window.__links)).toEqual([])
})

test('in the app page a link type reaches the bridge as a link with its type', async ({ page, servers, api }) => {
  api.set({ types: linkSite(servers) })
  await page.addInitScript(() => { window.__msgs = []; window.ReactNativeWebView = { postMessage: (s) => window.__msgs.push(JSON.parse(s)) } })
  await page.goto(`${servers.siteUrl}/arghbox/app.html?view=add`)
  await link(page, 'Flag').click()
  await expect.poll(() => page.evaluate(() => window.__msgs.filter((m) => m.type === 'link'))).toEqual([
    { source: 'arghbox', type: 'link', detail: { type: 'flag', url: `${servers.siteUrl}/plain.html?suggest=flag` } },
  ])
  await expect(panel(page)).toBeVisible()
})

test('right to left: the arrow is mirrored and follows the label', async ({ page, servers, api }) => {
  api.set({ types: linkSite(servers) })
  await page.goto(hostUrl(servers, 'plain', { 'data-lang': 'ar' }, '#arghbox-add'))
  const a = panel(page).locator('a.ty[data-type="region"]')
  await expect(a.locator('.ic')).toHaveCSS('transform', /matrix\(-1,/)
  const [icon, text] = await Promise.all([a.locator('.ic').boundingBox(), a.locator('bdi').boundingBox()])
  expect(icon.x).toBeLessThan(text.x)
})
