alter table maps
    add column deleted_at timestamptz;

create index maps_user_deleted_idx on maps (user_id, deleted_at);

create table trash_items (
    id uuid primary key,
    user_id uuid not null references users (id) on delete cascade,
    map_id uuid not null references maps (id) on delete cascade,
    parent_id varchar(80),
    position int not null,
    node jsonb not null,
    deleted_at timestamptz not null
);

create index trash_items_user_idx on trash_items (user_id, deleted_at);
