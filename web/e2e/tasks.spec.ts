import { expect, type Page, test } from '@playwright/test';
import { createHmac, randomUUID } from 'node:crypto';

function signedToken(userId: string) {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const content = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
    sub: userId,
  })}`;
  const signature = createHmac('sha256', 'browser-test-secret')
    .update(content)
    .digest('base64url');
  return `${content}.${signature}`;
}

// Each test signs in as a new user with no tasks.
test.beforeEach(async ({ context, page, baseURL }) => {
  await context.addCookies([
    { name: 'access_token', value: signedToken(randomUUID()), url: baseURL },
  ]);
  await page.goto('/tasks');
  await expect(page.getByText('No tasks yet')).toBeVisible();
});

const title = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

async function add(page: Page, name: string, dueDate = '') {
  await page.locator('.add').click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Title').fill(name);
  await form.getByLabel('Due date').fill(dueDate);
  await form.getByRole('button', { name: 'Add task' }).click();
  await expect(title(page, name)).toBeVisible();
}

test('add, edit, complete, delete and undo', async ({ page }) => {
  await add(page, 'Order cake', '2020-01-02');
  await expect(page.getByText('Overdue, 2 Jan 2020')).toBeVisible();

  await title(page, 'Order cake').click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Title').fill('Order birthday cake');
  await form.getByLabel('Notes').fill('Eggless');
  await form.getByText('high').click();
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(title(page, 'Order birthday cake')).toBeVisible();

  await page.getByRole('checkbox').click();
  const completed = page.getByRole('region', { name: 'Completed tasks' });
  await expect(completed.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Completed 1' })).toBeVisible();
  await expect(title(page, 'Order birthday cake')).toHaveCSS(
    'text-decoration-line',
    'line-through',
  );

  await title(page, 'Order birthday cake').click();
  await form.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No tasks yet')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(completed.getByRole('listitem')).toHaveCount(1);

  await page.getByRole('button', { name: 'Completed 1' }).click();
  await page.reload();
  await expect(page).toHaveURL('/tasks?status=completed');
  await title(page, 'Order birthday cake').click();
  await expect(form.getByLabel('Notes')).toHaveValue('Eggless');
  await expect(form.getByLabel('high')).toBeChecked();
});

test('works with only a keyboard', async ({ page }) => {
  const focused = page.locator(':focus');
  const tabTo = async (name: string) => {
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Tab');
      // Unlike :focus, this also finds the calendar button in the date field.
      const active = await page.evaluateHandle(() => document.activeElement!);
      const label = await active.evaluate(
        (el) => el.getAttribute('aria-label') ?? el.textContent,
      );
      if (label?.trim() === name) {
        // The row draws the outline for its title button.
        const outline = await active.evaluate((el) =>
          [getComputedStyle(el), getComputedStyle(el, '::after')].some(
            (style) => style.outlineStyle === 'solid',
          ),
        );
        expect(outline, `${name} shows focus`).toBe(true);
        return;
      }
    }
    throw new Error(`Could not reach ${name} with Tab`);
  };

  await tabTo('Add task');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Water plants');
  await page.keyboard.press('Enter');
  await expect(title(page, 'Water plants')).toBeVisible();
  await expect(focused).toHaveText(/Add task/);

  await tabTo('Completed: Water plants');
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Completed 1' })).toBeVisible();
  await expect(focused).toHaveAttribute(
    'aria-label',
    'Completed: Water plants',
  );

  await tabTo('Water plants');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByLabel('Title')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(title(page, 'Water plants')).toBeFocused();

  await page.keyboard.press('Enter');
  await tabTo('Delete');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Undo' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(title(page, 'Water plants')).toBeFocused();
});

test('fits the screen with touch targets of at least 44 px', async ({
  page,
}) => {
  await add(page, 'A long title '.repeat(9).trim());
  const check = async () => {
    const small = await page
      .locator('button:visible, select:visible, .check, .field input:visible')
      .evaluateAll((elements) =>
        elements
          .map((el) => {
            // These are pressed through the row or label around them.
            const target =
              el.closest('.task-title')?.closest('.task') ??
              el.closest('.priorities label') ??
              el;
            const { width, height } = target.getBoundingClientRect();
            return { html: el.outerHTML.slice(0, 80), width, height };
          })
          .filter(({ width, height }) => width < 44 || height < 44),
      );
    expect(small).toEqual([]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  };
  await check();
  await page.locator('.task-title').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await check();
});
