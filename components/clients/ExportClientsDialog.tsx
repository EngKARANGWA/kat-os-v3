"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, LoaderCircle } from "lucide-react";
import { useFlash } from "@/components/Flash";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useApi } from "@/lib/api";
import { cn } from "@/lib/utils";

type Format = "xlsx" | "csv";
type Scope = "shown" | "all";
const STORAGE_KEY = "kat.clientExport";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Ids of the clients shown on the page (after search / filters). */
  shownIds: number[];
  total: number;
  filtering: boolean;
};

function saved(): { columns?: string[]; format?: Format } {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

/** Choose what goes in the client export (columns, which clients, Excel or CSV), then download it. */
export function ExportClientsDialog({ open, onOpenChange, shownIds, total, filtering }: Props) {
  const flash = useFlash();
  const { data } = useApi<{ columns: { key: string; label: string }[]; default: string[] }>(open ? "/clients/export-columns" : null);
  const [columns, setColumns] = useState<string[] | null>(null);
  const [format, setFormat] = useState<Format>("xlsx");
  const [scope, setScope] = useState<Scope>("shown");
  const [busy, setBusy] = useState(false);

  // Each time the window opens: the choices used last time (or the default columns), and the clients shown.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const last = saved();
      setColumns(last.columns ?? null);
      setFormat(last.format === "csv" ? "csv" : "xlsx");
      setScope("shown");
    }
  }

  const all = data?.columns ?? [];
  const known = new Set(all.map((c) => c.key));
  const chosen = (columns ?? data?.default ?? []).filter((k) => known.has(k));
  const isOn = (key: string) => chosen.includes(key);
  // Keep the order of the list, whatever order the boxes were ticked in.
  const toggle = (key: string) => setColumns(all.map((c) => c.key).filter((k) => (k === key ? !isOn(k) : isOn(k))));
  const count = scope === "all" || !filtering ? total : shownIds.length;

  async function download() {
    setBusy(true);
    try {
      const res = await fetch("/api/clients/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ columns: chosen, format, ids: scope === "all" || !filtering ? undefined : shownIds }),
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Export failed (${res.status})`);
      const name = /filename="?([^";]+)"?/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `kat-clients.${format}`;
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement("a"), { href: url, download: name });
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ columns: chosen, format }));
      flash(`Exported ${count.toLocaleString("en-US")} client${count === 1 ? "" : "s"} to ${format === "csv" ? "CSV" : "Excel"}.`);
      onOpenChange(false);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not export.", "error");
    } finally {
      setBusy(false);
    }
  }

  const choice = (on: boolean) => cn("rounded-lg border p-3 text-left text-sm transition-colors", on ? "border-primary bg-secondary ring-2 ring-primary/30" : "hover:bg-muted");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="size-5 text-emerald-600" />
            Export Clients
          </DialogTitle>
          <DialogDescription>Choose what goes in the file. Your choice is remembered for next time.</DialogDescription>
        </DialogHeader>

        {filtering && (
          <section className="flex flex-col gap-2">
            <Label id="scope-label">Clients</Label>
            <div role="radiogroup" aria-labelledby="scope-label" className="grid grid-cols-2 gap-2">
              <button type="button" role="radio" aria-checked={scope === "shown"} className={choice(scope === "shown")} onClick={() => setScope("shown")}>
                <span className="block font-medium">Clients shown ({shownIds.length.toLocaleString("en-US")})</span>
                <span className="block text-xs text-muted-foreground">Matching your search and filters</span>
              </button>
              <button type="button" role="radio" aria-checked={scope === "all"} className={choice(scope === "all")} onClick={() => setScope("all")}>
                <span className="block font-medium">All clients ({total.toLocaleString("en-US")})</span>
                <span className="block text-xs text-muted-foreground">Ignore the search and filters</span>
              </button>
            </div>
          </section>
        )}

        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label>Columns ({chosen.length})</Label>
            <div className="flex gap-3 text-xs">
              <button type="button" className="text-primary hover:underline" onClick={() => setColumns(all.map((c) => c.key))}>
                Select all
              </button>
              <button type="button" className="text-primary hover:underline" onClick={() => setColumns(data?.default ?? [])}>
                Default
              </button>
              <button type="button" className="text-primary hover:underline" onClick={() => setColumns([])}>
                Clear
              </button>
            </div>
          </div>
          {!data ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" /> Loading…
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border p-3 sm:grid-cols-3">
              {all.map((c) => (
                <label key={c.key} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-primary" checked={isOn(c.key)} onChange={() => toggle(c.key)} />
                  {c.label}
                </label>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <Label id="format-label">Format</Label>
          <div role="radiogroup" aria-labelledby="format-label" className="grid grid-cols-2 gap-2">
            <button type="button" role="radio" aria-checked={format === "xlsx"} className={choice(format === "xlsx")} onClick={() => setFormat("xlsx")}>
              <span className="block font-medium">Excel (.xlsx)</span>
              <span className="block text-xs text-muted-foreground">Headings, filters, dates</span>
            </button>
            <button type="button" role="radio" aria-checked={format === "csv"} className={choice(format === "csv")} onClick={() => setFormat("csv")}>
              <span className="block font-medium">CSV (.csv)</span>
              <span className="block text-xs text-muted-foreground">Plain text, for other systems</span>
            </button>
          </div>
        </section>

        <DialogFooter>
          <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" size="lg" className="bg-emerald-600 hover:bg-emerald-600/90" disabled={busy || !chosen.length || !count} onClick={download}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Download />}
            {busy ? "Exporting…" : `Download ${count.toLocaleString("en-US")} client${count === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
