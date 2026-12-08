import { expect, test } from './fixtures';
import { api, newPerson } from './people';

/**
 * The header of every money page: the period, what the money is compared
 * with, and which kinds count — one setting, kept with the login, so a
 * change on one page holds on the next.
 */

const TRADES = [
  'date,type,symbol,isin,quantity,price',
  '02-04-2024,buy,INFY,INE009A01021,10,1480.50',
].join('\n');

test('the header sets the period, the baselines and the kinds for every page', async ({ browser, viewport }) => {
  test.skip((viewport?.width ?? 1280) < 900, 'This walks the desktop layout in its own 1280px window.');
  test.setTimeout(90_000);

  const { context, page } = await newPerson(browser);
  const holder = await api<{ id: string }>(page, 'portfolio/createPerson', { displayName: 'Meera Iyer', kind: 'login', isMe: true });
  const account = await api<{ id: string }>(page, 'portfolio/createAccount', {
    personId: holder.id,
    broker: 'groww',
    label: 'Meera · Groww',
  });
  await api(page, 'imports/apply', {
    accountId: account.id,
    fileName: 'trades.csv',
    contentBase64: Buffer.from(TRADES).toString('base64'),
  });

  await page.goto('/overview');
  const period = page.getByRole('button', { name: /^Period/ });
  await expect(period).toHaveText(/1Y/);

  // ── The period: picked once from the menu, it holds on the next page ──
  await period.click();
  await expect(page.getByRole('menuitemradio', { name: '1 year' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('menuitemradio', { name: '2 years' })).toBeVisible();
  await page.getByRole('menuitemradio', { name: '1 month' }).click();
  await expect.poll(async () => (await api<{ view: { period: string } }>(page, 'me/view')).view.period).toBe('1m');
  await page.goto('/holdings');
  await expect(page.getByRole('button', { name: /^Period/ })).toHaveText(/1M/);

  // ── What it is compared with: one's own account can be one ──
  await page.goto('/overview');
  await page.getByRole('button', { name: /Compared with/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('NIFTY 50')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add: Meera · Groww' }).click();
  await expect(dialog.getByRole('button', { name: 'Take off: Meera · Groww' })).toBeVisible();
  await page.screenshot({ path: 'e2e/test-results/view-baselines.png' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /Compared with/ })).toContainText('NIFTY 50 +2');

  // ── The kinds: at least one always counts ──
  const kinds = page.getByRole('group', { name: 'What counts' });
  await kinds.getByRole('button', { name: 'Commodity' }).click();
  await expect(page.getByText('Only some kinds count, so cash is left out.')).toBeVisible();
  await expect
    .poll(async () => (await api<{ view: { kinds: string[] } }>(page, 'me/view')).view.kinds)
    .toEqual(['equity']);
  await kinds.getByRole('button', { name: 'Equity' }).click();
  await expect
    .poll(async () => (await api<{ view: { kinds: string[] } }>(page, 'me/view')).view.kinds)
    .toEqual(['equity']);
  await page.screenshot({ path: 'e2e/test-results/view-header.png', fullPage: true });

  await context.close();
});
