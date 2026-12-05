import { expect, test } from './fixtures';
import { api, newPerson } from './people';

/**
 * A Dhan account offers to be kept up to date from Dhan itself. Dhan is not
 * called here — only what Kosh shows before the person leaves for Dhan's
 * login: the card, the setup steps with the exact redirect URL, and the
 * checks on what is typed. The login and the sync are covered against a
 * fake Dhan in the backend's connections.test.ts.
 */
test('a Dhan account can be set up to sync from Dhan', async ({ browser }, testInfo) => {
  const { page } = await newPerson(browser);
  const holder = await api<{ id: string }>(page, 'portfolio/createPerson', { displayName: 'Asha Rao', kind: 'login', isMe: true });
  const account = await api<{ id: string }>(page, 'portfolio/createAccount', {
    personId: holder.id,
    broker: 'dhan',
    label: 'Asha · Dhan',
  });

  await page.goto(`/accounts/${account.id}?tab=statements`);
  const card = page.getByText('Bring this account in from Dhan');
  await expect(card).toBeVisible();
  await expect(page.getByText(/Kosh only reads — it can’t place or change orders/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('dhan-card.png'), fullPage: true });

  await page.getByRole('button', { name: 'Set up' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Connect to Dhan')).toBeVisible();
  // The address to paste into Dhan's "Redirect URL" box — this account's own.
  await expect(dialog.getByLabel(/Redirect URL/)).toHaveValue(new RegExp(`/accounts/${account.id}/connect$`));
  await expect(dialog.getByRole('button', { name: 'Copy' })).toBeVisible();
  await page.waitForTimeout(400); // let the dialog finish opening before the picture
  await page.screenshot({ path: testInfo.outputPath('dhan-setup.png'), fullPage: true });

  // Nothing typed: each field says what it needs, and nothing leaves for Dhan.
  await dialog.getByRole('button', { name: 'Save and log in to Dhan' }).click();
  await expect(dialog.getByText(/client ID is the number on your Dhan profile/)).toBeVisible();
  await expect(dialog.getByText('Paste the API key your broker showed you.')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/accounts/${account.id}`));

  const status = await api<{ state: string; canManage: boolean }>(page, 'connections/status', { accountId: account.id });
  expect(status).toMatchObject({ state: 'not_set_up', canManage: true });

  // A page Dhan sends back to without a login says so, with a way back.
  await page.goto(`/accounts/${account.id}/connect`);
  await expect(page.getByText(/Dhan didn’t send a login back/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go to the account' })).toBeVisible();
});
