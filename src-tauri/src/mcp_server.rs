use serde::Serialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutboundMcpStatus {
    pub running: bool,
    pub port: u16,
    pub endpoint: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct BridgeRequest {
    id: String,
    method: String,
    params: Value,
}

struct BridgeResponse {
    result: Option<Value>,
    error: Option<String>,
}

struct RunningServer {
    stop: Arc<AtomicBool>,
    port: u16,
}

pub struct McpBridgeState {
    pending: Arc<Mutex<HashMap<String, mpsc::Sender<BridgeResponse>>>>,
    running: Mutex<Option<RunningServer>>,
}

impl Default for McpBridgeState {
    fn default() -> Self {
        Self {
            pending: Arc::new(Mutex::new(HashMap::new())),
            running: Mutex::new(None),
        }
    }
}

impl McpBridgeState {
    fn stop_locked(&self, slot: &mut Option<RunningServer>) -> Option<u16> {
        if let Some(server) = slot.take() {
            server.stop.store(true, Ordering::SeqCst);
            Some(server.port)
        } else {
            None
        }
    }

    pub fn stop(&self) {
        if let Ok(mut slot) = self.running.lock() {
            if let Some(port) = self.stop_locked(&mut slot) {
                thread::sleep(Duration::from_millis(90));
                let _ = port;
            }
        }
    }

    pub fn status(&self, fallback_port: u16) -> OutboundMcpStatus {
        let running = self
            .running
            .lock()
            .ok()
            .and_then(|slot| slot.as_ref().map(|server| server.port));
        match running {
            Some(port) => OutboundMcpStatus {
                running: true,
                port,
                endpoint: format!("http://127.0.0.1:{port}/mcp"),
                error: None,
            },
            None => OutboundMcpStatus {
                running: false,
                port: fallback_port,
                endpoint: format!("http://127.0.0.1:{fallback_port}/mcp"),
                error: None,
            },
        }
    }

    pub fn restart(
        &self,
        app: AppHandle,
        enabled: bool,
        port: u16,
        token: String,
    ) -> OutboundMcpStatus {
        if let Ok(mut slot) = self.running.lock() {
            if self.stop_locked(&mut slot).is_some() {
                thread::sleep(Duration::from_millis(90));
            }
            if !enabled {
                return OutboundMcpStatus {
                    running: false,
                    port,
                    endpoint: format!("http://127.0.0.1:{port}/mcp"),
                    error: None,
                };
            }
            let listener = match TcpListener::bind(("127.0.0.1", port)) {
                Ok(listener) => listener,
                Err(error) => {
                    return OutboundMcpStatus {
                        running: false,
                        port,
                        endpoint: format!("http://127.0.0.1:{port}/mcp"),
                        error: Some(format!(
                            "无法监听 127.0.0.1:{port}：{error}。请更换端口后重试。"
                        )),
                    };
                }
            };
            if let Err(error) = listener.set_nonblocking(true) {
                return OutboundMcpStatus {
                    running: false,
                    port,
                    endpoint: format!("http://127.0.0.1:{port}/mcp"),
                    error: Some(format!("初始化 MCP 监听失败：{error}")),
                };
            }
            let stop = Arc::new(AtomicBool::new(false));
            let pending = Arc::clone(&self.pending);
            let thread_stop = Arc::clone(&stop);
            let server_app = app.clone();
            let server_token = token.trim().to_string();
            thread::Builder::new()
                .name("maque-outbound-mcp".to_string())
                .spawn(move || {
                    while !thread_stop.load(Ordering::SeqCst) {
                        match listener.accept() {
                            Ok((stream, _addr)) => {
                                let app = server_app.clone();
                                let pending = Arc::clone(&pending);
                                let token = server_token.clone();
                                thread::spawn(move || {
                                    let _ = handle_connection(stream, app, pending, &token);
                                });
                            }
                            Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                                thread::sleep(Duration::from_millis(25));
                            }
                            Err(_) => {
                                thread::sleep(Duration::from_millis(60));
                            }
                        }
                    }
                })
                .ok();
            *slot = Some(RunningServer { stop, port });
        }
        self.status(port)
    }
}

impl Drop for McpBridgeState {
    fn drop(&mut self) {
        self.stop();
    }
}

