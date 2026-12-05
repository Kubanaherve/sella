import { useState, useEffect } from "react";
import { UserPlus, Phone, User, Trash2 } from "lucide-react";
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

  const fetchClients = async () => {
    try {
      const data = await listClients();
      setClients(
        data.map((c) => ({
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
      toast.error(ui("Subscription yarangiye — jya kuri Billing wishyure", "Your plan has ended — open Billing to pay and edit customers"));
      return;
    }
    if (!name.trim()) {
      toast.error(ui("Andika izina ry'umukiriya", "Enter the customer name"));
      return;
    }

    setIsSaving(true);
    try {
      // Check if client already exists
      const existingClient = clients.find(
        c => c.name.toLowerCase() === name.trim().toLowerCase()
      );

      if (existingClient) {
        // Update existing client's phone if provided
        if (phone.trim()) {
          await updateClientContact(existingClient.id, { phone: phone.trim() });
        }
        toast.success(ui("Umukiriya yahinduwe neza ✨", "Customer updated ✨"));
      } else {
        await findOrCreateClient(name.trim(), phone.trim() || null);
        toast.success(ui("Umukiriya yongeweho neza ✨", "Customer added ✨"));
      }

      setName("");
      setPhone("");
      fetchClients();
    } catch (error) {
      console.error("Save error:", error);
      toast.error(userErrorMessage(error, ui("Habaye ikosa", "Something went wrong")));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (clientId: string) => {
    if (!canWrite) {
      toast.error("Subscription yarangiye — jya kuri Billing wishyure to delete");
      return;
    }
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
        subtitle={ui("Andika no kubika amakuru y'abakiriya", "Keep your customers' details")}
        backTo="/more"
      />

      <main className="sella-page-body sella-clients-layout">
        {!canWrite && <WriteGate actionLabel={ui("Kongeraho cyangwa guhindura abakiriya", "Add or edit customers")} />}
        {/* Add Client Form */}
        <div className="sella-list-card p-4 sm:p-5 animate-fade-in">
          <h2 className="text-sm font-bold mb-4 flex items-center gap-2">
            <UserPlus size={18} className="text-primary" />
            {ui("Ongeraho Umukiriya", "Add customer")}
          </h2>

          <div className="space-y-4">
            <div>
              <Label htmlFor="name" className="text-sm font-medium mb-1.5 block">
                <User size={14} className="inline mr-1" />
                {ui("Izina ry'umukiriya *", "Customer name *")}
              </Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={ui("Andika izina...", "Enter name...")}
                className="bg-white/70 dark:bg-white/5 border-border dark:border-white/10 input-glow text-base h-11"
                autoComplete="off"
              />
            </div>

            <div>
              <Label htmlFor="phone" className="text-sm font-medium mb-1.5 block">
                <Phone size={14} className="inline mr-1" />
                {ui("Numero ya Telefone", "Phone number")}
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
                  {ui("Emeza", "Confirm")}
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Clients List */}
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {ui("Abakiriya bose", "All customers")} ({clients.length})
          </h2>

          {isLoading ? (
            <ListPageSkeleton rows={4} />
          ) : clients.length === 0 ? (
            <EmptyState
              icon={User}
              title={ui("Nta mukiriya uhari", "No customers yet")}
              description={ui("Ongeraho umukiriya wa mbere hejuru kugira ngo utangire.", "Add your first customer above to get started.")}
            />
          ) : (
            <div className="space-y-2">
              {clients.map((client) => (
                <div
                  key={client.id}
                  className="sella-list-card p-3.5 flex items-center justify-between animate-fade-in"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-primary/10 dark:bg-primary/20 flex items-center justify-center">
                      <User size={18} className="text-primary dark:text-[#5AC8FA]" />
                    </div>
                    <div>
                      <p className="font-medium text-sm text-foreground">{client.name}</p>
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
                    onClick={() => handleDelete(client.id)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    title={ui("Siba", "Delete")}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default ClientsPage;
