import { readInputs } from './read-inputs.js';

const inputs = (values: Record<string, string>) => ({
  get: (name: string) => values[name] ?? '',
});

describe('when called', () => {
  describe('and path is set', () => {
    it('returns it', () => {
      expect(readInputs(inputs({ path: ' dist/app ' })).path).toBe('dist/app');
    });

    describe('and commit is empty', () => {
      it('leaves commit undefined', () => {
        expect(readInputs(inputs({ path: 'dist' })).commit).toBeUndefined();
      });
    });

    describe('and commit is set', () => {
      it('returns it', () => {
        expect(
          readInputs(inputs({ path: 'dist', commit: 'a'.repeat(40) })).commit,
        ).toBe('a'.repeat(40));
      });
    });
  });

  describe('and path is empty', () => {
    it('throws', () => {
      expect(() => readInputs(inputs({}))).toThrow('path is required.');
    });
  });
});
