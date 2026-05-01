use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;
use tauri::{Emitter, Manager, State};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::Mutex;

#[derive(Debug, Default)]
pub struct AppState {
    pub running: Arc<Mutex<bool>>,
    pub child_id: Arc<Mutex<Option<u32>>>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct EnvConfig {
    pub site_name: String,
    pub wp_base_url: String,
    pub source_lang: String,
    pub target_lang: String,
    pub translate_backend: String,
    pub deepl_api_key_set: bool,
    pub mymemory_email: String,
    pub libretranslate_url: String,
}

#[derive(Debug, Serialize, Clone)]
pub struct ManifestStats {
    pub total_entries: usize,
    pub by_type: HashMap<String, usize>,
    pub last_run: Option<String>,
}

#[derive(Debug, Serialize, Clone)]
pub struct LogEvent {
    pub level: String,
    pub message: String,
    pub timestamp: String,
}

fn cli_root() -> PathBuf {
    // 1) Explicit override via env var
    if let Ok(custom) = std::env::var("WP_TRANSLATOR_PATH") {
        let p = PathBuf::from(custom);
        if p.join("src").join("index.js").exists() {
            return p;
        }
    }

    // 2) Walk up from the executable, searching every parent for a
    //    sibling/child directory named "wp-translator" with src/index.js.
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|x| x.to_path_buf()));
    let cwd = std::env::current_dir().ok();

    for start in [exe_dir, cwd].into_iter().flatten() {
        let mut cur: Option<&std::path::Path> = Some(&start);
        while let Some(dir) = cur {
            // sibling directory pattern (e.g. .../wp-translator-dashboard sibling of .../wp-translator)
            let candidate = dir.join("wp-translator");
            if candidate.join("src").join("index.js").exists() {
                return candidate;
            }
            // direct hit (in case current dir IS the project root containing both)
            if dir.join("src").join("index.js").exists()
                && dir.file_name().map(|n| n == "wp-translator").unwrap_or(false)
            {
                return dir.to_path_buf();
            }
            cur = dir.parent();
        }
    }

    // 3) Last resort — return a path that won't exist; calls will fail with a clear message.
    PathBuf::from("wp-translator")
}

#[tauri::command]
async fn read_env() -> Result<EnvConfig, String> {
    let env_path = cli_root().join(".env");
    let content = std::fs::read_to_string(&env_path)
        .map_err(|e| format!("Failed to read .env at {:?}: {}", env_path, e))?;

    let mut map: HashMap<String, String> = HashMap::new();
    for line in content.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = line.split_once('=') {
            map.insert(k.trim().to_string(), v.trim().to_string());
        }
    }

    Ok(EnvConfig {
        site_name: map.get("SITE_NAME").cloned().unwrap_or_default(),
        wp_base_url: map.get("WP_BASE_URL").cloned().unwrap_or_default(),
        source_lang: map.get("SOURCE_LANG").cloned().unwrap_or_default(),
        target_lang: map.get("TARGET_LANG").cloned().unwrap_or_default(),
        translate_backend: map
            .get("TRANSLATE_BACKEND")
            .cloned()
            .unwrap_or_else(|| "deepl".to_string()),
        deepl_api_key_set: map
            .get("DEEPL_API_KEY")
            .map(|v| !v.is_empty())
            .unwrap_or(false),
        mymemory_email: map.get("MYMEMORY_EMAIL").cloned().unwrap_or_default(),
        libretranslate_url: map.get("LIBRETRANSLATE_URL").cloned().unwrap_or_default(),
    })
}

#[tauri::command]
async fn read_manifest() -> Result<ManifestStats, String> {
    let env_path = cli_root().join(".env");
    let content = std::fs::read_to_string(&env_path).unwrap_or_default();
    let site_name = content
        .lines()
        .find_map(|l| l.trim().strip_prefix("SITE_NAME="))
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| "site".to_string());

    let manifest_path = cli_root()
        .join("logs")
        .join("manifest")
        .join(format!("{}.json", site_name));

    if !manifest_path.exists() {
        return Ok(ManifestStats {
            total_entries: 0,
            by_type: HashMap::new(),
            last_run: None,
        });
    }

    let raw = std::fs::read_to_string(&manifest_path)
        .map_err(|e| format!("Failed to read manifest: {}", e))?;
    let json: serde_json::Value =
        serde_json::from_str(&raw).map_err(|e| format!("Invalid manifest JSON: {}", e))?;

    let mut by_type: HashMap<String, usize> = HashMap::new();
    let mut last_run: Option<String> = None;

    if let Some(obj) = json.as_object() {
        for (k, v) in obj {
            let prefix = k.split(':').next().unwrap_or("unknown").to_string();
            *by_type.entry(prefix).or_insert(0) += 1;
            if let Some(ts) = v.get("lastRunISO").and_then(|x| x.as_str()) {
                if last_run.as_deref().map(|x| x < ts).unwrap_or(true) {
                    last_run = Some(ts.to_string());
                }
            }
        }
    }

    Ok(ManifestStats {
        total_entries: json.as_object().map(|o| o.len()).unwrap_or(0),
        by_type,
        last_run,
    })
}

