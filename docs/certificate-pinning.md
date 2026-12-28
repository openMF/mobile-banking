# Certificate pinning — gateway.example.org

Pinning is **prepared but not active**. A wrong or expired pin blocks every user until an app update,
so it must be enabled deliberately, with pins confirmed by the team that manages the server certificates.

## 1. Compute the pins (from a trusted network, not a corporate proxy/VPN that inspects TLS)
```
scripts/security/compute-spki-pins.sh gateway.example.org
```
It prints, for each certificate the server presents: subject, issuer, expiry and the SHA-256 SPKI pin.
If the issuer of certificate [0] is a proxy/firewall product instead of the public CA, you are behind
TLS inspection: the pins are wrong. Repeat from another network.

## 2. Choose the pins (always at least two)
- **Primary:** the intermediate CA that issues the server certificate (survives normal certificate renewals).
- **Backup:** a key the server team will switch to if the primary is lost (e.g. the CA's alternate
  intermediate or a pre-generated backup key). Android requires a backup pin; never ship a single pin.
- Set `expiration` ~12 months ahead and add a calendar reminder to refresh pins in an app release before it.
  After that date Android stops enforcing the pins (fails open), it does not block users.

## 3. Enable
In `android/app/src/main/res/xml/network_security_config.xml`, uncomment `<domain-config>` and replace
`YYYY-MM-DD`, `PRIMARY_SPKI_PIN_BASE64=`, `BACKUP_SPKI_PIN_BASE64=`.

## 4. Verify it actually protects the API traffic (mandatory)
The API calls are made by the **WebView** (Angular HttpClient; `CapacitorHttp` is not enabled).
Network Security Config is enforced by Android's native network stack; confirm with this test that the
WebView traffic is blocked too, before relying on it:
1. Build a **release** APK (debug builds trust user CAs via `<debug-overrides>`).
2. Install mitmproxy's CA as a user certificate on the phone and route the phone through mitmproxy.
3. Open the app and sign in.
   - Expected with pinning (and also without it, because release trusts only system CAs): the app
     cannot reach the server; mitmproxy shows TLS handshake failures, no decrypted requests.
4. Install the mitmproxy CA as a **system** CA on a rooted test device/emulator and repeat:
   - Pinning working: requests still fail.
   - Requests succeed: the WebView is not enforcing `<pin-set>`. Then the options are routing API calls
     through the native stack (`plugins.CapacitorHttp.enabled: true` in `capacitor.config.json`, which
     needs a full regression test: headers, cookies, CORS, error handling) or a native pinning plugin.
