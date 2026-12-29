import { expect, test } from './support/overflow';

// #397: the swipe Delete button lies behind every study task row and deletes at once, so a closed row must cover all of
// it. Only a real browser lays the row out, so this cannot be a component test.
const sizes = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

for (const viewport of sizes) {
  test(`a closed task row covers its swipe Delete button at ${viewport.width}px`, async ({
    page,
    request,
  }) => {
    const post = async (path: string, data: object) => {
      const response = await request.post(path, { data });
      expect(response.status(), await response.text()).toBe(201);
      return (await response.json()) as Record<string, { id: number }>;
    };
    const goal = await post('/api/certifications', {
      name: '#397 task row',
      category: 'dev',
      issuer: 'Me',
    });
    const goalId = goal['certification']?.id;
    try {
      const stage = await post(`/api/certifications/${goalId}/stages`, { title: 'Stage' });
      const tasks = `/api/study-stages/${stage['stage']?.id}/tasks`;
      await post(tasks, { title: 'Short' });
      await post(tasks, { title: 'With a date', dueDate: '2027-04-01' });

      // The first-run guide would cover the page.
      await page.addInitScript(() => localStorage.setItem('cert-manager:first-run-skipped', '1'));
      await page.setViewportSize(viewport);
      await page.goto(`/certifications/${goalId}`);

      for (const title of ['Short', 'With a date']) {
        const button = page.getByRole('button', { name: `Delete ${title} by swipe` });
        await button.scrollIntoViewIfNeeded();
        // What a tap would hit, every 4px over the button's whole area, edges included.
        const exposed = await button.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const steps = (from: number, to: number) => {
            const points = [];
            for (let at = from + 0.5; at < to - 0.5; at += 4) points.push(at);
            return [...points, to - 0.5];
          };
          const hits: string[] = [];
          for (const y of steps(box.top, box.bottom))
            for (const x of steps(box.left, box.right))
              if (element.contains(document.elementFromPoint(x, y)))
                hits.push(`${x - box.left},${y - box.top}`);
          return { hits, height: box.height };
        });
        expect(exposed.height).toBeGreaterThan(40);
        expect(exposed.hits, `the Delete button behind '${title}' can be tapped`).toEqual([]);

        // The checkbox keeps its 44px tap height: the row clips whatever sticks out of it.
        const tappable = await page.getByRole('checkbox', { name: title }).evaluate((element) => {
          const box = element.getBoundingClientRect();
          const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
          return [-21, 21].map((dy) =>
            element.contains(document.elementFromPoint(middle.x, middle.y + dy)),
          );
        });
        expect(tappable, `the checkbox of '${title}' is clipped`).toEqual([true, true]);
      }
    } finally {
      await request.delete(`/api/certifications/${goalId}`);
    }
  });
}
