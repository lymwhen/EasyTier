// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "android")]
mod android_management;
mod elevate;

#[cfg(target_os = "linux")]
mod linux_tray;

use anyhow::Context;
use bytes::Bytes;
#[cfg(target_os = "android")]
use easytier::instance::factory::subscribe_native_instance_event;
#[cfg(any(target_os = "android", target_os = "ios"))]
use easytier::instance::factory::{
    attach_mobile_tun_fd, get_mobile_tun_config as native_mobile_tun_config,
};
use easytier::proto::api::config::{ConfigPatchAction, VpnPortalClientPatch};
use easytier::proto::api::instance::{
    GetVpnPortalInfoRequest, InstanceIdentifier, VpnPortalInfo, VpnPortalRpc,
    VpnPortalRpcClientFactory, instance_identifier,
};
use easytier::proto::api::manage::{
    CollectNetworkInfoResponse, ValidateConfigResponse, VpnPortalClientConfig,
};
use easytier::proto::rpc_types::controller::BaseController;
use easytier::web_client::{self, WebClient};
use easytier::{
    common::config::{NetworkConfig, NetworkConfigExt},
    common::{
        config::{ConfigLoader, FileLoggerConfig, LoggingConfig, TomlConfigLoader},
        log,
    },
    instance::factory::{MobileTunConfig, NativeInstanceManager, native_instance_manager},
    proto::rpc::standalone::{runtime_rpc_dialer, runtime_rpc_listener},
    rpc_service::ApiRpcServer,
    utils::panic::setup_panic_handler,
};
use easytier_core::management::application_client::{ManagementStatus, OperationOutcome};
use easytier_core::management::remote_client::{
    GetNetworkMetasResponse, ListNetworkInstanceIdsJsonResp, RemoteClientManager,
};
use easytier_core::{
    connectivity::protocol::raw::TunnelDialer as _, socket::SocketListener, tunnel::Tunnel,
};
use http_body_util::{BodyExt, Full, StreamBody};
use hyper::body::{Frame, Incoming};
use hyper::server::conn::http1;
use hyper::service::service_fn;
use hyper::{Request, Response, StatusCode};
use hyper_util::rt::TokioIo;
use std::collections::HashMap;
use std::ops::Deref;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpSocket};
use tokio::sync::{Mutex, RwLock, RwLockReadGuard};
use uuid::Uuid;

use tauri::{AppHandle, Emitter, Manager as _};

#[cfg(not(target_os = "android"))]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

static INSTANCE_MANAGER: once_cell::sync::Lazy<RwLock<Option<Arc<NativeInstanceManager>>>> =
    once_cell::sync::Lazy::new(|| RwLock::new(None));

static RPC_RING_UUID: once_cell::sync::Lazy<uuid::Uuid> =
    once_cell::sync::Lazy::new(uuid::Uuid::new_v4);

static CLIENT_MANAGER: once_cell::sync::Lazy<RwLock<Option<manager::GUIClientManager>>> =
    once_cell::sync::Lazy::new(|| RwLock::new(None));

type BoxedTunnelListener = Box<dyn SocketListener<Accepted = Box<dyn Tunnel>>>;

#[derive(Clone, Copy, PartialEq, Eq)]
enum RpcServerKind {
    Ring,
    Tcp,
}

struct RpcServer {
    kind: RpcServerKind,
    _server: ApiRpcServer<BoxedTunnelListener>,
    bind_url: Option<url::Url>,
}
static RPC_SERVER: once_cell::sync::Lazy<Mutex<Option<RpcServer>>> =
    once_cell::sync::Lazy::new(|| Mutex::new(None));

static WEB_CLIENT: once_cell::sync::Lazy<RwLock<Option<WebClient>>> =
    once_cell::sync::Lazy::new(|| RwLock::new(None));

macro_rules! get_client_manager {
    () => {{
        let guard = CLIENT_MANAGER
            .try_read()
            .map_err(|_| "Failed to acquire read lock for client manager")?;
        RwLockReadGuard::try_map(guard, |cm| cm.as_ref())
            .map_err(|_| "RPC connection not initialized".to_string())
    }};
}

#[tauri::command]
fn easytier_version() -> Result<String, String> {
    Ok(easytier::VERSION.to_string())
}

#[tauri::command]
fn set_dock_visibility(app: tauri::AppHandle, visible: bool) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use tauri::ActivationPolicy;
        app.set_activation_policy(if visible {
            ActivationPolicy::Regular
        } else {
            ActivationPolicy::Accessory
        })
        .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, visible);
    Ok(())
}

#[tauri::command]
fn parse_network_config(cfg: NetworkConfig) -> Result<String, String> {
    let toml = cfg.gen_config().map_err(|e| e.to_string())?;
    Ok(toml.dump())
}

#[tauri::command]
fn generate_network_config(toml_config: String) -> Result<NetworkConfig, String> {
    let config = TomlConfigLoader::new_from_str(&toml_config).map_err(|e| e.to_string())?;
    let cfg = NetworkConfig::new_from_config(&config).map_err(|e| e.to_string())?;
    Ok(cfg)
}

#[tauri::command]
async fn run_network_instance(
    app: AppHandle,
    cfg: NetworkConfig,
    save: bool,
) -> Result<OperationOutcome, String> {
    let client_manager = get_client_manager!()?;
    // The existing pre-run hook saves the configuration even when `save` is false.
    let _ = save;
    client_manager
        .run_network(
            &manager::GuiHost(app),
            cfg,
            manager::PersistedConfigSource::User,
        )
        .await
}

#[tauri::command]
fn get_management_status() -> Result<ManagementStatus, String> {
    Ok(get_client_manager!()?.management_status())
}

