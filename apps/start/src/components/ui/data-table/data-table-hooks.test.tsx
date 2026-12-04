// @vitest-environment jsdom

import type { ColumnDef } from '@tanstack/react-table';
import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, test } from 'vitest';
import {
  useDataTableColumnVisibility,
  useReadColumnVisibility,
} from './data-table-hooks';

const TABLE = 'hooks-test';
const VISIBILITY_KEY = `@op:${TABLE}-column-visibility`;
const COLUMNS: ColumnDef<unknown>[] = [
  { id: 'name' },
  { id: 'country', meta: { hidden: true } },
];
const DEFAULTS = { name: true, country: false };
const SAVED = { name: false, country: true };

function Probe() {
  const { columnVisibility } = useDataTableColumnVisibility(COLUMNS, TABLE);
  const stored = useReadColumnVisibility(TABLE);
  return (
    <p>{`${JSON.stringify(columnVisibility)} ${JSON.stringify(stored)}`}</p>
  );
}

// The server has no localStorage, so its markup is what an empty one renders.
async function hydrateOverServerMarkup(saved?: Record<string, boolean>) {
  localStorage.clear();
  const container = document.createElement('div');
  container.innerHTML = renderToString(<Probe />);
  if (saved) {
    localStorage.setItem(VISIBILITY_KEY, JSON.stringify(saved));
  }
  const errors: unknown[] = [];
  await act(async () => {
    hydrateRoot(container, <Probe />, {
      onRecoverableError: (error) => errors.push(error),
    });
  });
  return { container, errors };
}

describe('column visibility storage', () => {
  beforeAll(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  });
  afterEach(() => localStorage.clear());

  test('a saved choice hydrates without a mismatch and survives the mount', async () => {
    const { container, errors } = await hydrateOverServerMarkup(SAVED);

    expect(errors).toEqual([]);
    expect(container.textContent).toBe(
      `${JSON.stringify(SAVED)} ${JSON.stringify(SAVED)}`
    );
    expect(JSON.parse(localStorage.getItem(VISIBILITY_KEY) ?? '')).toEqual(
      SAVED
    );
  });

  test('a first visit stores the defaults so readers get a value', async () => {
    const { container, errors } = await hydrateOverServerMarkup();

    expect(errors).toEqual([]);
    expect(container.textContent).toBe(
      `${JSON.stringify(DEFAULTS)} ${JSON.stringify(DEFAULTS)}`
    );
    expect(JSON.parse(localStorage.getItem(VISIBILITY_KEY) ?? '')).toEqual(
      DEFAULTS
    );
  });
});
