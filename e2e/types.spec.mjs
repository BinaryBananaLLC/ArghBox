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
