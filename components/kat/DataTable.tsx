"use client";

import { Inbox } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pagination, usePagination } from "./Pagination";

export type Column<T> = {
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
};

type DataTableProps<T> = {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  empty?: string;
  /** Rows per page (default 20). 0 = show every row on one page. */
  pageSize?: number;
};

/** Table (shadcn/ui) built from column definitions: <DataTable columns={[...]} rows={items} rowKey={(i) => i.id} />. Long lists are split into pages. */
export function DataTable<T>({ columns, rows, rowKey, empty = "Nothing here yet.", pageSize = 20 }: DataTableProps<T>) {
  const { visible, ...pages } = usePagination(rows, pageSize);
  return (
    <div className="flex flex-col gap-3">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((c, i) => (
              <TableHead key={i} className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                {c.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.length ? (
            visible.map((row) => (
              <TableRow key={rowKey(row)}>
                {columns.map((c, i) => (
                  <TableCell key={i} className={c.className}>
                    {c.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={columns.length} className="py-10 text-center text-muted-foreground">
                <Inbox className="mx-auto mb-2 size-6 opacity-50" />
                {empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <Pagination {...pages} />
    </div>
  );
}
