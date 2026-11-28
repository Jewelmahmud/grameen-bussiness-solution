/**
 * @jest-environment jsdom
 */
import fs from 'fs';
import path from 'path';
import i18n, { SUPPORTED_LANGUAGES } from '..';

const localesDir = path.join(__dirname, '..');

describe('translation loading', () => {
  // Webpack can only follow `require.context(...)` when it is called outright.
  // Merely testing for it (`typeof require.context`) compiles with a "Critical
  // dependency" warning, which fails the production build where CI=true.
  test('uses require.context only as a direct call', () => {
    const code = fs
      .readFileSync(path.join(localesDir, 'index.js'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');

    const uses = code.match(/require\.context\b\s*\(?/g) || [];

    expect(uses.length).toBeGreaterThan(0);
    expect(uses.filter((use) => !use.endsWith('('))).toEqual([]);
  });

  // Jest has no require.context, so index.js lists the files for it by hand.
  test('loads every translation file in the folder', () => {
    SUPPORTED_LANGUAGES.forEach(({ code }) => {
      const files = fs.readdirSync(path.join(localesDir, code)).filter((f) => f.endsWith('.json'));

      expect(files.length).toBeGreaterThan(0);
      files.forEach((file) => {
        const namespace = file.replace('.json', '');
        expect([code, namespace, i18n.hasResourceBundle(code, namespace)]).toEqual([code, namespace, true]);
      });
    });
  });
});
