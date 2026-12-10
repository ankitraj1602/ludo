import { describe, expect, it } from 'vitest';
import { describeError, MOST_REPORTS, type Report, Reporter } from './report';

const about = { app: '1.2.3', where: 'android' };

describe('describing something that was thrown', () => {
  it('names an error and keeps where it happened', () => {
    const described = describeError(new TypeError('x is not a function'));
    expect(described.message).toBe('TypeError: x is not a function');
    expect(described.stack).toContain('report.test');
  });

  it('copes with whatever else code may throw', () => {
    expect(describeError('plain text')).toEqual({ message: 'plain text' });
    expect(describeError({ code: 7 })).toEqual({ message: '{"code":7}' });
    expect(describeError(undefined).message).toBe('undefined');
    expect(describeError('').message).toBe('unknown error');
    const loop: { self?: unknown } = {};
    loop.self = loop;
    expect(describeError(loop).message).toBe('[object Object]');
  });

  it('is cut to size', () => {
    expect(describeError(new Error('m'.repeat(1000))).message).toHaveLength(300);
  });
});

describe('reporting errors', () => {
  it('sends what went wrong with the version and the platform, and nothing about the player', () => {
    const sent: Report[] = [];
    new Reporter((r) => void sent.push(r), about).report(new Error('boom'));
    expect(sent).toHaveLength(1);
    expect(Object.keys(sent[0]).sort()).toEqual(['app', 'message', 'stack', 'where']);
    expect(sent[0]).toMatchObject({ message: 'Error: boom', app: '1.2.3', where: 'android' });
  });

  it('sends the same error once', () => {
    const sent: Report[] = [];
    const reporter = new Reporter((r) => void sent.push(r), about);
    for (let i = 0; i < 100; i++) reporter.report(new Error('every frame'));
    expect(sent).toHaveLength(1);
  });

  it('stops after the first few', () => {
    const sent: Report[] = [];
    const reporter = new Reporter((r) => void sent.push(r), about);
    for (let i = 0; i < 50; i++) reporter.report(new Error(`fault ${i}`));
    expect(sent).toHaveLength(MOST_REPORTS);
  });

  it('never throws, even if sending does', () => {
    const reporter = new Reporter(() => {
      throw new Error('offline');
    }, about);
    expect(() => reporter.report(new Error('boom'))).not.toThrow();
  });
});
