create table users (
    id uuid primary key,
    email varchar(320) not null unique,
    plan varchar(32) not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
);

create table login_identities (
    id uuid primary key,
    user_id uuid not null references users (id) on delete cascade,
    provider varchar(32) not null,
    subject varchar(255) not null,
    email varchar(320) not null,
    created_at timestamptz not null,
    unique (provider, subject)
);

create table magic_links (
    id uuid primary key,
    email varchar(320) not null,
    token_hash varchar(64) not null unique,
    expires_at timestamptz not null,
    consumed_at timestamptz,
    created_at timestamptz not null
);

create index magic_links_email_idx on magic_links (email);

create table maps (
    id uuid primary key,
    user_id uuid not null references users (id) on delete cascade,
    title varchar(200) not null,
    theme varchar(32) not null,
    hide_done boolean not null,
    version bigint not null,
    document jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
);

create index maps_user_id_idx on maps (user_id);
