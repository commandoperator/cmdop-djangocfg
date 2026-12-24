// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { configureApi } from '../../runtime/api-origin';
import { useVisitorPlace } from '../useVisitorPlace';

const TBILISI = {
  country: 'GE', country_name: 'Georgia', region: 'Tbilisi', city: 'Tbilisi',
  timezone: 'Asia/Tbilisi', latitude: 41.7, longitude: 44.8,
};
const fetchMock = vi.fn<typeof fetch>();

function City() {
  const { place, isLoading } = useVisitorPlace();
  return <p>{isLoading ? 'loading' : (place?.city ?? 'default')}</p>;
}

const page = (client: QueryClient, copies = 1) => (
  <QueryClientProvider client={client}>
    {Array.from({ length: copies }, (_, index) => <City key={index} />)}
  </QueryClientProvider>
);

const answer = (body: unknown, status = 200) =>
  fetchMock.mockImplementation(async () =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
  configureApi({ apiUrl: 'https://api.example.test' });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('asks once for the whole page and sends no credentials of a session', async () => {
  answer(TBILISI);
  const { container } = render(page(new QueryClient(), 2));
  await waitFor(() => expect(container.textContent).toBe('TbilisiTbilisi'));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/cfg/visitor/');
  expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).has('Authorization')).toBe(false);
});

it('leaves the page its default when the address is not switched on', async () => {
  answer({ detail: 'Not found.' }, 404);
  const { container } = render(page(new QueryClient()));
  await waitFor(() => expect(container.textContent).toBe('default'));
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
