import { expect, expectNoHorizontalOverflow, test } from './support/overflow';

// #402: only a real browser lays these out, so they cannot be component tests.
const name = '#402 A certification with a name of fifty characters';

test.beforeEach(async ({ page }) => {
  // The first-run guide would cover the page.
  await page.addInitScript(() => localStorage.setItem('cert-manager:first-run-skipped', '1'));
});

test('the Week view shortens a long exam name instead of scrolling sideways', async ({
  page,
  request,
}) => {
  const targetExamDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format();
  const response = await request.post('/api/certifications', {
    data: { name, category: 'dev', targetExamDate },
  });
  expect(response.status(), await response.text()).toBe(201);
  const { certification } = (await response.json()) as { certification: { id: number } };
  try {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/dashboard?view=week');
    await expect(page.getByRole('link', { name })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  } finally {
    await request.delete(`/api/certifications/${certification.id}`);
  }
});

// The tab bar shows below 768px, the wide form layout starts at 640px.
for (const width of [390, 700, 900]) {
  test(`Save and Cancel of the goal form can be tapped at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/certifications/new');
    const bar = page.getByRole('group', { name: 'Save the goal' });
    for (const button of [bar.getByRole('button', { name: 'Add' }), bar.getByRole('link')]) {
      await expect(button).toBeVisible();
      const onTop = await button.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return element.contains(
          document.elementFromPoint(box.left + box.width / 2, box.bottom - 2),
        );
      });
      expect(onTop, 'the bottom tab bar covers the button').toBe(true);
    }
  });
}
