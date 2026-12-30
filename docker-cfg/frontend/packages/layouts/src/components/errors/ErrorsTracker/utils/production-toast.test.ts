import { expect, it } from 'vitest';

import { SHELL_DICTIONARIES } from '../../../../shared/shell-copy/words';
import type { ErrorDetail } from '../types';
import { getProductionToast } from './formatters';

const network = (statusCode?: number) => ({ type: 'network', url: 'https://api.example.com/secret', method: 'GET', error: 'boom', statusCode, timestamp: new Date(0) }) as ErrorDetail;

it('speaks the language of the page and keeps the number for support', () => {
  expect(getProductionToast(network(500), 'ERR-00001', SHELL_DICTIONARIES.ru.errors)).toEqual({ title: 'Ошибка сервера', description: 'Мы уже разбираемся. Код ошибки: ERR-00001' });
  expect(getProductionToast(network(), 'ERR-00001').title).toBe('Connection error');
});

it('shows a visitor no address and no internal text', () => {
  for (const status of [undefined, 200, 403, 404, 418, 503]) {
    expect(JSON.stringify(getProductionToast(network(status), 'ERR-1'))).not.toMatch(/secret|boom/);
  }
});
