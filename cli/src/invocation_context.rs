use anyhow::Result;
use inquire::{
    validator::{ErrorMessage, Validation},
    CustomUserError,
};
use reqwest::blocking::Client;
use std::{
    io::{self, IsTerminal},
    path::PathBuf,
    sync::OnceLock,
    time::Duration,
};
use uuid::Uuid;

use crate::{
    api::client::PHClient,
    utils::auth::{env_id_validator, get_token, host_validator, token_validator},
};

/// The host a command uses when neither `--host`, the credentials file nor the
/// environment name one. It is the local development origin this repository's
/// stack serves; nothing is sent anywhere unless the operator configured a host.
pub const DEFAULT_HOST: &str = "http://localhost:8010";

// I've decided in my infinite wisdom that global state is fine, actually.
pub static INVOCATION_CONTEXT: OnceLock<InvocationContext> = OnceLock::new();

pub struct InvocationContext {
    pub config: InvocationConfig,
    pub client: PHClient,
    pub is_terminal: bool,

    /// Random per process, used to correlate the pieces of one run in local logs.
    pub invocation_id: String,
}

pub fn current_invocation_id() -> String {
    INVOCATION_CONTEXT
        .get()
        .map(|context| context.invocation_id.clone())
        .unwrap_or_else(|| Uuid::now_v7().to_string())
}

pub fn context() -> &'static InvocationContext {
    INVOCATION_CONTEXT.get().expect("Context has been set up")
}

pub fn init_context(
    host: Option<String>,
    skip_ssl: bool,
    rate_limit: Option<usize>,
    env_file: Option<PathBuf>,
) -> Result<()> {
    let token = get_token(env_file)?;
    let config = InvocationConfig {
        api_key: token.token.clone(),
        host: host.unwrap_or(token.host.unwrap_or(DEFAULT_HOST.to_string())),
        env_id: token.env_id.clone(),
        skip_ssl,
        rate_limit: rate_limit.unwrap_or(480),
    };

    config.validate()?;

    let client: PHClient = PHClient::from_config(config.clone())?;

    INVOCATION_CONTEXT.get_or_init(|| InvocationContext::new(config, client));

    Ok(())
}

#[derive(Clone)]
pub struct InvocationConfig {
    pub api_key: String,
    pub host: String,
    pub env_id: String,
    pub skip_ssl: bool,
    pub rate_limit: usize, // max number of requests per minute
}

impl InvocationConfig {
    pub fn validate(&self) -> Result<()> {
        fn handle_validation(
            validation: Result<Validation, CustomUserError>,
            context: &str,
        ) -> Result<()> {
            let validation = validation.map_err(|err| anyhow::anyhow!("{context}: {err}"))?;
            if let Validation::Invalid(ErrorMessage::Custom(msg)) = validation {
                anyhow::bail!("{context}: {msg:?}");
            }
            Ok(())
        }

        handle_validation(token_validator(&self.api_key), "Invalid Personal API key")?;
        handle_validation(host_validator(&self.host), "Invalid Host")?;
        handle_validation(env_id_validator(&self.env_id), "Invalid Environment ID")?;
        Ok(())
    }
}

impl InvocationContext {
    pub fn new(config: InvocationConfig, client: PHClient) -> Self {
        Self {
            config,
            client,
            is_terminal: io::stdout().is_terminal(),
            invocation_id: Uuid::now_v7().to_string(),
        }
    }

    pub fn build_http_client(&self) -> Result<Client> {
        let client = Client::builder()
            .danger_accept_invalid_certs(self.config.skip_ssl)
            .build()?;
        Ok(client)
    }

    /// Upload client: fails fast on unreachable hosts so retries can reroute to
    /// the fallback endpoint quickly. Downloads keep the default timeouts
    /// because they have no retry or fallback path, and a slow connect there is
    /// better than a failed one.
    pub fn build_upload_http_client(&self) -> Result<Client> {
        let client = Client::builder()
            .danger_accept_invalid_certs(self.config.skip_ssl)
            .connect_timeout(Duration::from_secs(5))
            .build()?;
        Ok(client)
    }
}
