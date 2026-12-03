import { PublicShell } from "@/components/marketing/PublicShell";
import { DownloadCenter } from "@/components/marketing/DownloadCenter";
import { Seo } from "@/components/marketing/Seo";
import { t, type CatalogueId } from "@/i18n";
import { useTranslation } from "@/i18n";

export default function DownloadPage() {
  const { t: translate } = useTranslation();

  return (
    <PublicShell>
      <Seo
        title={translate("WEB-211")}
        description={translate("WEB-212")}
        path="/download"
      />
      <div className="mx-auto max-w-5xl px-4 py-12">
        <h1 className="font-['Sora',Inter,system-ui,sans-serif] text-[2rem] font-bold tracking-[-0.02em] text-slate-900 sm:text-[2.5rem]">
          {t("WEB-003" as CatalogueId)}
        </h1>
        <div className="mt-8">
          <DownloadCenter />
        </div>
      </div>
    </PublicShell>
  );
}
