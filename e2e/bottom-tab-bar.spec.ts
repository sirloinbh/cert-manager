import { expect, test } from './support/overflow';

// #286: on a phone the primary pages are tabs fixed at the bottom and the rest sit behind More; from md the sidebar
// lists every page and the tab bar is gone.
test('phone: the tab bar is fixed at the bottom, marks the current page and opens More', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/certifications');
  const bar = page.getByRole('navigation', { name: 'Primary' });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('link', { name: 'Certifications' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const box = await bar.boundingBox();
  expect(box && box.y + box.height).toBeCloseTo(844, 0);
  await bar.getByRole('button', { name: 'More' }).click();
  await page
    .getByRole('navigation', { name: 'More pages' })
    .getByRole('link', { name: 'Settings' })
    .click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(bar.getByRole('button', { name: 'More' })).toHaveAttribute('aria-current', 'page');
});

test('desktop: the sidebar lists every page and there is no tab bar', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeHidden();
  const sidebar = page.getByRole('navigation', { name: 'Main menu' });
  await expect(sidebar.getByRole('link')).toHaveCount(6);
});
