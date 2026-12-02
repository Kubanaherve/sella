import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A per-shop setting kept in localStorage for instant, offline reads and
 * mirrored to the shop's app_settings row so a second phone or PC sees it too.
 * The local copy always wins on this device. The server copy only fills it in
 * when nothing is stored yet.
 */
export function useSyncedSetting<T>(opts: {
  storageKey: string;
  settingKey: string;
  read: () => T;
  write: (value: T) => T;
  parse: (raw: unknown) => T;
  hasLocal: () => boolean;
}) {
  const { storageKey, settingKey, read, write, parse, hasLocal } = opts;
  const [value, setValue] = useState<T>(() => read());
  const ready = useRef(false);

  useEffect(() => {
    let cancelled = false;
    if (hasLocal()) {
      ready.current = true;
      return;
    }
    void (async () => {
      try {
        const { getAppSetting } = await import("@/db/api");
        const raw = await getAppSetting(settingKey);
        if (cancelled || !raw) return;
        const next = write(parse(JSON.parse(raw)));
        setValue(next);
      } catch {
        /* offline or signed out: the local default stays */
      } finally {
        ready.current = true;
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, settingKey]);

  const save = useCallback(
    async (next: T) => {
      const saved = write(next);
      setValue(saved);
      try {
        const { setAppSetting } = await import("@/db/api");
        await setAppSetting(settingKey, JSON.stringify(saved));
      } catch {
        /* the device copy is saved; the mirror retries on the next save */
      }
      return saved;
    },
    [settingKey, write]
  );

  return [value, save] as const;
}
