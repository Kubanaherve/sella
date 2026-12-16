import { useEffect, useState } from "react";
import { Bell, Database, ExternalLink, RefreshCw, Search, UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchNotices, fetchRraItems, lookupCustomer, syncCodes, type RraCustomer, type RraItem, type RraNotice } from "@/lib/rraVsdc";
import { ui } from "@/lib/uiLang";
import { Busy, Empty, errorText, KeyRows, Panel } from "./ebmShared";

/** RRA services: notices, taxpayer lookup, code lists and items registered with RRA. */
export function ServicesTab({ isOwner }: { isOwner: boolean }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <CustomerLookup />
      <Notices />
      {isOwner && <CodesSync />}
      <RegisteredItems />
    </div>
  );
}

function CustomerLookup() {
  const [tin, setTin] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ found: boolean; customer: RraCustomer | null } | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const r = await lookupCustomer(tin);
      setResult({ found: r.found, customer: r.customer });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title={<span className="flex items-center gap-2"><UserCheck size={15} className="text-primary" /> {ui("Shakisha umusoreshwa (TIN)", "Look up a taxpayer (TIN)")}</span>}>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (/^\d{9}$/.test(tin)) void run();
        }}
      >
        <Input value={tin} onChange={(e) => setTin(e.target.value.replace(/\D/g, "").slice(0, 9))} inputMode="numeric" placeholder="TIN (9)" aria-label="TIN" className="h-11 flex-1 rounded-xl tabular-nums" />
        <Button type="submit" disabled={!/^\d{9}$/.test(tin) || busy} className="h-11 gap-1.5 rounded-xl">
          <Search size={15} /> {ui("Shakisha", "Search")}
        </Button>
      </form>
      {result &&
        (result.found && result.customer ? (
          <div className="mt-3">
            <KeyRows
              rows={[
                [ui("Izina", "Name"), result.customer.taxprNm ?? "—"],
                ["TIN", result.customer.tin],
                [ui("Uko ahagaze", "Status"), result.customer.taxprSttsCd ?? "—"],
                [ui("Aho aherereye", "Location"), [result.customer.prvncNm, result.customer.dstrtNm, result.customer.sctrNm].filter(Boolean).join(", ") || "—"],
              ]}
            />
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">{ui("RRA nta musoreshwa ifite kuri iyi TIN.", "RRA has no taxpayer with this TIN.")}</p>
        ))}
    </Panel>
  );
}

function Notices() {
  const [rows, setRows] = useState<RraNotice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => {
    setError(null);
    setRows(null);
    fetchNotices().then(setRows, (e) => setError(errorText(e)));
  };
  useEffect(load, []);
  return (
    <Panel
      title={<span className="flex items-center gap-2"><Bell size={15} className="text-primary" /> {ui("Amatangazo ya RRA", "RRA notices")}</span>}
      action={
        <Button type="button" variant="ghost" size="sm" onClick={load} className="h-9 gap-1.5 rounded-xl" aria-label={ui("Vugurura", "Refresh")}>
          <RefreshCw size={14} />
        </Button>
      }
    >
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : rows === null ? (
        <Busy text={ui("Turimo kubaza RRA…", "Asking RRA…")} />
      ) : rows.length === 0 ? (
        <Empty text={ui("Nta tangazo rishya.", "No notices.")} />
      ) : (
        <ul className="max-h-80 space-y-3 overflow-y-auto pr-1">
          {rows.map((n) => (
            <li key={n.noticeNo} className="rounded-xl border border-border p-3">
              <p className="text-sm font-semibold">{n.title}</p>
              <p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{n.cont}</p>
              <p className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                <span>#{n.noticeNo} · {n.regDt}</span>
                {n.dtlUrl && /^https:\/\//.test(n.dtlUrl) && (
                  <a href={n.dtlUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-primary">
                    {ui("Soma", "Read")} <ExternalLink size={11} />
                  </a>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function CodesSync() {
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ classes: number; syncedAt: string } | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const r = await syncCodes();
      setLast({ classes: r.classes, syncedAt: r.syncedAt });
      toast.success(ui("Kode za RRA zavuguruwe", "RRA codes updated"));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title={<span className="flex items-center gap-2"><Database size={15} className="text-primary" /> {ui("Kode za RRA", "RRA code lists")}</span>}>
      <p className="text-sm text-muted-foreground">
        {ui("Kuzana urutonde rwa kode za RRA (imisoro, ibipimo, ubwoko bwo kwishyura, ibihugu…).", "Fetch RRA's code lists (tax types, units, payment types, countries…).")}
      </p>
      {last && (
        <p className="mt-2 text-xs text-muted-foreground tabular-nums">
          {last.classes} {ui("amatsinda", "lists")} · {new Date(last.syncedAt).toLocaleString()}
        </p>
      )}
      <Button type="button" variant="outline" disabled={busy} onClick={() => void run()} className="mt-3 h-11 w-full gap-2 rounded-xl">
        <RefreshCw size={15} className={busy ? "animate-spin" : ""} /> {ui("Vugurura kode", "Update codes")}
      </Button>
    </Panel>
  );
}

function RegisteredItems() {
  const [rows, setRows] = useState<RraItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setBusy(true);
    try {
      setRows(await fetchRraItems());
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title={ui("Ibicuruzwa byanditswe muri RRA", "Items registered with RRA")}>
      {rows === null ? (
        <Button type="button" variant="outline" disabled={busy} onClick={() => void load()} className="h-11 w-full rounded-xl">
          {busy ? ui("Turimo kubaza RRA…", "Asking RRA…") : ui("Reba ibicuruzwa RRA ifite", "Show items RRA holds")}
        </Button>
      ) : rows.length === 0 ? (
        <Empty text={ui("RRA nta gicuruzwa ifite kuri iri shami.", "RRA holds no items for this branch.")} />
      ) : (
        <ul className="max-h-80 divide-y divide-border overflow-y-auto text-sm">
          {rows.map((i) => (
            <li key={i.itemCd} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block truncate font-medium">{i.itemNm}</span>
                <span className="block text-xs text-muted-foreground">{i.itemCd} · {i.itemClsCd}</span>
              </span>
              <span className="shrink-0 text-xs font-semibold">{i.taxTyCd}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
