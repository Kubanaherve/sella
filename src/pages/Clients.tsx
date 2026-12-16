import { useState, useEffect, useMemo } from "react";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { UserPlus, Phone, User, Trash2, Plus, X, Search } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { ListPageSkeleton } from "@/components/ListPageSkeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  deleteClient,
  findOrCreateClient,
  listClients,
  updateClientContact,
} from "@/db/api";
import { useAuth } from "@/contexts/AuthContext";
import { WriteGate } from "@/components/WriteGate";
import { toast } from "sonner";
import { userErrorMessage } from "@/lib/userError";
import { ui } from "@/lib/uiLang";
import { isWalkInClient } from "@/lib/kinyarwanda";
import {
  findExactCustomer,
  phoneKey,
  searchCustomers,
  tidyCustomerName,
} from "@/lib/customerSearch";

const PAGE = 100;

interface Client {
  id: string;
  name: string;
  phone: string | null;
  created_at: string;
}

const ClientsPage = () => {
  const { canWrite } = useAuth();
  const [clients, setClients] = useState<Client[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);

  useEffect(() => setShown(PAGE), [query]);

  // Search covers name and phone; the full list renders in pages of 100 so a
  // shop with thousands of customers stays smooth.
  const visibleClients = useMemo(() => {
    if (!query.trim()) return clients;
    return searchCustomers(clients, query, clients.length);
  }, [clients, query]);

  // While typing a new customer's name, show saved customers it could be.
  const similar = useMemo(
    () => (name.trim().length >= 2 ? searchCustomers(clients, name, 4) : []),
    [clients, name]
  );
  const exactMatch = useMemo(() => findExactCustomer(clients, name), [clients, name]);

  const fetchClients = async () => {
    try {
      const data = await listClients();
      setClients(
        // "Walk-in" is the system record behind unnamed sales; not a customer to manage.
        data.filter((c) => !isWalkInClient(c.name)).map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          created_at: c.created_at,
        }))
      );
    } catch (error) {
      console.error("Fetch clients error:", error);
      toast.error(userErrorMessage(error, ui("Habaye ikosa", "Something went wrong")));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchClients();
  }, []);

  const handleSave = async () => {
    if (!canWrite) {
      toast.error(ui("Ifatabuguzi ryarangiye. Ishyura kugira ngo uhindure abakiriya.", "Your plan has ended. Pay to edit customers."));
      return;
    }
    const cleanName = tidyCustomerName(name);
    const cleanPhone = phone.trim();
    if (!cleanName) {
      toast.error(ui("Andika izina ry'umukiriya", "Enter the customer name"));
      return;
    }
    if (cleanPhone && phoneKey(cleanPhone).length !== 9) {
      toast.error(ui("Nimero ya telefone ntiyuzuye (imibare 10: 07X XXX XXXX)", "Phone number looks incomplete (10 digits: 07X XXX XXXX)"));
      return;
    }

    setIsSaving(true);
    try {
      // Check if client already exists
      const existingClient = findExactCustomer(clients, cleanName);

      if (existingClient) {
        // Same name already saved: only change the phone when it is new or
        // different, and say so, so a customer is never silently overwritten.
        if (cleanPhone && phoneKey(cleanPhone) !== phoneKey(existingClient.phone)) {
          if (
            existingClient.phone &&
            !(await confirmAction({
              title: ui("Gusimbuza nimero ya telefone?", "Replace the phone number?"),
              description: ui(
                `${existingClient.name} asanzwe afite ${existingClient.phone}. Izasimburwa na ${cleanPhone}.`,
                `${existingClient.name} already has ${existingClient.phone}. It will be replaced with ${cleanPhone}.`
              ),
              confirmLabel: ui("Simbuza", "Replace"),
            }))
          ) {
            return;
          }
          await updateClientContact(existingClient.id, { phone: cleanPhone });
          toast.success(ui("Telefone y'umukiriya yahinduwe", "Customer phone updated"));
        } else {
          toast.message(ui(`${existingClient.name} asanzwe ari mu bakiriya`, `${existingClient.name} is already saved`));
        }
      } else {
        await findOrCreateClient(cleanName, cleanPhone || null);
        toast.success(ui("Umukiriya yongeweho neza ✨", "Customer added ✨"));
      }

      setName("");
      setPhone("");
      setFormOpen(false);
      fetchClients();
    } catch (error) {
      console.error("Save error:", error);
      toast.error(userErrorMessage(error, ui("Habaye ikosa", "Something went wrong")));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (client: Client) => {
    if (!canWrite) {
      toast.error(ui("Ifatabuguzi ryarangiye. Ishyura kugira ngo usibe.", "Your plan has ended. Pay to delete."));
      return;
    }
    const ok = await confirmAction({
      tone: "danger",
      title: ui(`Gusiba ${client.name}?`, `Delete ${client.name}?`),
      description: ui("Umukiriya azavanwa ku rutonde rw'abakiriya.", "The customer will be removed from your customer list."),
      confirmLabel: ui("Siba", "Delete"),
    });
    if (!ok) return;
    const clientId = client.id;
    try {
      await deleteClient(clientId);
      toast.success(ui("Umukiriya yasibwe", "Customer deleted"));
      fetchClients();
    } catch (error) {
      console.error("Delete error:", error);
      toast.error(userErrorMessage(error, ui("Habaye ikosa", "Something went wrong")));
    }
  };

  return (
    <div className="sella-page">
      <PageHeader
        title={ui("Abakiriya", "Customers")}
        backTo="/more"
        right={
          canWrite && !formOpen && clients.length > 0 ? (
            <Button size="sm" className="h-10 rounded-xl px-3" onClick={() => setFormOpen(true)}>
              <Plus size={16} className="mr-1" />
              {ui("Ongeraho", "Add")}
            </Button>
          ) : undefined
        }
      />

      <main className="sella-page-body sella-clients-layout">
        {!canWrite && <WriteGate actionLabel={ui("Kongeraho cyangwa guhindura abakiriya", "Add or edit customers")} />}
        {/* Add form: closed until asked for, so the list leads. */}
        {formOpen && (
        <div className="sella-list-card p-4 animate-fade-in">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="sella-card-title">{ui("Umukiriya mushya", "New customer")}</h2>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label={ui("Funga", "Close")}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground active:bg-muted"
            >
              <X size={18} />
            </button>
          </div>

          <div className="space-y-3">
            <div>
              <Label htmlFor="name" className="mb-1.5 block text-sm font-medium text-foreground">
                {ui("Izina ry'umukiriya", "Customer name")}
                <span className="ml-0.5 text-destructive" aria-hidden="true">*</span>
              </Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={ui("Urugero: Mukamana", "e.g. Mukamana")}
                autoFocus
                className="bg-white/70 dark:bg-white/5 border-border dark:border-white/10 input-glow text-base h-11"
                autoComplete="off"
                autoCapitalize="words"
                enterKeyHint="next"
              />
              {similar.length > 0 && (
                <div className="mt-2 rounded-xl border border-border/70 bg-muted/40 p-2">
                  <p className="px-1 pb-1 text-xs font-medium text-muted-foreground">
                    {exactMatch
                      ? ui("Uyu mukiriya asanzwe ahari:", "This customer is already saved:")
                      : ui("Abakiriya basa n'iri zina:", "Saved customers with a similar name:")}
                  </p>
                  <ul className="space-y-0.5">
                    {similar.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setName(c.name);
                            setPhone(c.phone || "");
                          }}
                          className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg px-2 text-left text-sm hover:bg-background"
                        >
                          <span className="truncate font-medium">{c.name}</span>
                          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                            {c.phone || ui("Nta telefone", "No phone")}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div>
              <Label htmlFor="phone" className="mb-1.5 block text-sm font-medium text-foreground">
                {ui("Telefone (si ngombwa)", "Phone (optional)")}
              </Label>
              <Input
                id="phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="07X XXX XXXX"
                className="bg-white/70 dark:bg-white/5 border-border dark:border-white/10 input-glow text-base h-11"
                inputMode="tel"
                autoComplete="off"
                enterKeyHint="done"
              />
            </div>

            <Button
              onClick={handleSave}
              disabled={isSaving || !name.trim()}
              className="w-full h-11 text-base bg-primary hover:bg-primary/90"
            >
              {isSaving ? (
                <div className="w-5 h-5 border-2 border-foreground/30 border-t-foreground rounded-full animate-spin" />
              ) : (
                <>
                  <UserPlus size={18} className="mr-2" />
                  {exactMatch ? ui("Vugurura", "Update") : ui("Bika", "Save")}
                </>
              )}
            </Button>
          </div>
        </div>
        )}

        {/* Clients List */}
        <div className="space-y-3">
          {clients.length > 0 && (
            <>
              <div className="relative">
                <Search
                  size={17}
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={ui("Shakisha izina cyangwa telefone", "Search name or phone")}
                  aria-label={ui("Shakisha abakiriya", "Search customers")}
                  enterKeyHint="search"
                  className="pl-10"
                />
              </div>
              <h2 className="sella-overline">
                {ui("Abakiriya", "Customers")} ·{" "}
                {query.trim() ? `${visibleClients.length} / ${clients.length}` : clients.length}
              </h2>
            </>
          )}

          {isLoading ? (
            <ListPageSkeleton rows={4} />
          ) : clients.length === 0 ? (
            <EmptyState
              icon={User}
              title={ui("Nta mukiriya uhari", "No customers yet")}
              description={ui("Abakiriya bongerwaho iyo ugurishije ku izina ryabo.", "Customers are added when you sell under their name.")}
              actionLabel={canWrite ? ui("Ongeraho umukiriya", "Add customer") : undefined}
              onAction={canWrite ? () => setFormOpen(true) : undefined}
            />
          ) : visibleClients.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {ui(`Nta mukiriya uhuye na "${query.trim()}"`, `No customer matches "${query.trim()}"`)}
            </p>
          ) : (
            <div className="space-y-2">
              {visibleClients.slice(0, shown).map((client) => (
                <div
                  key={client.id}
                  className="sella-list-card p-3.5 flex items-center justify-between gap-2"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="w-10 h-10 shrink-0 rounded-full bg-primary/10 dark:bg-primary/20 flex items-center justify-center">
                      <User size={18} className="text-primary dark:text-[#5AC8FA]" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-sm text-foreground">{client.name}</p>
                      {client.phone && (
                        <a
                          href={`tel:${client.phone}`}
                          className="flex min-h-11 items-center gap-1 text-xs text-primary dark:text-[#5AC8FA]"
                        >
                          <Phone size={10} />
                          {client.phone}
                        </a>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => handleDelete(client)}
                    aria-label={ui(`Siba ${client.name}`, `Delete ${client.name}`)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    title={ui("Siba", "Delete")}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              {visibleClients.length > shown && (
                <Button
                  variant="outline"
                  className="h-11 w-full rounded-xl"
                  onClick={() => setShown((n) => n + PAGE)}
                >
                  {ui(
                    `Erekana abandi (${visibleClients.length - shown})`,
                    `Show more (${visibleClients.length - shown})`
                  )}
                </Button>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default ClientsPage;
