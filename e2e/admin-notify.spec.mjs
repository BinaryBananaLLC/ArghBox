// The admin dashboard's Notifications card against the real PHP backend and a fake webhook receiver.
import { test, expect, signIn, startRealStack } from './support/real-stack.mjs';
import { startFakeHook } from '../tests/helpers/fake-hook.mjs';

const panel = (page) => page.locator('section.card.notify');

test('no notifications set up: the card says how, with a link to the guide', async ({ page, stack }) => {
  await signIn(page, stack);
  await expect(panel(page)).toHaveAttribute('data-notify', 'off');
  await expect(panel(page)).toContainText('ntfy, Discord, Slack, Telegram, Google Chat, email or any webhook');
  await expect(panel(page).getByRole('link', { name: 'How to set it up' })).toHaveAttribute('href', /docs\/notifications\.md$/);
  await expect(panel(page).getByRole('button', { name: 'Send a test' })).toHaveCount(0);
});

test('targets are listed masked; Send a test shows each result; the last sending is remembered', async ({ page }) => {
  const hook = await startFakeHook();
  const stack = await startRealStack({
    config: {
      notify: [{ url: `${hook.url}/ntfy/very-secret-topic`, format: 'ntfy' }],
      notify_daily: [`${hook.url}/fail-daily`],
      notify_daily_hour: 7,
      notify_timezone: 'Europe/Warsaw',
    },
  });
  try {
    await signIn(page, stack);
    const p = panel(page);
    await expect(p).toHaveAttribute('data-notify', 'on');
    await expect(p.locator('.notify-list li')).toHaveCount(2);
    await expect(p.locator('.notify-list li').nth(0)).toContainText('Each new entry');
    await expect(p.locator('.notify-list li').nth(0)).toContainText(/ntfy · 127\.0\.0\.1:\d+\/very…/);
    await expect(p.locator('.notify-list li').nth(1)).toContainText('Daily at 07:00 Europe/Warsaw');
    await expect(p.locator('.notify-list li').nth(1)).toContainText('Webhook · 127.0.0.1');
    await expect(p).not.toContainText('very-secret-topic');
    await expect(p).toContainText('Nothing sent yet.');

    await p.getByRole('button', { name: 'Send a test' }).click();
    await expect(p.locator('.notify-out .notice')).toHaveText('1 target failed. The service said:');
    await expect(p.locator('.notify-out li[data-ok="1"]')).toContainText('ntfy');
    await expect(p.locator('.notify-out li[data-ok="0"]')).toContainText('HTTP 500: nope');
    await expect(p).not.toContainText('Nothing sent yet.');
    expect(hook.requests.map((q) => q.json?.title)).toEqual(['Test from ArghBox on Test Box', 'Test from ArghBox on Test Box']);

    await page.reload();
    await expect(p.locator('.notify-last')).toContainText('(a test)');
    await expect(p.locator('.notify-last')).toContainText('1 target failed.');
    await expect(p.locator('.notify-last li[data-ok="0"]')).toContainText('HTTP 500');
  } finally {
    await stack.stop();
    await hook.stop();
  }
});
