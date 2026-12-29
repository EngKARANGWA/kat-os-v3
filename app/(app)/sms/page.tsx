"use client";

import { useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, MessageSquareText, Send, UserRound, Users } from "lucide-react";
import { useFlash } from "@/components/Flash";
import { Async, PageHeader, Panel } from "@/components/kat";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, useApi } from "@/lib/api";
import { cn } from "@/lib/utils";

type Person = { id: number; name: string; phone: string; valid: boolean; open_repairs?: number; role?: string; branch?: string | null };
type Data = { clients: Person[]; staff: Person[]; configured: boolean; sender: string; max_recipients: number; full?: boolean };
type Check = { valid: number; invalid: number; recipients: { kind: string; name: string; phone: string; valid: boolean }[] };
type Result = { results: { kind: string; name: string; phone: string; to: string | null; ok: boolean; info: string }[]; sent: number; failed: number };
type Tab = "clients" | "staff";

// Characters that fit the normal SMS alphabet (GSM 03.38). Anything else (é, emoji…) makes the SMS "Unicode": fewer characters per SMS.
const GSM = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXT = "^{}\\[~]|€";

/** How many SMS a message takes: 160 characters for one (153 each when longer), or 70 / 67 with special characters. */
function smsParts(text: string) {
  const unicode = [...text].some((ch) => !GSM.includes(ch) && !GSM_EXT.includes(ch));
  const length = unicode ? [...text].length : [...text].reduce((n, ch) => n + (GSM_EXT.includes(ch) ? 2 : 1), 0);
  const [one, many] = unicode ? [70, 67] : [160, 153];
  const parts = length === 0 ? 0 : length <= one ? 1 : Math.ceil(length / many);
  const limit = parts <= 1 ? one : parts * many;
  return { unicode, length, parts, left: limit - length };
}

const personalize = (template: string, name: string) =>
  template
    .replaceAll("{name}", name)
    .replaceAll("{first_name}", name.split(/\s+/)[0] ?? "")
    .replace(/[ \t]+([,.!?;:])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
/** Same rule as the server: international form (+2507…), Rwandan local numbers (07…, 7…) get +250. null if not a phone number. */
function normalizePhone(raw: string) {
  const s = raw.trim();
  const digits = s.replace(/\D/g, "");
  const out = s.startsWith("+") ? `+${digits}` : digits.startsWith("00") ? `+${digits.slice(2)}` : digits.startsWith("250") && digits.length === 12 ? `+${digits}` : digits.startsWith("07") && digits.length === 10 ? `+250${digits.slice(1)}` : digits.startsWith("7") && digits.length === 9 ? `+250${digits}` : null;
  return out && out.length >= 11 && out.length <= 16 ? out : null;
}
const splitNumbers = (text: string) => text.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);

