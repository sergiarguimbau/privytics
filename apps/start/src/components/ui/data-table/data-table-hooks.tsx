import type {
  ColumnDef,
  PaginationState,
  VisibilityState,
} from '@tanstack/react-table';
import { parseAsInteger, useQueryState } from 'nuqs';
import { useEffect } from 'react';
import { useLocalStorage, useReadLocalStorage } from 'usehooks-ts';

export const useDataTablePagination = (pageSize = 10) => {
  const [page, setPage] = useQueryState(
    'page',
    parseAsInteger.withDefault(1).withOptions({
      clearOnDefault: true,
      history: 'push',
    })
  );
  const state: PaginationState = {
    pageIndex: page - 1,
    pageSize,
  };
  return { page, setPage, state };
};

// The server cannot read localStorage, so the first client render must not
// either, or hydration sees different markup.
const SSR_SAFE_STORAGE = { initializeWithValue: false } as const;

// null until storage has been read, so callers hold their query until then.
export const useReadColumnVisibility = (persistentKey: string) => {
  return (
    useReadLocalStorage<Record<string, boolean>>(
      `@op:${persistentKey}-column-visibility`,
      SSR_SAFE_STORAGE
    ) ?? null
  );
};

export const useDataTableColumnVisibility = <TData,>(
  columns: ColumnDef<TData>[],
  persistentKey: string
) => {
  const [columnVisibility, setColumnVisibility] = useLocalStorage<
    Record<string, boolean>
  >(
    `@op:${persistentKey}-column-visibility`,
    columns.reduce((acc, column) => {
      // Use accessorKey as fallback if id is not provided
      const columnId = column.id || (column as any).accessorKey;
      if (columnId) {
        acc[columnId] =
          typeof column.meta?.hidden === 'boolean'
            ? !column.meta?.hidden
            : true;
      }
      return acc;
    }, {} as VisibilityState),
    SSR_SAFE_STORAGE
  );

  // Persists the defaults on a first visit so useReadColumnVisibility gets a
  // value; the updater keeps a saved choice, which state does not hold yet.
  useEffect(() => {
    setColumnVisibility((stored) => stored);
  }, []);

  const [columnOrder, setColumnOrder] = useLocalStorage<string[]>(
    `@op:${persistentKey}-column-order`,
    columns.map((column) => column.id!),
    SSR_SAFE_STORAGE
  );

  return { columnVisibility, setColumnVisibility, columnOrder, setColumnOrder };
};
