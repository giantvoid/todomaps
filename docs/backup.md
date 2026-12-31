# PostgreSQL backup

Daily backup for the production server: Ubuntu 26.04, PostgreSQL 18, database and role `todomaps`. The dump is custom format (`pg_dump -Fc`) and stays on the server for 14 days. Run these commands as an administrator on that host.

## Directory

```bash
sudo install -d -o postgres -g postgres -m 750 /var/backups/todomaps
```

## Backup script

```bash
sudo tee /usr/local/sbin/todomaps-backup >/dev/null <<'EOF'
#!/bin/sh
set -eu
dest=/var/backups/todomaps
stamp=$(date -u +%Y-%m-%d)
umask 077
pg_dump -Fc -d todomaps -f "$dest/todomaps-$stamp.dump"
find "$dest" -type f -name 'todomaps-*.dump' -mtime +14 -delete
EOF
sudo chown root:postgres /usr/local/sbin/todomaps-backup
sudo chmod 750 /usr/local/sbin/todomaps-backup
```

The script runs as the `postgres` user, so it uses the local peer authentication and does not need the application password.

## systemd timer

```bash
sudo tee /etc/systemd/system/todomaps-backup.service >/dev/null <<'EOF'
[Unit]
Description=Daily todomaps PostgreSQL backup
After=postgresql.service

[Service]
Type=oneshot
User=postgres
Group=postgres
ExecStart=/usr/local/sbin/todomaps-backup
EOF

sudo tee /etc/systemd/system/todomaps-backup.timer >/dev/null <<'EOF'
[Unit]
Description=Run the todomaps backup every day

[Timer]
OnCalendar=daily
Persistent=true
RandomizedDelaySec=30m

[Install]
WantedBy=timers.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable --now todomaps-backup.timer
sudo systemctl start todomaps-backup.service
sudo systemctl --no-pager --full status todomaps-backup.service
sudo ls -l /var/backups/todomaps
```

## cron alternative

Use this only if the timer above is not wanted. The systemd timer is the one to keep.

```bash
echo '15 3 * * * postgres /usr/local/sbin/todomaps-backup' | sudo tee /etc/cron.d/todomaps-backup
sudo chmod 644 /etc/cron.d/todomaps-backup
```

## Restore

Stop the application, restore the dump into the existing database, then start the application again. Replace the date with the dump you want.

```bash
sudo systemctl stop todomaps
sudo -u postgres pg_restore --clean --if-exists --no-owner --role=todomaps -d todomaps /var/backups/todomaps/todomaps-YYYY-MM-DD.dump
sudo systemctl start todomaps
curl -fsS http://127.0.0.1:8080/api/health
```

`--clean` drops objects that exist in the dump before recreating them. Take a fresh dump first if the current database still has data you might need.

## Off-server copy

A disk on the same machine is not enough if that disk fails. After the daily dump exists, copy it to another host you control. For example, from that other host:

```bash
rsync -a --delete deploy@todomaps-server:/var/backups/todomaps/ /var/backups/todomaps-offsite/
```

The `deploy` user can read the directory only after you grant it. A direct copy as `postgres` over SSH is enough:

```bash
sudo -u postgres rsync -a /var/backups/todomaps/ backup@other-host:/var/backups/todomaps/
```

Keep that copy for the same 14 days, or longer if you want a second retention period. Do not put the dump in the git repository or on a public bucket.
