"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, LoaderCircle, Upload } from "lucide-react";
import { useFlash } from "@/components/Flash";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";

type Status = "new" | "update" | "unchanged" | "error";
type Row = { row: number; name: string; product_type: string | null; purchase_price: number | null; selling_price: number | null; status: Status; message: string };
type Result = { rows: Row[]; counts: Record<Status, number>; saved: boolean };

const STATUS: Record<Status, { label: string; className: string }> = {
  new: { label: "New", className: "bg-emerald-100 text-emerald-800" },
  update: { label: "Update", className: "bg-sky-100 text-sky-800" },
  unchanged: { label: "No change", className: "bg-muted text-muted-foreground" },
  error: { label: "Error", className: "bg-destructive/10 text-destructive" },
};

/** Send the file to the API. dryRun = only check it and return what would happen. */
async function sendFile(file: File, dryRun: boolean): Promise<Result> {
  const form = new FormData();
  form.append("file", file);
  if (dryRun) form.append("dry_run", "1");
  const res = await fetch("/api/products/import", { method: "POST", body: form, credentials: "same-origin", cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Import failed (${res.status})`);
  return data as Result;
}

/** Import products from an Excel (.xlsx) or CSV file: choose the file, check the preview, then import. */
export function ImportProductsDialog({ open, onOpenChange, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => Promise<void> }) {
  const flash = useFlash();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"checking" | "importing" | null>(null);

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setFile(null);
      setPreview(null);
      setError("");
    }
  }

  async function choose(f: File | undefined) {
    if (!f) return;
    setFile(f);
    setPreview(null);
    setError("");
    setBusy("checking");
    try {
      setPreview(await sendFile(f, true));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the file.");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function importNow() {
    if (!file) return;
    setBusy("importing");
    try {
      const { counts } = await sendFile(file, false);
      flash(`Import done: ${counts.new} added, ${counts.update} updated${counts.error ? `, ${counts.error} rows skipped (errors)` : ""}.`);
      onOpenChange(false);
      await onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(null);
    }
  }

  const counts = preview?.counts;
  const toSave = counts ? counts.new + counts.update : 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="size-5 text-emerald-600" />
            Import Products from Excel
          </DialogTitle>
          <DialogDescription>
            The first row must have the headings <b>Name</b>, <b>Type</b>, <b>Purchase price</b> and <b>Selling price</b> (Type can be left empty: Finished). Products with a name that already exists get
            the new type and prices.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <input ref={input} type="file" accept=".xlsx,.xlsm,.csv" className="hidden" aria-label="Excel file" onChange={(e) => choose(e.target.files?.[0])} />
          <Button type="button" size="lg" onClick={() => input.current?.click()} disabled={!!busy}>
            {busy === "checking" ? <LoaderCircle className="animate-spin" /> : <Upload />}
            {busy === "checking" ? "Reading file…" : file ? "Choose another file" : "Choose Excel file"}
          </Button>
          <Button type="button" size="lg" variant="outline" asChild>
            <a href="/api/products/import-template" download>
              <Download />
              Download template
            </a>
          </Button>
          {file && <span className="text-sm text-muted-foreground">{file.name}</span>}
        </div>

        {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

        {preview && counts && (
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2 text-sm" data-testid="import-counts">
              {(Object.keys(STATUS) as Status[]).map((s) => (
                <span key={s} className={cn("rounded-full px-2.5 py-0.5 font-medium", STATUS[s].className)}>
                  {counts[s]} {STATUS[s].label.toLowerCase()}
                </span>
              ))}
            </div>
            <div className="max-h-80 overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1.5">Row</th>
                    <th className="px-2 py-1.5">Name</th>
                    <th className="px-2 py-1.5">Type</th>
                    <th className="px-2 py-1.5 text-right">Buy</th>
                    <th className="px-2 py-1.5 text-right">Sell</th>
                    <th className="px-2 py-1.5">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((r) => (
                    <tr key={r.row} className="border-t align-top">
                      <td className="px-2 py-1.5 text-muted-foreground">{r.row}</td>
                      <td className="px-2 py-1.5 font-medium">{r.name || "—"}</td>
                      <td className="px-2 py-1.5">{r.product_type ?? "—"}</td>
                      <td className="px-2 py-1.5 text-right">{r.purchase_price === null ? "—" : money(r.purchase_price)}</td>
                      <td className="px-2 py-1.5 text-right">{r.selling_price === null ? "—" : money(r.selling_price)}</td>
                      <td className="px-2 py-1.5">
                        <Badge variant="outline" className={cn("border-0", STATUS[r.status].className)}>
                          {STATUS[r.status].label}
                        </Badge>
                        {r.message && <div className="mt-0.5 text-xs text-muted-foreground">{r.message}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {counts.error > 0 && <div className="text-sm text-muted-foreground">Rows with errors are skipped. Fix them in the file and import it again to add them.</div>}
          </section>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" size="lg" className="bg-emerald-600 hover:bg-emerald-600/90" disabled={!toSave || !!busy} onClick={importNow}>
            {busy === "importing" ? <LoaderCircle className="animate-spin" /> : <Upload />}
            {busy === "importing" ? "Importing…" : toSave ? `Import ${toSave} product${toSave === 1 ? "" : "s"}` : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
