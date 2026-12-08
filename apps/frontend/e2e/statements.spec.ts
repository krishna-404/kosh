import { expect, test } from './fixtures';
import { api, newPerson } from './people';

/**
 * A statement goes in, is checked before anything is saved, shows up as
 * holdings and a value, raises a question that can be answered — and all of
 * it comes back out with Undo.
 *
 * The account is at a broker Kosh has no reader for, so the files are in
 * Kosh's own layout: made up here, never anyone's real statement.
 */

const TRADES = [
  'date,type,symbol,isin,quantity,price',
  '02-04-2024,buy,INFY,INE009A01021,10,1480.50',
  '17-09-2024,sell,INFY,INE009A01021,4,1905',
  '05-11-2024,buy,TCS,INE467B01029,3,4100',
].join('\n');

const CASH = [
  'date,description,money in,money out,balance,what',
  '2024-04-01,Transfer from my bank,50000,,50000.00,put in',
  '2024-04-03,Paid for shares bought on 2 April,,14805.00,35195.00,for trades',
  '2024-07-15,Something the statement did not explain,,95.00,35100.00,',
].join('\n');

const csv = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

test('a statement is checked, added, shown, questioned and undone', async ({ browser, viewport }) => {
  test.skip((viewport?.width ?? 1280) < 900, 'This walks the desktop layout in its own 1280px window.');
  test.setTimeout(120_000);

  const { context, page } = await newPerson(browser);
  const holder = await api<{ id: string }>(page, 'portfolio/createPerson', { displayName: 'Asha Rao', kind: 'login', isMe: true });
  const account = await api<{ id: string }>(page, 'portfolio/createAccount', {
    personId: holder.id,
    broker: 'groww',
    label: 'Asha · Groww',
  });

  // ── Nothing is in yet: the statements tab leads with the upload ──
  await page.goto(`/accounts/${account.id}?tab=statements`);
  await expect(page.getByRole('heading', { level: 1, name: 'Asha · Groww' })).toBeVisible();
  const picker = page.locator('input[type="file"]');

  // ── The trades: shown before anything is saved, then added ──
  await picker.setInputFiles(csv('trades.csv', TRADES));
  const check = page.getByRole('dialog');
  await expect(check.getByText(/3 lines are new and will be added/)).toBeVisible();
  await check.getByRole('button', { name: 'Add 3 lines' }).click();
  await expect(page.getByText(/trades\.csv added — 3 lines/)).toBeVisible();

  // The very same file again adds nothing, and says so.
  await picker.setInputFiles(csv('trades.csv', TRADES));
  await expect(page.getByRole('dialog').getByText(/already|Nothing was added/i).first()).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /cancel|close|done|ok/i }).first().click();

  // ── It is now holdings, and a value ──
  await page.getByRole('tab', { name: 'Holdings' }).click();
  await expect(page.getByRole('tabpanel').getByText('INFY').first()).toBeVisible();
  await expect(page.getByRole('tabpanel').getByText('TCS').first()).toBeVisible();
  const holdings = await api<{ holdings: { symbol: string; quantity: string }[] }>(page, 'money/holdings', {
    scope: { kind: 'account', id: account.id },
  });
  expect(holdings.holdings.map((h) => [h.symbol, h.quantity]).sort()).toEqual([
    ['INFY', '6'],
    ['TCS', '3'],
  ]);

  // ── The cash table: one line it could not explain becomes a question ──
  await page.getByRole('tab', { name: /Statements and questions/ }).click();
  await picker.setInputFiles(csv('cash.csv', CASH));
  await page.getByRole('dialog').getByRole('button', { name: 'Add 3 lines' }).click();
  await expect(page.getByText('What was this ledger line?')).toBeVisible();
  // The statement's own words are on the question (and, for a moment, still in the closing preview).
  await expect(page.getByText(/₹95 debit · “Something the statement did not explain/)).toBeVisible();

  // Answered, it stops being a question.
  await page.getByRole('button', { name: 'Charges or fees' }).click();
  await page.getByRole('button', { name: 'Save answer' }).click();
  await expect(page.getByText('What was this ledger line?')).toHaveCount(0);
  const questions = await api<unknown[]>(page, 'questions/list', { accountId: account.id });
  expect(questions).toEqual([]);

  // ── The answer is a charge, and the Overview says what trading cost ──
  await page.goto(`/overview?in=account:${account.id}`);
  // The statement's days are long past: look over all of it, not the last year.
  await page.getByRole('button', { name: /^Period/ }).click();
  await page.getByRole('menuitemradio', { name: 'Since you started' }).click();
  await expect(page.getByText('What trading cost', { exact: true })).toBeVisible();
  // A charge the broker set is one a person can cut: it is on the card, with a tip.
  await expect(page.getByText('Other charges', { exact: true })).toBeVisible();
  await expect(page.getByText(/See what these were on your broker’s bills/)).toBeVisible();
  // Every charge, by kind, year and share, is one press away.
  await page.getByRole('button', { name: 'See every charge' }).click();
  const every = page.getByRole('dialog', { name: 'Every charge' });
  await expect(every.getByText('Other charges', { exact: true })).toBeVisible();
  await every.getByRole('button', { name: 'Close' }).click();
  await expect(every).toHaveCount(0);
  await page.goto(`/accounts/${account.id}?tab=statements`);

  // ── Undo takes the trades back out; nothing is left held ──
  const uploads = await api<{ batchId: string; fileName: string }[]>(page, 'imports/list', { accountId: account.id });
  const trades = uploads.find((u) => u.fileName === 'trades.csv');
  expect(trades).toBeTruthy();
  const row = page.getByRole('listitem').filter({ hasText: 'trades.csv' }).first();
  await row.getByRole('button', { name: /undo/i }).click();
  await page.getByRole('dialog').getByRole('button', { name: /undo/i }).click();
  await expect
    .poll(async () => (await api<{ holdings: unknown[] }>(page, 'money/holdings', { scope: { kind: 'account', id: account.id } })).holdings.length)
    .toBe(0);
  // The upload is still listed — undone, not deleted.
  await expect(page.getByRole('listitem').filter({ hasText: 'trades.csv' }).first()).toContainText(/undone/i);

  await context.close();
});

