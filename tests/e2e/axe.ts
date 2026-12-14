import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** Auditoria automática (axe-core, regras WCAG 2.1 A/AA). O canvas do jogo fica de fora: é desenhado, não DOM. */
export async function audit(page: Page, label: string) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('canvas').analyze();
  const found = r.violations.map((v) => `${label}: ${v.id} (${v.impact}) — ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(found, found.join('\n')).toEqual([]);
}
