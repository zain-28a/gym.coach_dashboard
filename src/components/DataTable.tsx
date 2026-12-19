/* Dense, virtualized, sortable table (TanStack Table + Virtual). */
import { Box, Checkbox, Text } from '@mantine/core';
import { IconArrowDown, IconArrowUp } from '@tabler/icons-react';
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  type RowSelectionState,
  type SortingState,
  useReactTable,
  type VisibilityState,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useMemo, useRef, useState } from 'react';

const ROW_H = 40;

export interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  getRowId: (r: T) => string;
  onRowClick?: (r: T) => void;
  height?: number | string;
  initialSort?: SortingState;
  visibility?: VisibilityState;
  selectable?: boolean;
  selection?: RowSelectionState;
  onSelectionChange?: (s: RowSelectionState) => void;
  empty?: React.ReactNode;
}

export function DataTable<T>({ data, columns, getRowId, onRowClick, height = 'calc(100vh - 260px)', initialSort = [], visibility, selectable, selection, onSelectionChange, empty }: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>(initialSort);
  const cols = useMemo<ColumnDef<T, unknown>[]>(
    () =>
      selectable
        ? [
            {
              id: '_sel',
              size: 36,
              enableSorting: false,
              header: ({ table }) => (
                <Checkbox size="xs" checked={table.getIsAllRowsSelected()} indeterminate={table.getIsSomeRowsSelected()} onChange={table.getToggleAllRowsSelectedHandler()} onClick={(e) => e.stopPropagation()} />
              ),
              cell: ({ row }) => <Checkbox size="xs" checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} onClick={(e) => e.stopPropagation()} />,
            },
            ...columns,
          ]
        : columns,
    [columns, selectable],
  );
  const table = useReactTable({
    data,
    columns: cols,
    getRowId,
    state: { sorting, columnVisibility: visibility, rowSelection: selection ?? {} },
    onSortingChange: setSorting,
    enableRowSelection: !!selectable,
    onRowSelectionChange: (u) => onSelectionChange?.(typeof u === 'function' ? u(selection ?? {}) : u),
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });
  const rows = table.getRowModel().rows;
  const parentRef = useRef<HTMLDivElement>(null);
  const virt = useVirtualizer({ count: rows.length, getScrollElement: () => parentRef.current, estimateSize: () => ROW_H, overscan: 12 });
  const items = virt.getVirtualItems();
  const padTop = items.length ? items[0].start : 0;
  const padBottom = items.length ? virt.getTotalSize() - items[items.length - 1].end : 0;
  const nCols = table.getVisibleLeafColumns().length;

  return (
    <Box ref={parentRef} style={{ height, overflow: 'auto', border: '1px solid var(--border)', borderRadius: 12, background: '#16181c' }}>
      <table className="dt">
        <thead>
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((h) => {
                const sortable = h.column.getCanSort();
                const dir = h.column.getIsSorted();
                return (
                  <th key={h.id} className={sortable ? 'sortable' : undefined} style={{ width: h.getSize() !== 150 ? h.getSize() : undefined }} onClick={sortable ? h.column.getToggleSortingHandler() : undefined}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      {dir === 'asc' && <IconArrowUp size={13} />}
                      {dir === 'desc' && <IconArrowDown size={13} />}
                    </span>
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {padTop > 0 && <tr style={{ height: padTop }}><td colSpan={nCols} style={{ padding: 0, border: 0 }} /></tr>}
          {items.map((vi) => {
            const row = rows[vi.index];
            return (
              <tr key={row.id} className={`${onRowClick ? 'clickable' : ''} ${row.getIsSelected() ? 'selected' : ''}`} onClick={onRowClick ? () => onRowClick(row.original) : undefined}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            );
          })}
          {padBottom > 0 && <tr style={{ height: padBottom }}><td colSpan={nCols} style={{ padding: 0, border: 0 }} /></tr>}
        </tbody>
      </table>
      {rows.length === 0 && (empty ?? <Text c="dimmed" ta="center" py="xl">—</Text>)}
    </Box>
  );
}