#[tauri::command]
async fn collect_network_info(
    app: AppHandle,
    instance_id: String,
) -> Result<CollectNetworkInfoResponse, String> {
    let instance_id = instance_id
        .parse()
        .map_err(|e: uuid::Error| e.to_string())?;
    get_client_manager!()?
        .handle_collect_network_info(manager::GuiHost(app), Some(vec![instance_id]))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_vpn_portal_info(instance_id: String) -> Result<Option<VpnPortalInfo>, String> {
    let instance_id = instance_id
        .parse::<uuid::Uuid>()
        .map_err(|e| e.to_string())?;
    let client_manager = get_client_manager!()?;
    let client = client_manager
        .rpc_manager
        .rpc_client()
        .scoped_client::<VpnPortalRpcClientFactory<BaseController>>(1, 1, "".to_string());
    let response = client
        .get_vpn_portal_info(
            BaseController::default(),
            GetVpnPortalInfoRequest {
                instance: Some(InstanceIdentifier {
                    selector: Some(instance_identifier::Selector::Id(instance_id.into())),
                }),
            },
        )
        .await
        .map_err(|e| e.to_string())?;
    Ok(response.vpn_portal_info)
}

#[tauri::command]
async fn patch_vpn_portal_clients(
    app: AppHandle,
    instance_id: String,
    action: String,
    name: Option<String>,
    virtual_ip: Option<String>,
    groups: Option<Vec<String>>,
) -> Result<(), String> {
    let instance_id = instance_id
        .parse::<uuid::Uuid>()
        .map_err(|e| e.to_string())?;
    let action = match action.as_str() {
        "add" => ConfigPatchAction::Add,
        "remove" => ConfigPatchAction::Remove,
        "clear" => ConfigPatchAction::Clear,
        other => return Err(format!("invalid vpn portal client patch action: {other}")),
    };
    let client = if action == ConfigPatchAction::Clear {
        None
    } else {
        Some(VpnPortalClientConfig {
            name: name.unwrap_or_default(),
            virtual_ip: virtual_ip.unwrap_or_default(),
            groups: groups.unwrap_or_default(),
        })
    };

    let client_manager = get_client_manager!()?;
    client_manager
        .patch_vpn_portal_clients(
            manager::GuiHost(app),
            instance_id,
            vec![VpnPortalClientPatch {
                action: action as i32,
                client,
            }],
        )
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_logging_level(level: String) -> Result<(), String> {
    get_client_manager!()?
        .set_logging_level(level.clone())
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn set_tun_fd(fd: i32, instance_ids: Option<Vec<Uuid>>) -> Result<MobileTunConfig, String> {
    let Some(instance_manager) = INSTANCE_MANAGER.read().await.clone() else {
        return Err("set_tun_fd is not supported in remote mode".to_string());
    };

    #[cfg(any(target_os = "android", target_os = "ios"))]
    return attach_mobile_tun_fd(instance_manager.as_ref(), fd, instance_ids.as_deref())
        .await
        .map_err(|error| error.to_string());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let _ = instance_ids;
        if let Some(instance_id) = get_client_manager!()?
            .get_enabled_instances_with_tun_ids()
            .next()
        {
            instance_manager
                .attach_tun_fd(instance_id, fd)
                .map_err(|error| error.to_string())?;
        }
        Ok(MobileTunConfig::default())
    }
}

#[tauri::command]
async fn get_mobile_tun_config(instance_ids: Vec<Uuid>) -> Result<MobileTunConfig, String> {
    #[cfg(any(target_os = "android", target_os = "ios"))]
    {
        let Some(manager) = INSTANCE_MANAGER.read().await.clone() else {
            return Err("mobile TUN configuration is not supported in remote mode".to_owned());
        };
        Ok(native_mobile_tun_config(manager.as_ref(), &instance_ids).await)
    }
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        let _ = instance_ids;
        Err("mobile TUN configuration is unavailable on this platform".to_owned())
    }
}

#[tauri::command]
async fn list_network_instance_ids(
    app: AppHandle,
) -> Result<ListNetworkInstanceIdsJsonResp, String> {
    get_client_manager!()?
        .handle_list_network_instance_ids(manager::GuiHost(app))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn remove_network_instance(
    app: AppHandle,
    instance_id: String,
) -> Result<OperationOutcome, String> {
    let instance_id = instance_id
        .parse()
        .map_err(|e: uuid::Error| e.to_string())?;
    let client_manager = get_client_manager!()?;
    client_manager
        .stop_network(&manager::GuiHost(app), instance_id, true)
        .await
}

#[tauri::command]
async fn update_network_config_state(
    app: AppHandle,
    instance_id: String,
    disabled: bool,
) -> Result<OperationOutcome, String> {
    let instance_id = instance_id
        .parse()
        .map_err(|e: uuid::Error| e.to_string())?;
    let client_manager = get_client_manager!()?;
    if disabled {
        client_manager
            .stop_network(&manager::GuiHost(app), instance_id, false)
            .await
    } else {
        client_manager
            .enable_network(&manager::GuiHost(app), instance_id)
            .await
    }
}

#[tauri::command]
async fn save_network_config(app: AppHandle, cfg: NetworkConfig) -> Result<(), String> {
    get_client_manager!()?
        .save_configuration(&manager::GuiHost(app), cfg)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn validate_config(
    app: AppHandle,
    config: NetworkConfig,
) -> Result<ValidateConfigResponse, String> {
    get_client_manager!()?
        .handle_validate_config(manager::GuiHost(app), config)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn get_config(app: AppHandle, instance_id: String) -> Result<NetworkConfig, String> {
    let instance_id = instance_id
        .parse()
        .map_err(|e: uuid::Error| e.to_string())?;
    let cfg = get_client_manager!()?
        .handle_get_network_config(manager::GuiHost(app), instance_id)
        .await
        .map_err(|e| e.to_string())?;
    Ok(cfg)
}

#[tauri::command]
async fn load_configs(
    app: AppHandle,
    configs: Vec<manager::StoredGuiConfig>,
    enabled_networks: Vec<String>,
) -> Result<(), String> {
    get_client_manager!()?
        .load_configs(manager::GuiHost(app), configs, enabled_networks)
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn get_network_metas(
    app: AppHandle,
    instance_ids: Vec<uuid::Uuid>,
) -> Result<GetNetworkMetasResponse, String> {
    get_client_manager!()?
        .handle_get_network_metas(manager::GuiHost(app), instance_ids)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(target_os = "android")]
#[tauri::command]
fn init_service() -> Result<(), String> {
    Ok(())
}

#[cfg(not(target_os = "android"))]
#[tauri::command]
fn init_service(opts: Option<service::ServiceOptions>) -> Result<(), String> {
    match opts {
        Some(args) => {
            let path = std::path::Path::new(&args.config_dir);
            if !path.exists() {
                std::fs::create_dir_all(&args.config_dir).map_err(|e| e.to_string())?;
            } else if !path.is_dir() {
                return Err("config_dir exists but is not a directory".to_string());
            }
            let path = std::path::Path::new(&args.file_log_dir);
            if !path.exists() {
                std::fs::create_dir_all(&args.file_log_dir).map_err(|e| e.to_string())?;
            } else if !path.is_dir() {
                return Err("file_log_dir exists but is not a directory".to_string());
            }

            service::install(args).map_err(|e| format!("{:#}", e))?;
        }
        None => {
            service::uninstall().map_err(|e| format!("{:#}", e))?;
        }
    }
    Ok(())
}

#[tauri::command]
fn set_service_status(_enable: bool) -> Result<(), String> {
    #[cfg(not(target_os = "android"))]
    {
        service::set_status(_enable).map_err(|e| format!("{:#}", e))?;
    }
    Ok(())
}

#[tauri::command]
fn get_service_status() -> Result<&'static str, String> {
    #[cfg(not(target_os = "android"))]
    {
        use easytier::service_manager::ServiceStatus;
        let status = service::status().map_err(|e| format!("{:#}", e))?;
        match status {
            ServiceStatus::NotInstalled => Ok("NotInstalled"),
            ServiceStatus::Stopped(_) => Ok("Stopped"),
            ServiceStatus::Running => Ok("Running"),
        }
    }
    #[cfg(target_os = "android")]
    {
        Ok("NotInstalled")
    }
}

fn normalize_normal_mode_rpc_portal(portal: &str) -> Result<(url::Url, url::Url), String> {
    let portal_url: url::Url = portal
        .parse()
        .map_err(|e| format!("invalid rpc portal: {:#}", e))?;
    let bind_url = portal_url.clone();
    let mut connect_url = portal_url.clone();
    // if bind addr is 0.0.0.0, should convert to 127.0.0.1
    if connect_url.host_str() == Some("0.0.0.0") {
        connect_url.set_host(Some("127.0.0.1")).unwrap();
    }
    Ok((bind_url, connect_url))
}

async fn resolve_rpc_bind_url(url: &url::Url) -> Result<std::net::SocketAddr, String> {
    if url.scheme() != "tcp" {
        return Err(format!("RPC portal requires tcp URL: {url}"));
    }
    let host = url
        .host_str()
        .ok_or_else(|| format!("RPC portal has no host: {url}"))?;
    let port = url.port().unwrap_or(11010);
    tokio::net::lookup_host((host, port))
        .await
        .map_err(|error| format!("failed to resolve RPC portal {url}: {error}"))?
        .next()
        .ok_or_else(|| format!("RPC portal has no resolved address: {url}"))
}

#[tauri::command]
async fn init_rpc_connection(
    _app: AppHandle,
    is_normal_mode: bool,
    url: Option<String>,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    let repository: Option<
        Arc<dyn easytier_core::management::application_client::ConfigRepository>,
    > = {
        let repository = _app
            .try_state::<Arc<android_management::Repository>>()
            .ok_or("Android management storage is not initialized")?
            .inner()
            .clone();
        Some(repository)
    };
    #[cfg(not(target_os = "android"))]
    let repository = None;
    let mut client_manager_guard =
        tokio::time::timeout(std::time::Duration::from_secs(5), CLIENT_MANAGER.write())
            .await
            .map_err(|_| "Failed to acquire write lock for client manager")?;
    let mut instance_manager_guard = INSTANCE_MANAGER
        .try_write()
        .map_err(|_| "Failed to acquire write lock for instance manager")?;
    let mut rpc_server_guard = RPC_SERVER
        .try_lock()
        .map_err(|_| "Failed to acquire lock for rpc server")?;

    let mut client_url = url.clone();
    let mut local_process_runtime = None;
    if is_normal_mode {
        let instance_manager = if let Some(im) = instance_manager_guard.take() {
            im
        } else {
            Arc::new(native_instance_manager())
        };

        let portal = url.and_then(|s| {
            let trimmed = s.trim().to_string();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed)
            }
        });

        let (desired_kind, bind_url, connect_url) = if let Some(portal) = portal {
            let (bind_url, connect_url) = normalize_normal_mode_rpc_portal(&portal)?;
            (RpcServerKind::Tcp, Some(bind_url), Some(connect_url))
        } else {
            (RpcServerKind::Ring, None, None)
        };

        let need_restart = rpc_server_guard
            .as_ref()
            .map(|x| x.kind != desired_kind || x.bind_url != bind_url)
            .unwrap_or(true);

        if need_restart {
            *rpc_server_guard = None;

            let tunnel: BoxedTunnelListener = match desired_kind {
                RpcServerKind::Ring => instance_manager
                    .process_runtime()
                    .bind_ring_tunnel(*RPC_RING_UUID.deref())
                    .map_err(|error| error.to_string())?,
                RpcServerKind::Tcp => {
                    let bind_url = bind_url.as_ref().expect("tcp rpc must have bind url");
                    Box::new(runtime_rpc_listener(resolve_rpc_bind_url(bind_url).await?))
                }
            };

            let rpc_server = ApiRpcServer::from_tunnel(tunnel, instance_manager.clone())
                .with_rx_timeout(None)
                .serve()
                .await
                .map_err(|e| e.to_string())?;
            *rpc_server_guard = Some(RpcServer {
                kind: desired_kind,
                _server: rpc_server,
                bind_url,
            });
        }

        local_process_runtime = Some(instance_manager.process_runtime());
        *instance_manager_guard = Some(instance_manager);
        client_url = connect_url.map(|u| u.to_string());
    } else {
        *rpc_server_guard = None;
    }

    let tunnel = tokio::time::timeout(std::time::Duration::from_millis(1000), async {
        let tunnel = if let Some(url) = client_url {
            runtime_rpc_dialer(url.parse()?).connect().await?
        } else {
            local_process_runtime
                .context("local RPC requires a core process runtime")?
                .connect_ring_tunnel(*RPC_RING_UUID.deref())?
        };
        Ok::<_, anyhow::Error>(tunnel)
    })
    .await
    .map_err(|_| "connect remote rpc timed out".to_string())?
    .with_context(|| "Failed to connect remote rpc")
    .map_err(|e| format!("{:#}", e))?;
    manager::GUIClientManager::connect_or_reconnect(&mut client_manager_guard, tunnel, repository)
        .map_err(|e| format!("{:#}", e))?;

    if !is_normal_mode {
        drop(WEB_CLIENT.write().await.take());
        if let Some(instance_manager) = instance_manager_guard.take() {
            instance_manager
                .retain_network_instances(&[])
                .await
                .map_err(|e| e.to_string())?;
            drop(instance_manager);
        }
    }

    Ok(())
}

#[tauri::command]
async fn is_client_running() -> Result<bool, String> {
    Ok(get_client_manager!()?.rpc_manager.is_running())
}

#[tauri::command]
async fn init_web_client(app: AppHandle, url: Option<String>) -> Result<(), String> {
    let mut web_client_guard = WEB_CLIENT.write().await;
    let Some(url) = url else {
        *web_client_guard = None;
        return Ok(());
    };
    let instance_manager = INSTANCE_MANAGER
        .try_read()
        .map_err(|_| "Failed to acquire read lock for instance manager")?
        .clone()
        .ok_or_else(|| "Instance manager is not available".to_string())?;

    let hooks = Arc::new(manager::GuiHooks { app: app.clone() });
    let machine_id_state_dir = app
        .path()
        .app_data_dir()
        .with_context(|| "Failed to resolve machine id state directory")
        .map_err(|e| format!("{:#}", e))?;

    let web_client = web_client::run_web_client(
        url.as_str(),
        easytier::common::MachineIdOptions {
            explicit_machine_id: None,
            state_dir: Some(machine_id_state_dir),
        },
        None,
        false,
        instance_manager,
        Some(hooks),
    )
    .await
    .with_context(|| "Failed to initialize web client")
    .map_err(|e| format!("{:#}", e))?;
    *web_client_guard = Some(web_client);
    Ok(())
}

#[tauri::command]
async fn is_web_client_connected() -> Result<bool, String> {
    let web_client_guard = WEB_CLIENT.read().await;
    if let Some(web_client) = web_client_guard.as_ref() {
        Ok(web_client.is_connected())
    } else {
        Ok(false)
    }
}

#[tauri::command]
async fn http_get(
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
async fn http_post(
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
struct HttpRequestResponse {
    status: u16,
    headers: std::collections::HashMap<String, String>,
    body: String,
}

/// Registry of in-flight cancellable HTTP requests, keyed by client-supplied
/// request id. Dropping the reqwest future aborts the underlying connection.
static HTTP_REQUEST_CANCELS: std::sync::OnceLock<
    std::sync::Mutex<std::collections::HashMap<String, tokio::sync::oneshot::Sender<()>>>,
> = std::sync::OnceLock::new();

fn http_cancel_registry()
-> &'static std::sync::Mutex<std::collections::HashMap<String, tokio::sync::oneshot::Sender<()>>> {
    HTTP_REQUEST_CANCELS.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

#[tauri::command]
async fn http_cancel(request_id: String) -> bool {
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
async fn http_request(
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
async fn tcp_ping(host: String, port: u16) -> Result<String, String> {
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

// ============================================================
// LuCI HTTP Reverse Proxy (local iframe → router)
// ============================================================

type ProxyBodyError = Box<dyn std::error::Error + Send + Sync>;
type ProxyBody = http_body_util::combinators::UnsyncBoxBody<Bytes, ProxyBodyError>;

const TRANSFER_PROGRESS_INTERVAL: std::time::Duration = std::time::Duration::from_millis(500);
const TRANSFER_PROGRESS_BYTES: u64 = 1024 * 1024;
const TRANSFER_IDLE_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(60);

struct ProxyHandle {
    #[allow(dead_code)]
    port: u16,
    shutdown_tx: tokio::sync::oneshot::Sender<()>,
    state: std::sync::Arc<ProxyState>,
}

struct SharedState {
    last_path: std::sync::Mutex<String>,
    #[allow(dead_code)]
    last_path_type: std::sync::Mutex<String>, // "tunnel" or "lan"
}

struct ProxyState {
    routers: std::sync::RwLock<HashMap<String, std::sync::Arc<ProxyCtx>>>,
    active_router_id: std::sync::Mutex<String>,
}

struct ProxyCtx {
    app: AppHandle,
    client: reqwest::Client,
    cookie: Mutex<String>,
    router_ip: String,
    username: String,
    password: String,
    shared: std::sync::Arc<SharedState>,
    download_cache: std::sync::Mutex<HashMap<String, CachedDownload>>,
    download_dir: PathBuf,
}

#[derive(Clone)]
struct CachedDownload {
    path: PathBuf,
    content_type: Option<String>,
    content_disposition: Option<String>,
    content_length: u64,
    seq: u64,
}

impl ProxyState {
    fn router(&self, router_id: &str) -> Option<std::sync::Arc<ProxyCtx>> {
        self.routers
            .read()
            .unwrap()
            .get(router_id)
            .map(std::sync::Arc::clone)
    }

    fn active_router_id(&self) -> String {
        self.active_router_id.lock().unwrap().clone()
    }
}

fn internal_cookie_value(headers: &reqwest::header::HeaderMap, name: &str) -> Option<String> {
    header_value(headers, "cookie")?
        .split(';')
        .filter_map(|part| {
            let (key, value) = part.trim().split_once('=')?;
            (key == name).then(|| value.trim().to_string())
        })
        .next()
}

fn request_query_value(path: &str, name: &str) -> Option<String> {
    let request_url = url::Url::parse("http://127.0.0.1").ok()?.join(path).ok()?;
    request_url
        .query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.to_string())
}

fn request_router_id(
    request_path: &str,
    headers: &reqwest::header::HeaderMap,
    state: &ProxyState,
) -> String {
    if let Some(router_id) = request_query_value(request_path, "__et_router") {
        return router_id;
    }
    if let Some(router_id) = internal_cookie_value(headers, "__et_router") {
        return router_id;
    }
    if let Some(referer) = header_value(headers, "referer")
        && let Ok(referer) = url::Url::parse(&referer)
        && let Some(router_id) = referer
            .query_pairs()
            .find(|(key, _)| key == "__et_router")
            .map(|(_, value)| value.to_string())
    {
        return router_id;
    }
    state.active_router_id()
}

fn upstream_browser_cookie(headers: &reqwest::header::HeaderMap) -> Option<String> {
    let cookies: Vec<_> = header_value(headers, "cookie")?
        .split(';')
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .filter(|part| !part.starts_with("__et_router="))
        // The proxy holds the authoritative auto-login session; a stale sysauth
        // copy from the iframe would shadow a fresh one after re-login.
        .filter(|part| !part.starts_with("sysauth"))
        .map(str::to_owned)
        .collect();
    (!cookies.is_empty()).then(|| cookies.join("; "))
}

#[derive(Clone, serde::Serialize)]
struct RouterTransferEvent {
    event: String,
    direction: String,
    path: String,
    filename: Option<String>,
    content_type: Option<String>,
    content_length: Option<u64>,
    transferred: u64,
    duration_ms: u64,
    status: Option<u16>,
    error: Option<String>,
}

#[allow(clippy::too_many_arguments)]
fn router_transfer_event(
    event: &str,
    direction: &str,
    path: &str,
    filename: Option<String>,
    content_type: Option<String>,
    content_length: Option<u64>,
    transferred: u64,
    duration_ms: u64,
    status: Option<u16>,
    error: Option<String>,
) -> RouterTransferEvent {
    RouterTransferEvent {
        event: event.to_string(),
        direction: direction.to_string(),
        path: path.to_string(),
        filename,
        content_type,
        content_length,
        transferred,
        duration_ms,
        status,
        error,
    }
}

fn emit_router_transfer(app: &AppHandle, event: RouterTransferEvent) {
    let _ = app.emit("router-transfer", event);
}

fn header_value(headers: &reqwest::header::HeaderMap, name: &str) -> Option<String> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned)
}

fn content_length(headers: &reqwest::header::HeaderMap) -> Option<u64> {
    header_value(headers, "content-length").and_then(|value| value.parse::<u64>().ok())
}

fn content_disposition_filename(value: &str) -> Option<String> {
    for part in value.split(';') {
        let part = part.trim();
        if let Some(rest) = part.strip_prefix("filename*=") {
            let value = rest.trim().trim_matches('"');
            if let Some((_, filename)) = value.split_once("''") {
                return Some(filename.trim_matches('"').to_string());
            }
        }
        if let Some(rest) = part.strip_prefix("filename=") {
            return Some(rest.trim().trim_matches('"').to_string());
        }
    }
    None
}

fn strip_internal_router_query(path: &str) -> String {
    let Some((base, query)) = path.split_once('?') else {
        return path.to_string();
    };
    let mut kept = Vec::new();
    for part in query.split('&') {
        if !part.starts_with("__et_router=") && !part.starts_with("__et_nonce=") {
            kept.push(part);
        }
    }
    if kept.is_empty() {
        base.to_string()
    } else {
        format!("{base}?{}", kept.join("&"))
    }
}

fn download_cache_key(target_url: &str) -> Option<String> {
    let target = url::Url::parse(target_url).ok()?;
    let mut path = target.path().to_string();
    if let Some(query) = target.query() {
        path.push('?');
        path.push_str(query);
    }
    Some(strip_internal_router_query(&path))
}

fn cached_download_key_from_request(path: &str) -> Option<String> {
    let request_url = url::Url::parse("http://127.0.0.1").ok()?.join(path).ok()?;
    if request_url.path() != "/__easytier_download__" {
        return None;
    }
    let target = request_url
        .query_pairs()
        .find(|(key, _)| key == "url")?
        .1
        .to_string();
    download_cache_key(&target)
}

async fn file_proxy_body(path: PathBuf) -> Result<ProxyBody, String> {
    use futures_util::TryStreamExt as _;

    let file = tokio::fs::File::open(path)
        .await
        .map_err(|e| format!("Failed to open cached download: {e}"))?;
    let stream = futures_util::stream::unfold(file, |mut file| async move {
        let mut buffer = vec![0_u8; 64 * 1024];
        match file.read(&mut buffer).await {
            Ok(0) => None,
            Ok(size) => {
                buffer.truncate(size);
                Some((Ok(Bytes::from(buffer)), file))
            }
            Err(error) => Some((Err(error), file)),
        }
    });
    Ok(StreamBody::new(
        stream
            .map_ok(Frame::data)
            .map_err(|error| -> ProxyBodyError { error.into() }),
    )
    .boxed_unsync())
}

async fn cached_download_response(cached: &CachedDownload) -> Result<Response<ProxyBody>, String> {
    let body = file_proxy_body(cached.path.clone()).await?;
    let mut builder = Response::builder()
        .status(StatusCode::OK)
        .header("content-length", cached.content_length.to_string())
        .header("cross-origin-resource-policy", "cross-origin");
    if let Some(content_type) = &cached.content_type {
        builder = builder.header("content-type", content_type);
    }
    if let Some(content_disposition) = &cached.content_disposition {
        builder = builder.header("content-disposition", content_disposition);
    }
    Ok(builder.body(body).unwrap())
}

#[allow(clippy::too_many_arguments)]
async fn cache_download_response(
    resp: reqwest::Response,
    ctx: &std::sync::Arc<ProxyCtx>,
    path: &str,
    filename: Option<String>,
    content_type: Option<String>,
    content_disposition: Option<String>,
    content_length: Option<u64>,
    status: u16,
) -> Result<Response<ProxyBody>, String> {
    use futures_util::StreamExt as _;

    let cache_key = download_cache_key(&format!("http://{}{}", ctx.router_ip, path))
        .unwrap_or_else(|| path.to_string());
    let cache_path = ctx
        .download_dir
        .join(format!("{}.download", Uuid::new_v4().simple()));
    let mut output = tokio::fs::File::create(&cache_path)
        .await
        .map_err(|e| format!("Failed to create download cache: {e}"))?;
    let mut stream = Box::pin(tracked_transfer_stream(
        resp.bytes_stream(),
        ctx.app.clone(),
        "download",
        path.to_string(),
        filename,
        content_type.clone(),
        content_length,
        Some(status),
        true,
        None,
    ));
    let mut total = 0_u64;
    loop {
        match stream.next().await {
            Some(Ok(chunk)) => {
                output
                    .write_all(&chunk)
                    .await
                    .map_err(|e| format!("Failed to write download cache: {e}"))?;
                total += chunk.len() as u64;
            }
            None => break,
            Some(Err(error)) => {
                drop(output);
                let _ = tokio::fs::remove_file(&cache_path).await;
                return Err(error.to_string());
            }
        }
    }
    output
        .flush()
        .await
        .map_err(|e| format!("Failed to flush download cache: {e}"))?;

    let cached = CachedDownload {
        path: cache_path,
        content_type,
        content_disposition,
        content_length: total,
        seq: DOWNLOAD_SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed),
    };
    let evicted: Vec<PathBuf> = {
        let mut guard = ctx.download_cache.lock().unwrap();
        let mut evicted = guard
            .insert(cache_key, cached.clone())
            .map(|old| vec![old.path])
            .unwrap_or_default();
        while guard.len() > DOWNLOAD_CACHE_KEEP {
            let Some(oldest) = guard
                .iter()
                .min_by_key(|(_, entry)| entry.seq)
                .map(|(key, _)| key.clone())
            else {
                break;
            };
            if let Some(old) = guard.remove(&oldest) {
                evicted.push(old.path);
            }
        }
        evicted
    };
    if !evicted.is_empty() {
        tokio::spawn(async move {
            for path in evicted {
                let _ = tokio::fs::remove_file(path).await;
            }
        });
    }
    cached_download_response(&cached).await
}

fn rewrite_location(value: &str, router_ip: &str) -> String {
    let Ok(target) = url::Url::parse(value) else {
        return value.to_string();
    };
    if !matches!(target.scheme(), "http" | "https") || target.host_str() != Some(router_ip) {
        return value.to_string();
    }
    let mut path = target.path().to_string();
    if let Some(query) = target.query() {
        path.push('?');
        path.push_str(query);
    }
    path
}

const DOWNLOAD_CACHE_KEEP: usize = 3;
static DOWNLOAD_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

// Extensions of resources a page loads as sub-resources. A generic binary type on
// one of these (uhttpd answers unknown extensions such as .woff2 with
// application/octet-stream) never means "the user started a download".
const WEB_ASSET_EXTENSIONS: &[&str] = &[
    "woff", "woff2", "ttf", "otf", "eot", "js", "mjs", "cjs", "css", "map", "json", "xml", "html",
    "htm", "svg", "png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "ico", "txt", "md", "pdf",
    "mp4", "webm", "ogg", "mp3", "wav", "wasm",
];

const BINARY_DOWNLOAD_TYPES: &[&str] = &[
    "application/octet-stream",
    "application/zip",
    "application/gzip",
    "application/x-gzip",
    "application/x-tar",
    "application/x-7z-compressed",
    "application/vnd.android.package-archive",
];

fn url_path_extension(path: &str) -> Option<String> {
    let clean = path.split(['?', '#']).next().unwrap_or(path);
    let name = clean.rsplit('/').next().filter(|n| !n.is_empty())?;
    let dot = name.rfind('.')?;
    let ext = &name[dot + 1..];
    (!ext.is_empty()).then_some(ext.to_ascii_lowercase())
}

// Browsers decide downloads from the request context, not just the response:
// sub-resources (font/image/script/fetch...) never become downloads. A missing
// header (older engines) falls through to the extension check instead.
fn is_subresource_request(sec_fetch_dest: Option<&str>) -> bool {
    let Some(dest) = sec_fetch_dest else {
        return false;
    };
    !matches!(
        dest.trim().to_ascii_lowercase().as_str(),
        "document" | "frame" | "iframe" | "object"
    )
}

fn is_download_response(
    content_disposition: Option<&str>,
    content_type: Option<&str>,
    sec_fetch_dest: Option<&str>,
    path: &str,
) -> bool {
    if content_disposition
        .map(|value| value.to_ascii_lowercase().contains("attachment"))
        .unwrap_or(false)
    {
        return true;
    }
    let main_type = content_type
        .unwrap_or_default()
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    if !BINARY_DOWNLOAD_TYPES.contains(&main_type.as_str()) {
        return false;
    }
    if is_subresource_request(sec_fetch_dest) {
        return false;
    }
    if url_path_extension(path)
        .map(|ext| WEB_ASSET_EXTENSIONS.contains(&ext.as_str()))
        .unwrap_or(false)
    {
        return false;
    }
    true
}

fn is_upload_request(
    method: &reqwest::Method,
    content_type: Option<&str>,
    length: Option<u64>,
) -> bool {
    if method == reqwest::Method::GET || method == reqwest::Method::HEAD {
        return false;
    }
    content_type
        .map(|value| value.to_ascii_lowercase().contains("multipart/form-data"))
        .unwrap_or(false)
        || length.unwrap_or(0) >= 1024 * 1024
}

struct UploadWatch {
    transferred: std::sync::atomic::AtomicU64,
    terminal: std::sync::atomic::AtomicBool,
    started_at: std::time::Instant,
}

impl UploadWatch {
    fn new() -> Self {
        Self {
            transferred: std::sync::atomic::AtomicU64::new(0),
            terminal: std::sync::atomic::AtomicBool::new(false),
            started_at: std::time::Instant::now(),
        }
    }
}

// Decide the final upload event when send() returned without a usable response.
// If every body byte was already delivered the upload itself succeeded — LuCI
// firmware flashes reboot the device before answering — so report completion
// instead of a bogus failure. Genuine mid-body failures are already reported by
// the stream, which raises the terminal flag as it emits.
fn report_upload_outcome(
    app: &AppHandle,
    watch: Option<&std::sync::Arc<UploadWatch>>,
    path: &str,
    content_type: Option<String>,
    content_length: Option<u64>,
    error: &str,
) {
    let Some(watch) = watch else {
        return;
    };
    if watch.terminal.load(std::sync::atomic::Ordering::Relaxed) {
        return;
    }
    let transferred = watch.transferred.load(std::sync::atomic::Ordering::Relaxed);
    let complete = content_length.is_some_and(|len| len > 0 && transferred >= len);
    let event = if complete {
        router_transfer_event(
            "finished",
            "upload",
            path,
            None,
            content_type,
            content_length,
            transferred,
            watch.started_at.elapsed().as_millis() as u64,
            None,
            None,
        )
    } else {
        router_transfer_event(
            "failed",
            "upload",
            path,
            None,
            content_type,
            content_length,
            transferred,
            watch.started_at.elapsed().as_millis() as u64,
            None,
            Some(error.to_string()),
        )
    };
    watch
        .terminal
        .store(true, std::sync::atomic::Ordering::Relaxed);
    emit_router_transfer(app, event);
}

fn full_proxy_body(data: Bytes) -> ProxyBody {
    Full::new(data)
        .map_err(|never| -> ProxyBodyError { match never {} })
        .boxed_unsync()
}

#[allow(clippy::too_many_arguments)]
fn tracked_transfer_stream<S, E>(
    stream: S,
    app: AppHandle,
    direction: &'static str,
    path: String,
    filename: Option<String>,
    content_type: Option<String>,
    content_length: Option<u64>,
    status: Option<u16>,
    report: bool,
    watch: Option<std::sync::Arc<UploadWatch>>,
) -> impl futures_util::Stream<Item = Result<Bytes, ProxyBodyError>> + Send + 'static
where
    S: futures_util::Stream<Item = Result<Bytes, E>> + Send + 'static,
    E: Into<ProxyBodyError> + Send + Sync + 'static,
{
    use futures_util::StreamExt as _;

    let started_at = std::time::Instant::now();
    if report {
        emit_router_transfer(
            &app,
            router_transfer_event(
                "started",
                direction,
                &path,
                filename.clone(),
                content_type.clone(),
                content_length,
                0,
                0,
                status,
                None,
            ),
        );
    }

    let stream = Box::pin(stream);
    futures_util::stream::unfold(
        (
            stream,
            0_u64,
            started_at,
            std::time::Instant::now(),
            0_u64,
            false,
        ),
        move |(mut stream, mut transferred, started_at, mut last_emit, mut last_reported, done)| {
            let app = app.clone();
            let path = path.clone();
            let filename = filename.clone();
            let content_type = content_type.clone();
            let watch = watch.clone();
            async move {
                if done {
                    return None;
                }

                match tokio::time::timeout(TRANSFER_IDLE_TIMEOUT, stream.next()).await {
                    Err(_) => {
                        let error = "Transfer timed out while waiting for more data".to_string();
                        if let Some(watch) = &watch {
                            watch
                                .terminal
                                .store(true, std::sync::atomic::Ordering::Relaxed);
                        }
                        if report {
                            emit_router_transfer(
                                &app,
                                router_transfer_event(
                                    "failed",
                                    direction,
                                    &path,
                                    filename,
                                    content_type,
                                    content_length,
                                    transferred,
                                    started_at.elapsed().as_millis() as u64,
                                    status,
                                    Some(error),
                                ),
                            );
                        }
                        Some((
                            Err("Transfer timed out while waiting for more data".into()),
                            (
                                stream,
                                transferred,
                                started_at,
                                last_emit,
                                last_reported,
                                true,
                            ),
                        ))
                    }
                    Ok(Some(Ok(bytes))) => {
                        transferred += bytes.len() as u64;
                        if let Some(watch) = &watch {
                            watch
                                .transferred
                                .store(transferred, std::sync::atomic::Ordering::Relaxed);
                        }
                        if report
                            && (last_emit.elapsed() >= TRANSFER_PROGRESS_INTERVAL
                                || transferred.saturating_sub(last_reported)
                                    >= TRANSFER_PROGRESS_BYTES)
                        {
                            emit_router_transfer(
                                &app,
                                router_transfer_event(
                                    "progress",
                                    direction,
                                    &path,
                                    filename,
                                    content_type,
                                    content_length,
                                    transferred,
                                    started_at.elapsed().as_millis() as u64,
                                    status,
                                    None,
                                ),
                            );
                            last_emit = std::time::Instant::now();
                            last_reported = transferred;
                        }
                        Some((
                            Ok(bytes),
                            (
                                stream,
                                transferred,
                                started_at,
                                last_emit,
                                last_reported,
                                false,
                            ),
                        ))
                    }
                    Ok(Some(Err(error))) => {
                        let error: ProxyBodyError = error.into();
                        if let Some(watch) = &watch {
                            watch
                                .terminal
                                .store(true, std::sync::atomic::Ordering::Relaxed);
                        }
                        if report {
                            emit_router_transfer(
                                &app,
                                router_transfer_event(
                                    "failed",
                                    direction,
                                    &path,
                                    filename,
                                    content_type,
                                    content_length,
                                    transferred,
                                    started_at.elapsed().as_millis() as u64,
                                    status,
                                    Some(error.to_string()),
                                ),
                            );
                        }
                        Some((
                            Err(error),
                            (
                                stream,
                                transferred,
                                started_at,
                                last_emit,
                                last_reported,
                                true,
                            ),
                        ))
                    }
                    Ok(None) => {
                        if let Some(watch) = &watch {
                            watch
                                .terminal
                                .store(true, std::sync::atomic::Ordering::Relaxed);
                        }
                        if report {
                            emit_router_transfer(
                                &app,
                                router_transfer_event(
                                    "finished",
                                    direction,
                                    &path,
                                    filename,
                                    content_type,
                                    content_length,
                                    transferred,
                                    started_at.elapsed().as_millis() as u64,
                                    status,
                                    None,
                                ),
                            );
                        }
                        None
                    }
                }
            }
        },
    )
}

static PROXY: once_cell::sync::Lazy<std::sync::Mutex<Option<ProxyHandle>>> =
    once_cell::sync::Lazy::new(|| std::sync::Mutex::new(None));

fn build_proxy_client(socks5_proxy: &Option<String>) -> Result<reqwest::Client, String> {
    let mut builder = reqwest::Client::builder()
        .connect_timeout(std::time::Duration::from_secs(10))
        .tcp_keepalive(std::time::Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::none());
    if let Some(p) = socks5_proxy {
        builder =
            builder.proxy(reqwest::Proxy::all(p).map_err(|e| format!("Invalid proxy: {}", e))?);
    }
    builder
        .build()
        .map_err(|e| format!("Failed to create proxy client: {}", e))
}

async fn luci_login(
    client: &reqwest::Client,
    router_ip: &str,
    username: &str,
    password: &str,
) -> Result<String, String> {
    let login_url = format!("http://{}/cgi-bin/luci/", router_ip);
    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(30),
        client
            .post(&login_url)
            .form(&[("luci_username", username), ("luci_password", password)])
            .send(),
    )
    .await
    .map_err(|_| "Login request timed out".to_string())?
    .map_err(|e| format!("Login request failed: {}", e))?;
    let status = resp.status().as_u16();
    let mut found_cookie = String::new();
    for cookie in resp.headers().get_all("set-cookie") {
        let s = cookie.to_str().unwrap_or("");
        if s.starts_with("sysauth=") || s.starts_with("sysauth_http=") {
            found_cookie = s.split(';').next().unwrap_or("").to_string();
            break;
        }
    }
    if !found_cookie.is_empty() {
        return Ok(found_cookie);
    }
    // Collect first 3 cookies for debug
    let debug_cookies: Vec<_> = resp
        .headers()
        .get_all("set-cookie")
        .iter()
        .filter_map(|c| c.to_str().ok())
        .take(3)
        .collect();
    Err(format!(
        "No sysauth cookie in login response (HTTP {status}, cookies: {:?})",
        debug_cookies
    ))
}

fn is_html(resp: &reqwest::Response) -> bool {
    resp.headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .map(|ct| ct.contains("text/html"))
        .unwrap_or(false)
}

const LOGIN_PAGE_SNIFF_LIMIT: u64 = 512 * 1024;

// LuCI renders its login form with a `luci_username` field, so a 200 HTML page
// containing it means the sysauth session held by the proxy has expired.
fn is_login_page_html(bytes: &[u8]) -> bool {
    bytes
        .windows(b"luci_username".len())
        .any(|window| window == b"luci_username")
}

fn collect_passthrough_headers(resp: &reqwest::Response) -> Vec<(String, String)> {
    resp.headers()
        .iter()
        .filter(|(name, _)| {
            let n = name.as_str().to_lowercase();
            !matches!(
                n.as_str(),
                "transfer-encoding"
                    | "connection"
                    | "keep-alive"
                    | "proxy-authenticate"
                    | "proxy-authorization"
                    | "te"
                    | "trailer"
                    | "upgrade"
                    | "content-length"
                    | "content-disposition"
                    | "content-security-policy"
                    | "content-security-policy-report-only"
                    | "x-frame-options"
                    | "x-content-type-options"
                    | "cross-origin-embedder-policy"
                    | "cross-origin-opener-policy"
                    | "cross-origin-resource-policy"
            )
        })
        .filter_map(|(name, value)| {
            value
                .to_str()
                .ok()
                .map(|v| (name.as_str().to_string(), v.to_string()))
        })
        .collect()
}

// Same contract as build_proxy_response but for an already-buffered body
// (used by the login-page sniffing path in proxy_request).
fn build_passthrough_response(
    status: StatusCode,
    headers: Vec<(String, String)>,
    body: Bytes,
    router_ip: &str,
    router_id: &str,
) -> Result<Response<ProxyBody>, hyper::Error> {
    let mut builder = Response::builder()
        .status(status)
        .header("content-length", body.len().to_string())
        .header("cross-origin-resource-policy", "cross-origin")
        .header(
            "set-cookie",
            format!("__et_router={router_id}; Path=/; SameSite=Lax"),
        )
        .header("x-content-type-options", "nosniff");
    for (name, value) in headers {
        let value = if name.eq_ignore_ascii_case("location") {
            rewrite_location(&value, router_ip)
        } else {
            value
        };
        builder = builder.header(name, value);
    }
    Ok(builder.body(full_proxy_body(body)).unwrap())
}

async fn proxy_request(
    req: Request<Incoming>,
    state: &std::sync::Arc<ProxyState>,
) -> Result<Response<ProxyBody>, hyper::Error> {
    let request_path = req
        .uri()
        .path_and_query()
        .map(|pq| pq.as_str())
        .unwrap_or("/")
        .to_string();
    let path = strip_internal_router_query(&request_path);
    let router_id = request_router_id(&request_path, req.headers(), state);
    let Some(ctx) = state.router(&router_id) else {
        return build_error_response("Router session is not available");
    };
    let target_url = format!("http://{}{}", ctx.router_ip, path);
    if request_path.starts_with("/__easytier_download__") {
        // The replay is served once: the full body is already buffered at this
        // point, so the entry is removed with its file instead of lingering (and
        // without a stale fallback that could serve the wrong bytes).
        let cached = cached_download_key_from_request(&request_path)
            .and_then(|cache_key| ctx.download_cache.lock().unwrap().remove(&cache_key));
        if let Some(entry) = &cached {
            let path = entry.path.clone();
            tokio::spawn(async move {
                let _ = tokio::fs::remove_file(path).await;
            });
        }
        return match cached {
            Some(cached) => cached_download_response(&cached)
                .await
                .or_else(|error| build_error_response(&error)),
            None => build_error_response("Download is no longer available"),
        };
    }
    let method = req.method().clone();
    let request_content_type = header_value(req.headers(), "content-type");
    let request_length = content_length(req.headers());
    let sec_fetch_dest = header_value(req.headers(), "sec-fetch-dest");
    let report_upload = is_upload_request(&method, request_content_type.as_deref(), request_length);
    // Devices such as routers under firmware flash power off before answering;
    // track delivered body bytes so the response phase can tell that apart from
    // a genuinely failed upload.
    let upload_watch = report_upload.then(|| std::sync::Arc::new(UploadWatch::new()));

    let cookie = ctx.cookie.lock().await.clone();
    let browser_cookie = upstream_browser_cookie(req.headers());
    let cookie_header = match browser_cookie {
        Some(browser_cookie) if !cookie.is_empty() => format!("{cookie}; {browser_cookie}"),
        Some(browser_cookie) => browser_cookie,
        None => cookie,
    };
    let mut proxy_req = ctx
        .client
        .request(method.clone(), &target_url)
        .header("Cookie", &cookie_header);

    for (name, value) in req.headers() {
        let n = name.as_str().to_lowercase();
        if n != "host"
            && n != "cookie"
            && n != "origin"
            && n != "referer"
            && n != "transfer-encoding"
            && let Ok(v) = value.to_str()
        {
            proxy_req = proxy_req.header(name.as_str(), v);
        }
    }

    let (_parts, body) = req.into_parts();
    let has_body = method != reqwest::Method::GET && method != reqwest::Method::HEAD;
    if has_body {
        let body_stream = tracked_transfer_stream(
            body.into_data_stream(),
            ctx.app.clone(),
            "upload",
            path.clone(),
            None,
            request_content_type.clone(),
            request_length,
            None,
            report_upload,
            upload_watch.clone(),
        );
        proxy_req = proxy_req.body(reqwest::Body::wrap_stream(body_stream));
    }

    let resp =
        match tokio::time::timeout(std::time::Duration::from_secs(30), proxy_req.send()).await {
            Err(_) => {
                report_upload_outcome(
                    &ctx.app,
                    upload_watch.as_ref(),
                    &path,
                    request_content_type.clone(),
                    request_length,
                    "Router request timed out",
                );
                return build_error_response("Router request timed out");
            }
            Ok(Err(e)) => {
                report_upload_outcome(
                    &ctx.app,
                    upload_watch.as_ref(),
                    &path,
                    request_content_type.clone(),
                    request_length,
                    &e.to_string(),
                );
                return build_error_response(&e.to_string());
            }
            Ok(Ok(resp)) => resp,
        };

    // Only track page navigations (HTML), not resource loads (CSS/JS/images)
    if is_html(&resp) {
        *ctx.shared.last_path.lock().unwrap() = path.to_string();
    }

    // If session expired (redirect to login), re-login and retry once
    let is_login_redirect = resp.status() == reqwest::StatusCode::FOUND
        && resp
            .headers()
            .get("location")
            .and_then(|v| v.to_str().ok())
            .map(|loc| loc.contains("login"))
            .unwrap_or(false);

    if is_login_redirect {
        drop(resp);
        match luci_login(&ctx.client, &ctx.router_ip, &ctx.username, &ctx.password).await {
            Ok(new_cookie) => {
                *ctx.cookie.lock().await = new_cookie.clone();
                if has_body {
                    return build_error_response("Session expired during upload, please retry");
                }
                let retry_req = ctx
                    .client
                    .request(method.clone(), &target_url)
                    .header("Cookie", &new_cookie);
                let retry_resp = match retry_req.send().await {
                    Ok(r) => r,
                    Err(e) => return build_error_response(&e.to_string()),
                };
                if is_html(&retry_resp) {
                    *ctx.shared.last_path.lock().unwrap() = path.to_string();
                }
                return build_proxy_response(
                    retry_resp,
                    &ctx,
                    &router_id,
                    &path,
                    &method,
                    sec_fetch_dest.as_deref(),
                )
                .await;
            }
            Err(e) => return build_error_response(&e.to_string()),
        }
    }

    // LuCI serves its login page with HTTP 200 (no redirect) once the sysauth
    // session expires while the page sits idle. Sniff small HTML GETs and
    // transparently re-login once, so refresh and in-page navigation recover
    // the session without ever showing the login form.
    if !has_body && method == reqwest::Method::GET && is_html(&resp) {
        let is_attachment = header_value(resp.headers(), "content-disposition")
            .map(|v| v.to_ascii_lowercase().contains("attachment"))
            .unwrap_or(false);
        let within_sniff_limit =
            content_length(resp.headers()).unwrap_or(0) <= LOGIN_PAGE_SNIFF_LIMIT;
        if !is_attachment && within_sniff_limit {
            let status = resp.status();
            let headers = collect_passthrough_headers(&resp);
            match resp.bytes().await {
                Ok(bytes) => {
                    if is_login_page_html(&bytes)
                        && let Ok(new_cookie) =
                            luci_login(&ctx.client, &ctx.router_ip, &ctx.username, &ctx.password)
                                .await
                    {
                        *ctx.cookie.lock().await = new_cookie.clone();
                        return match ctx
                            .client
                            .request(reqwest::Method::GET, &target_url)
                            .header("Cookie", &new_cookie)
                            .send()
                            .await
                        {
                            Ok(retry_resp) => {
                                build_proxy_response(
                                    retry_resp,
                                    &ctx,
                                    &router_id,
                                    &path,
                                    &method,
                                    sec_fetch_dest.as_deref(),
                                )
                                .await
                            }
                            Err(e) => build_error_response(&e.to_string()),
                        };
                    }
                    return build_passthrough_response(
                        status,
                        headers,
                        bytes,
                        &ctx.router_ip,
                        &router_id,
                    );
                }
                Err(e) => return build_error_response(&e.to_string()),
            }
        }
    }

    build_proxy_response(
        resp,
        &ctx,
        &router_id,
        &path,
        &method,
        sec_fetch_dest.as_deref(),
    )
    .await
}

async fn build_proxy_response(
    resp: reqwest::Response,
    ctx: &std::sync::Arc<ProxyCtx>,
    router_id: &str,
    path: &str,
    method: &reqwest::Method,
    sec_fetch_dest: Option<&str>,
) -> Result<Response<ProxyBody>, hyper::Error> {
    let status =
        StatusCode::from_u16(resp.status().as_u16()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR);
    let response_content_type = header_value(resp.headers(), "content-type");
    let response_length = content_length(resp.headers());
    let response_content_disposition = header_value(resp.headers(), "content-disposition");
    let filename = response_content_disposition
        .as_deref()
        .and_then(content_disposition_filename);
    let report_download = is_download_response(
        response_content_disposition.as_deref(),
        response_content_type.as_deref(),
        sec_fetch_dest,
        path,
    );

    let response_is_html = is_html(&resp);
    let headers: Vec<_> = resp
        .headers()
        .iter()
        .filter(|(name, _)| {
            let n = name.as_str().to_lowercase();
            !(matches!(
                n.as_str(),
                "transfer-encoding"
                    | "connection"
                    | "keep-alive"
                    | "proxy-authenticate"
                    | "proxy-authorization"
                    | "te"
                    | "trailer"
                    | "upgrade"
                    | "content-security-policy"
                    | "content-security-policy-report-only"
                    | "x-frame-options"
                    | "x-content-type-options"
                    | "cross-origin-embedder-policy"
                    | "cross-origin-opener-policy"
                    | "cross-origin-resource-policy"
            ) || response_is_html && n == "content-disposition")
        })
        .map(|(name, value)| (name.clone(), value.clone()))
        .collect();

    // Android webviews cancel the navigation once they hand a download to the
    // host app and replay it via /__easytier_download__, so the body must be
    // buffered. Desktop engines keep streaming the very same response into their
    // own download, so buffering there would only double the disk writes.
    if report_download
        && cfg!(target_os = "android")
        && method != reqwest::Method::HEAD
        && status != StatusCode::NO_CONTENT
        && status != StatusCode::NOT_MODIFIED
    {
        return cache_download_response(
            resp,
            ctx,
            path,
            filename,
            response_content_type,
            response_content_disposition,
            response_length,
            status.as_u16(),
        )
        .await
        .or_else(|error| build_error_response(&error));
    }

    let body = if method == reqwest::Method::HEAD
        || status == StatusCode::NO_CONTENT
        || status == StatusCode::NOT_MODIFIED
    {
        if report_download {
            emit_router_transfer(
                &ctx.app,
                router_transfer_event(
                    "finished",
                    "download",
                    path,
                    filename,
                    response_content_type,
                    response_length,
                    0,
                    0,
                    Some(status.as_u16()),
                    None,
                ),
            );
        }
        full_proxy_body(Bytes::new())
    } else {
        use futures_util::TryStreamExt as _;
        let body_stream = tracked_transfer_stream(
            resp.bytes_stream(),
            ctx.app.clone(),
            "download",
            path.to_string(),
            filename,
            response_content_type,
            response_length,
            Some(status.as_u16()),
            report_download,
            None,
        );
        StreamBody::new(body_stream.map_ok(Frame::data)).boxed_unsync()
    };

    let mut builder = Response::builder().status(status);
    for (name, value) in headers {
        if let Ok(v) = value.to_str() {
            let value = if name.as_str().eq_ignore_ascii_case("location") {
                rewrite_location(v, &ctx.router_ip)
            } else {
                v.to_string()
            };
            builder = builder.header(name.as_str(), value);
        }
    }
    builder = builder.header("cross-origin-resource-policy", "cross-origin");
    builder = builder.header(
        "set-cookie",
        format!("__et_router={router_id}; Path=/; SameSite=Lax"),
    );
    if response_is_html {
        builder = builder.header("x-content-type-options", "nosniff");
    }
    Ok(builder.body(body).unwrap())
}

fn build_error_response(msg: &str) -> Result<Response<ProxyBody>, hyper::Error> {
    let builder = Response::builder()
        .status(StatusCode::BAD_GATEWAY)
        .header("content-type", "text/plain; charset=utf-8");
    Ok(builder
        .body(full_proxy_body(Bytes::from(msg.to_string())))
        .unwrap())
}

async fn run_proxy(
    listener: TcpListener,
    state: std::sync::Arc<ProxyState>,
    mut shutdown_rx: tokio::sync::oneshot::Receiver<()>,
) {
    loop {
        tokio::select! {
            _ = &mut shutdown_rx => { break; }
            result = listener.accept() => {
                match result {
                    Ok((stream, _addr)) => {
                        let io = TokioIo::new(stream);
                        let state2 = state.clone();
                        tokio::spawn(async move {
                            let svc = service_fn(move |req| {
                                let state3 = state2.clone();
                                async move { proxy_request(req, &state3).await }
                            });
                            let _ = http1::Builder::new()
                                .half_close(true)
                                .serve_connection(io, svc)
                                .await;
                        });
                    }
                    Err(_) => { /* accept error, continue */ }
                }
            }
        }
    }
}

fn stop_proxy_inner() {
    let mut guard = PROXY.lock().unwrap();
    if let Some(handle) = guard.take() {
        let _ = handle.shutdown_tx.send(());
    }
}

async fn bind_proxy_listener(preferred_port: Option<u16>) -> Result<TcpListener, String> {
    for port in preferred_port.into_iter().chain(std::iter::once(0)) {
        for _ in 0..20 {
            let socket =
                TcpSocket::new_v4().map_err(|e| format!("Failed to create proxy socket: {e}"))?;
            socket
                .set_reuseaddr(true)
                .map_err(|e| format!("Failed to configure proxy socket: {e}"))?;
            if let Err(e) = socket.bind(std::net::SocketAddr::from(([127, 0, 0, 1], port))) {
                if port != 0 {
                    let _ = e;
                    tokio::time::sleep(std::time::Duration::from_millis(25)).await;
                    continue;
                }
                return Err(format!("Failed to bind local port {port}: {e}"));
            }
            match socket.listen(1024) {
                Ok(listener) => return Ok(listener),
                Err(e) if port != 0 => {
                    let _ = e;
                    tokio::time::sleep(std::time::Duration::from_millis(25)).await;
                }
                Err(e) => return Err(format!("Failed to listen on local port {port}: {e}")),
            }
        }
    }
    Err("Failed to bind local proxy port".to_string())
}

#[tauri::command]
async fn luci_proxy_start(
    app: AppHandle,
    router_id: String,
    router_ip: String,
    username: String,
    password: String,
    socks5_proxy: Option<String>,
) -> Result<String, String> {
    if router_id.trim().is_empty() {
        return Err("router_id is required".to_string());
    }

    let path_type = if socks5_proxy.is_some() {
        "tunnel"
    } else {
        "lan"
    };
    // The proxy may already serve this exact router (the id hashes ip +
    // credentials). Reuse it, but always auto-login again: the stored session
    // expires while the page sits idle, and replaying the stale cookie would
    // just show the LuCI login page again.
    let reuse = {
        let guard = PROXY.lock().unwrap();
        guard.as_ref().and_then(|handle| {
            handle
                .state
                .router(&router_id)
                .filter(|ctx| {
                    ctx.router_ip == router_ip
                        && *ctx.shared.last_path_type.lock().unwrap() == path_type
                })
                .map(|ctx| {
                    (
                        handle.port,
                        handle.state.clone(),
                        std::sync::Arc::clone(&ctx),
                    )
                })
        })
    };
    if let Some((port, state, old)) = reuse {
        let client = build_proxy_client(&socks5_proxy)?;
        if let Ok(cookie) = luci_login(&client, &router_ip, &username, &password).await {
            let ctx = std::sync::Arc::new(ProxyCtx {
                app: old.app.clone(),
                client,
                cookie: Mutex::new(cookie),
                router_ip: router_ip.clone(),
                username: username.clone(),
                password: password.clone(),
                shared: old.shared.clone(),
                download_cache: std::sync::Mutex::new(HashMap::new()),
                download_dir: old.download_dir.clone(),
            });
            state
                .routers
                .write()
                .unwrap()
                .insert(router_id.clone(), ctx);
        }
        // On login failure keep the old context — proxy_request re-logs in
        // on demand once the router is reachable again.
        *state.active_router_id.lock().unwrap() = router_id;
        return Ok(format!("http://127.0.0.1:{}", port));
    }

    let client = build_proxy_client(&socks5_proxy)?;
    let cookie = luci_login(&client, &router_ip, &username, &password).await?;
    let download_dir = app
        .path()
        .cache_dir()
        .map(|path| path.join("router-downloads"))
        .unwrap_or_else(|_| std::env::temp_dir().join("easytier-router-downloads"));
    tokio::fs::create_dir_all(&download_dir)
        .await
        .map_err(|e| format!("Failed to create download cache directory: {e}"))?;

    let shared = std::sync::Arc::new(SharedState {
        last_path: std::sync::Mutex::new("/cgi-bin/luci/admin/".to_string()),
        last_path_type: std::sync::Mutex::new(path_type.to_string()),
    });
    let ctx = std::sync::Arc::new(ProxyCtx {
        app,
        client,
        cookie: Mutex::new(cookie),
        router_ip,
        username,
        password,
        shared,
        download_cache: std::sync::Mutex::new(HashMap::new()),
        download_dir: download_dir.clone(),
    });

    if let Some(handle) = PROXY.lock().unwrap().as_ref() {
        handle
            .state
            .routers
            .write()
            .unwrap()
            .insert(router_id.clone(), ctx);
        *handle.state.active_router_id.lock().unwrap() = router_id;
        return Ok(format!("http://127.0.0.1:{}", handle.port));
    }

    let listener = bind_proxy_listener(Some(32260)).await?;
    let port = listener.local_addr().unwrap().port();
    let state = std::sync::Arc::new(ProxyState {
        routers: std::sync::RwLock::new(HashMap::from([(router_id.clone(), ctx)])),
        active_router_id: std::sync::Mutex::new(router_id),
    });

    let (shutdown_tx, shutdown_rx) = tokio::sync::oneshot::channel();
    let state_for_server = state.clone();
    tokio::spawn(async move { run_proxy(listener, state_for_server, shutdown_rx).await });
    *PROXY.lock().unwrap() = Some(ProxyHandle {
        port,
        shutdown_tx,
        state,
    });

    Ok(format!("http://127.0.0.1:{}", port))
}

#[tauri::command]
async fn luci_proxy_stop() -> Result<(), String> {
    stop_proxy_inner();
    Ok(())
}

#[tauri::command]
async fn luci_get_last_path(router_id: Option<String>) -> Result<String, String> {
    let guard = PROXY.lock().unwrap();
    let Some(handle) = guard.as_ref() else {
        return Ok("/cgi-bin/luci/admin/".to_string());
    };
    let router_id = router_id.unwrap_or_else(|| handle.state.active_router_id());
    match handle.state.router(&router_id) {
        Some(ctx) => Ok(ctx.shared.last_path.lock().unwrap().clone()),
        None => Ok("/cgi-bin/luci/admin/".to_string()),
    }
}

// 获取日志目录的辅助函数
fn get_log_dir(app: &tauri::AppHandle) -> Result<std::path::PathBuf, tauri::Error> {
    if cfg!(target_os = "android") {
        // Android: cache_dir + logs 子目录
        app.path().cache_dir().map(|p| p.join("logs"))
    } else {
        // 其他平台: 默认日志目录
        app.path().app_log_dir()
    }
}

#[tauri::command]
async fn get_log_dir_path(app: tauri::AppHandle) -> Result<String, String> {
    match get_log_dir(&app) {
        Ok(log_dir) => {
            std::fs::create_dir_all(&log_dir).ok();
            Ok(log_dir.to_string_lossy().to_string())
        }
        Err(e) => Err(format!("Failed to get log directory: {}", e)),
    }
}

#[cfg(not(target_os = "android"))]
fn toggle_window_visibility(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let visible = window.is_visible().unwrap_or_default();
        let minimized = window.is_minimized().unwrap_or_default();
        let focused = window.is_focused().unwrap_or_default();

        let should_show = !visible || minimized || !focused;
        if should_show {
            if !visible {
                let _ = window.show();
            }
            if minimized {
                let _ = window.unminimize();
            }
            if !focused {
                let _ = window.set_focus();
            }
            let _ = set_dock_visibility(app.clone(), true);
        } else {
            let _ = window.hide();
            let _ = set_dock_visibility(app.clone(), false);
        }
    }
}

fn get_exe_path() -> String {
    if let Ok(appimage_path) = std::env::var("APPIMAGE")
        && !appimage_path.is_empty()
    {
        return appimage_path;
    }
    std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default()
}

#[cfg(not(target_os = "android"))]
fn check_sudo() -> bool {
    let is_elevated = elevate::Command::is_elevated();
    if !is_elevated {
        let exe_path = get_exe_path();
        let stdcmd = std::process::Command::new(&exe_path);
        elevate::Command::new(stdcmd)
            .output()
            .expect("Failed to run elevated command");
    }
    is_elevated
}

mod manager {
    use super::*;
    use async_trait::async_trait;
    use easytier::web_client::WebClientHooks;
    use easytier_core::management::application_client::{ApplicationClient, ManagementHost};
    pub(super) use easytier_core::management::application_client::{
        PersistedConfigSource, StoredConfig as StoredGuiConfig,
    };
    pub(super) type GUIClientManager = ApplicationClient<GuiHost>;

    #[derive(Clone)]
    pub(super) struct GuiHost(pub(super) AppHandle);

    #[async_trait]
    impl ManagementHost for GuiHost {
        fn emit<S: serde::Serialize + Clone>(&self, event: &str, payload: S) -> anyhow::Result<()> {
            Emitter::emit(&self.0, event, payload)?;
            Ok(())
        }
        fn shared_tun(&self) -> bool {
            cfg!(target_os = "android")
        }
        async fn observe_instance(&self, instance_id: Uuid) {
            #[cfg(not(target_os = "android"))]
            let _ = instance_id;
            #[cfg(target_os = "android")]
            let app = &self.0;
            #[cfg(target_os = "android")]
            let instance_id = &instance_id;
            #[cfg(target_os = "android")]
            if let Some(instance_manager) = super::INSTANCE_MANAGER.read().await.as_ref() {
                let instance_uuid = *instance_id;
                if let Some(instance) = instance_manager.instance(instance_uuid) {
                    if let Some(mut event_receiver) = subscribe_native_instance_event(&instance) {
                        let app_clone = app.clone();
                        let instance_id_clone = *instance_id;
                        tokio::spawn(async move {
                            use easytier::common::global_ctx::GlobalCtxEvent;
                            use tokio::sync::broadcast::error::RecvError;
                            let instance_id_str = instance_id_clone.to_string();
                            loop {
                                match event_receiver.recv().await {
                                    Ok(
                                        GlobalCtxEvent::DhcpIpv4Changed(_, _)
                                        | GlobalCtxEvent::DhcpIpv4Conflicted(_)
                                        | GlobalCtxEvent::DhcpIpv6Changed(_, _)
                                        | GlobalCtxEvent::DhcpIpv6Conflicted(_),
                                    ) => {
                                        let _ = app_clone.emit("dhcp_ip_changed", &instance_id_str);
                                    }
                                    Ok(
                                        GlobalCtxEvent::ProxyCidrsUpdated(_, _)
                                        | GlobalCtxEvent::PublicIpv6Changed(_, _)
                                        | GlobalCtxEvent::PublicIpv6RoutesUpdated(_, _),
                                    ) => {
                                        let _ =
                                            app_clone.emit("proxy_cidrs_updated", &instance_id_str);
                                    }
                                    Ok(_) => {}
                                    Err(RecvError::Closed) => break,
                                    Err(RecvError::Lagged(_)) => {
                                        let _ = app_clone.emit("event_lagged", &instance_id_str);
                                        event_receiver = event_receiver.resubscribe();
                                    }
                                }
                            }
                        });
                    }
                }
            }
        }
    }
    pub(super) struct GuiHooks {
        pub(super) app: AppHandle,
    }

    #[async_trait]
    impl WebClientHooks for GuiHooks {
        async fn pre_run_network_instance(
            &self,
            cfg: &easytier::common::config::TomlConfigLoader,
        ) -> Result<(), String> {
            let client_manager = get_client_manager!()?;
            client_manager
                .pre_run_network_instance_hook(
                    &manager::GuiHost(self.app.clone()),
                    cfg,
                    PersistedConfigSource::from_runtime_source(cfg.get_network_config_source()),
                )
                .await
        }

        async fn post_run_network_instance(&self, instance_id: &uuid::Uuid) -> Result<(), String> {
            let client_manager = get_client_manager!()?;
            client_manager
                .post_run_network_instance_hook(&manager::GuiHost(self.app.clone()), instance_id)
                .await
                .map(|_| ())
        }

        async fn post_remove_network_instances(&self, ids: &[uuid::Uuid]) -> Result<(), String> {
            let client_manager = get_client_manager!()?;
            client_manager
                .post_remote_remove_network_instances_hook(&manager::GuiHost(self.app.clone()), ids)
                .await
        }
    }
}

#[cfg(not(target_os = "android"))]
mod service {
    use anyhow::Context;

    #[derive(Clone, serde::Serialize, serde::Deserialize)]
    pub struct ServiceOptions {
        pub(super) config_dir: String,
        pub(super) rpc_portal: String,
        pub(super) file_log_level: String,
        pub(super) file_log_dir: String,
        pub(super) config_server: Option<String>,
    }
    impl ServiceOptions {
        fn to_args_vec(&self) -> Vec<std::ffi::OsString> {
            let mut args = vec![
                "--config-dir".into(),
                self.config_dir.clone().into(),
                "--rpc-portal".into(),
                self.rpc_portal.clone().into(),
                "--file-log-level".into(),
                self.file_log_level.clone().into(),
                "--file-log-dir".into(),
                self.file_log_dir.clone().into(),
                "--daemon".into(),
            ];

            if let Some(config_server) = &self.config_server {
                args.push("--config-server".into());
                args.push(config_server.clone().into());
            }

            args
        }
    }

    #[cfg(target_os = "macos")]
    fn service_environment() -> Option<Vec<(String, String)>> {
        // System LaunchDaemons run as root but launchd does not provide HOME.
        Some(vec![("HOME".to_string(), "/var/root".to_string())])
    }

    #[cfg(not(target_os = "macos"))]
    fn service_environment() -> Option<Vec<(String, String)>> {
        None
    }

    pub fn install(opts: ServiceOptions) -> anyhow::Result<()> {
        let service = easytier::service_manager::Service::new(env!("CARGO_PKG_NAME").to_string())?;
        let options = easytier::service_manager::ServiceInstallOptions {
            program: super::get_exe_path().into(),
            args: opts.to_args_vec(),
            work_directory: std::env::current_dir()?,
            environment: service_environment(),
            disable_autostart: false,
            description: Some("EasyTier Gui Service".to_string()),
            display_name: Some("EasyTier Gui Service".to_string()),
            disable_restart_on_failure: false,
        };
        service
            .install(&options)
            .with_context(|| "Failed to install service")?;
        Ok(())
    }

    pub fn uninstall() -> anyhow::Result<()> {
        let service = easytier::service_manager::Service::new(env!("CARGO_PKG_NAME").to_string())?;
        service.uninstall()?;
        Ok(())
    }

    pub fn set_status(enable: bool) -> anyhow::Result<()> {
        use easytier::service_manager::*;
        let service = Service::new(env!("CARGO_PKG_NAME").to_string())?;
        let status = service.status()?;
        if enable && status != ServiceStatus::Running {
            service.start().with_context(|| "Failed to start service")?;
        } else if !enable && status == ServiceStatus::Running {
            service.stop().with_context(|| "Failed to stop service")?;
        } else if status == ServiceStatus::NotInstalled {
            return Err(anyhow::anyhow!("Service not installed"));
        }
        Ok(())
    }

    pub fn status() -> anyhow::Result<easytier::service_manager::ServiceStatus> {
        let service = easytier::service_manager::Service::new(env!("CARGO_PKG_NAME").to_string())?;
        service.status()
    }

    #[cfg(test)]
    mod tests {
        #[test]
        fn service_environment_matches_platform() {
            #[cfg(target_os = "macos")]
            assert_eq!(
                super::service_environment(),
                Some(vec![("HOME".to_string(), "/var/root".to_string())])
            );

            #[cfg(not(target_os = "macos"))]
            assert_eq!(super::service_environment(), None);
        }
    }
}

#[derive(serde::Serialize, serde::Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum UserTrayUpdate {
    Menu { show: String, quit: String },
    RunState { running: bool },
    Tooltip { tooltip: String },
}

