import { launch } from 'puppeteer-core'

import { config } from './config.mjs'

// One browser per session, so no flag needs to vary within a browser. The two hardening flags hold
// in both modes: QUIC would sidestep an HTTP proxy, and WebRTC would otherwise find a direct UDP
// path to the page's peers.
const HARDENING_ARGS = [
    '--disable-quic',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--disable-component-update',
    '--disable-domain-reliability',
]

function proxyArgs() {
    const { proxy } = config
    if (!proxy) {
        return []
    }
    const args = [`--proxy-server=${proxy.server}`]
    if (proxy.bypass) {
        args.push(`--proxy-bypass-list=${proxy.bypass}`)
        return args
    }
    // "<-loopback>" cancels Chromium's implicit bypass for localhost and link-local addresses.
    // The resolver rule removes the last direct path: with no name resolution of its own, Chromium
    // cannot connect anywhere but the proxy, whatever a page or a failed proxy lookup asks for.
    args.push(`--proxy-bypass-list=<-loopback>`, `--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${proxy.hostname}`)
    return args
}

export async function launchBrowser(protocolTimeout) {
    return launch({
        executablePath: config.chromiumPath,
        headless: true,
        waitForInitialPage: false,
        // The service owns shutdown: it ends its sessions on SIGTERM and exits after them.
        handleSIGINT: false,
        handleSIGTERM: false,
        handleSIGHUP: false,
        protocolTimeout,
        defaultViewport: null,
        args: [...proxyArgs(), ...HARDENING_ARGS],
    })
}

export async function closeBrowser(browser) {
    if (!browser) {
        return
    }
    const chromium = browser.process()
    // Closing pages first drains in-flight CDP calls so CallbackRegistry.clear does not surface
    // TargetCloseError as an uncaught exception on the process.
    await Promise.all((await browser.pages().catch(() => [])).map((page) => page.close({ runBeforeUnload: false }).catch(() => {})))
    await Promise.race([browser.close().catch(() => {}), new Promise((resolve) => setTimeout(resolve, 3000))])
    if (chromium?.exitCode === null && chromium?.signalCode === null) {
        chromium.kill('SIGKILL')
    }
}
