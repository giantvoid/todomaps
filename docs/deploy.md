# Deploy

This is the simplest setup that stays easy to operate: one Ubuntu 24.04 host, nginx, PostgreSQL, and a systemd service for the backend. GitHub Actions builds on push to `main` and copies files over SSH as user `deploy`. If the deploy secrets are missing, the workflow exits successfully and changes nothing.

## Server layout

| Path | Purpose |
| --- | --- |
| `/var/www/todomaps.org` | Built frontend |
| `/opt/todomaps/todomaps-backend.jar` | Backend jar |
| `/etc/todomaps/todomaps.env` | Secrets and runtime config, mode `640`, owned by `root:todomaps` |
| `todomaps` systemd unit | Runs the jar as user `todomaps` |

Create the users and directories once:

```bash
sudo adduser --system --group --home /opt/todomaps todomaps
sudo adduser --disabled-password --gecos "" deploy
sudo mkdir -p /var/www/todomaps.org /opt/todomaps /etc/todomaps
sudo chown deploy:deploy /var/www/todomaps.org /opt/todomaps
sudo apt update
sudo apt install -y nginx postgresql openjdk-21-jre-headless certbot python3-certbot-nginx
```

Create the database:

```bash
sudo -u postgres createuser todomaps
sudo -u postgres createdb -O todomaps todomaps
sudo -u postgres psql -c "ALTER USER todomaps PASSWORD 'replace-me';"
```

Copy `.env.example` to `/etc/todomaps/todomaps.env` and set production values:

- `TODOMAPS_PUBLIC_URL=https://todomaps.org`
- `TODOMAPS_COOKIE_SECURE=true`
- `TODOMAPS_DB_URL=jdbc:postgresql://127.0.0.1:5432/todomaps`
- SMTP host, port, user, password, and `TODOMAPS_MAIL_FROM`
- Optional Google and GitHub client id/secret

OAuth callback URLs:

- Google: `https://todomaps.org/login/oauth2/code/google`
- GitHub: `https://todomaps.org/login/oauth2/code/github`

GitHub needs the `user:email` scope so a private primary email can still be read.

## systemd

`/etc/systemd/system/todomaps.service`:

```ini
[Unit]
Description=todomaps backend
After=network.target postgresql.service

[Service]
User=todomaps
Group=todomaps
EnvironmentFile=/etc/todomaps/todomaps.env
ExecStart=/usr/bin/java -jar /opt/todomaps/todomaps-backend.jar
Restart=on-failure
SuccessExitStatus=143

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now todomaps
```

Allow `deploy` to restart only this service:

```bash
echo 'deploy ALL=NOPASSWD: /bin/systemctl restart todomaps' | sudo tee /etc/sudoers.d/todomaps
```

## nginx

`/etc/nginx/sites-available/todomaps.org`:

```nginx
server {
    listen 80;
    server_name todomaps.org www.todomaps.org;

    root /var/www/todomaps.org;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /oauth2/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /login/ {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/todomaps.org /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d todomaps.org -d www.todomaps.org
```

The backend listens on localhost only. nginx terminates TLS and forwards `/api`, `/oauth2`, and `/login`.

## GitHub secrets

| Secret | Meaning |
| --- | --- |
| `DEPLOY_SSH_KEY` | Private key for user `deploy` |
| `DEPLOY_HOST` | Server hostname or IP |
| `DEPLOY_KNOWN_HOSTS` | Optional pinned host key line |
| `DEPLOY_USER` | Optional, default `deploy` |
| `DEPLOY_PATH` | Optional, default `/var/www/todomaps.org` |
| `DEPLOY_BACKEND_PATH` | Set to `/opt/todomaps` to upload the jar and restart the service |

Until `DEPLOY_BACKEND_PATH` is set, a push to `main` still publishes the frontend and leaves the backend untouched.

## Local run

```bash
docker compose up --build
```

Then open `http://localhost:5173`. Mailpit is at `http://localhost:8025`. Sign in with the magic link from that inbox. Google and GitHub stay hidden until their client id and secret are set.