#[tauri::command]
fn update_user_tray(update: UserTrayUpdate) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        linux_tray::update(update).map_err(|error| error.to_string())
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = update;
        Err("The tray is managed by this GUI process".to_string())
    }
}

#[tauri::command]
fn uses_user_tray() -> bool {
    #[cfg(target_os = "linux")]
    {
        linux_tray::is_controlled()
    }
    #[cfg(not(target_os = "linux"))]
    {
        false
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run_gui() -> std::process::ExitCode {
    #[cfg(target_os = "linux")]
    if !elevate::Command::is_elevated() {
        return linux_tray::run();
    }

    #[cfg(not(target_os = "android"))]
    if !check_sudo() {
        use std::process;
        process::exit(0);
    }

    setup_panic_handler();
    easytier::utils::init_crypto_provider();

    let mut builder = tauri::Builder::default();

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        // The user-session tray already enforces a single GUI instance.
        // Its elevated child must not compete for the same D-Bus name.
        if !uses_user_tray() {
            builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                app.webview_windows()
                    .values()
                    .next()
                    .expect("Sorry, no window found")
                    .set_focus()
                    .expect("Can't Bring Window to Focus");
            }));
        }
    }

    builder = builder
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_vpnservice::init());

    let app = builder
        .setup(|app| {
            #[cfg(target_os = "linux")]
            if linux_tray::is_controlled() {
                linux_tray::listen(app.handle().clone())?;
            }

            // for logging config
            let Ok(log_dir) = get_log_dir(app.app_handle()) else {
                return Ok(());
            };
            let config = LoggingConfig::builder()
                .file_logger(FileLoggerConfig {
                    dir: Some(log_dir.to_string_lossy().to_string()),
                    level: None,
                    file: None,
                    size_mb: None,
                    count: None,
                })
                .build();
            let Ok(_) = log::init(&config, true) else {
                return Ok(());
            };

            // for tray icon, menu need to be built in js
            #[cfg(not(target_os = "android"))]
            if !uses_user_tray() {
                let _tray_menu = TrayIconBuilder::with_id("main")
                    .show_menu_on_left_click(false)
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            let app = tray.app_handle();
                            toggle_window_visibility(app);
                        }
                    })
                    .icon(tauri::image::Image::from_bytes(include_bytes!(
                        "../icons/icon.png"
                    ))?)
                    .icon_as_template(true)
                    .build(app)?;
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            #[cfg(target_os = "android")]
            android_management::bootstrap_android_management,
            #[cfg(target_os = "android")]
            android_management::save_android_management_preferences,
            parse_network_config,
            generate_network_config,
            run_network_instance,
            collect_network_info,
            get_vpn_portal_info,
            patch_vpn_portal_clients,
            set_logging_level,
            set_tun_fd,
            get_mobile_tun_config,
            easytier_version,
            set_dock_visibility,
            list_network_instance_ids,
            remove_network_instance,
            update_network_config_state,
            save_network_config,
            validate_config,
            get_config,
            load_configs,
            get_network_metas,
            get_management_status,
            init_service,
            set_service_status,
            get_service_status,
            init_rpc_connection,
            is_client_running,
            init_web_client,
            is_web_client_connected,
            http_get,
            http_post,
            http_request,
            http_cancel,
            tcp_ping,
            luci_proxy_start,
            luci_proxy_stop,
            luci_get_last_path,
            get_log_dir_path,
            uses_user_tray,
            update_user_tray,
        ])
        .on_window_event(|_win, event| match event {
            #[cfg(not(target_os = "android"))]
            tauri::WindowEvent::CloseRequested { api, .. } => {
                let _ = _win.hide();
                let _ = set_dock_visibility(_win.app_handle().clone(), false);
                api.prevent_close();
            }
            _ => {}
        })
        .build(tauri::generate_context!())
        .unwrap();

    app.run(|_app, _event| {});

    std::process::ExitCode::SUCCESS
}

