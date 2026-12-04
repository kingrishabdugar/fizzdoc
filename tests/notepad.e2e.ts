import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('writes Markdown with a live preview, keeps the note after a reload, and exports it', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    if (!/^(http:\/\/localhost|blob:|data:|about:)/.test(request.url())) outside.push(request.url());
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/notepad/');
  const text = page.getByLabel('Your note (plain text or Markdown)');
  const preview = page.frameLocator('.np-preview');
  // The sample note shows until something is typed.
  await expect(preview.locator('h1')).toHaveText('Welcome to your notepad');

  await text.fill('# Shopping\n\n- [ ] milk\n\n<img src=x onerror="parent.document.title=\'hacked\'">\n\nbuy bread');
  await text.evaluate((area: HTMLTextAreaElement) => area.setSelectionRange(area.value.length - 5, area.value.length));
  await page.getByRole('button', { name: 'Bold (Ctrl+B)' }).click();
  await expect(text).toHaveValue(/buy \*\*bread\*\*$/);
  // Wait for the preview to show this note (the sample has bold words of its own).
  await expect(preview.locator('h1')).toHaveText('Shopping');
  await expect(preview.locator('strong')).toHaveText('bread');
  await expect(preview.locator('input[type=checkbox]')).toHaveCount(1);
  await expect(page.locator('.np-status')).toContainText('Saved in this browser');
  await expect(page).not.toHaveTitle('hacked'); // nothing in a note can run

  // A Mermaid code block becomes a diagram.
  await text.press('End');
  await text.pressSequentially('\n\n```mermaid\nflowchart LR\n  A --> B\n```\n');
  await expect(preview.locator('figure svg')).toBeVisible({ timeout: 20_000 });

  await page.reload();
  await expect(text).toHaveValue(/^# Shopping/);
  await expect(page.getByLabel('Your notes')).toContainText('Shopping');

  const [md] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .md' }).click()]);
  expect(md.suggestedFilename()).toBe('Shopping.md');
  expect(readFileSync((await md.path())!, 'utf8')).toContain('buy **bread**');
  const [html] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download .html' }).click()]);
  const page2 = readFileSync((await html.path())!, 'utf8');
  expect(page2).toContain('<strong>bread</strong>');
  expect(page2).not.toContain('onerror');

  // A new note starts empty; deleting it goes back to the saved one.
  await page.getByRole('button', { name: 'New note' }).click();
  await expect(text).toHaveValue('');
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(text).toHaveValue(/^# Shopping/);
  expect(outside).toEqual([]);
});
