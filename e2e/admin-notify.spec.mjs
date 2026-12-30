// The admin dashboard's Notifications card against the real PHP backend and a fake webhook receiver.
import { test, expect, signIn, startRealStack } from './support/real-stack.mjs';
import { startFakeHook } from '../tests/helpers/fake-hook.mjs';

const panel = (page) => page.locator('section.card.notify');

// The daily summary lines carry the browser's time zone.
test.use({ timezoneId: 'Europe/Warsaw' });

test('no notifications set up: the card shows the setup steps on the page, with a fresh ntfy topic', async ({ page, stack }) => {
  await signIn(page, stack);
  const p = panel(page);
  await expect(p).toHaveAttribute('data-notify', 'off');
  await expect(p).toContainText('ntfy, Discord, Slack, Telegram, Google Chat, email or any webhook');
  await expect(p.getByRole('button', { name: 'Send a test' })).toHaveCount(0);

  const setup = p.locator('details.notify-setup');
  await expect(setup).toHaveAttribute('open', '');
  await expect(setup.locator('summary')).toHaveText('How to set it up');
  for (const id of ['ntfy', 'discord', 'slack', 'telegram', 'google_chat', 'email', 'json', 'daily']) {
    await expect(setup.locator(`section[data-service="${id}"] h3`)).toBeVisible();
  }
  const topic = await setup.locator('#ntfy-topic').textContent();
  expect(topic).toMatch(/^arghbox-[0-9a-f]{24}$/);
  await expect(setup.locator('#ntfy-line')).toHaveText(`'notify' => ['https://ntfy.sh/${topic}'],`);
  await expect(setup.locator('#notify-daily-lines')).toContainText("'notify_timezone' => 'Europe/Warsaw',");
  await expect(setup.getByRole('link', { name: 'the full guide' })).toHaveAttribute('href', /docs\/notifications\.md$/);

  // Next to Copy, a QR code button brings that same topic to a phone, before anything is set up in config.php.
  const qrButton = setup.getByRole('button', { name: 'QR code' });
  const qr = setup.getByRole('img', { name: 'QR code: opens the ntfy setup on your phone' });
  await expect(qrButton).toHaveAttribute('aria-expanded', 'false');
  await expect(qr).toBeHidden();
  await qrButton.click();
  await expect(qrButton).toHaveAttribute('aria-expanded', 'true');
  await expect(qr).toBeVisible();
  await expect(qr).toHaveAttribute('data-text', `${stack.adminUrl}#ntfy=${topic}`);
  await qrButton.click();
  await expect(qr).toBeHidden();

  // Every visit gets its own topic, so two sites never share one by accident.
  await page.reload();
  await expect(setup.locator('#ntfy-topic')).not.toHaveText(topic);
});