pub fn run_cli() -> std::process::ExitCode {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
        .block_on(async { easytier::core::main().await })
}

#[cfg(test)]
mod router_download_tests {
    use super::*;

    #[test]
    fn attachment_disposition_is_always_download() {
        assert!(is_download_response(
            Some("attachment; filename=\"sysupgrade.bin\""),
            Some("application/octet-stream"),
            Some("font"),
            "/cgi-bin/luci/admin/luci-static/x/y.bin"
        ));
    }

    #[test]
    fn font_served_as_octet_stream_is_not_a_download() {
        // uhttpd does not know .woff2 and answers with a generic binary type;
        // Sec-Fetch-Dest marks it as a sub-resource load.
        assert!(!is_download_response(
            None,
            Some("application/octet-stream"),
            Some("font"),
            "/cgi-bin/luci/admin/luci-static/resources/jetbrains-mono-latin.woff2?h=b8f01"
        ));
    }

    #[test]
    fn octet_stream_font_without_fetch_metadata_is_not_a_download() {
        assert!(!is_download_response(
            None,
            Some("application/octet-stream"),
            None,
            "/luci-static/resources/jetbrains-mono-latin.woff2?h=b8f01"
        ));
    }

    #[test]
    fn fetch_or_xhr_binary_is_not_a_download() {
        assert!(!is_download_response(
            None,
            Some("application/octet-stream"),
            Some("empty"),
            "/cgi-bin/luci/rpc/file"
        ));
    }

    #[test]
    fn navigation_to_binary_without_disposition_is_a_download() {
        assert!(is_download_response(
            None,
            Some("application/octet-stream"),
            Some("document"),
            "/cgi-bin/luci/admin/system/firmware/sysupgrade.bin"
        ));
        assert!(is_download_response(
            None,
            Some("application/vnd.android.package-archive"),
            None,
            "/files/tool.apk"
        ));
    }

    #[test]
    fn ordinary_types_are_not_downloads() {
        assert!(!is_download_response(
            None,
            Some("text/html; charset=utf-8"),
            Some("document"),
            "/cgi-bin/luci/admin/"
        ));
        assert!(!is_download_response(
            None,
            Some("text/css"),
            Some("style"),
            "/luci-static/resources/c/main.css?h=1"
        ));
    }
}
