use portable_pty::{CommandBuilder, NativePtySystem, PtySize, PtySystem};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::Arc;
use tauri::{Emitter, State};
use tokio::sync::Mutex;
#[cfg(unix)]
use std::os::unix::fs::PermissionsExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerConfig {
    pub id: String,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    #[serde(rename = "keyPath")]
    pub key_path: Option<String>,
    #[serde(rename = "bastionHost")]
    pub bastion_host: Option<String>,
    #[serde(rename = "bastionPort")]
    pub bastion_port: Option<u16>,
    #[serde(rename = "bastionUsername")]
    pub bastion_username: Option<String>,
    #[serde(rename = "bastionKeyPath")]
    pub bastion_key_path: Option<String>,
}

pub struct TerminalSession {
    pub master: Box<dyn portable_pty::MasterPty + Send>,
    pub writer: Box<dyn Write + Send>,
}

unsafe impl Send for TerminalSession {}
unsafe impl Sync for TerminalSession {}

pub struct AppState {
    pub sessions: Arc<Mutex<HashMap<String, TerminalSession>>>,
    pub servers: Arc<Mutex<HashMap<String, ServerConfig>>>,
}

// Expand ~ in paths to home directory
fn expand_path(path: &str) -> String {
    if path.starts_with("~/") {
        if let Ok(home) = std::env::var("HOME") {
            return path.replacen("~", &home, 1);
        }
    }
    path.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PemKeyValidationResult {
    pub is_valid: bool,
    pub exists: bool,
    pub has_valid_permissions: Option<bool>, // None on Windows or if check fails
    pub is_valid_format: bool,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

/// Internal validation function (not exposed as Tauri command)
async fn validate_pem_key_internal(expanded_path: &str) -> PemKeyValidationResult {
    let path = std::path::Path::new(expanded_path);
    let mut result = PemKeyValidationResult {
        is_valid: true,
        exists: false,
        has_valid_permissions: None,
        is_valid_format: false,
        errors: Vec::new(),
        warnings: Vec::new(),
    };

    // Check if file exists
    if !path.exists() {
        result.is_valid = false;
        result.errors.push(format!("PEM key file does not exist: {}", expanded_path));
        return result;
    }
    result.exists = true;

    // Check if it's a file (not a directory)
    if !path.is_file() {
        result.is_valid = false;
        result.errors.push(format!("Path is not a file: {}", expanded_path));
        return result;
    }

    // Check file permissions (Unix only)
    #[cfg(unix)]
    {
        match std::fs::metadata(&path) {
            Ok(metadata) => {
                let permissions = metadata.permissions();
                let mode = permissions.mode();
                // Check if permissions are 600 (0o600 = 384 in decimal)
                // Allow 400 (0o400 = 256) as well, which is also secure
                let file_mode = mode & 0o777;
                if file_mode != 0o600 && file_mode != 0o400 {
                    result.warnings.push(format!(
                        "File permissions are {:o}, recommended: 600 (rw-------) or 400 (r--------) for security",
                        file_mode
                    ));
                    result.has_valid_permissions = Some(false);
                } else {
                    result.has_valid_permissions = Some(true);
                }
            }
            Err(e) => {
                result.warnings.push(format!("Could not check file permissions: {}", e));
            }
        }
    }

    #[cfg(not(unix))]
    {
        // On Windows, file permissions work differently
        // We can't easily check Unix-style permissions, so we skip this check
        result.has_valid_permissions = None;
    }

    // Validate PEM format by checking file content
    match std::fs::read_to_string(&path) {
        Ok(content) => {
            // Check for PEM key markers
            let has_begin = content.contains("-----BEGIN") || content.contains("----- BEGIN");
            let has_end = content.contains("-----END") || content.contains("----- END");
            
            if has_begin && has_end {
                // Additional check: verify it's a valid key type
                let is_rsa = content.contains("RSA PRIVATE KEY") || content.contains("RSA PUBLIC KEY");
                let is_ec = content.contains("EC PRIVATE KEY") || content.contains("EC PUBLIC KEY");
                let is_ed25519 = content.contains("OPENSSH PRIVATE KEY") || content.contains("ED25519");
                let is_public = content.contains("PUBLIC KEY");
                
                if is_rsa || is_ec || is_ed25519 || is_public {
                    result.is_valid_format = true;
                } else {
                    result.is_valid_format = false;
                    result.errors.push("File contains BEGIN/END markers but key type is unrecognized".to_string());
                    result.is_valid = false;
                }
            } else {
                result.is_valid_format = false;
                result.errors.push("File does not appear to be a valid PEM key (missing BEGIN/END markers)".to_string());
                result.is_valid = false;
            }
        }
        Err(e) => {
            result.is_valid = false;
            result.errors.push(format!("Could not read file: {}", e));
        }
    }

    result
}

/// Validate PEM key file: existence, permissions, and format
#[tauri::command]
async fn validate_pem_key(key_path: String) -> Result<PemKeyValidationResult, String> {
    let expanded_path = expand_path(&key_path);
    Ok(validate_pem_key_internal(&expanded_path).await)
}

#[tauri::command]
async fn create_terminal_session(
    session_id: String,
    server: ServerConfig,
    state: State<'_, AppState>,
    app: tauri::AppHandle,
) -> Result<(), String> {
    let mut server = server;
    if let Some(ref key_path) = server.key_path {
        let expanded = expand_path(key_path);
        // Validate key before using it
        let validation = validate_pem_key_internal(&expanded).await;
        if !validation.exists {
            return Err(format!("PEM key file does not exist: {}", expanded));
        }
        if !validation.is_valid_format {
            return Err(format!(
                "Invalid PEM key format: {}. Errors: {}",
                expanded,
                validation.errors.join(", ")
            ));
        }
        if let Some(has_valid_perms) = validation.has_valid_permissions {
            if !has_valid_perms && !validation.warnings.is_empty() {
                // Log warning but don't block connection
                eprintln!("Warning: {}", validation.warnings.join(", "));
            }
        }
        server.key_path = Some(expanded);
    }
    if let Some(ref bastion_key_path) = server.bastion_key_path {
        let expanded = expand_path(bastion_key_path);
        // Validate bastion key before using it
        let validation = validate_pem_key_internal(&expanded).await;
        if !validation.exists {
            return Err(format!("Bastion PEM key file does not exist: {}", expanded));
        }
        if !validation.is_valid_format {
            return Err(format!(
                "Invalid bastion PEM key format: {}. Errors: {}",
                expanded,
                validation.errors.join(", ")
            ));
        }
        if let Some(has_valid_perms) = validation.has_valid_permissions {
            if !has_valid_perms && !validation.warnings.is_empty() {
                // Log warning but don't block connection
                eprintln!("Warning: {}", validation.warnings.join(", "));
            }
        }
        server.bastion_key_path = Some(expanded);
    }

    // Create PTY
    let pty_system = NativePtySystem::default();
    let pty_pair = pty_system
        .openpty(PtySize {
            rows: 24,
            cols: 80,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| format!("Failed to create PTY: {}", e))?;

    // Build SSH command
    let mut cmd = CommandBuilder::new("ssh");

    // Add SSH options
    cmd.arg("-o");
    cmd.arg("StrictHostKeyChecking=no");
    cmd.arg("-o");
    cmd.arg("UserKnownHostsFile=/dev/null");

    // Handle Bastion (Jump Host) connection - Sequential approach
    // Step 1: Connect to bastion, Step 2: From bastion, connect to final server
    if let (Some(bastion_host), Some(bastion_username)) =
        (&server.bastion_host, &server.bastion_username)
    {
        let bastion_port = server.bastion_port.unwrap_or(22);
        
        // Step 1: Build bastion connection command
        // Add bastion key if specified
        if let Some(bastion_key) = &server.bastion_key_path {
            cmd.arg("-i");
            cmd.arg(bastion_key);
        }
        
        // Add SSH options for bastion connection
        cmd.arg("-o");
        cmd.arg("StrictHostKeyChecking=no");
        cmd.arg("-o");
        cmd.arg("UserKnownHostsFile=/dev/null");
        
        // Add bastion port if not default
        if bastion_port != 22 {
            cmd.arg("-p");
            cmd.arg(bastion_port.to_string());
        }
        
        // Build bastion connection string
        let bastion_conn = format!("{}@{}", bastion_username, bastion_host);
        cmd.arg(&bastion_conn);
        
        // Step 2: Build final server connection command to execute on bastion
        // Use -t to allocate a pseudo-terminal for the nested SSH session
        cmd.arg("-t");
        
        let mut final_ssh_cmd = String::from("ssh");
        
        // Add SSH options for final server connection
        final_ssh_cmd.push_str(" -o StrictHostKeyChecking=no");
        final_ssh_cmd.push_str(" -o UserKnownHostsFile=/dev/null");
        
        // Add target server key if specified (optional)
        if let Some(key_path) = &server.key_path {
            final_ssh_cmd.push_str(&format!(" -i {}", key_path));
        }
        
        // Add target host port if not default
        if server.port != 22 {
            final_ssh_cmd.push_str(&format!(" -p {}", server.port));
        }
        
        // Build final server connection string
        let final_username = if server.username.is_empty() {
            bastion_username.as_str()
        } else {
            &server.username
        };
        final_ssh_cmd.push_str(&format!(" {}@{}", final_username, server.host));
        
        // Execute the final SSH command on the bastion
        cmd.arg(&final_ssh_cmd);
    } else {
        // Direct connection - use key_path
        if let Some(key_path) = &server.key_path {
            cmd.arg("-i");
            cmd.arg(key_path);
        }
    }

    // Add target host port (only if not default)
    if server.port != 22 {
        cmd.arg("-p");
        cmd.arg(server.port.to_string());
    }

    // Add target host
    // If using bastion, use bastion username for final server if final server username is not explicitly set
    // This matches the scenario where you ssh to private IP directly after connecting through bastion
    let final_username = if server.bastion_host.is_some() && server.bastion_username.is_some() {
        // If username is empty or same as bastion, use bastion username
        if server.username.is_empty() {
            server.bastion_username.as_ref().unwrap()
        } else {
            &server.username
        }
    } else {
        &server.username
    };
    
    cmd.arg(format!("{}@{}", final_username, server.host));

    // Spawn the command
    let _child = pty_pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("Failed to spawn SSH: {}", e))?;

    let mut reader = pty_pair
        .master
        .try_clone_reader()
        .map_err(|e| format!("Failed to clone reader: {}", e))?;

    let writer = pty_pair
        .master
        .take_writer()
        .map_err(|e| format!("Failed to get writer: {}", e))?;

    // Store session
    let session = TerminalSession {
        master: pty_pair.master,
        writer,
    };

    state.sessions.lock().await.insert(session_id.clone(), session);

    // Spawn reader thread
    let app_clone = app.clone();
    let session_id_clone = session_id.clone();

    tokio::spawn(async move {
        let mut buffer = [0u8; 8192];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) => break, // EOF
                Ok(n) => {
                    let output = String::from_utf8_lossy(&buffer[..n]).to_string();
                    let _ = app_clone.emit(&format!("terminal-output-{}", session_id_clone), output);
                }
                Err(e) => {
                    eprintln!("Read error: {}", e);
                    break;
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
async fn write_to_terminal(
    session_id: String,
    data: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut sessions = state.sessions.lock().await;

    if let Some(session) = sessions.get_mut(&session_id) {
        session
            .writer
            .write_all(data.as_bytes())
            .map_err(|e| format!("Write error: {}", e))?;
        session
            .writer
            .flush()
            .map_err(|e| format!("Flush error: {}", e))?;
        Ok(())
    } else {
        Err("Session not found".to_string())
    }
}

#[tauri::command]
async fn resize_terminal(
    session_id: String,
    rows: u16,
    cols: u16,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let sessions = state.sessions.lock().await;

    if let Some(session) = sessions.get(&session_id) {
        session
            .master
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| format!("Resize error: {}", e))?;
        Ok(())
    } else {
        Err("Session not found".to_string())
    }
}

#[tauri::command]
async fn close_terminal_session(
    session_id: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    state.sessions.lock().await.remove(&session_id);
    Ok(())
}

#[tauri::command]
async fn test_ssh_connection(
    host: String,
    port: u16,
    username: String,
    key_path: Option<String>,
    bastion_host: Option<String>,
    bastion_port: Option<u16>,
    bastion_username: Option<String>,
    bastion_key_path: Option<String>,
) -> Result<String, String> {
    use std::process::Command;

    // Validate keys before testing connection
    if let Some(ref key) = key_path {
        let expanded = expand_path(key);
        let validation = validate_pem_key_internal(&expanded).await;
        if !validation.exists {
            return Err(format!("PEM key file does not exist: {}", expanded));
        }
        if !validation.is_valid_format {
            return Err(format!(
                "Invalid PEM key format: {}. Errors: {}",
                expanded,
                validation.errors.join(", ")
            ));
        }
    }

    if let Some(ref bastion_key) = bastion_key_path {
        let expanded = expand_path(bastion_key);
        let validation = validate_pem_key_internal(&expanded).await;
        if !validation.exists {
            return Err(format!("Bastion PEM key file does not exist: {}", expanded));
        }
        if !validation.is_valid_format {
            return Err(format!(
                "Invalid bastion PEM key format: {}. Errors: {}",
                expanded,
                validation.errors.join(", ")
            ));
        }
    }

    // Build SSH command
    let mut cmd = Command::new("ssh");
    
    // Add SSH options for testing
    cmd.arg("-o");
    cmd.arg("StrictHostKeyChecking=no");
    cmd.arg("-o");
    cmd.arg("UserKnownHostsFile=/dev/null");
    cmd.arg("-o");
    cmd.arg("ConnectTimeout=5");
    cmd.arg("-o");
    cmd.arg("BatchMode=yes");
    cmd.arg("-o");
    cmd.arg("PasswordAuthentication=no");

    // Handle Bastion (Jump Host) connection - Sequential approach
    // Step 1: Connect to bastion, Step 2: From bastion, connect to final server
    if let (Some(bastion_host), Some(bastion_username)) = (bastion_host, bastion_username) {
        let bastion_port = bastion_port.unwrap_or(22);
        
        // Step 1: Build bastion connection command
        // Add bastion key if specified
        if let Some(bastion_key) = bastion_key_path {
            cmd.arg("-i");
            cmd.arg(expand_path(&bastion_key));
        }
        
        // Add bastion port if not default
        if bastion_port != 22 {
            cmd.arg("-p");
            cmd.arg(bastion_port.to_string());
        }
        
        // Build bastion connection string
        let bastion_conn = format!("{}@{}", bastion_username, bastion_host);
        cmd.arg(&bastion_conn);
        
        // Step 2: Build final server connection command to execute on bastion
        let mut final_ssh_cmd = String::from("ssh");
        
        // Add SSH options for final server connection
        final_ssh_cmd.push_str(" -o StrictHostKeyChecking=no");
        final_ssh_cmd.push_str(" -o UserKnownHostsFile=/dev/null");
        final_ssh_cmd.push_str(" -o ConnectTimeout=5");
        final_ssh_cmd.push_str(" -o BatchMode=yes");
        final_ssh_cmd.push_str(" -o PasswordAuthentication=no");
        
        // Add target server key if specified (optional)
        if let Some(key_path) = key_path {
            final_ssh_cmd.push_str(&format!(" -i {}", expand_path(&key_path)));
        }
        
        // Add target host port if not default
        if port != 22 {
            final_ssh_cmd.push_str(&format!(" -p {}", port));
        }
        
        // Build final server connection string with test command
        final_ssh_cmd.push_str(&format!(" {}@{}", username, host));
        final_ssh_cmd.push_str(" echo 'Connection successful'");
        
        // Execute the final SSH command on the bastion
        cmd.arg(&final_ssh_cmd);
    } else {
        // Direct connection - use key_path
        if let Some(key_path) = key_path {
            cmd.arg("-i");
            cmd.arg(expand_path(&key_path));
        }

        // Add target host port (only if not default)
        if port != 22 {
            cmd.arg("-p");
            cmd.arg(port.to_string());
        }

        // Add target host with a simple command to test connection
        cmd.arg(format!("{}@{}", username, host));
        cmd.arg("echo 'Connection successful'");
    }

    // Execute command with timeout
    let output_result = tokio::task::spawn_blocking(move || {
        cmd.output()
    })
    .await
    .map_err(|e| format!("Failed to execute SSH test: {}", e))?;

    let output = output_result.map_err(|e| format!("Failed to run SSH command: {}", e))?;

    if output.status.success() {
        let stdout = String::from_utf8_lossy(&output.stdout);
        Ok(format!("Connection successful: {}", stdout.trim()))
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr);
        Err(format!("Connection failed: {}", stderr.trim()))
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState {
        sessions: Arc::new(Mutex::new(HashMap::new())),
        servers: Arc::new(Mutex::new(HashMap::new())),
    };

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            create_terminal_session,
            write_to_terminal,
            resize_terminal,
            close_terminal_session,
            test_ssh_connection,
            validate_pem_key,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