fn header_value<'a>(headers: &'a str, name: &str) -> Option<&'a str> {
    headers.lines().skip(1).find_map(|line| {
        let (key, value) = line.split_once(':')?;
        if key.trim().eq_ignore_ascii_case(name) {
            Some(value.trim())
        } else {
            None
        }
    })
}

fn write_http(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    body: &[u8],
    extra_headers: &str,
) -> std::io::Result<()> {
    let headers = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Headers: Content-Type, Authorization, MCP-Protocol-Version, Mcp-Session-Id\r\nAccess-Control-Allow-Methods: POST, GET, OPTIONS\r\nConnection: close\r\n{extra_headers}\r\n",
        body.len()
    );
    stream.write_all(headers.as_bytes())?;
    stream.write_all(body)?;
    stream.flush()
}

fn rpc_error(id: Value, code: i64, message: &str) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": { "code": code, "message": message }
    })
}

fn bridge_call(
    app: &AppHandle,
    pending: &Arc<Mutex<HashMap<String, mpsc::Sender<BridgeResponse>>>>,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    let internal_id = uuid::Uuid::new_v4().to_string();
    let (tx, rx) = mpsc::channel::<BridgeResponse>();
    {
        let mut map = pending
            .lock()
            .map_err(|_| "MCP 桥接状态已损坏".to_string())?;
        map.insert(internal_id.clone(), tx);
    }
    let request = BridgeRequest {
        id: internal_id.clone(),
        method: method.to_string(),
        params,
    };
    if let Err(error) = app.emit("maque-mcp-bridge-request", &request) {
        if let Ok(mut map) = pending.lock() {
            map.remove(&internal_id);
        }
        return Err(format!("无法发送到麻雀前端：{error}"));
    }
    match rx.recv_timeout(Duration::from_secs(90)) {
        Ok(response) => {
            if let Some(error) = response.error {
                Err(error)
            } else {
                Ok(response.result.unwrap_or(Value::Null))
            }
        }
        Err(_) => {
            if let Ok(mut map) = pending.lock() {
                map.remove(&internal_id);
            }
            Err("MCP 能力执行超时或麻雀窗口未响应".to_string())
        }
    }
}

fn process_rpc(
    app: &AppHandle,
    pending: &Arc<Mutex<HashMap<String, mpsc::Sender<BridgeResponse>>>>,
    payload: Value,
) -> Option<Value> {
    let object = payload.as_object()?;
    let id = object.get("id").cloned();
    let method = object
        .get("method")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let params = object.get("params").cloned().unwrap_or(Value::Null);
    let response_id = id.clone().unwrap_or(Value::Null);
    if id.is_none() {
        // JSON-RPC notifications (for example notifications/initialized) do not return a body.
        return None;
    }
    if method.is_empty() {
        return Some(rpc_error(response_id, -32600, "Invalid Request"));
    }
    match bridge_call(app, pending, &method, params) {
        Ok(result) => Some(json!({
            "jsonrpc": "2.0",
            "id": response_id,
            "result": result
        })),
        Err(message) => Some(rpc_error(response_id, -32000, &message)),
    }
}

