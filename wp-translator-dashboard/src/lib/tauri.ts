import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export interface EnvConfig {
  site_name: string;
  wp_base_url: string;
  source_lang: string;
  target_lang: string;
  translate_backend: string;
  deepl_api_key_set: boolean;
  mymemory_email: string;
  libretranslate_url: string;
}

export interface ManifestStats {
  total_entries: number;
  by_type: Record<string, number>;
  last_run: string | null;
}

export interface LogEvent {
  level: "info" | "warn" | "error";
  message: string;
  timestamp: string;
}

export interface RunFinishedEvent {
  exit_code: number;
  scope: string;
}

export const tauri = {
  readEnv: () => invoke<EnvConfig>("read_env"),
  readManifest: () => invoke<ManifestStats>("read_manifest"),
  runScope: (scope: string, opts: { dry?: boolean; force?: boolean } = {}) =>
    invoke<void>("run_scope", {
      scope,
      dry: !!opts.dry,
      force: !!opts.force,
    }),
  cancelRun: () => invoke<void>("cancel_run"),
  isRunning: () => invoke<boolean>("is_running"),

  onLog: (handler: (e: LogEvent) => void): Promise<UnlistenFn> =>
    listen<LogEvent>("log", (event) => handler(event.payload)),
  onFinished: (
    handler: (e: RunFinishedEvent) => void
  ): Promise<UnlistenFn> =>
    listen<RunFinishedEvent>("run-finished", (event) =>
      handler(event.payload)
    ),
};
