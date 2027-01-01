# Deploy

Production on the existing Hetzner host uses the host PostgreSQL package and a systemd service for the backend. Docker Compose stays the local development stack. The production server runs Ubuntu 26.04 LTS with nginx 1.28, and the steps below were verified there. nginx and the certbot nginx plugin already serve other domains, including the current static `todomaps.org` site. A Compose stack would add a second supervisor, a bridge network, and image pulls in front of that same nginx. Host packages get security updates with `apt`, systemd restarts the jar, and the existing deploy workflow already restarts the `todomaps` unit.

A push to `main` runs CI, and the deploy job starts only after the frontend and backend jobs succeed. The same workflow can also be started manually from the Actions tab with **Run workflow**, and only a run on `main` deploys.

Do not reinstall nginx or certbot, and do not request a new certificate while the current `todomaps.org` certificate is valid. Extend the existing site.

## What this adds

| Path | Purpose |
| --- | --- |
| `/var/www/todomaps.org` | Built frontend, including the read-only page `/p/<slug>` |
| `/opt/todomaps/todomaps-backend.jar` | Backend jar |
| `/etc/todomaps/todomaps.env` | Runtime config, mode `640`, owned by `root:todomaps` |
| `todomaps` systemd unit | Runs the jar as user `todomaps`, bound to `127.0.0.1:8080` |

nginx keeps TLS and proxies `/api/`, `/oauth2/`, `/login/`, `/mcp`, and `/cal/` to the backend. `/p/` is the frontend single-page app.

## Find the existing site

```bash
sudo nginx -T 2>/dev/null | awk '
  $1=="#" && $2=="configuration" && $3=="file" { file=$4 }
  /server_name/ && /todomaps\.org/ { print file }
' | sort -u
```

Open the printed file. The commands below assume it is `/etc/nginx/sites-available/todomaps.org`. Use the path the command printed if it differs. Leave every other `server` block on this host unchanged.

## Packages, users, database

Install only what is missing. nginx and certbot are already present.

The user `deploy` already exists on this server. The homepage deploy uses that account. Do not create a second deploy user. The same SSH key that GitHub already uses for the homepage can be stored as `DEPLOY_SSH_KEY` for this repository.

```bash
sudo apt update
sudo apt install -y postgresql openjdk-21-jre-headless
id todomaps >/dev/null 2>&1 || sudo adduser --system --group --home /opt/todomaps todomaps
id deploy
sudo mkdir -p /var/www/todomaps.org /opt/todomaps /etc/todomaps
sudo chown deploy:deploy /var/www/todomaps.org /opt/todomaps
```

## Document root

The live static site may not use `/var/www/todomaps.org`. Its nginx `root` can point somewhere else, for example under `/home/andy/`. Print the current root of the `todomaps.org` server:

```bash
sudo nginx -T 2>/dev/null | awk '
  $1=="#" && $2=="configuration" && $3=="file" { file=$4 }
  /server_name/ && /todomaps\.org/ { in_site=1 }
  in_site && $1=="root" { print file, $2 }
  in_site && $1=="}" { in_site=0 }
'
```

If that root is not `/var/www/todomaps.org`, copy the current files once, then point nginx at the new directory. Replace `/home/andy/todomaps.org` with the path the command printed, without the trailing semicolon.

```bash
sudo mkdir -p /var/www/todomaps.org
sudo rsync -a /home/andy/todomaps.org/ /var/www/todomaps.org/
sudo chown -R deploy:deploy /var/www/todomaps.org
```

In the existing `todomaps.org` server block, change only the `root` line:

```nginx
    root /var/www/todomaps.org;
```

Leave the certificate lines unchanged. After `nginx -t` and a reload, the old directory can stay in place until the new root has been checked.

Create the database role and database if they do not exist yet. Replace `replace-me` with a long random password and keep it for the env file.

```bash
sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='todomaps'" | grep -q 1 \
  || sudo -u postgres createuser todomaps
sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='todomaps'" | grep -q 1 \
  || sudo -u postgres createdb -O todomaps todomaps
sudo -u postgres psql -c "ALTER USER todomaps PASSWORD 'replace-me';"
```

## Runtime config

Create `/etc/todomaps/todomaps.env`:

```bash
sudo install -o root -g todomaps -m 640 /dev/null /etc/todomaps/todomaps.env
sudo tee /etc/todomaps/todomaps.env >/dev/null <<'EOF'
TODOMAPS_PUBLIC_URL=https://todomaps.org
TODOMAPS_COOKIE_SECURE=true
TODOMAPS_BIND=127.0.0.1
TODOMAPS_PORT=8080
TODOMAPS_DB_URL=jdbc:postgresql://127.0.0.1:5432/todomaps
TODOMAPS_DB_USER=todomaps
TODOMAPS_DB_PASSWORD=replace-me
TODOMAPS_SMTP_HOST=smtp-relay.brevo.com
TODOMAPS_SMTP_PORT=587
TODOMAPS_SMTP_USER=replace-me
TODOMAPS_SMTP_PASSWORD=replace-me
TODOMAPS_SMTP_AUTH=true
TODOMAPS_SMTP_STARTTLS=true
TODOMAPS_MAIL_FROM=todomaps@todomaps.org
TODOMAPS_GOOGLE_CLIENT_ID=
TODOMAPS_GOOGLE_CLIENT_SECRET=
TODOMAPS_GITHUB_CLIENT_ID=
TODOMAPS_GITHUB_CLIENT_SECRET=
EOF
```

Production mail goes through Brevo. Use host `smtp-relay.brevo.com`, port `587`, and STARTTLS. Put the Brevo SMTP login in `TODOMAPS_SMTP_USER` and an SMTP key in `TODOMAPS_SMTP_PASSWORD`. Do not use an API key, and do not commit either value.

