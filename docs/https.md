# HTTPS for Jellyfin

Browsers permit WebGPU only on HTTPS or `localhost`. On a plain HTTP address, the plugin uses WebGL, so HTTPS is optional.

A plugin cannot change this rule, because the browser removes WebGPU before the page starts.

| Method | Exposure to the internet | Notes |
|---|---|---|
| **Tailscale Serve** | None, only your Tailscale network | Recommended if you already use Tailscale. Certificates renew automatically |
| Reverse proxy, for example Caddy | Your decision | Good if you have your own domain |
| Built-in HTTPS of Jellyfin | Your decision | You must renew the certificate yourself. The Jellyfin project plans to remove this function |
| Local certificate authority (mkcert) | None | You must install the certificate on each device |
| Cloudflare Tunnel | Public | The terms of the usual plans restrict video |

## WebGPU without HTTPS

Chromium browsers have a setting that treats one HTTP address as secure. Tested with Brave.

> **Caution:** This setting gives the address the same rights as an HTTPS address, but without encryption. Use it only for your own server in a network that you trust.

1. Open `brave://flags/#unsafely-treat-insecure-origin-as-secure`. In Chrome, use `chrome://` in place of `brave://`.
2. Enter the address of Jellyfin, for example `http://192.168.1.10:8096`.
3. Select **Enabled** and restart the browser.

Each browser needs its own setting.

## Tailscale Serve

> **Caution:** The name of the computer becomes public in the certificate logs. Rename the computer in Tailscale first if its name contains private data.

1. In the Tailscale admin console, open **DNS**. Enable **MagicDNS** and **HTTPS Certificates**.
2. On the Jellyfin server, run `tailscale serve --bg 8096`.
3. Run `tailscale serve status` to see the new `https://` address.
4. In Jellyfin, open **Dashboard > Networking** and add `127.0.0.1` to **Known proxies**. Restart Jellyfin.
5. Open the new address and sign in again.

The old HTTP address continues to operate. To undo the change, run `tailscale serve reset`. This command removes all Serve settings of that computer.

Do not use `tailscale funnel`. It makes the server public.

## Sources

- [Tailscale Serve](https://tailscale.com/kb/1242/tailscale-serve) and [HTTPS certificates](https://tailscale.com/kb/1153/enabling-https)
- [Jellyfin: reverse proxy](https://jellyfin.org/docs/general/post-install/networking/reverse-proxy/) and [12.0 release notes](https://jellyfin.org/posts/jellyfin-release-12.0/)
- [Cloudflare: video delivery](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/delivering-videos-with-cloudflare/)
