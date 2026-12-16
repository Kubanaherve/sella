import React, { useState } from "react";
import { ui } from "@/lib/uiLang";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { userErrorMessage } from "@/lib/userError";
import { Store, MapPin, FileText, Sparkles, ExternalLink, Copy, Check } from "lucide-react";
import {
  BUSINESS_CATEGORIES,
  businessCategoryLabel,
  normalizeBusinessCategory,
} from "@/lib/businessCategories";
import { updateStoreProfile } from "@/db/api";
import { Link } from "react-router-dom";

export const StoreProfileCard: React.FC = () => {
  const { profile, refreshProfile } = useAuth();

  const [businessName, setBusinessName] = useState(
    (profile && "business_name" in profile && profile.business_name) || ""
  );
  const [category, setCategory] = useState(
    (profile && "business_category" in profile && profile.business_category) ||
      "general_merchandise"
  );
  const [description, setDescription] = useState(
    (profile && "store_description" in profile && profile.store_description) || ""
  );
  const [address, setAddress] = useState(
    (profile && "store_address" in profile && profile.store_address) || ""
  );
  const [tin, setTin] = useState(
    (profile && "store_tin" in profile && profile.store_tin) || ""
  );
  const [logoUrl, setLogoUrl] = useState(
    (profile && "store_logo_url" in profile && profile.store_logo_url) || ""
  );
  const [coverUrl, setCoverUrl] = useState(
    (profile && "store_cover_url" in profile && profile.store_cover_url) || ""
  );
  const [isSaving, setIsSaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const shopCode = (profile && "shop_code" in profile && profile.shop_code) || "";

  const handleCopyCode = () => {
    if (!shopCode) return;
    navigator.clipboard.writeText(shopCode);
    setCopiedCode(true);
    toast.success("Shop Code copied!");
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim() || businessName.trim().length < 2) {
      toast.error(ui("Andika izina ry'iduka (nibura inyuguti 2)", "Enter the shop name (at least 2 characters)"));
      return;
    }

    setIsSaving(true);
    try {
      await updateStoreProfile({
        business_name: businessName.trim(),
        business_category: normalizeBusinessCategory(category),
        store_description: description.trim() || null,
        store_address: address.trim() || null,
        store_tin: tin.trim() || null,
        store_logo_url: logoUrl.trim() || null,
        store_cover_url: coverUrl.trim() || null,
      });

      await refreshProfile();
      toast.success(ui("Amakuru y'iduka yabitswe neza!", "Shop details saved"));
    } catch (err) {
      toast.error(userErrorMessage(err, ui("Habaye ikosa mu kubika", "Could not save")));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="glass-card rounded-2xl space-y-3">
      <div className="flex items-center justify-between border-b border-border/40 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
            <Store size={18} />
          </div>
          <div>
            <h3 className="font-semibold text-sm">{ui("Amakuru y'Iduka", "Shop profile")}</h3>
            <p className="text-[11px] text-muted-foreground">
              {ui("Ibyiciro by'ubucuruzi, aderesi, n'ibigize isoko rya Sella", "Business category, address and what customers see about your shop")}
            </p>
          </div>
        </div>

        {shopCode && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCode}
              className="text-xs flex items-center gap-1 font-mono bg-muted/60 px-2 py-1 rounded-md text-primary font-semibold hover:bg-muted transition-colors"
              title={ui("Koporora Shop Code", "Copy shop code")}
            >
              <span>{shopCode}</span>
              {copiedCode ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
            </button>
          </div>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-3.5 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="store-profile-card-business-name" className="text-muted-foreground block mb-1 font-medium">
              {ui("Izina ry'Iduka *", "Business name *")}
            </label>
            <Input id="store-profile-card-business-name"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="e.g. Kigali Modern Fashion"
              className="h-9 text-xs"
              required
            />
          </div>

          <div>
            <label htmlFor="store-profile-card-category" className="text-muted-foreground block mb-1 font-medium">
              {ui("Icyiciro cy'Ubucuruzi *", "Business category *")}
            </label>
            <select id="store-profile-card-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs focus:ring-1 focus:ring-primary"
            >
              {BUSINESS_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.rw} ({cat.en})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="store-profile-card-address" className="text-muted-foreground block mb-1 font-medium flex items-center gap-1">
            <MapPin size={12} />
            {ui("Aho Iduka Riherereye", "Address or market stall")}
          </label>
          <Input id="store-profile-card-address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="e.g. Kigali, Nyarugenge Market, Stall #45 / CHIC Building 1st Floor"
            className="h-9 text-xs"
          />
        </div>

        <div>
          <label htmlFor="store-profile-card-description" className="text-muted-foreground block mb-1 font-medium">
            {ui("Ibisobanuro by'Iduka", "Shop description & services")}
          </label>
          <Textarea id="store-profile-card-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={ui("Sobanura ibicuruzwa byawe, igihe ufungurira, delivery itangwa, n'ibindi...", "Describe what you sell, opening hours, delivery...")}
            rows={2}
            className="text-xs resize-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="store-profile-card-tin" className="text-muted-foreground block mb-1 font-medium flex items-center gap-1">
              <FileText size={12} />
              {ui("Numero ya TIN (RRA, niba uyifite)", "TIN number (RRA, if you have one)")}
            </label>
            <Input id="store-profile-card-tin"
              value={tin}
              onChange={(e) => setTin(e.target.value)}
              placeholder="e.g. 109876543"
              className="h-9 text-xs"
            />
          </div>

          <div>
            <label htmlFor="store-profile-card-logo-url" className="text-muted-foreground block mb-1 font-medium">
              {ui("Ihuza ry'ifoto y'ikirango (Logo)", "Logo image URL")}
            </label>
            <Input id="store-profile-card-logo-url"
              value={logoUrl}
              onChange={(e) => setLogoUrl(e.target.value)}
              placeholder="https://.../logo.png"
              className="h-9 text-xs"
            />
          </div>

          <div>
            <label htmlFor="store-profile-card-cover-url" className="text-muted-foreground block mb-1 font-medium">
              {ui("Ihuza ry'ifoto yo hejuru (Banner)", "Cover banner URL")}
            </label>
            <Input id="store-profile-card-cover-url"
              value={coverUrl}
              onChange={(e) => setCoverUrl(e.target.value)}
              placeholder="https://.../banner.jpg"
              className="h-9 text-xs"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <Button
            type="submit"
            size="sm"
            disabled={isSaving}
            className="btn-navy text-xs h-9 px-4 flex items-center gap-1.5"
          >
            <Sparkles size={14} />
            <span>{isSaving ? ui("Birabika...", "Saving...") : ui("Bika Amakuru y'Iduka", "Save shop details")}</span>
          </Button>
        </div>
      </form>
    </div>
  );
};