test('several files chosen together go in oldest first, one after another', async ({ browser, viewport }) => {
  test.skip((viewport?.width ?? 1280) < 900, 'This walks the desktop layout in its own 1280px window.');
  test.setTimeout(90_000);

  const { context, page } = await newPerson(browser);
  const holder = await api<{ id: string }>(page, 'portfolio/createPerson', { displayName: 'Ravi Rao', kind: 'login', isMe: true });
  const account = await api<{ id: string }>(page, 'portfolio/createAccount', {
    personId: holder.id,
    broker: 'groww',
    label: 'Ravi · Groww',
  });
  await page.goto(`/accounts/${account.id}?tab=statements`);
  await expect(page.getByRole('heading', { level: 1, name: 'Ravi · Groww' })).toBeVisible();

  // Chosen last, the cash statement starts a day before the trades: it goes first.
  await page.locator('input[type="file"]').setInputFiles([csv('trades.csv', TRADES), csv('again.csv', TRADES), csv('cash.csv', CASH)]);
  const check = page.getByRole('dialog');

  // The oldest first, with the others waiting behind it; this one is left out.
  await expect(check.getByText(/File 1 of 3/)).toBeVisible();
  await expect(check.getByText(/cash\.csv/).first()).toBeVisible();
  await check.getByRole('button', { name: 'Skip this file' }).click();

  // The second follows on its own.
  await expect(check.getByText(/File 2 of 3/)).toBeVisible();
  await check.getByRole('button', { name: 'Add 3 lines' }).click();
  await expect(page.getByText(/trades\.csv added — 3 lines/)).toBeVisible();

  // The third is checked against what the second put in: nothing in it is new.
  await expect(check.getByText(/File 3 of 3/)).toBeVisible();
  await expect(check.getByText(/already|Nothing was added/i).first()).toBeVisible();
  await check.getByText('Close', { exact: true }).click();
  await expect(check).toHaveCount(0);

  const uploads = await api<{ fileName: string; status: string }[]>(page, 'imports/list', { accountId: account.id });
  expect(uploads.filter((u) => u.status === 'applied').map((u) => u.fileName)).toEqual(['trades.csv']);

  await context.close();
});
