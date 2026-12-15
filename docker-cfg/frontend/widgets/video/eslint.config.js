/** ESLint config for the `video` widget. */
import { config } from '@djangocfg/eslint-config/react-internal';

export default [
  ...config,
  { ignores: ['dist/**', 'node_modules/**'] },
  { rules: { 'react-hooks/rules-of-hooks': 'error' } },
];
