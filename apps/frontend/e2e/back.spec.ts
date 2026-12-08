import { expect, test } from './fixtures';
import { api, newPerson } from './people';

/**
 * Back closes what is open over a page (ported from MyPropInfo): a phone's or
 * the browser's Back shuts the dialog and stays on the page; a dialog holding
 * something typed asks before throwing it away.
 */
test('Back closes a dialog, and asks first when something was typed', async ({ browser }) => {
  const person = await newPerson(browser);
  const { page } = person;
  await api(page, 'portfolio/createPerson', { displayName: 'Asha Rao', kind: 'login', isMe: true });

  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Add a person' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // Nothing typed: Back closes it and the page stays.
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/\/accounts$/);

  // Something typed: Back asks first, and "Keep editing" keeps it.
  await page.getByRole('button', { name: 'Add a person' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox').first().fill('Ravi');
  await page.goBack();
  const discard = page.getByRole('dialog', { name: 'Discard what you typed?' });
  await expect(discard).toBeVisible();
  await discard.getByRole('button', { name: 'Keep editing' }).click();
  await expect(discard).toBeHidden();
  await expect(page.getByRole('dialog').getByRole('textbox').first()).toHaveValue('Ravi');

  // Back again, and Discard: it closes, still on the page.
  await page.goBack();
  await page.getByRole('dialog', { name: 'Discard what you typed?' }).getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/accounts$/);

  await person.context.close();
});

/**
 * The installed app has no browser Back, so every page opened from another
 * one in Kosh has its own: it returns to that page as it was left (past the
 * tabs and filters changed on this one, `back.trail.test.ts`). Opened afresh,
 * a page with no parent has none.
 */
test('Back returns to the page this one was opened from', async ({ browser }) => {
  const person = await newPerson(browser);
  const { page } = person;
  await api(page, 'portfolio/createPerson', { displayName: 'Asha Rao', kind: 'login', isMe: true });

  await page.goto('/accounts');
  await expect(page.getByRole('heading', { name: 'Accounts and people' })).toBeVisible();
  const back = page.getByRole('main').getByRole('button', { name: 'Back' });
  await expect(back).toHaveCount(0);

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Holdings' }).click();
  await expect(page).toHaveURL(/\/holdings/);
  await back.click();
  await expect(page).toHaveURL(/\/accounts$/);

  await person.context.close();
});
