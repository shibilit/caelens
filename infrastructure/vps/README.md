# CAELENS on a VPS

Everything needed to run CAELENS on one Ubuntu server: the website, the API and
PostgreSQL in Docker, Nginx in front, Cloudflare in front of that.

This folder holds **files and a runbook**. Nothing here has touched a real server
yet. The Docker images, Nginx rules, database roles and backup script were tested
on a development PC (see [What was tested](#what-was-tested-and-what-was-not)).

```
              CUSTOMERS               YOU (admin)
                  |                       |
                  v                       v
            CLOUDFLARE  ── Access (sign-in + MFA) ── control.<host> only
        DNS / WAF / CDN / bot rules
                  |
                  v          only Cloudflare's addresses are let through
            Nginx  (ports 80, 443: the ONLY public ports)
           /      |        \
   <host>        api.<host>   control.<host>
   website       API          admin pages + admin API
      \             |             /
       `-------- private Docker networks --------'
                    |
              PostgreSQL            (no published port, no route from outside)
                    |
              Cloudflare R2         (existing bucket, unchanged)
```

Hostnames and secrets are **never** in this repository. They live in
`/home/deploy/caelens/infrastructure/vps/.env` on the server (copy `.env.example`).

## Files

| Path                           | What it is                                                     |
| ------------------------------ | -------------------------------------------------------------- |
| `docker-compose.yml`           | The four containers and a one-off `migrate` job                |
| `nginx/`                       | Nginx settings and per-site rules (rendered from `templates/`) |
| `postgres/init/10-app-role.sh` | Creates the restricted database role the API uses              |
| `scripts/harden-server.sh`     | Prepares a fresh Ubuntu server (two stages, see below)         |
| `scripts/cloudflare-ips.sh`    | Keeps the "only Cloudflare may connect" list current           |
| `scripts/backup.sh`            | Dump, restore-check, encrypt, send off the server              |
| `scripts/deploy.sh`            | Deploys a version, with backup first and rollback after        |
| `../docker/`                   | The two Dockerfiles                                            |
| `.env.example`                 | Every setting the server needs, with placeholders              |

Each command below says **where it runs**: 🖥 your Windows PC (PowerShell), or 🐧 the Ubuntu server.

---

## 1. Before anything: decisions that are yours

| Decision                           | Recommendation                                                                                                                                                                                                            |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Certificate for the origin         | **Cloudflare Origin certificate** (free, 15 years, nothing to renew). Let's Encrypt also works behind Cloudflare, but needs a Cloudflare API token on the server for DNS challenges, which is one more secret to protect. |
| Admin sign-in at Cloudflare Access | Google or GitHub sign-in **with 2-step verification on that account**. Access's emailed one-time PIN is a single factor, not MFA.                                                                                         |
| Postgres major version             | The **same as Neon's, or newer**. Check in the Neon console, then set `POSTGRES_IMAGE`.                                                                                                                                   |
| Stable IP for admin?               | If yours changes, skip IP allow-listing. Access plus MFA covers it without risking a lock-out.                                                                                                                            |

## 2. Prepare the server

### 🖥 On your PC: make a key to sign in with

```powershell
ssh-keygen -t ed25519 -C "caelens-vps-admin"
```

Press Enter for the default location, and **set a passphrase**. Two files appear
in `C:\Users\<you>\.ssh\`: `id_ed25519` (private, never share it) and
`id_ed25519.pub` (public). Only the `.pub` file ever leaves your PC.

Copy the `.pub` file to the server (the first sign-in uses the password OVHcloud
gave you; this is the last time it is needed):

```powershell
scp $HOME\.ssh\id_ed25519.pub root@<server-address>:/root/deploy.pub
```

### 🐧 On the server: stage 1

```bash
git clone https://github.com/shibilit/caelens.git /root/caelens-setup
cd /root/caelens-setup/infrastructure/vps/scripts
sudo DEPLOY_USER=deploy PUBKEY_FILE=/root/deploy.pub ./harden-server.sh 1
```

This updates the system, creates the `deploy` user with your key, installs
Docker, turns on the firewall (SSH only), Fail2ban, automatic security updates and
time sync. **It does not change how you sign in.**

### 🖥 On your PC: prove the new way in works (keep the old window open)

Open a **second** PowerShell window:

```powershell
ssh deploy@<server-address>
sudo whoami
```

It must print `root`. If it does not, do **not** continue; the old way in is still
open and we fix this first.

### 🐧 On the server: stage 2

```bash
sudo ./harden-server.sh 2
```

Turns off root login and passwords, validates the settings before applying them,
and keeps your current window alive. Test one more fresh sign-in before closing it.

## 3. Cloudflare (dashboard, in your browser)

1. **DNS**: `A` records for the website, `www`, `api`, and the admin hostname,
   all pointing at the server, all **proxied** (orange cloud). R2's media domain
   stays exactly as it is.
2. **SSL/TLS → Overview**: set the mode to **Full (strict)**.
3. **SSL/TLS → Origin Server → Create Certificate**: cover the bare domain and
   `*.<domain>`. Save the two parts (certificate and private key) on the server as:

   ```
   /etc/caelens/ssl/fullchain.pem      (certificate)
   /etc/caelens/ssl/privkey.pem        (private key; chmod 640)
   ```

4. **SSL/TLS → Edge Certificates**: Always Use HTTPS **on**, minimum TLS **1.2**.
   Turn **HSTS** on only after everything works over https.
5. **Zero Trust → Access → Applications → Add → Self-hosted**: the admin hostname.
   Policy: **Allow**, only your own email, identity provider with 2-step on. Session
   length: 8 hours or less. This is the strongest single protection for the dashboard.
6. **Rules → Cache Rules**: bypass cache for the admin hostname and the API hostname.
7. **Security → WAF**: turn on the managed rules, add a rate-limit rule for the sign-in
   paths, and Bot Fight Mode.
8. **Turnstile** (the "are you a person" box): Cloudflare dashboard → Turnstile → Add widget. List
   the shop's hostname and the dashboard hostname, choose _Managed_, and copy the **site key**
   (public) and **secret key** (private) into `.env` as `TURNSTILE_SITE_KEY` and
   `TURNSTILE_SECRET_KEY`. Sign-up and password reset then show the box; sign-in shows it only
   after three wrong passwords for an address. Set both keys or neither: with only the secret,
   people are asked for a check that is never shown. If Cloudflare cannot be reached, the check
   fails closed (nobody gets through) rather than letting everyone in.

## 4. Put the application on the server

### 🐧 As `deploy`

```bash
git clone https://github.com/shibilit/caelens.git ~/caelens
cd ~/caelens/infrastructure/vps
cp .env.example .env && chmod 600 .env
nano .env                     # fill in every value. Secrets: openssl rand -hex 24
sudo ./scripts/cloudflare-ips.sh
```

Copy the R2 values across **unchanged** from your current Render settings. R2 is
not modified, and nothing is uploaded to the server's disk.

Start the database and apply migrations. This is a separate, deliberate step:

```bash
docker compose up -d postgres
docker compose --profile tools run --rm migrate
docker compose up -d
docker compose ps             # everything should say (healthy)
```

## 5. Move the data from Neon

The shop is on Coming Soon with no real orders, so this is quick and safe now. It is
the cheapest moment you will ever have for it. **Neon is never touched or deleted.**

### 🐧 On the server

1. Dump from Neon with tools that match the server version. Use Neon's **direct**
   (not pooled) connection string. It stays in your shell history only if you type it
   on the command line; paste it when prompted instead:

   ```bash
   read -rsp "Neon URL: " NEON_URL; echo
   docker run --rm -e NEON_URL postgres:19-bookworm sh -c \
     'pg_dump --format=custom --no-owner --no-privileges "$NEON_URL"' > ~/neon.dump
   ls -lh ~/neon.dump
   ```

2. Restore into the empty database (apply no migrations first; the dump carries them):

   ```bash
   docker compose exec -T postgres pg_restore -U caelens_owner -d caelens \
     --no-owner --no-privileges --exit-on-error < ~/neon.dump
   ```

3. Compare. Row counts of the important tables on both sides must match; the
   `backup-and-verify.sh` script prints exactly this table, using Neon as the source.
4. Check the API: `docker compose logs api`, then `docker compose --profile tools run --rm migrate pnpm exec prisma migrate status` should say the database is up to date.
5. Securely remove the dump: `shred -u ~/neon.dump`.

## 6. Test before DNS changes

Everything above can be tested **without switching DNS**: on your PC, add lines to
`C:\Windows\System32\drivers\etc\hosts` pointing the test hostnames at the server's
address, or use `curl --resolve`. Walk through the
[checklist](#8-verification-checklist) first. Only when it all passes:

1. In Cloudflare, change the website, `www`, `api` and admin records to the server.
2. Watch `docker compose logs -f nginx api` while you click through the site.
3. **Rollback** is one change: point the records back at Render. Neon and Render stay
   untouched and running until you say otherwise, for at least a week.

## 6b. How the administrator signs in

Three layers, so that no single one is the only thing between a stranger and the dashboard:

1. **Cloudflare Access** in front of the dashboard hostname (section 3, step 5). A visitor who is
   not signed in there never reaches the server.
2. **The hostname itself.** The dashboard lives on its own hostname. On the shop's hostnames
   `/admin` and every dashboard API route answer a plain 404. Staff can sign in only on the
   dashboard hostname and customers only on the shop's, and a wrong-side attempt is answered
   exactly like a wrong password. The dashboard's cookies are kept to its own hostname
   (no `Domain`), under different names from customers' cookies, so a session on one side is not
   even read on the other.
3. **The application's own sign-in: password, then a code** from an authenticator app
   (Google Authenticator, Microsoft Authenticator, 1Password, Authy). A correct password alone
   produces no session for staff: it produces a five-minute pass that is good only for the code
   step. Five wrong codes lock the second step for 15 minutes. A code can be used only once, even
   if two requests arrive together. Staff sessions end after 2 hours unused and 12 hours in all,
   however often they are refreshed.

**First sign-in.** Sign in with the password; the page shows a QR code. Scan it, type the first
code, and save the **eight recovery codes** it shows once. Each recovery code works one time.

**Lost phone and lost recovery codes.** On the server, as the deploy user:

```bash
cd ~/caelens/infrastructure/vps
docker compose --profile tools run --rm -e MFA_RESET_EMAIL=admin@example.com \
  migrate pnpm exec tsx prisma/reset-admin-mfa.ts
```

That switches the authenticator off for that one account, signs it out everywhere, and writes a
line in the audit log. The next sign-in sets up a new one. It is deliberately possible only for
someone who already has access to the server.

**Lost `MFA_ENCRYPTION_KEY`.** The authenticator secrets in the database are encrypted with it.
If it is lost, every administrator's second step stops working, and each needs the reset above
and a new setup. Keep a copy with the other secrets, offline.

**What this does not do yet:** it does not ask for the password or a code again before a
sensitive action (refunds, changing staff), and there is no admin screen to see or end other
sessions. Both are worth adding; neither is built.

## 6c. Monitoring and alerts

Three layers, each answering a different question. Alerts arrive at the same Slack or Discord
webhook the API already uses for server errors (`ALERT_WEBHOOK_URL` in `.env`). Make one with a
free channel and "Incoming Webhooks".

| Question                      | What answers it                                                                                                                                                                                                    | Where it runs                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Is the site up at all?        | An **outside** checker (UptimeRobot, Better Stack, both have free plans) fetching `https://<api host>/api/v1/health/live` and the shop's front page every minute                                                   | Not on the server. A checker on the server cannot tell you the server is down |
| Is the server healthy inside? | `scripts/host-health.sh` every 5 minutes: disk, memory, CPU load, each container running and healthy, database connections, backup freshness, certificate expiry, a reboot waiting                                 | The server                                                                    |
| Is somebody attacking?        | `scripts/security-digest.sh` hourly: addresses probing for missing pages, floods of rate-limited requests, server errors, accounts locked, wrong authenticator codes, a recovery code used, an authenticator reset | The server                                                                    |

```bash
crontab -e
*/5 * * * *  cd /home/deploy/caelens/infrastructure/vps && ./scripts/host-health.sh >> /home/deploy/health.log 2>&1
5 * * * *    cd /home/deploy/caelens/infrastructure/vps && ./scripts/security-digest.sh >> /home/deploy/digest.log 2>&1
```

Both say a problem **once**, again if it gets worse, once a day while it lasts, and when it is over;
the security digest says nothing at all in a quiet hour. Try them first without sending anything:
`./scripts/host-health.sh --print` and `./scripts/security-digest.sh --print`. Their decision logic
checks itself with `--self-test`, which needs no server.

Also turn on: Cloudflare **Notifications** (security events, DDoS alerts, certificate expiry,
Access), and the OVHcloud monitoring email for the VPS. Reading logs: `docker compose logs -f nginx`
is one JSON line per request (paths only, never query strings, so reset links are not in it);
`docker compose logs api` is JSON too, and every request has an id that matches the one in an
error a customer reports. Security events from the application land in the `audit_logs` table
with actions starting `security.` and `auth.`.

### When to move to a bigger server

Measure first; do not guess capacity. Upgrade when, over a normal busy week, **any** of these holds:

- memory is above 80% for more than a few minutes, or the server starts using swap
- CPU load stays above 70% of capacity (the health check warns at 100%)
- the database is regularly above 70% of its connections
- disk is above 70% and growing (a bigger disk is cheaper than a restore)
- pages or checkout feel slow while none of the above is true: look at the slow query log first
  (`docker compose logs postgres | grep duration`), because a missing index costs less than a
  server

## 7. Backups and recovery

Backups run nightly from cron on the server and are **restored into a scratch database
and compared table by table** before they are kept. They are encrypted with
`BACKUP_PASSPHRASE` (keep a copy of it offline; without it a backup is unreadable) and
sent to a **private R2 bucket that is not the product-image bucket**.

```bash
crontab -e
30 20 * * *  cd /home/deploy/caelens/infrastructure/vps && ./scripts/backup.sh >> /home/deploy/backup.log 2>&1
```

| What went wrong               | What to do                                                                                                                                                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **The server died**           | New VPS → section 2 and 4 → fetch the newest `.gpg` from the backup bucket → decrypt (`gpg --decrypt`) → restore as in section 5. Point Cloudflare at the new address.                                                                     |
| **Someone deleted data**      | Restore the newest backup _into a scratch database first_, copy the missing rows back, never overwrite the live one blind.                                                                                                                 |
| **Database corrupted**        | Stop the API, restore the newest verified backup into a fresh database, switch the API to it.                                                                                                                                              |
| **A bad deployment**          | `deploy.sh` rolls back on a failed health check. By hand: set `API_IMAGE` and `WEB_IMAGE` in `.deployed.env.prev` back and `docker compose up -d`. A bad _migration_ is restored from the pre-deploy backup (`deploy.sh` takes one first). |
| **Admin account compromised** | Remove the person from Cloudflare Access, then sign everyone out (set `isActive=false` for the admin and reset the password), rotate `JWT_*` secrets, and read the audit log.                                                              |
| **Secrets leaked**            | Rotate: JWT secrets, database passwords, Resend, Razorpay (key and webhook secret), R2 keys. Restart. R2 keys are changed in Cloudflare, and updated in `.env` in the same minute.                                                         |

The restore procedure should be **rehearsed once** before it is needed. We do that in
the checklist.

## What was tested, and what was not

Tested on a development PC, with throwaway secrets and a fake domain:

- both images build, run as a normal user with a read-only filesystem and no capabilities
- migrations apply on an empty database; the API's database role can read and write rows,
  and **cannot** create or drop tables
- PostgreSQL has no published port, and the website container cannot reach it
- Nginx: blocked admin paths return a plain 404, the admin hostname serves only the dashboard
  and its API, unknown hostnames are closed without an answer, a connection that is not from
  Cloudflare is refused even when the `CF-Connecting-IP` header is faked, the visitor's address
  is taken from that header and query strings never reach the log, and sign-in is rate limited
- the backup script dumps, restores, compares and encrypts
- the health and security-digest scripts' decisions (self-tests), the real disk, memory and load
  readings on Linux, and alert delivery to a webhook, including saying a problem only once

**Not tested, because it needs the real server or accounts:** the health script's container and
database checks and the digest's reading of real traffic (they need the running stack), server hardening
(`harden-server.sh`), Cloudflare settings and Access, the Origin certificate, off-server
upload to R2, the GitHub deploy workflow, load, and everything under the checklist below.
None of it should be treated as done until it has been run.

## 8. Verification checklist

Tick each one only after actually doing it.

- [ ] Website loads on a phone and a laptop; product images come from R2
- [ ] `https://<host>/admin` and `/administrator`, `/wp-admin`, `/dashboard` return the plain 404
- [ ] Admin hostname asks for Cloudflare Access sign-in first, and fails for any other account
- [ ] Admin sign-in works; a customer account is refused by the admin API
- [ ] Image upload works and the file lands in the **existing** R2 bucket
- [ ] Checkout in Razorpay **test mode**: pay, the webhook arrives, the order is marked paid, a
      replayed webhook changes nothing
- [ ] Password reset email arrives
- [ ] `docker compose ps` all healthy; reboot the server; everything comes back by itself
- [ ] Port scan from outside shows only 22, 80 and 443 (and 80/443 answer only via Cloudflare)
- [ ] `backup.sh` runs; the file appears in the backup bucket; restore it into a scratch database
- [ ] Security headers present, no `Server` version, no `X-Powered-By`
- [ ] Alerts: stop the API container and confirm you are told