#[tauri::command]
async fn run_scope(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    scope: String,
    dry: bool,
    force: bool,
) -> Result<(), String> {
    {
        let running = state.running.lock().await;
        if *running {
            return Err("A translation run is already in progress".into());
        }
    }

    let root = cli_root();
    if !root.join("src").join("index.js").exists() {
        return Err(format!(
            "wp-translator CLI not found. Looked at: {}. Set WP_TRANSLATOR_PATH env var to override.",
            root.display()
        ));
    }

    let mut args = vec![
        "src/index.js".to_string(),
        format!("--scope={}", scope),
    ];
    if dry {
        args.push("--dry".into());
    }
    if force {
        args.push("--force".into());
    }

    let mut cmd = Command::new("node");
    cmd.args(&args)
        .current_dir(&root)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    let mut child = cmd.spawn().map_err(|e| {
        format!(
            "Failed to spawn node (cwd={}): {}. Is Node.js installed and on PATH?",
            root.display(),
            e
        )
    })?;

    // Spawn succeeded — now mark running.
    *state.running.lock().await = true;
    if let Some(id) = child.id() {
        *state.child_id.lock().await = Some(id);
    }
    let _ = app.emit(
        "log",
        LogEvent {
            level: "info".into(),
            message: format!("[dashboard] starting: node src/index.js --scope={}{}{} (cwd={})",
                scope,
                if dry { " --dry" } else { "" },
                if force { " --force" } else { "" },
                root.display()),
            timestamp: chrono_now(),
        },
    );

    let stdout = child.stdout.take().ok_or("no stdout")?;
    let stderr = child.stderr.take().ok_or("no stderr")?;
    let app_out = app.clone();
    let app_err = app.clone();

    tokio::spawn(async move {
        let mut reader = BufReader::new(stdout).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            let level = if line.contains("[ERROR]") {
                "error"
            } else if line.contains("[WARN]") {
                "warn"
            } else {
                "info"
            };
            let _ = app_out.emit(
                "log",
                LogEvent {
                    level: level.into(),
                    message: line,
                    timestamp: chrono_now(),
                },
            );
        }
    });

    tokio::spawn(async move {
        let mut reader = BufReader::new(stderr).lines();
        while let Ok(Some(line)) = reader.next_line().await {
            let _ = app_err.emit(
                "log",
                LogEvent {
                    level: "error".into(),
                    message: line,
                    timestamp: chrono_now(),
                },
            );
        }
    });

    let app_done = app.clone();
    let running = state.running.clone();
    let child_id = state.child_id.clone();

    tokio::spawn(async move {
        let status = child.wait().await;
        *running.lock().await = false;
        *child_id.lock().await = None;
        let code = status.ok().and_then(|s| s.code()).unwrap_or(-1);
        let _ = app_done.emit(
            "run-finished",
            serde_json::json!({ "exit_code": code, "scope": scope }),
        );
    });

    Ok(())
}

#[tauri::command]
async fn cancel_run(state: State<'_, AppState>) -> Result<(), String> {
    let pid = *state.child_id.lock().await;
    if let Some(id) = pid {
        #[cfg(windows)]
        {
            std::process::Command::new("taskkill")
                .args(["/F", "/T", "/PID", &id.to_string()])
                .output()
                .map_err(|e| e.to_string())?;
        }
        #[cfg(not(windows))]
        {
            std::process::Command::new("kill")
                .args(["-9", &id.to_string()])
                .output()
                .map_err(|e| e.to_string())?;
        }
    }
    *state.running.lock().await = false;
    *state.child_id.lock().await = None;
    Ok(())
}

#[tauri::command]
async fn is_running(state: State<'_, AppState>) -> Result<bool, String> {
    Ok(*state.running.lock().await)
}

fn chrono_now() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let secs = now.as_secs();
    let h = (secs / 3600) % 24;
    let m = (secs / 60) % 60;
    let s = secs % 60;
    format!("{:02}:{:02}:{:02}", h, m, s)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            read_env,
            read_manifest,
            run_scope,
            cancel_run,
            is_running
        ])
        .setup(|app| {
            #[cfg(debug_assertions)]
            if let Some(window) = app.get_webview_window("main") {
                window.open_devtools();
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
