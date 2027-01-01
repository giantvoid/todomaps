create table calendar_feeds (
    user_id uuid primary key references users (id) on delete cascade,
    token_hash varchar(64) not null unique,
    token_prefix varchar(16) not null,
    created_at timestamptz not null,
    revoked_at timestamptz
);
