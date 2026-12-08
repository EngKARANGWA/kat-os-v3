"use client";

import { useState } from "react";
import { Apple, Cable, Check, ShoppingBag } from "lucide-react";
import { useFlash } from "@/components/Flash";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import type { Product } from "@/lib/types";

type Props = {
  products: Product[];
  /** Apple products the shop sells that may not be on the Products page yet. */
  catalog?: string[];
  /** Apple accessories (cases, screen protectors, chargers…) offered the same way. */
  accessories?: string[];
  onPick: (p: Product) => void;
  /** Called after a catalog item was saved as a new product, so the list can reload. */
  onCreated?: () => Promise<unknown> | void;
  isManager: boolean;
};

/** Type a product name and pick it from the Products list or the Apple catalog. */
export function ProductPicker({ products, catalog = [], accessories = [], onPick, onCreated, isManager }: Props) {
  const flash = useFlash();
  const [pending, setPending] = useState<string | null>(null);
  const [buy, setBuy] = useState("");
  const [sell, setSell] = useState("");
  const [saving, setSaving] = useState(false);

  const known = new Set(products.map((p) => p.name.toLowerCase()));
  const extra = catalog.filter((name) => !known.has(name.toLowerCase()));
  const extraAccessories = accessories.filter((name) => !known.has(name.toLowerCase()));
  const hint = isManager ? "Not priced yet: choose to set prices" : "Not on the Products page yet";

  function pickCatalog(name: string) {
    if (!isManager) {
      flash(`“${name}” is not on the Products page yet. Ask the General Manager to add it with its prices.`, "error");
      return;
    }
    setPending(name);
    setBuy("");
    setSell("");
  }

  async function saveAndPick() {
    if (!pending) return;
    setSaving(true);
    try {
      const { product } = await api<{ product: Product }>("/products", {
        body: { name: pending, product_type: "Finished", purchase_price: Number(buy), selling_price: Number(sell) },
      });
      await onCreated?.();
      onPick(product);
      setPending(null);
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not save the product.", "error");
    } finally {
      setSaving(false);
    }
  }

  if (pending) {
    const ok = buy !== "" && sell !== "" && Number(buy) >= 0 && Number(sell) >= 0;
    return (
      <div className="flex flex-col gap-3 rounded-lg border p-3">
        <div className="flex items-center gap-2 text-sm">
          <Apple className="size-4" />
          <span className="font-medium">{pending}</span>
          <span className="text-muted-foreground">· new product: enter its prices</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="catalog-buy">Purchase price (RWF)</Label>
            <Input id="catalog-buy" type="number" min={0} value={buy} onChange={(e) => setBuy(e.target.value)} autoFocus />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="catalog-sell">Selling price (RWF)</Label>
            <Input id="catalog-sell" type="number" min={0} value={sell} onChange={(e) => setSell(e.target.value)} />
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setPending(null)}>Back</Button>
          <Button type="button" disabled={!ok || saving} onClick={saveAndPick}>
            {saving ? "Saving…" : "Save & choose"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Command className="rounded-lg border" label="Product">
      <CommandInput placeholder="Type the product name, e.g. iPhone 15 Pro…" autoFocus aria-label="Product" />
      <CommandList className="max-h-72">
        <CommandEmpty>
          {products.length === 0 && extra.length === 0 && extraAccessories.length === 0
            ? isManager
              ? "No products yet. Add them on the Products page first."
              : "No products yet. Ask the General Manager to add them on the Products page."
            : "No product with that name."}
        </CommandEmpty>
        {products.length > 0 && (
          <CommandGroup heading="Our products">
            {products.map((p) => (
              <CommandItem key={p.id} value={`${p.name} ${p.product_type}`} onSelect={() => onPick(p)}>
                <ShoppingBag />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {p.product_type} · buy {money(p.purchase_price)} · sell {money(p.selling_price)} RWF
                  </div>
                </div>
                <Check className="opacity-0" />
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {extra.length > 0 && (
          <CommandGroup heading="Apple products">
            {extra.map((name) => (
              <CommandItem key={name} value={`apple ${name}`} onSelect={() => pickCatalog(name)}>
                <Apple />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{name}</div>
                  <div className="text-xs text-muted-foreground">{hint}</div>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {extraAccessories.length > 0 && (
          <CommandGroup heading="Accessories">
            {extraAccessories.map((name) => (
              <CommandItem key={name} value={`accessory accessories ${name}`} onSelect={() => pickCatalog(name)}>
                <Cable />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{name}</div>
                  <div className="text-xs text-muted-foreground">{hint}</div>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
}
