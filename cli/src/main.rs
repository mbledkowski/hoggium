use posthog_cli::{
    cmd,
    safe_eprintln,
    utils::{broken_pipe::BrokenPipeSafeStderr, ci::init_detailed_diagnostics},
};

fn main() {
    let subscriber = tracing_subscriber::fmt()
        .with_writer(BrokenPipeSafeStderr)
        .with_env_filter(
            tracing_subscriber::EnvFilter::builder()
                .with_default_directive(tracing::Level::INFO.into())
                .from_env_lossy(),
        )
        .finish();

    tracing::subscriber::set_global_default(subscriber).expect("Failed to set tracing subscriber");
    init_detailed_diagnostics();

    let result = cmd::Cli::run();

    match result {
        // A child process (the `api` proxy) failed: exit with the child's code.
        Ok(Some(code)) if code != 0 => std::process::exit(code),
        Ok(_) => {}
        Err(e) => {
            safe_eprintln!("Oops! {e}");

            let mut source = e.source();
            if source.is_some() {
                safe_eprintln!("\nCaused by:");
                let mut index = 0;
                while let Some(err) = source {
                    safe_eprintln!("    {index}: {err}");
                    source = err.source();
                    index += 1;
                }
            };
            std::process::exit(1);
        }
    }
}
