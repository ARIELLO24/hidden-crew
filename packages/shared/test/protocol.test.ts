import { describe, expect, it } from 'vitest';
import { ClientMessages, canTransition, isClientEvent, parseClientMessage, PHASES, allowsMovement, allowsTasks } from '../src/index.js';

describe('contratos cliente → servidor', () => {
  it('aceita mensagens válidas', () => {
    expect(parseClientMessage('room:join', { code: 'abc234', name: '  Nova ' })).toMatchObject({
      ok: true,
      data: { code: 'ABC234', name: 'Nova' },
    });
    expect(parseClientMessage('player:input', { seq: 1, dir: { x: -1, y: 1 } }).ok).toBe(true);
    expect(parseClientMessage('vote:cast', { seq: 3, target: 'skip' }).ok).toBe(true);
    expect(parseClientMessage('room:leave', {}).ok).toBe(true);
    expect(parseClientMessage('lobby:return', {}).ok).toBe(true);
    expect(
      parseClientMessage('task:action', { seq: 4, taskId: 'task-a', action: { type: 'press-glyph', glyph: 'ring' } }).ok,
    ).toBe(true);
  });

  it('rejeita campos extras que tentem afirmar resultados', () => {
    expect(parseClientMessage('player:input', { seq: 1, dir: { x: 1, y: 0 }, pos: { x: 0, y: 0 } }).ok).toBe(false);
    expect(parseClientMessage('room:create', { name: 'Ana', role: 'infiltrator' }).ok).toBe(false);
    expect(
      parseClientMessage('task:action', { seq: 1, taskId: 't', action: { type: 'press-glyph', glyph: 'ring', done: true } }).ok,
    ).toBe(false);
  });

  it('rejeita entradas fora dos limites', () => {
    expect(parseClientMessage('player:input', { seq: 1, dir: { x: 2, y: 0 } }).ok).toBe(false);
    expect(parseClientMessage('player:input', { seq: -1, dir: { x: 0, y: 0 } }).ok).toBe(false);
    expect(parseClientMessage('player:input', { seq: Number.NaN, dir: { x: 0, y: 0 } }).ok).toBe(false);
    expect(parseClientMessage('player:input', { seq: 1.5, dir: { x: 0, y: 0 } }).ok).toBe(false);
    expect(parseClientMessage('room:join', { code: 'ABCD0O', name: 'Ana' }).ok).toBe(false);
    expect(parseClientMessage('room:join', { code: 'ABC234', name: 'x'.repeat(17) }).ok).toBe(false);
    expect(parseClientMessage('room:join', { code: 'ABC234', name: '   ' }).ok).toBe(false);
    expect(parseClientMessage('vote:cast', { seq: 1, target: 'qualquer' }).ok).toBe(false);
    expect(parseClientMessage('meeting:phrase', { seq: 1, phraseId: 'texto livre' }).ok).toBe(false);
  });

  it('rejeita marcação HTML em nomes', () => {
    expect(parseClientMessage('room:create', { name: '<img src=x>' }).ok).toBe(false);
  });

  it('aceita nomes com acentos', () => {
    expect(parseClientMessage('room:create', { name: 'João Ávila' }).ok).toBe(true);
  });

  it('reconhece apenas eventos conhecidos', () => {
    expect(isClientEvent('player:input')).toBe(true);
    expect(isClientEvent('toString')).toBe(false);
    expect(isClientEvent('admin:win')).toBe(false);
    expect(Object.keys(ClientMessages)).toEqual(
      expect.arrayContaining(['room:join', 'lobby:ready', 'player:input', 'player:interact', 'player:deactivate', 'sabotage:start', 'meeting:phrase', 'vote:cast', 'match:rematch', 'session:reconnect']),
    );
  });
});

describe('máquina de estados da partida', () => {
  it('segue o ciclo previsto', () => {
    const cycle = ['LOBBY', 'COUNTDOWN', 'PLAYING', 'MEETING', 'VOTING', 'RESOLUTION', 'PLAYING'] as const;
    for (let i = 0; i < cycle.length - 1; i++) expect(canTransition(cycle[i]!, cycle[i + 1]!)).toBe(true);
    expect(canTransition('RESOLUTION', 'FINISHED')).toBe(true);
    expect(canTransition('FINISHED', 'LOBBY')).toBe(true);
  });

  it('bloqueia atalhos', () => {
    expect(canTransition('LOBBY', 'PLAYING')).toBe(false);
    expect(canTransition('PLAYING', 'VOTING')).toBe(false);
    expect(canTransition('MEETING', 'PLAYING')).toBe(false);
    expect(canTransition('FINISHED', 'PLAYING')).toBe(false);
  });

  it('libera movimento no lobby, contagem e partida; tarefas só na partida', () => {
    expect(PHASES.filter(allowsMovement)).toEqual(['LOBBY', 'COUNTDOWN', 'PLAYING']);
    expect(PHASES.filter(allowsTasks)).toEqual(['PLAYING']);
  });
});
