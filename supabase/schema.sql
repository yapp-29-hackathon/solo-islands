-- 크리스마스 솔로 제도: Supabase SQL Editor에 그대로 붙여 넣어 실행 (여러 번 실행해도 됨)
create table if not exists public.residents (
  id uuid primary key default gen_random_uuid(),
  island_id text not null,
  nickname text not null,
  reason text,
  comment text,
  flagged boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  room text not null,
  resident_id uuid,
  nickname text not null,
  island_id text,
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);

create index if not exists messages_room_created_idx
  on public.messages (room, created_at desc);
create index if not exists residents_created_idx
  on public.residents (created_at desc);

alter table public.residents enable row level security;
alter table public.messages enable row level security;

-- 새 테이블은 API 권한이 자동으로 붙지 않으므로 직접 준다 (읽기·쓰기만, 수정·삭제 없음)
grant select, insert on public.residents, public.messages to anon, authenticated;

drop policy if exists "residents_read" on public.residents;
drop policy if exists "residents_insert" on public.residents;
drop policy if exists "messages_read" on public.messages;
drop policy if exists "messages_insert" on public.messages;

create policy "residents_read" on public.residents
  for select to anon, authenticated using (true);

create policy "residents_insert" on public.residents
  for insert to anon, authenticated
  with check (
    char_length(nickname) between 1 and 40
    and nickname not in ('노엘', '로빈', '김대리', '짠돌', '뭉치', '콩이', '엘리', '윤슬', '스텔라', '롤리', '덕심', '솔리', '늘보', '큐리')
    and char_length(coalesce(reason, '')) <= 200
    and char_length(coalesce(comment, '')) <= 200
    and island_id in (
      'muindo', 'bappeu', 'doneops', 'annaga', 'sosim', 'kkadarop', 'motij',
      'baraman', 'sseom', 'choeae', 'honja', 'gwichan', 'moreu'
    )
  );

create policy "messages_read" on public.messages
  for select to anon, authenticated using (true);

-- 섬지기(노엘 등 NPC)의 말은 DB에 넣지 않으므로, 주민 없이 쓰거나 섬지기 이름을 쓰는 글은 막는다 (이름은 src/lib/npcs.ts와 같게)
create policy "messages_insert" on public.messages
  for insert to anon, authenticated
  with check (
    resident_id is not null
    and char_length(nickname) between 1 and 40
    and nickname not in ('노엘', '로빈', '김대리', '짠돌', '뭉치', '콩이', '엘리', '윤슬', '스텔라', '롤리', '덕심', '솔리', '늘보', '큐리')
    and room in (
      'christmas', 'muindo', 'bappeu', 'doneops', 'annaga', 'sosim', 'kkadarop', 'motij',
      'baraman', 'sseom', 'choeae', 'honja', 'gwichan', 'moreu'
    )
    and (island_id is null or island_id in (
      'muindo', 'bappeu', 'doneops', 'annaga', 'sosim', 'kkadarop', 'motij',
      'baraman', 'sseom', 'choeae', 'honja', 'gwichan', 'moreu'
    ))
  );

-- 섬별 주민 수 (행 전체를 내려받지 않고 집계만)
create or replace view public.island_counts
  with (security_invoker = true) as
  select island_id, count(*)::int as population
  from public.residents
  group by island_id;

grant select on public.island_counts to anon, authenticated;

-- 섬마다 서 있는 크리스마스 트리에 거는 방명록 (어느 섬 주민이든 어느 섬 트리에나 걸 수 있다, src/lib/guestbook.ts)
create table if not exists public.guestbook (
  id bigint generated always as identity primary key,
  island_id text not null,
  resident_id uuid not null,
  nickname text not null,
  from_island text not null,
  body text not null check (char_length(body) between 1 and 100),
  ornament smallint not null default 0 check (ornament between 0 and 5),
  created_at timestamptz not null default now()
);

create index if not exists guestbook_island_created_idx
  on public.guestbook (island_id, created_at desc);

alter table public.guestbook enable row level security;

grant select, insert on public.guestbook to anon, authenticated;

drop policy if exists "guestbook_read" on public.guestbook;
drop policy if exists "guestbook_insert" on public.guestbook;

create policy "guestbook_read" on public.guestbook
  for select to anon, authenticated using (true);

create policy "guestbook_insert" on public.guestbook
  for insert to anon, authenticated
  with check (
    char_length(nickname) between 1 and 40
    and nickname not in ('노엘', '로빈', '김대리', '짠돌', '뭉치', '콩이', '엘리', '윤슬', '스텔라', '롤리', '덕심', '솔리', '늘보', '큐리')
    and island_id in (
      'christmas', 'muindo', 'bappeu', 'doneops', 'annaga', 'sosim', 'kkadarop', 'motij',
      'baraman', 'sseom', 'choeae', 'honja', 'gwichan', 'moreu'
    )
    and from_island in (
      'muindo', 'bappeu', 'doneops', 'annaga', 'sosim', 'kkadarop', 'motij',
      'baraman', 'sseom', 'choeae', 'honja', 'gwichan', 'moreu'
    )
    -- 실제 주민만, 자기 이름과 자기 섬으로만 쓸 수 있다
    and exists (
      select 1 from public.residents r
      where r.id = resident_id and r.island_id = from_island and r.nickname = guestbook.nickname
    )
  );
