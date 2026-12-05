// Fork-only（相对上游 easytier-gui 的新增后端能力，结构调整 B 自 lib.rs 原样外置）：
// 经 SOCKS5 隧道访问电脑代理的通用 HTTP 通道（可中断 requestId）与 TCP 探活。

#[tauri::command]
pub async fn http_get(
    url: String,
    proxy: Option<String>,
    timeout_secs: Option<u64>,
) -> Result<String, String> {
    let mut builder = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(timeout_secs.unwrap_or(3)));
    if let Some(ref p) = proxy {
        builder =
            builder.proxy(reqwest::Proxy::all(p).map_err(|e| format!("Invalid proxy: {}", e))?);
    }
    let client = builder
        .build()
        .map_err(|e| format!("Failed to create client: {}", e))?;
    client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("HTTP request failed: {}", e))?
        .text()
        .await
        .map_err(|e| format!("Failed to read response: {}", e))
}

#[tauri::command]
pub async fn http_post(
    url: String,
    proxy: Option<String>,
    timeout_secs: Option<u64>,
) -> Result<String, String> {
    let mut builder = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(timeout_secs.unwrap_or(3)));
    if let Some(ref p) = proxy {
        builder =
            builder.proxy(reqwest::Proxy::all(p).map_err(|e| format!("Invalid proxy: {}", e))?);
    }
    let client = builder
        .build()
        .map_err(|e| format!("Failed to create client: {}", e))?;
    client
        .post(&url)
        .send()
        .await
        .map_err(|e| format!("HTTP request failed: {}", e))?
        .text()
        .await
        .map_err(|e| format!("Failed to read response: {}", e))
}

#[derive(serde::Serialize)]
pub struct HttpRequestResponse {
    pub status: u16,
    pub headers: std::collections::HashMap<String, String>,
    pub body: String,
}

/// Registry of in-flight cancellable HTTP requests, keyed by client-supplied
/// request id. Dropping the reqwest future aborts the underlying connection.
static HTTP_REQUEST_CANCELS: std::sync::OnceLock<
    std::sync::Mutex<std::collections::HashMap<String, tokio::sync::oneshot::Sender<()>>>,
> = std::sync::OnceLock::new();

pub fn http_cancel_registry()
-> &'static std::sync::Mutex<std::collections::HashMap<String, tokio::sync::oneshot::Sender<()>>> {
    HTTP_REQUEST_CANCELS.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

#[tauri::command]
pub async fn http_cancel(request_id: String) -> bool {
    let sender = http_cancel_registry()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&request_id);
    match sender {
        Some(sender) => sender.send(()).is_ok(),
        None => false,
    }
}

#[tauri::command]
pub async fn http_request(
    method: String,
    url: String,
    proxy: Option<String>,
    timeout_secs: Option<u64>,
    headers: Option<std::collections::HashMap<String, String>>,
    body: Option<String>,
    request_id: Option<String>,
) -> Result<HttpRequestResponse, String> {
    let Some(id) = request_id.filter(|value| !value.trim().is_empty()) else {
        return perform_http_request(method, url, proxy, timeout_secs, headers, body).await;
    };
    let (sender, receiver) = tokio::sync::oneshot::channel::<()>();
    http_cancel_registry()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(id.clone(), sender);
    let result = tokio::select! {
        outcome = perform_http_request(method, url, proxy, timeout_secs, headers, body) => outcome,
        _ = receiver => Err("HTTP request canceled".to_string()),
    };
    http_cancel_registry()
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .remove(&id);
    result
}

async fn perform_http_request(
    method: String,
    url: String,
    proxy: Option<String>,
    timeout_secs: Option<u64>,
    headers: Option<std::collections::HashMap<String, String>>,
    body: Option<String>,
) -> Result<HttpRequestResponse, String> {
    let method = reqwest::Method::from_bytes(method.as_bytes())
        .map_err(|e| format!("Invalid HTTP method: {}", e))?;
    let mut builder = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(timeout_secs.unwrap_or(10)));
    if let Some(ref p) = proxy {
        builder =
            builder.proxy(reqwest::Proxy::all(p).map_err(|e| format!("Invalid proxy: {}", e))?);
    }
    let client = builder
        .build()
        .map_err(|e| format!("Failed to create client: {}", e))?;

    let mut request = client.request(method, &url);
    if let Some(headers) = headers {
        for (name, value) in headers {
            let name = reqwest::header::HeaderName::from_bytes(name.as_bytes())
                .map_err(|e| format!("Invalid header name: {}", e))?;
            let value = reqwest::header::HeaderValue::from_str(&value)
                .map_err(|e| format!("Invalid header value for {}: {}", name, e))?;
            request = request.header(name, value);
        }
    }
    if let Some(body) = body {
        request = request.body(body);
    }

    let response = request
        .send()
        .await
        .map_err(|e| format!("HTTP request failed: {}", e))?;
    let status = response.status().as_u16();
    let response_headers = response
        .headers()
        .iter()
        .map(|(name, value)| {
            (
                name.as_str().to_string(),
                value.to_str().unwrap_or_default().to_string(),
            )
        })
        .collect();
    let body = response
        .text()
        .await
        .map_err(|e| format!("Failed to read response: {}", e))?;

    Ok(HttpRequestResponse {
        status,
        headers: response_headers,
        body,
    })
}

#[tauri::command]
pub async fn tcp_ping(host: String, port: u16) -> Result<String, String> {
    let addr = format!("{}:{}", host, port);
    let start = std::time::Instant::now();
    match tokio::time::timeout(
        std::time::Duration::from_secs(5),
        tokio::net::TcpStream::connect(&addr),
    )
    .await
    {
        Ok(Ok(_stream)) => {
            let ms = start.elapsed().as_millis();
            Ok(format!("OK {}ms", ms))
        }
        Ok(Err(e)) => Err(format!("TCP connect failed: {}", e)),
        Err(_) => Err("TCP connect timeout (5s)".to_string()),
    }
}