fn handle_connection(
    mut stream: TcpStream,
    app: AppHandle,
    pending: Arc<Mutex<HashMap<String, mpsc::Sender<BridgeResponse>>>>,
    token: &str,
) -> std::io::Result<()> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(15)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(15)));
    let mut buffer = Vec::with_capacity(4096);
    let mut temp = [0_u8; 4096];
    let header_end;
    loop {
        let read = stream.read(&mut temp)?;
        if read == 0 {
            return Ok(());
        }
        buffer.extend_from_slice(&temp[..read]);
        if buffer.len() > 32 * 1024 && !buffer.windows(4).any(|w| w == b"\r\n\r\n") {
            write_http(
                &mut stream,
                "431 Request Header Fields Too Large",
                "application/json",
                br#"{"error":"headers too large"}"#,
                "",
            )?;
            return Ok(());
        }
        if let Some(index) = buffer.windows(4).position(|w| w == b"\r\n\r\n") {
            header_end = index + 4;
            break;
        }
    }
    let head = String::from_utf8_lossy(&buffer[..header_end]).to_string();
    let mut request_line = head.lines().next().unwrap_or("").split_whitespace();
    let method = request_line.next().unwrap_or("");
    let path = request_line.next().unwrap_or("/");
    let content_length = header_value(&head, "content-length")
        .and_then(|value| value.parse::<usize>().ok())
        .unwrap_or(0);
    if content_length > 2 * 1024 * 1024 {
        write_http(
            &mut stream,
            "413 Payload Too Large",
            "application/json",
            br#"{"error":"payload too large"}"#,
            "",
        )?;
        return Ok(());
    }
    while buffer.len() < header_end + content_length {
        let read = stream.read(&mut temp)?;
        if read == 0 {
            break;
        }
        buffer.extend_from_slice(&temp[..read]);
    }
    if method == "OPTIONS" {
        return write_http(&mut stream, "204 No Content", "text/plain", b"", "");
    }
    if method == "GET" && path.starts_with("/health") {
        return write_http(
            &mut stream,
            "200 OK",
            "application/json",
            br#"{"ok":true,"service":"maque-mcp"}"#,
            "",
        );
    }
    if method != "POST" || !(path == "/mcp" || path.starts_with("/mcp?") || path == "/") {
        return write_http(
            &mut stream,
            "404 Not Found",
            "application/json",
            br#"{"error":"POST /mcp is the MCP endpoint"}"#,
            "",
        );
    }
    if !token.is_empty() {
        let authorization = header_value(&head, "authorization")
            .or_else(|| header_value(&head, "x-maque-token"))
            .unwrap_or("");
        let expected = format!("Bearer {token}");
        let accepted = authorization == expected
            || authorization == token
            || header_value(&head, "x-maque-token") == Some(token);
        if !accepted {
            return write_http(
                &mut stream,
                "401 Unauthorized",
                "application/json",
                br#"{"error":"unauthorized: provide Authorization: Bearer <token>"}"#,
                "WWW-Authenticate: Bearer\r\n",
            );
        }
    }
    let body_bytes = &buffer[header_end..buffer.len().min(header_end + content_length)];
    let payload: Value = match serde_json::from_slice(body_bytes) {
        Ok(value) => value,
        Err(_) => {
            return write_http(
                &mut stream,
                "400 Bad Request",
                "application/json",
                br#"{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}"#,
                "",
            );
        }
    };
    if let Some(array) = payload.as_array() {
        let responses: Vec<Value> = array
            .iter()
            .filter_map(|item| process_rpc(&app, &pending, item.clone()))
            .collect();
        if responses.is_empty() {
            return write_http(&mut stream, "202 Accepted", "application/json", b"", "");
        }
        let body = serde_json::to_vec(&responses).unwrap_or_else(|_| b"[]".to_vec());
        return write_http(&mut stream, "200 OK", "application/json", &body, "");
    }
    match process_rpc(&app, &pending, payload) {
        Some(response) => {
            let body = serde_json::to_vec(&response).unwrap_or_else(|_| b"{}".to_vec());
            write_http(&mut stream, "200 OK", "application/json", &body, "")
        }
        None => write_http(&mut stream, "202 Accepted", "application/json", b"", ""),
    }
}

#[tauri::command]
pub fn outbound_mcp_restart(
    app: AppHandle,
    state: State<'_, McpBridgeState>,
    enabled: bool,
    port: u16,
    token: String,
) -> OutboundMcpStatus {
    let port = if port < 1024 { 37821 } else { port };
    state.restart(app, enabled, port, token)
}

#[tauri::command]
pub fn outbound_mcp_status(
    state: State<'_, McpBridgeState>,
    port: Option<u16>,
) -> OutboundMcpStatus {
    state.status(port.unwrap_or(37821))
}

#[tauri::command]
pub fn mcp_bridge_respond(
    state: State<'_, McpBridgeState>,
    id: String,
    result: Option<Value>,
    error: Option<String>,
) -> Result<(), String> {
    let sender = state
        .pending
        .lock()
        .map_err(|_| "MCP bridge lock poisoned".to_string())?
        .remove(&id);
    if let Some(sender) = sender {
        let _ = sender.send(BridgeResponse { result, error });
    }
    Ok(())
}