test('targets are listed masked, the owner sees the ntfy topic to subscribe to; Send a test shows each result; the last sending is remembered', async ({ page }) => {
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
    await expect(p).toContainText('Nothing sent yet.');

    // The owner gets the topic to type into the ntfy app, on this (not ntfy.sh) server, with a browser link.
    const sub = p.locator('.notify-list li').nth(0).locator('.notify-sub');
    await expect(sub.locator('.copy-text')).toHaveText('very-secret-topic');
    await expect(sub).toContainText(`Use another server set to ${hook.url}/ntfy:`);
    await expect(sub.getByRole('link', { name: 'open it in a browser' })).toHaveAttribute('href', `${hook.url}/ntfy/very-secret-topic`);
    await expect(sub.getByRole('link', { name: 'Android' })).toHaveAttribute('href', /play\.google\.com/);
    await expect(p.locator('.notify-list li').nth(1).locator('.notify-sub')).toHaveCount(0);
    await sub.getByRole('button', { name: 'Copy the ntfy topic' }).click();
    await expect(sub.locator('.copy-status')).toHaveText(/Copied|Copy failed/);

    // A QR code for the phone: this admin page with the topic (and the server) in the fragment, drawn module by module.
    const phoneUrl = `${stack.adminUrl}#ntfy=very-secret-topic&server=${encodeURIComponent(`${hook.url}/ntfy`)}`;
    const qr = sub.getByRole('img', { name: 'QR code: opens the ntfy setup on your phone' });
    await expect(qr).toBeVisible();
    await expect(qr).toHaveAttribute('data-text', phoneUrl);
    await expect(sub.getByRole('link', { name: 'Open that page here' })).toHaveAttribute('href', phoneUrl);
    const drawn = await qr.evaluate((svg) => {
      const q = window.ArghBoxQr.encode(svg.getAttribute('data-text'));
      const dark = q.modules.flat().filter(Boolean).length;
      return { dark, squares: (svg.querySelector('path').getAttribute('d').match(/M/g) || []).length, side: svg.viewBox.baseVal.width, size: q.size };
    });
    expect(drawn.squares).toBe(drawn.dark);
    expect(drawn.side).toBe(drawn.size + 8);
    const qrButton = sub.getByRole('button', { name: 'QR code' });
    await expect(qrButton).toHaveAttribute('aria-expanded', 'true');
    await qrButton.click();
    await expect(qr).toBeHidden();
    await qrButton.click();
    await expect(qr).toBeVisible();

    // Set up already: the steps stay folded away, and point to that topic instead of making up another.
    const setup = p.locator('details.notify-setup');
    await expect(setup).not.toHaveAttribute('open', /.*/);
    await setup.locator('summary').click();
    await expect(setup.locator('section[data-service="ntfy"]')).toContainText('Set up already. The topic to enter in the ntfy app is shown above');
    await expect(setup.locator('#ntfy-topic')).toHaveCount(0);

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

test('the page the QR code opens on a phone: no sign-in, no API call, the ntfy app link for Android and the topic for an iPhone', async ({ page, stack }) => {
  const api = [];
  page.on('request', (r) => { if (r.url().includes('api.php')) api.push(r.url()); });
  const host = new URL(stack.adminUrl).hostname;

  // ntfy.sh: the Android button is the app's own link, with a name for the subscription.
  await page.goto(`${stack.adminUrl}#ntfy=arghbox-0123abcd`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Feedback pings on this phone');
  await expect(page.getByRole('link', { name: 'Open in the ntfy app' })).toHaveAttribute('href',
    `ntfy://ntfy.sh/arghbox-0123abcd?display=${encodeURIComponent(`${host} feedback`)}`);
  await expect(page.locator('section[data-os="ios"]')).toContainText('tap + and paste this topic:');
  await expect(page.locator('section[data-os="ios"] .copy-text')).toHaveText('arghbox-0123abcd');
  await expect(page.getByLabel('Owner token')).toHaveCount(0);

  // An own server on plain http: the link says so (secure=false), and the iPhone steps name the server.
  await page.goto(`${stack.adminUrl}#ntfy=team&server=${encodeURIComponent('http://ntfy.example.test:8080')}`);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Open in the ntfy app' })).toHaveAttribute('href', /^ntfy:\/\/ntfy\.example\.test:8080\/team\?display=.+&secure=false$/);
  await expect(page.locator('section[data-os="ios"]')).toContainText('Use another server set to http://ntfy.example.test:8080');

  // A server under a path: the app link cannot name it, so both phones get the steps by hand.
  await page.goto(`${stack.adminUrl}#ntfy=team&server=${encodeURIComponent('https://example.test/ntfy')}`);
  await page.reload();
  await expect(page.getByRole('link', { name: 'Open in the ntfy app' })).toHaveCount(0);
  await expect(page.locator('section[data-os="any"] h2')).toHaveText('Android or iPhone');
  expect(api).toEqual([]);

  // Not a topic ntfy accepts: the normal sign-in page.
  await page.goto(`${stack.adminUrl}#ntfy=${encodeURIComponent('no spaces!')}`);
  await page.reload();
  await expect(page.getByLabel('Owner token')).toBeVisible();
});
