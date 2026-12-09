"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { Button } from "@/components/ui/button";

const PAGE_SIZES = [10, 20, 50, 100];

/**
 * Split a list into pages: const pg = usePagination(rows, 20); render pg.visible, then <Pagination {...pg} />.
 * pageSize 0 = no pages. Goes back to page 1 when the list changes length (a search or filter was changed).
 */
export function usePagination<T>(rows: T[], pageSize = 20, sizes: number[] = PAGE_SIZES) {
  const [size, setSize] = useState(pageSize);
  const [page, setPage] = useState(1);
  const [lastCount, setLastCount] = useState(rows.length);
  if (rows.length !== lastCount) {
    setLastCount(rows.length);
    setPage(1);
  }
  // Controls only when the list is longer than a page (kept visible after choosing a bigger page size, to change back).
  const paged = size > 0 && rows.length > Math.min(size, pageSize);
  const pages = paged ? Math.max(1, Math.ceil(rows.length / size)) : 1;
  const current = Math.min(page, pages);
  const start = paged ? (current - 1) * size : 0;
  return {
    visible: paged ? rows.slice(start, start + size) : rows,
    paged,
    total: rows.length,
    start,
    size,
    page: current,
    pages,
    sizes: [...new Set([...sizes, pageSize])].sort((a, b) => a - b),
    setPage,
    setSize: (n: number) => {
      setSize(n);
      setPage(1);
    },
  };
}

type PaginationProps = Omit<ReturnType<typeof usePagination>, "visible"> & { label?: string };

/** Page controls under a list: "Showing 21–40 of 312", rows per page, first / previous / next / last. */
export function Pagination({ paged, total, start, size, page, pages, sizes, setPage, setSize, label = "Rows per page" }: PaginationProps) {
  if (!paged) return null;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 px-1 text-sm text-muted-foreground">
      <div data-testid="page-range">
        Showing <b className="text-foreground">{start + 1}</b>–<b className="text-foreground">{Math.min(start + size, total)}</b> of{" "}
        <b className="text-foreground">{total.toLocaleString("en-US")}</b>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2">
          {label}
          <select aria-label={label} className="h-8 rounded-md border bg-background px-2 text-foreground" value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {sizes.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <span>
          Page <b className="text-foreground">{page}</b> of <b className="text-foreground">{pages}</b>
        </span>
        <div className="flex items-center gap-1">
          <Button type="button" variant="outline" size="icon" className="size-8" aria-label="First page" disabled={page === 1} onClick={() => setPage(1)}>
            <ChevronsLeft />
          </Button>
          <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft />
          </Button>
          <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Next page" disabled={page === pages} onClick={() => setPage(page + 1)}>
            <ChevronRight />
          </Button>
          <Button type="button" variant="outline" size="icon" className="size-8" aria-label="Last page" disabled={page === pages} onClick={() => setPage(pages)}>
            <ChevronsRight />
          </Button>
        </div>
      </div>
    </nav>
  );
}
