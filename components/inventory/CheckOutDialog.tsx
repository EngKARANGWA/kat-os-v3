"use client";

import { useState } from "react";
import { ArrowUpFromLine, CircleAlert, CircleCheck, Download, LoaderCircle, Plus, Receipt, ShoppingCart, Wrench, X } from "lucide-react";
import { useFlash } from "@/components/Flash";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { api } from "@/lib/api";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { InventoryItem, Sale } from "@/lib/types";

type Purpose = "sale" | "repair";
type Line = { item_id: number; quantity: number; unit_price: string };
type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  services: { id: number; name: string; price: number }[];
  paymentMethods: string[];
  items: InventoryItem[];
  initialItemId?: number;
  onSaved: () => Promise<void>;
};

function downloadReceipt(sale: Sale) {
  const link = document.createElement("a");
  link.href = `/api/sales/${sale.id}/receipt.pdf`;
  link.download = `${sale.number}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function CheckOutDialog({ open, onOpenChange, services, paymentMethods, items, initialItemId, onSaved }: Props) {
  const flash = useFlash();
  const [purpose, setPurpose] = useState<Purpose>("sale");
  const [serviceId, setServiceId] = useState("");
  const [selectedItemId, setSelectedItemId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [lines, setLines] = useState<Line[]>([]);
  const [customer, setCustomer] = useState({ name: "", phone: "", payment: "" });
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<Sale | null>(null);

  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPurpose("sale");
      setServiceId("");
      setSelectedItemId(initialItemId ? String(initialItemId) : "");
      setQuantity("1");
      setLines([]);
      setCustomer({ name: "", phone: "", payment: paymentMethods[0] ?? "Cash" });
      setFeedback(null);
      setDone(null);
    }
  }

  const productItems = items.filter((item) => item.product_id != null);
  const selectedItem = productItems.find((item) => String(item.id) === selectedItemId);
  const service = services.find((entry) => String(entry.id) === serviceId);
  const itemCount = (line: Line) => {
    const item = productItems.find((entry) => entry.id === line.item_id);
    return line.quantity * (item?.unit === "box" ? item.items_per_box ?? 1 : 1);
  };
  const defaultPricePerItem = (item: InventoryItem) => item.unit === "box" ? Math.floor(item.selling_price / (item.items_per_box ?? 1)) : item.selling_price;
  const validPrices = lines.every((line) => line.unit_price.trim() !== "" && Number.isSafeInteger(Number(line.unit_price)) && Number(line.unit_price) >= 0);
  const itemsTotal = lines.reduce((total, line) => total + itemCount(line), 0);
  const productsTotal = lines.reduce((total, line) => total + itemCount(line) * (Number(line.unit_price) || 0), 0);
  const amountToPay = productsTotal + (purpose === "repair" && service ? service.price : 0);
  const availability = lines.flatMap((line) => {
    const item = productItems.find((entry) => entry.id === line.item_id);
    if (!item) return [];
    return [{ item, after: item.quantity - line.quantity }];
  });

  function addLine() {
    if (!selectedItem) return;
    const count = Number(quantity);
    if (!Number.isInteger(count) || count < 1 || count > selectedItem.quantity) {
      setFeedback({ kind: "error", text: `Enter a quantity from 1 to ${selectedItem.quantity} ${selectedItem.unit === "box" ? "boxes" : "pieces"}.` });
      return;
    }
    if (lines.some((line) => line.item_id === selectedItem.id)) {
      setFeedback({ kind: "error", text: `${selectedItem.name} is already in this checkout.` });
      return;
    }
    setLines((current) => [...current, { item_id: selectedItem.id, quantity: count, unit_price: String(defaultPricePerItem(selectedItem)) }]);
    setFeedback({ kind: "ok", text: `${count} ${selectedItem.unit === "box" ? (count === 1 ? "box" : "boxes") : count === 1 ? "piece" : "pieces"} of ${selectedItem.name} added.` });
    setQuantity("1");
  }

  function close(next: boolean) {
    if (!next && !done && lines.length && !saving && !window.confirm("Discard this checkout? Nothing has been taken out of stock yet.")) return;
    onOpenChange(next);
  }

  async function finish() {
    setSaving(true);
    try {
      const { sale } = await api<{ sale: Sale }>("/sales", {
        body: {
          purpose,
          service_id: purpose === "repair" ? serviceId : undefined,
          customer_name: customer.name,
          customer_phone: customer.phone,
          payment_method: customer.payment,
          lines: lines.map((line) => ({ ...line, unit_price: Number(line.unit_price) })),
        },
      });
      setDone(sale);
      flash(`Receipt ${sale.number} created — ${money(sale.total)} RWF.`);
      downloadReceipt(sale);
      await onSaved();
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not check out.", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[94vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowUpFromLine className="size-5 text-amber-600" />
            Check Out
          </DialogTitle>
          <DialogDescription>Choose each product and enter the number of pieces or boxes to check out. A receipt is made at the end.</DialogDescription>
        </DialogHeader>

        {done ? (
          <div data-testid="checkout-done" className="flex flex-col items-center gap-3 py-6 text-center">
            <CircleCheck className="size-12 text-emerald-600" />
            <div className="text-lg font-semibold">Receipt {done.number} created</div>
            <div className="text-sm text-muted-foreground">
              {done.items_total} items · amount to pay <b className="text-foreground">{money(done.total)} RWF</b>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="lg" onClick={() => downloadReceipt(done)}><Download />Download receipt</Button>
              <Button size="lg" variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
            </div>
          </div>
        ) : (
          <>
            <section className="flex flex-col gap-2">
              <Label id="purpose-label">1. Checking out for</Label>
              <div role="radiogroup" aria-labelledby="purpose-label" className="grid grid-cols-2 gap-2">
                {(["sale", "repair"] as Purpose[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={purpose === value}
                    onClick={() => setPurpose(value)}
                    className={cn("flex items-center gap-3 rounded-lg border p-3 text-left text-sm transition-colors", purpose === value ? "border-primary bg-secondary ring-2 ring-primary/30" : "hover:bg-muted")}
                  >
                    {value === "sale" ? <ShoppingCart className="size-5 text-primary" /> : <Wrench className="size-5 text-primary" />}
                    <span>
                      <span className="block font-medium">{value === "sale" ? "Sale" : "Repair"}</span>
                      <span className="block text-xs text-muted-foreground">{value === "sale" ? "Customer buys the items" : "Items used for a repair service"}</span>
                    </span>
                  </button>
                ))}
              </div>
              {purpose === "repair" && (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="service">Service</Label>
                  {services.length ? (
                    <NativeSelect id="service" value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="w-full [&_select]:h-10">
                      <NativeSelectOption value="">Choose the service…</NativeSelectOption>
                      {services.map((entry) => <NativeSelectOption key={entry.id} value={entry.id}>{entry.name} — {money(entry.price)} RWF</NativeSelectOption>)}
                    </NativeSelect>
                  ) : (
                    <p className="text-sm text-destructive">No services yet. Add them on the “Services &amp; Prices” page first.</p>
                  )}
                </div>
              )}
            </section>

            <section className="flex flex-col gap-3 rounded-xl border-2 border-dashed p-4">
              <Label>2. Products and quantities</Label>
              <div className="grid gap-2 sm:grid-cols-[1fr_9rem_auto]">
                <NativeSelect value={selectedItemId} onChange={(e) => setSelectedItemId(e.target.value)} className="w-full [&_select]:h-10">
                  <NativeSelectOption value="">Choose a product…</NativeSelectOption>
                  {productItems.map((item) => (
                    <NativeSelectOption key={item.id} value={item.id} disabled={item.quantity < 1}>
                      {item.name} — {item.quantity} {item.unit === "box" ? "boxes" : "pieces"} in stock
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                <Input
                  aria-label={selectedItem?.unit === "box" ? "Number of boxes" : "Number of pieces"}
                  type="number"
                  min={1}
                  max={selectedItem?.quantity}
                  step={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  disabled={!selectedItem || selectedItem.quantity < 1}
                  className="h-10"
                  placeholder="Quantity"
                />
                <Button type="button" variant="outline" onClick={addLine} disabled={!selectedItem || selectedItem.quantity < 1}><Plus />Add</Button>
              </div>
              {selectedItem && (
                <p className="text-sm text-muted-foreground">
                  {selectedItem.unit === "box"
                    ? `${selectedItem.items_per_box ?? 1} items per box · ${selectedItem.quantity} boxes available`
                    : `${selectedItem.quantity} pieces available`}
                </p>
              )}
              {feedback && (
                <div role="status" className={cn("flex items-center gap-2 text-sm font-medium", feedback.kind === "ok" ? "text-emerald-700" : "text-destructive")}>
                  {feedback.kind === "ok" ? <CircleCheck className="size-4" /> : <CircleAlert className="size-4" />}
                  {feedback.text}
                </div>
              )}
              {productItems.length === 0 && <p className="text-sm text-muted-foreground">No product stock yet. Check products in first.</p>}
            </section>

            {availability.length > 0 && (
              <section data-testid="out-available" className="flex flex-col gap-1.5 rounded-lg bg-muted/50 p-3 text-sm">
                <div className="text-xs font-semibold text-muted-foreground uppercase">Available stock</div>
                {availability.map(({ item, after }) => (
                  <div key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{item.name}</span>
                    <span className="tabular-nums">
                      {item.quantity} {item.unit === "box" ? "boxes" : "pieces"} →{" "}
                      <b className={after <= 0 ? "text-destructive" : "text-emerald-700"}>{after} {item.unit === "box" ? "boxes" : "pieces"}</b> after checkout
                    </span>
                  </div>
                ))}
              </section>
            )}

            {lines.length > 0 && (
              <section className="flex flex-col gap-2">
                <Label>3. Receipt</Label>
                <div className="overflow-x-auto rounded-lg border">
                  <table data-testid="out-lines" className="w-full text-sm">
                    <thead className="bg-muted/60 text-xs text-muted-foreground uppercase">
                      <tr><th className="p-2 text-left">Product</th><th className="p-2 text-right">Quantity</th><th className="p-2 text-right">Price / item (RWF)</th><th className="p-2 text-right">Amount</th><th /></tr>
                    </thead>
                    <tbody>
                      {lines.map((line) => {
                        const item = productItems.find((entry) => entry.id === line.item_id)!;
                        const count = itemCount(line);
                        return (
                          <tr key={line.item_id} className="border-t">
                            <td className="p-2 font-medium">
                              {item.name}
                              <div className="text-xs text-muted-foreground">{line.quantity} {item.unit === "box" ? (line.quantity === 1 ? "box" : "boxes") : (line.quantity === 1 ? "piece" : "pieces")}{item.unit === "box" ? ` · ${count} items` : ""}</div>
                            </td>
                            <td className="p-2 text-right tabular-nums">{count}</td>
                            <td className="p-2">
                              <Input
                                aria-label={`Price per item for ${item.name} in RWF`}
                                type="number"
                                min={0}
                                step={1}
                                value={line.unit_price}
                                onChange={(event) => setLines((current) => current.map((entry) => entry.item_id === line.item_id ? { ...entry, unit_price: event.target.value } : entry))}
                                className="ml-auto h-9 w-32 text-right tabular-nums"
                              />
                            </td>
                            <td className="p-2 text-right font-medium tabular-nums">{money(count * (Number(line.unit_price) || 0))}</td>
                            <td className="p-2"><button type="button" aria-label={`Remove ${item.name}`} className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setLines((current) => current.filter((entry) => entry.item_id !== item.id))}><X className="size-4" /></button></td>
                          </tr>
                        );
                      })}
                      {purpose === "repair" && service && (
                        <tr className="border-t"><td className="p-2 font-medium">Service: {service.name}</td><td className="p-2 text-right">1</td><td className="p-2 text-right tabular-nums">{money(service.price)}</td><td className="p-2 text-right font-medium tabular-nums">{money(service.price)}</td><td /></tr>
                      )}
                    </tbody>
                    <tfoot className="border-t bg-secondary/60 font-semibold">
                      <tr><td className="p-2">Total items</td><td data-testid="out-items" className="p-2 text-right tabular-nums">{itemsTotal}</td><td className="p-2 text-right whitespace-nowrap">Amount to pay</td><td data-testid="out-total" className="p-2 text-right whitespace-nowrap tabular-nums">{money(amountToPay)} RWF</td><td /></tr>
                    </tfoot>
                  </table>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1.5"><Label htmlFor="cust-name">Customer name (optional)</Label><Input id="cust-name" value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} className="h-10" /></div>
                  <div className="flex flex-col gap-1.5"><Label htmlFor="cust-phone">Phone (optional)</Label><Input id="cust-phone" value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} className="h-10" /></div>
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="pay">Payment</Label>
                    <NativeSelect id="pay" value={customer.payment} onChange={(e) => setCustomer({ ...customer, payment: e.target.value })} className="w-full [&_select]:h-10">
                      {paymentMethods.map((method) => <NativeSelectOption key={method}>{method}</NativeSelectOption>)}
                    </NativeSelect>
                  </div>
                </div>
              </section>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="lg" onClick={() => close(false)}>Cancel</Button>
              <Button type="button" size="lg" className="bg-amber-600 hover:bg-amber-600/90" disabled={!lines.length || !validPrices || saving || (purpose === "repair" && !service)} onClick={finish}>
                {saving ? <LoaderCircle className="animate-spin" /> : <Receipt />}
                {saving ? "Creating receipt…" : <>Check Out &amp; Create Receipt{lines.length ? ` (${money(amountToPay)} RWF)` : ""}</>}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
