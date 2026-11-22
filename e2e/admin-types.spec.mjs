// The admin page with the site's own entry types (config.php "types"), against the real PHP backend.
import { test, expect, signIn } from './support/real-stack.mjs';

const REGION = { id: 'region', label: 'Region', title: 'Suggest a region' };
const SEED = [
  { type: 'region', title: 'Add Greenland as its own region', state: 'pending', votes: 1 },
  { type: 'question', title: 'How do I change the units?', state: 'published', votes: 2 }, // a type no longer configured
  { type: 'idea', title: 'Dark mode please', state: 'published', votes: 3 },
];

test.use({ stackOptions: { seed: SEED, config: { types: ['idea', 'bug', REGION] } } });

const card = (page, title) => page.locator('article.entry').filter({ hasText: title }).first();
const tab = (page, name) => page.getByRole('tab', { name: new RegExp('^' + name) });
async function openCard(page, title) {
  const c = card(page, title);
  await expect(c).toBeVisible();
  await c.locator('.entry-toggle').click();
  await expect(c.locator('.entry-body')).toBeVisible();
  return c;
}

test('cards, filters, edits and new tasks use the configured types', async ({ page, stack }) => {
  await signIn(page, stack);
  await tab(page, 'Pending').click();
  await expect(card(page, 'Add Greenland').locator('.type-region')).toHaveText('Region');
  const filter = page.getByLabel('Filter by type');
  await expect(filter.locator('option')).toHaveText(['All types', 'Idea', 'Bug', 'Region']);

  // retype a pending entry to a built-in and back
  let c = await openCard(page, 'Add Greenland');
  await c.locator('details.edit summary').click();
  const type = c.locator('details.edit').getByLabel('Type');
  await expect(type).toHaveValue('region');
  await type.selectOption('idea');
  await c.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(async () => (await stack.entries()).find((e) => e.title.startsWith('Add Greenland')).type).toBe('idea');

  // an entry whose type was removed from the config keeps it, and other edits still save
  await tab(page, 'Published').click();
  c = await openCard(page, 'How do I change the units?');
  await c.locator('details.edit summary').click();
  const old = c.locator('details.edit').getByLabel('Type');
  await expect(old).toHaveValue('question');
  await expect(old.locator('option:checked')).toHaveText('question (no longer in the config)');
  await c.locator('details.edit').getByLabel('Title', { exact: true }).fill('How do I switch to miles?');
  await c.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(async () => (await stack.entries()).find((e) => e.title === 'How do I switch to miles?')?.type).toBe('question');

  // a new task can be a custom type
  await tab(page, 'My tasks').click();
  await page.locator('details.new-task summary').click();
  const form = page.locator('.task-form');
  await expect(form.getByLabel('Type')).toHaveValue('idea');
  await form.getByLabel('Type').selectOption('region');
  await form.getByLabel('Title', { exact: true }).fill('Add the Faroe Islands');
  await form.getByRole('button', { name: 'Create task' }).click();
  await expect(form.locator('.notice.ok')).toContainText('(private)');
  await expect.poll(async () => (await stack.entries()).find((e) => e.title === 'Add the Faroe Islands')?.type).toBe('region');
});
