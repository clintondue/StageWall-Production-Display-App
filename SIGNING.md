# Signing StageWall

Signed installers show who made them, and Macs open them without **Open Anyway**. Mac and Windows are separate: do either one first. Until you switch one on, its installers are built exactly as before, unsigned.

## Try it without certificates

**Actions ▸ Build installers ▸ Run workflow**, choose the branch, and set **Signing** to **test signature, nothing is published**. Every file gets a test signature, and the installers are installed and run on a Windows PC and an Apple silicon Mac at GitHub. Your own computer still warns about these installers.

## Where the settings go

GitHub ▸ the repository ▸ **Settings ▸ Environments ▸ New environment**, named `signing`. Under **Deployment branches and tags**, allow `main` (and `signing` while testing). Add the secrets below there. If the repository is private and your GitHub plan has no environments, add them under **Settings ▸ Secrets and variables ▸ Actions** instead; the names are the same.

Never put certificates or passwords in the code, a chat or an email. Keep a safe copy of the `.p12` files and their password.

## Mac

You need the Apple Developer Program. Customers see the name on that account, so choose first between your own name and a company's.

1. On a Mac: **Keychain Access ▸ Certificate Assistant ▸ Request a Certificate From a Certificate Authority**, saved to disk.
2. At developer.apple.com ▸ **Certificates**, make two with that request: **Developer ID Application** and **Developer ID Installer**. Download and double-click both.
3. In Keychain Access ▸ **My Certificates**, export each one as a `.p12` file, both with the same password.
4. At appstoreconnect.apple.com ▸ **Users and Access ▸ Integrations ▸ App Store Connect API**, make a **team key** with the role **Developer**. Download the `.p8` file: this is possible only once.
5. Add the secrets:

| Secret | What goes in |
|---|---|
| `MAC_APP_P12` | In Terminal: `base64 -i application.p12 \| pbcopy`, then paste |
| `MAC_INSTALLER_P12` | The same with `installer.p12` |
| `MAC_P12_PASSWORD` | The password of both `.p12` files |
| `APPLE_KEY_P8` | The whole text of the `.p8` file |
| `APPLE_KEY_ID` | The key's ID |
| `APPLE_ISSUER_ID` | The issuer ID above the list of keys |

6. **Settings ▸ Secrets and variables ▸ Actions ▸ Variables**: add `SIGN_MAC` with the value `on`.

## Windows

You need a code signing certificate with **cloud signing**. One on a USB key doesn't work, because GitHub does the signing. The build signs with [Jsign](https://ebourg.github.io/jsign/), so check that the company's service is in its list before you pay.

| Secret | What goes in |
|---|---|
| `WIN_STORETYPE` | Jsign's name for the service, such as `ESIGNER` (SSL.com) or `DIGICERTONE` (DigiCert) |
| `WIN_STOREPASS` | The sign-in for the service, as Jsign's page describes it |
| `WIN_ALIAS` | Which certificate to use |
| `WIN_KEYSTORE`, `WIN_KEYPASS` | Only if Jsign's page asks for them for that service |

Then add the variable `SIGN_WINDOWS` with the value `on`. A release signs about 25 files. Some services count signatures, so check your plan. Windows can still warn about a new certificate until enough people have installed the app.

## Check the real signature, then release

1. Run the workflow with **signed for real, nothing is published**.
2. Download the installers from the run and go through **Signed build** in [TESTING.md](TESTING.md).
3. From then on, every new version on `main` is signed. If one signature is missing or wrong, or Apple doesn't accept an app, nothing is published.

Renew the certificates before they expire. Versions already released keep working.
