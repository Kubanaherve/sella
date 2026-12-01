import { LaunchMark } from "@/components/LaunchMark";
import { LAUNCH } from "@/lib/launchBrand";
import { setAppLanguage, type AppLanguage } from "@/lib/appLanguage";

type Props = {
  onChoose: (lang: AppLanguage) => void;
};

/**
 * First Android launch, shown the moment the native splash fades.
 * Copy stays bilingual because a language has not been chosen yet.
 */
export function LanguageWelcome({ onChoose }: Props) {
  const choose = (lang: AppLanguage) => {
    setAppLanguage(lang);
    onChoose(lang);
  };

  return (
    <div
      className="sella-language-welcome flex min-h-[100dvh] flex-col items-center justify-center px-6 text-white"
      style={{ backgroundColor: LAUNCH.background }}
    >
      <LaunchMark size={72} />
      <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.28em] text-white/55">
        Sella
      </p>
      <h1 className="mt-3 text-center text-[1.65rem] font-semibold tracking-tight text-white">
        Hitamo ururimi
      </h1>
      <p className="mt-1 text-center text-sm text-white/60">Choose your language</p>

      <div className="mt-8 grid w-full max-w-sm gap-3">
        <button
          type="button"
          onClick={() => choose("rw")}
          className="h-14 rounded-2xl bg-white text-base font-semibold text-black transition-transform active:scale-[0.98]"
        >
          Ikinyarwanda
        </button>
        <button
          type="button"
          onClick={() => choose("en")}
          className="h-14 rounded-2xl bg-white text-base font-semibold text-black transition-transform active:scale-[0.98]"
        >
          English
        </button>
      </div>
    </div>
  );
}
