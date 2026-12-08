"use client";

import { useState } from "react";
import { ArrowDownToLine, Boxes, Package } from "lucide-react";
import { useFlash } from "@/components/Flash";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { InventoryItem, Product } from "@/lib/types";
import { ProductPicker } from "./ProductPicker";

type Unit = "piece" | "box";
type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: Product[];
  /** Apple products the shop sells, offered even before they are on the Products page. */
  catalog?: string[];
  /** Apple accessories (cases, screen protectors, chargers…), offered the same way. */
  accessories?: string[];
  /** Reload the product list after a catalog item is saved as a product. */
  onProductCreated?: () => Promise<unknown> | void;
  items: InventoryItem[];
  isManager: boolean;
  initial?: { productId: number; unit: Unit } | null;
  onSaved: () => Promise<void>;
};

const plural = (n: number, unit: Unit) => `${n} ${unit === "box" ? (n === 1 ? "box" : "boxes") : n === 1 ? "piece" : "pieces"}`;

export function CheckInDialog({ open, onOpenChange, products, catalog, accessories, onProductCreated, items, isManager, initial, onSaved }: Props) {
  const flash = useFlash();
  const [product, setProduct] = useState<Product | null>(null);
  const [unit, setUnit] = useState<Unit>("piece");
  const [quantity, setQuantity] = useState("1");
  const [perBox, setPerBox] = useState("");
  const [supplier, setSupplier] = useState("");
  const [saving, setSaving] = useState(false);

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      const selected = initial ? (products.find((p) => p.id === initial.productId) ?? null) : null;
      const stockLine = selected && items.find((i) => i.product_id === selected.id && i.unit === initial?.unit);
      setProduct(selected);
      setUnit(initial?.unit ?? "piece");
      setQuantity("1");
      setPerBox(stockLine?.items_per_box ? String(stockLine.items_per_box) : "");
      setSupplier(stockLine?.supplier ?? "");
    }
  }

  const stockLine = product ? items.find((i) => i.product_id === product.id && i.unit === unit) : undefined;
  const count = Number(quantity);
  const perBoxCount = Number(perBox);
  const ready = !!product && count >= 1 && Number.isInteger(count) && supplier.trim() !== "" && (unit === "piece" || (perBoxCount >= 1 && Number.isInteger(perBoxCount)));
  const suppliers = Array.from(new Set(items.map((i) => i.supplier).filter(Boolean))) as string[];

  async function addToInventory() {
    if (!product || !ready) return;
    setSaving(true);
    try {
      const result = await api<{ added: number; after: number }>("/inventory/checkin-quantity", {
        body: { product_id: product.id, unit, quantity: count, items_per_box: unit === "box" ? perBoxCount : undefined, supplier },
      });
      flash(`Added ${plural(result.added, unit)} of ${product.name} — now ${plural(result.after, unit)} in stock.`);
      onOpenChange(false);
      await onSaved();
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not add to inventory.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowDownToLine className="size-5 text-emerald-600" />
            Check In
          </DialogTitle>
          <DialogDescription>Choose the product and enter how many pieces or boxes you received. Barcode and QR scanning can be added later.</DialogDescription>
        </DialogHeader>

        <section className="flex flex-col gap-2">
          <Label>1. Product</Label>
          {product ? (
            <div data-testid="checkin-product" className="flex items-center justify-between gap-3 rounded-lg bg-secondary p-3 text-sm">
              <div>
                <div className="font-medium text-foreground">{product.name}</div>
                <div className="text-secondary-foreground">
                  {product.product_type} · buy {money(product.purchase_price)} · sell {money(product.selling_price)} RWF
                </div>
              </div>
              <Button type="button" variant="outline" onClick={() => setProduct(null)}>Change</Button>
            </div>
          ) : (
            <ProductPicker products={products} catalog={catalog} accessories={accessories} isManager={isManager} onPick={setProduct} onCreated={onProductCreated} />
          )}
        </section>

        {product && (
          <>
            <section className="flex flex-col gap-2">
              <Label id="unit-label">2. Counting</Label>
              <div role="radiogroup" aria-labelledby="unit-label" className="grid grid-cols-2 gap-2">
                {(["piece", "box"] as Unit[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={unit === value}
                    onClick={() => setUnit(value)}
                    className={cn("flex items-center gap-3 rounded-lg border p-3 text-left text-sm transition-colors", unit === value ? "border-primary bg-secondary ring-2 ring-primary/30" : "hover:bg-muted")}
                  >
                    {value === "piece" ? <Package className="size-5 text-primary" /> : <Boxes className="size-5 text-primary" />}
                    <span>
                      <span className="block font-medium">{value === "piece" ? "Pieces" : "Boxes"}</span>
                      <span className="block text-xs text-muted-foreground">Enter the number received</span>
                    </span>
                  </button>
                ))}
              </div>
              {unit === "box" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="checkin-quantity">Number of boxes</Label>
                    <Input id="checkin-quantity" type="number" min={1} step={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="per-box">Items per box</Label>
                    <Input id="per-box" type="number" min={1} step={1} value={perBox} onChange={(e) => setPerBox(e.target.value)} placeholder="e.g. 20" />
                  </div>
                </div>
              )}
              {unit === "piece" && (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="checkin-quantity">Number of pieces</Label>
                  <Input id="checkin-quantity" type="number" min={1} step={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
                </div>
              )}
              <div className="text-sm text-muted-foreground">
                In stock now: <b className="text-foreground">{plural(stockLine?.quantity ?? 0, unit)}</b>
                {unit === "box" && perBoxCount >= 1 && <span> · {((stockLine?.quantity ?? 0) * perBoxCount).toLocaleString("en-US")} items</span>}
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <Label htmlFor="supplier">3. Supplier</Label>
              <Input id="supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Who delivered it?" className="h-10" autoComplete="off" />
              {suppliers.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  Recent:
                  {suppliers.slice(0, 6).map((name) => (
                    <button key={name} type="button" className={cn("rounded-full border px-2 py-0.5 hover:border-primary hover:text-primary", supplier === name && "border-primary bg-secondary text-primary")} onClick={() => setSupplier(name)}>
                      {name}
                    </button>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" size="lg" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" size="lg" className="bg-emerald-600 hover:bg-emerald-600/90" disabled={!ready || saving} onClick={addToInventory}>
            <ArrowDownToLine />
            {saving ? "Adding…" : "Add to Inventory"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
