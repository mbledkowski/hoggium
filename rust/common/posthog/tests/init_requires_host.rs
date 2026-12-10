//! `common_posthog::init` must leave the global client disabled when the operator
//! configured only part of what internal telemetry needs (a key without an endpoint,
//! or an endpoint without a key). A partially configured service must not fall back to
//! an SDK-hosted default endpoint, and capturing through a disabled client must be a
//! no-op rather than a delivery attempt.
//!
//! One test per binary: `init` drives a process-global client.

use std::sync::Arc;

#[tokio::test]
async fn an_incomplete_configuration_never_constructs_a_client() {
    common_posthog::init("no-endpoint-test", Some("phc_test_key"), "   ")
        .await
        .expect("a blank endpoint is a disabled client, not a startup failure");
    assert!(posthog::global_is_disabled());

    // Capturing through the disabled client is safe and local: no client exists to send with.
    common_posthog::capture_exception(
        Arc::new(std::io::Error::new(std::io::ErrorKind::Other, "boom")),
        std::iter::empty(),
    );

    common_posthog::init("empty-key-test", Some(""), "http://localhost:8010")
        .await
        .expect("a blank key is a disabled client, not a startup failure");
    assert!(posthog::global_is_disabled());
}
