alter table maps
    add column publish_slug varchar(32),
    add column published_at timestamptz;

create unique index maps_publish_slug_uidx on maps (publish_slug);

create table api_tokens (
    id uuid primary key,
    user_id uuid not null references users (id) on delete cascade,
    name varchar(80) not null,
    token_prefix varchar(16) not null,
    token_hash varchar(64) not null unique,
    created_at timestamptz not null,
    last_used_at timestamptz,
    revoked_at timestamptz
);

create index api_tokens_user_id_idx on api_tokens (user_id);
