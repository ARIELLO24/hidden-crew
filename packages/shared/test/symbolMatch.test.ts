import { describe, expect, it } from 'vitest';
import tasks from '@hidden-crew/content/tasks/tasks.json' with { type: 'json' };
import {
  GLYPHS,
  SYMBOL_MATCH_LENGTH,
  cancelTask,
  generateSymbolMatch,
  isPlausibleCompletion,
  parseTaskCatalog,
  pressGlyph,
  startSymbolMatch,
  validateSymbolMatch,
} from '../src/index.js';

describe('symbol-match', () => {
  it('gera puzzles determinísticos por semente', () => {
    expect(generateSymbolMatch(42)).toEqual(generateSymbolMatch(42));
    expect(generateSymbolMatch(1)).not.toEqual(generateSymbolMatch(2));
  });

  it('alvo tem glifos distintos e o teclado é uma permutação completa', () => {
    for (let seed = 0; seed < 50; seed++) {
      const p = generateSymbolMatch(seed);
      expect(p.target).toHaveLength(SYMBOL_MATCH_LENGTH);
      expect(new Set(p.target).size).toBe(SYMBOL_MATCH_LENGTH);
      expect([...p.keypad].sort()).toEqual([...GLYPHS].sort());
    }
  });

  it('conclui ao reproduzir a sequência', () => {
    let s = startSymbolMatch('t', 7, 1000);
    for (const g of s.puzzle.target) s = pressGlyph(s, g, 3000);
    expect(s.status).toBe('completed');
    expect(s.completedAt).toBe(3000);
    expect(s.mistakes).toBe(0);
  });

  it('erro zera a sequência e conta engano', () => {
    let s = startSymbolMatch('t', 7, 0);
    s = pressGlyph(s, s.puzzle.target[0]!, 1);
    const wrong = GLYPHS.find((g) => g !== s.puzzle.target[1])!;
    s = pressGlyph(s, wrong, 2);
    expect(s.progress.entered).toEqual([]);
    expect(s.progress.feedback).toBe('wrong');
    expect(s.mistakes).toBe(1);
    expect(s.status).toBe('active');
  });

  it('ignora entradas depois de concluída ou cancelada', () => {
    let s = startSymbolMatch('t', 3, 0);
    const cancelled = cancelTask(s);
    expect(pressGlyph(cancelled, s.puzzle.target[0]!, 1)).toBe(cancelled);
    for (const g of s.puzzle.target) s = pressGlyph(s, g, 5);
    expect(pressGlyph(s, s.puzzle.target[0]!, 6)).toBe(s);
    expect(cancelTask(s).status).toBe('completed');
  });

  it('valida resposta completa', () => {
    const p = generateSymbolMatch(9);
    expect(validateSymbolMatch(p, p.target)).toBe(true);
    expect(validateSymbolMatch(p, p.target.slice(0, 3))).toBe(false);
    expect(validateSymbolMatch(p, [...p.target].reverse())).toBe(false);
  });

  it('respeita duração mínima plausível do catálogo', () => {
    const catalog = parseTaskCatalog(tasks);
    const info = catalog.find((t) => t.kind === 'symbol-match')!;
    expect(info.implemented).toBe(true);
    expect(isPlausibleCompletion(0, info.minDurationMs - 1, info.minDurationMs)).toBe(false);
    expect(isPlausibleCompletion(0, info.minDurationMs, info.minDurationMs)).toBe(true);
  });
});
