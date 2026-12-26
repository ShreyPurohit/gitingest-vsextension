import * as assert from 'assert';
import { summarizePythonError } from '../../utils/pythonError';

const LOG = '\x1b[32m2026-01-01\x1b[0m | \x1b[1mINFO\x1b[0m | Starting ingestion process\n';

describe('summarizePythonError', () => {
    it('picks the wrapper message out of the engine log', () => {
        const output = `${LOG}Error: cannot open folder to analyze: gone\n${LOG}`;
        assert.strictEqual(summarizePythonError(output), 'cannot open folder to analyze: gone');
    });

    it('uses the last line of a traceback', () => {
        const output = `${LOG}Traceback (most recent call last):\n  File "x.py", line 1\nValueError: bad value\n`;
        assert.strictEqual(summarizePythonError(output), 'ValueError: bad value');
    });

    it('falls back to the last line, without colour codes', () => {
        assert.strictEqual(
            summarizePythonError('\x1b[31mno such option\x1b[0m\r\n\r\n'),
            'no such option',
        );
        assert.strictEqual(summarizePythonError(''), '');
    });
});
