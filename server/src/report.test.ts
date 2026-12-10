import { describe, expect, it } from 'vitest';
import { clientReport } from './report';

describe('an error report from the app', () => {
  it('keeps the fields it knows and nothing else', () => {
    const fields = clientReport(
      JSON.stringify({
        message: 'x is not a function',
        stack: 'at a (app.js:1:2)',
        app: '0.1.0',
        where: 'android',
        key: 'secret',
        name: 'Asha',
      }),
    );
    expect(fields).toEqual({ message: 'x is not a function', stack: 'at a (app.js:1:2)', app: '0.1.0', where: 'android' });
  });

  it('is cut to size', () => {
    const fields = clientReport(JSON.stringify({ message: 'm'.repeat(5000), stack: 's'.repeat(5000) }))!;
    expect(fields.message).toHaveLength(300);
    expect(fields.stack).toHaveLength(1500);
  });

  it('cannot forge lines in the log', () => {
    const fields = clientReport(JSON.stringify({ message: 'one\r\u0000two', stack: 'a\nb' }))!;
    expect(fields.message).toBe('one  two');
    // A stack keeps its line breaks; they are escaped when the line is written as JSON.
    expect(fields.stack).toBe('a\nb');
  });

  it('is nothing if it is not a report', () => {
    for (const bad of ['', 'not json', '[]', '"text"', 'null', '{}', '{"message":7}', '{"message":"   "}'])
      expect(clientReport(bad)).toBeNull();
  });
});
