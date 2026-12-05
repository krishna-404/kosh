import { expect, test } from './fixtures';
import { api, newPerson } from './people';

/**
 * Deleting a login: the dialog names the accounts that go with it, asks
 * for the address typed out, then signs out everywhere.
 */
test('deleting a login names what goes, asks for the address, and signs out', async ({ browser }) => {
  const asha = await newPerson(browser);
  const { page } = asha;
  const holder = await api<{ id: string }>(page, 'portfolio/createPerson', { displayName: 'Asha Rao', kind: 'login', isMe: true });
  await api(page, 'portfolio/createAccount', { personId: holder.id, broker: 'zerodha', label: 'Asha Own Zerodha' });

  await page.goto('/profile');
  await page.getByRole('button', { name: 'Delete my login…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your Kosh login?' });
  await expect(dialog.getByText('Asha Rao · Asha Own Zerodha')).toBeVisible();

  const confirm = dialog.getByRole('button', { name: 'Delete my login' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Type your email address to confirm').fill('not-me@example.com');
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Type your email address to confirm').fill(asha.email);
  await confirm.click();

  await page.waitForURL('**/auth/login');
  // Signed out on the server too: the old session no longer works.
  await expect(api(page, 'portfolio/directory')).rejects.toThrow(/UNAUTHORIZED/);
  await asha.context.close();
});
