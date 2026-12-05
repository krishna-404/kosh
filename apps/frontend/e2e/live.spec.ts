import { expect, test } from './fixtures';
import { api, newPerson } from './people';

/**
 * Live updates: what someone else does shows on an open screen without a
 * reload. Asha shares an account while Ravi has "Shared with me" open.
 */
test('a share shows on the other person\'s open screen without a reload', async ({ browser }) => {
  const asha = await newPerson(browser);
  const ravi = await newPerson(browser);
  const holder = await api<{ id: string }>(asha.page, 'portfolio/createPerson', { displayName: 'Asha Rao', kind: 'login', isMe: true });
  const account = await api<{ id: string }>(asha.page, 'portfolio/createAccount', {
    personId: holder.id,
    broker: 'zerodha',
    label: 'Asha Live Zerodha',
  });

  await ravi.page.goto('/shared');
  await expect(ravi.page.getByText('Asha Live Zerodha')).toHaveCount(0);

  await api(asha.page, 'access/grant', { target: { accountId: account.id }, email: ravi.email, level: 'view' });

  await expect(ravi.page.getByText('Asha Live Zerodha').first()).toBeVisible({ timeout: 10_000 });
  await asha.context.close();
  await ravi.context.close();
});