The sender address in `TODOMAPS_MAIL_FROM` must be verified in Brevo. Authenticate the domain `todomaps.org` in Brevo and publish the DKIM and DMARC records Brevo shows for that domain. Until the sender is verified and the domain is authenticated, Brevo can reject the login mail.

Edit the file and put in the real database password, SMTP settings, and optional OAuth credentials:

```bash
sudoedit /etc/todomaps/todomaps.env
```

`TODOMAPS_GOOGLE_CLIENT_ID`, `TODOMAPS_GOOGLE_CLIENT_SECRET`, `TODOMAPS_GITHUB_CLIENT_ID`, and `TODOMAPS_GITHUB_CLIENT_SECRET` may stay empty. The backend starts with those empty values. A provider is offered only when both its client id and client secret are set. If both providers stay empty, the account panel offers only the magic-link login.

OAuth callback URLs, when a provider is enabled:

- Google: `https://todomaps.org/login/oauth2/code/google`
- GitHub: `https://todomaps.org/login/oauth2/code/github`

GitHub needs the `user:email` scope so a private primary email can still be read.

## systemd

```bash
sudo tee /etc/systemd/system/todomaps.service >/dev/null <<'EOF'
[Unit]
Description=todomaps backend
After=network.target postgresql.service

[Service]
User=todomaps
Group=todomaps
EnvironmentFile=/etc/todomaps/todomaps.env
Environment=SPRING_PROFILES_ACTIVE=prod
ExecStart=/usr/bin/java -jar /opt/todomaps/todomaps-backend.jar
Restart=on-failure
SuccessExitStatus=143

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable todomaps
echo 'deploy ALL=NOPASSWD: /bin/systemctl restart todomaps' | sudo tee /etc/sudoers.d/todomaps
sudo chmod 440 /etc/sudoers.d/todomaps
```

The default `prod` profile turns off `/api/openapi` and `/api/docs`. Set `TODOMAPS_API_DOCS_ENABLED=true` in the env file only if those pages should be reachable again. Local development uses `SPRING_PROFILES_ACTIVE=local`, which leaves the docs enabled.

Sign-in sessions are stored in PostgreSQL and the `TODOMAPS_SESSION` cookie lasts 30 days, renewed on later requests. Flyway creates the session tables on the next backend start. No extra env variable or manual SQL step is required. The `prod` profile marks the session cookie Secure even when `TODOMAPS_COOKIE_SECURE` is unset. Local development keeps the cookie insecure unless that variable is set.

The first jar arrives with the GitHub deploy. Until then the service stays stopped. After the first successful backend deploy:

```bash
sudo systemctl start todomaps
sudo systemctl --no-pager --full status todomaps
curl -fsS http://127.0.0.1:8080/api/health
```

## nginx

Inside the existing `server` block that listens on 443 for `todomaps.org`, keep the certbot `ssl_certificate` lines. Set `root` to `/var/www/todomaps.org` as described above. Insert this block immediately above the existing `location /` and remove any older `/api/`, `/oauth2/`, `/login/`, or `/cal/` locations so each path is defined once:

```nginx
    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /oauth2/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /login/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /mcp {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Authorization $http_authorization;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Connection "";
        proxy_buffering off;
        proxy_read_timeout 3600s;
    }

    location /cal/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /p/ {
        try_files /app.html =404;
    }
```

The existing `location /` must serve the landing page, the editor, help, and the legal pages. A request such as `/app` or `/impressum` maps to the matching `.html` file:

```nginx
    location / {
        try_files $uri $uri.html $uri/ /index.html;
    }

    # /en is served as en.html through $uri.html. /en/ needs the copied index.
    location = /en/ {
        try_files /en/index.html /en.html =404;
    }
```

If port 80 for this site only redirects to HTTPS, leave that redirect server as certbot wrote it. Then:

```bash
sudo nginx -t
sudo systemctl reload nginx
```

Check the live routes after the frontend and backend are deployed:

```bash
curl -fsSI https://todomaps.org/
curl -fsSI https://todomaps.org/privacy
curl -fsS https://todomaps.org/api/health
curl -sS -o /dev/null -w "%{http_code}\n" https://todomaps.org/mcp
```

`/mcp` without a bearer token returns `401`.

## GitHub secrets

| Secret | Meaning |
| --- | --- |
| `DEPLOY_SSH_KEY` | Private key for user `deploy`. The homepage already uses this user; the same key can be reused. |
| `DEPLOY_HOST` | Server hostname or IP |
| `DEPLOY_KNOWN_HOSTS` | Optional pinned host key line |
| `DEPLOY_USER` | Optional, default `deploy` |
| `DEPLOY_PATH` | Optional, default `/var/www/todomaps.org` |
| `DEPLOY_BACKEND_PATH` | Set to `/opt/todomaps` to upload the jar and restart the service |

Until `DEPLOY_BACKEND_PATH` is set, a push to `main` still publishes the frontend and leaves the backend untouched.

The existing `deploy` user needs write access to the frontend directory and to `/opt/todomaps`. If the static site is currently owned by another user, keep the new directory writable by `deploy`:

```bash
sudo chown -R deploy:deploy /var/www/todomaps.org /opt/todomaps
```

## Local run

```bash
docker compose up --build
```

Then open `http://localhost:5173`. Mailpit is at `http://localhost:8025`. Sign in with the magic link from that inbox. Google and GitHub stay hidden until their client id and secret are set.

Production database backups are described in [backup.md](backup.md).

Create an API token in Account, then point an MCP client at `http://localhost:8080/mcp` with `Authorization: Bearer <token>`. The same endpoint is `https://todomaps.org/mcp` in production.
