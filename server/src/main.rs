use std::{io::IsTerminal, time::Duration};

use anyhow::{Context, Result};
use axum::{Router, serve::Listener};
use server::{
    build_app,
    config::{Bind, Config},
    wiki::Wiki,
};
use tokio::{net::TcpListener, sync::oneshot};
use tracing_subscriber::EnvFilter;

#[tokio::main(worker_threads = 2)]
async fn main() -> Result<()> {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_ansi(std::io::stdout().is_terminal())
        .init();

    let config = Config::from_env()?;
    let wiki = Wiki::open(&config).await?;
    wiki.start_background_work();
    let app = build_app(wiki.clone());
    match config.bind {
        Bind::Tcp(address) => {
            let listener = TcpListener::bind(address)
                .await
                .with_context(|| format!("could not listen on {address}"))?;
            tracing::info!("listening on http://{}", listener.local_addr()?);
            serve(listener, app).await?;
        }
        #[cfg(unix)]
        Bind::Socket(path) => {
            // A killed server leaves its socket file behind, and binding would fail on it.
            if path.exists() {
                std::fs::remove_file(&path)?;
            }
            let listener = tokio::net::UnixListener::bind(&path)
                .with_context(|| format!("could not listen on {}", path.display()))?;
            tracing::info!("listening on {}", path.display());
            let app = app.layer(axum::middleware::map_request(server::restore_host));
            serve(listener, app).await?;
        }
    }
    wiki.shut_down().await;
    Ok(())
}

async fn serve<L: Listener>(listener: L, app: Router) -> Result<()>
where
    L::Addr: std::fmt::Debug,
{
    let (stopping, stopped) = oneshot::channel();
    let serve = axum::serve(listener, app).with_graceful_shutdown(async {
        wait_for_stop().await;
        let _ = stopping.send(());
    });
    let out_of_time = async {
        let _ = stopped.await;
        tokio::time::sleep(Duration::from_secs(5)).await;
    };
    tokio::select! {
        result = serve => result?,
        () = out_of_time => tracing::warn!("closing connections that would not finish"),
    }
    Ok(())
}

#[cfg(unix)]
async fn wait_for_stop() {
    use tokio::signal::unix::{SignalKind, signal};
    let mut terminate = signal(SignalKind::terminate()).expect("SIGTERM handler");
    tokio::select! {
        result = tokio::signal::ctrl_c() => result.expect("interrupt handler"),
        _ = terminate.recv() => {}
    }
}

#[cfg(not(unix))]
async fn wait_for_stop() {
    tokio::signal::ctrl_c().await.expect("interrupt handler");
}