function SendSms() {
  const flash = useFlash();
  const { data, error } = useApi<Data>("/sms/recipients");
  const [tab, setTab] = useState<Tab>("clients");
  const [search, setSearch] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [role, setRole] = useState("");
  const [picked, setPicked] = useState<Record<Tab, Set<number>>>({ clients: new Set(), staff: new Set() });
  const [numbers, setNumbers] = useState("");
  const [message, setMessage] = useState("");
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState<"checking" | "sending" | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const people = data?.[tab] ?? [];
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = people.filter(
    (p) =>
      words.every((w) => `${p.name} ${p.phone} ${p.role ?? ""} ${p.branch ?? ""}`.toLowerCase().includes(w)) &&
      (tab !== "clients" || !openOnly || (p.open_repairs ?? 0) > 0) &&
      (tab !== "staff" || !role || p.role === role),
  );
  const roles = [...new Set((data?.staff ?? []).map((p) => p.role).filter(Boolean))] as string[];
  const extra = splitNumbers(numbers);
  // Everyone chosen, each phone number once (the server sends one SMS per number).
  const chosenPhones = [
    ...(data?.clients ?? []).filter((p) => picked.clients.has(p.id)).map((p) => p.phone),
    ...(data?.staff ?? []).filter((p) => picked.staff.has(p.id)).map((p) => p.phone),
    ...extra,
  ];
  const total = new Set(chosenPhones.map((p) => normalizePhone(p) ?? `invalid:${p}`)).size;
  const duplicates = chosenPhones.length - total;
  const parts = smsParts(message);
  const first = [...(data?.clients ?? []).filter((p) => picked.clients.has(p.id)), ...(data?.staff ?? []).filter((p) => picked.staff.has(p.id))][0];

  const setTabPicked = (fn: (s: Set<number>) => Set<number>) => setPicked((all) => ({ ...all, [tab]: fn(new Set(all[tab])) }));
  const toggle = (id: number) =>
    setTabPicked((s) => {
      if (s.has(id)) s.delete(id);
      else s.add(id);
      return s;
    });
  const pickShown = () =>
    setTabPicked((s) => {
      shown.filter((p) => p.valid).forEach((p) => s.add(p.id));
      return s;
    });
  const insert = (token: string) => setMessage((m) => (m && !m.endsWith(" ") ? `${m} ${token}` : m + token));
  const payload = () => ({ message, clients: [...picked.clients], staff: [...picked.staff], numbers: extra });

  async function review() {
    setBusy("checking");
    try {
      setCheck(await api<Check>("/sms/send", { body: { ...payload(), dry_run: true } }));
    } catch (err) {
      flash(err instanceof Error ? err.message : "Could not check the recipients.", "error");
    } finally {
      setBusy(null);
    }
  }

  async function sendNow() {
    setBusy("sending");
    try {
      const r = await api<Result>("/sms/send", { body: payload() });
      setResult(r);
      setCheck(null);
      // Nobody stays chosen, so the same people cannot be texted twice by accident. The message is kept.
      setPicked({ clients: new Set(), staff: new Set() });
      setNumbers("");
      flash(r.failed ? `${r.sent} SMS sent, ${r.failed} not sent.` : `${r.sent} SMS sent.`, r.sent ? "success" : "error");
    } catch (err) {
      flash(err instanceof Error ? err.message : "Sending failed.", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="Send SMS" description={`Text chosen clients${data && !data.full ? "" : " and staff"}. Each SMS costs money on your Pindo account.`} />
      <Async data={data} error={error}>
        {(d) => (
          <>
            {!d.configured && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  SMS is not connected yet. You can prepare and check a message, but sending needs your Pindo API token: add <b>PINDO_TOKEN</b> (and your sender name as <b>PINDO_SENDER</b>) to the server settings.
                </span>
              </div>
            )}
            <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
              <Panel title="1. Who gets it">
                <div className="flex flex-col gap-3">
                  {d.full && <div role="tablist" className="grid grid-cols-2 gap-2">
                    {(["clients", "staff"] as Tab[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        role="tab"
                        aria-selected={tab === t}
                        onClick={() => setTab(t)}
                        className={cn("flex items-center justify-center gap-2 rounded-lg border p-2 text-sm font-medium", tab === t ? "border-primary bg-secondary text-primary" : "hover:bg-muted")}
                      >
                        {t === "clients" ? <Users className="size-4" /> : <UserRound className="size-4" />}
                        {t === "clients" ? "Clients" : "Staff"} ({d[t].length})
                        {picked[t].size > 0 && <Badge className="rounded-full">{picked[t].size} chosen</Badge>}
                      </button>
                    ))}
                  </div>}
                  <div className="flex flex-wrap items-center gap-2">
                    <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tab === "clients" ? "Search name or phone…" : "Search name, phone, role, branch…"} className="h-9 min-w-48 flex-1" aria-label="Search people" />
                    {tab === "clients" ? (
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" className="size-4 accent-primary" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />
                        With open repairs
                      </label>
                    ) : (
                      <select aria-label="Role" className="h-9 rounded-md border bg-background px-2 text-sm" value={role} onChange={(e) => setRole(e.target.value)}>
                        <option value="">All roles</option>
                        {roles.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{shown.length} shown</span>
                    <span className="flex gap-3">
                      <button type="button" className="text-primary hover:underline" onClick={pickShown}>
                        Select all shown
                      </button>
                      <button type="button" className="text-primary hover:underline" onClick={() => setTabPicked(() => new Set())}>
                        Clear
                      </button>
                    </span>
                  </div>
                  <ul className="max-h-96 divide-y overflow-y-auto rounded-lg border" aria-label="People">
                    {shown.length === 0 && <li className="p-4 text-center text-sm text-muted-foreground">{tab === "staff" && d.staff.length === 0 ? "No active staff." : "Nobody matches."}</li>}
                    {shown.map((p) => (
                      <li key={p.id}>
                        <label className={cn("flex items-center gap-3 px-3 py-2 text-sm", p.valid ? "cursor-pointer hover:bg-muted" : "opacity-60")}>
                          <input type="checkbox" className="size-4 accent-primary" disabled={!p.valid} checked={picked[tab].has(p.id)} onChange={() => toggle(p.id)} aria-label={p.name} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{p.name}</span>
                            <span className="block text-xs text-muted-foreground">
                              {p.phone || "No phone number"}
                              {p.role && ` · ${p.role}`}
                              {p.branch && ` · ${p.branch}`}
                              {(p.open_repairs ?? 0) > 0 && ` · ${p.open_repairs} open repair${p.open_repairs === 1 ? "" : "s"}`}
                            </span>
                          </span>
                          {!p.valid && <span className="text-xs text-destructive">{p.phone ? "Invalid number" : "No number"}</span>}
                        </label>
                      </li>
                    ))}
                  </ul>
                  {tab === "staff" && d.staff.some((p) => !p.phone) && <p className="text-xs text-muted-foreground">Add staff phone numbers on the Users page (Edit → Phone).</p>}
                  {d.full && (
                    <div className="flex flex-col gap-2">
                      <Label htmlFor="sms-numbers">Other numbers (one per line)</Label>
                      <Textarea id="sms-numbers" rows={2} value={numbers} onChange={(e) => setNumbers(e.target.value)} placeholder={"0788 123 456\n+250 722 000 000"} />
                    </div>
                  )}
                </div>
              </Panel>

              <Panel title="2. Message">
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    Insert:
                    <Button type="button" variant="outline" size="sm" onClick={() => insert("{first_name}")}>
                      First name
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => insert("{name}")}>
                      Full name
                    </Button>
                  </div>
                  <Textarea aria-label="Message" rows={7} maxLength={918} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Hello {first_name}, your iPhone is ready at Kigali Apple Tech." />
                  <div data-testid="sms-counter" className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {parts.length} characters · <b className="text-foreground">{parts.parts} SMS</b> per person{message && ` · ${parts.left} left in this SMS`}
                    </span>
                    {parts.unicode && <span className="text-amber-700">Special characters (é, emoji…): 70 characters per SMS</span>}
                  </div>
                  {message && (
                    <div className="rounded-lg bg-secondary p-3 text-sm">
                      <div className="mb-1 text-xs text-muted-foreground">Preview{first ? ` for ${first.name}` : ""}</div>
                      <div className="whitespace-pre-line">{personalize(message, first?.name ?? "Aline Mutoni")}</div>
                    </div>
                  )}
                  <div className="rounded-lg border p-3 text-sm">
                    <b>{total}</b> recipient{total === 1 ? "" : "s"}: {picked.clients.size} client{picked.clients.size === 1 ? "" : "s"}
                    {d.full && `, ${picked.staff.size} staff, ${extra.length} other number${extra.length === 1 ? "" : "s"}`}
                    {duplicates > 0 && <div className="text-xs text-muted-foreground">{duplicates} repeated number{duplicates === 1 ? "" : "s"} will get it only once.</div>}
                    {total > 0 && parts.parts > 0 && <div className="text-xs text-muted-foreground">About {total * parts.parts} SMS in total. Sender: {d.sender || "your Pindo default"}</div>}
                  </div>
                  <Button type="button" size="lg" disabled={!total || !message.trim() || !!busy} onClick={review}>
                    {busy === "checking" ? <LoaderCircle className="animate-spin" /> : <Send />}
                    {busy === "checking" ? "Checking…" : "Review & send"}
                  </Button>
                </div>
              </Panel>
            </div>

            {result && (
              <Panel title="Last send" className="mt-6">
                <p className="mb-3 text-sm">
                  <b className="text-emerald-700">{result.sent} sent</b>
                  {result.failed > 0 && (
                    <>
                      {" "}
                      · <b className="text-destructive">{result.failed} not sent</b>
                    </>
                  )}
                  . Every message is also listed on the Notifications page.
                </p>
                <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border text-sm" data-testid="sms-results">
                  {result.results.map((r, i) => (
                    <li key={i} className="flex items-start gap-2 px-3 py-2">
                      {r.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" /> : <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />}
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">{r.name || r.phone}</span> <span className="text-muted-foreground">{r.to ?? r.phone}</span>
                        {!r.ok && <span className="block text-xs text-destructive">{r.info}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

            <Dialog open={!!check} onOpenChange={(o) => !o && setCheck(null)}>
              <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <MessageSquareText className="size-5 text-primary" />
                    Send this SMS?
                  </DialogTitle>
                  <DialogDescription>
                    {check?.valid} {check?.valid === 1 ? "person" : "people"} will get it: about <b>{(check?.valid ?? 0) * parts.parts} SMS</b> charged to your Pindo account.
                  </DialogDescription>
                </DialogHeader>
                {check && check.invalid > 0 && (
                  <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    {check.invalid} will be skipped (no valid number):{" "}
                    {check.recipients
                      .filter((r) => !r.valid)
                      .map((r) => r.name || r.phone)
                      .join(", ")}
                  </div>
                )}
                {!d.configured && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">SMS is not connected yet (PINDO_TOKEN missing), so nothing can be sent.</div>}
                <DialogFooter>
                  <Button type="button" variant="outline" size="lg" onClick={() => setCheck(null)}>
                    Cancel
                  </Button>
                  <Button type="button" size="lg" disabled={!check?.valid || !d.configured || busy === "sending"} onClick={sendNow}>
                    {busy === "sending" ? <LoaderCircle className="animate-spin" /> : <Send />}
                    {busy === "sending" ? "Sending…" : `Send to ${check?.valid ?? 0}`}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </>
        )}
      </Async>
    </>
  );
}

export default function SmsPage() {
  return <SendSms />;
}
