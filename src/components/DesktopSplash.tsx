import { LaunchMark } from "@/components/LaunchMark";
import { LAUNCH } from "@/lib/launchBrand";

/** Black branded boot screen for the Electron app — same mark as all platforms. */
export function DesktopSplash({
  failed = false,
  onRetry,
}: {
  failed?: boolean;
  onRetry?: () => void;
}) {
  return (
    <div
      className="sella-launch-splash fixed inset-0 z-[200] flex flex-col items-center justify-center text-white"
      style={{ backgroundColor: LAUNCH.background }}
    >
      <div className="sella-launch-splash__mark sella-launch-splash__mark--in">
        <LaunchMark size={LAUNCH.markSizePx} />
      </div>
      {failed ? (
        <div className="mt-8 flex flex-col items-center gap-3">
          <p className="text-sm text-white/70">Sella could not finish starting.</p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg bg-white px-5 py-2 text-sm font-medium text-black transition-opacity hover:opacity-90"
          >
            Try again
          </button>
        </div>
      ) : null}
    </div>
  );
}
