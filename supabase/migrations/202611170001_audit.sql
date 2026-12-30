-- Prevent retention from racing an owner's Keep action. Once claimed, deletion is final.
alter table public.sessions add column deleting boolean not null default false;
create or replace function public.can_view(sid uuid) returns boolean language sql stable security definer set search_path=public as $$
select exists(select 1 from sessions s where s.id=sid and not s.deleting and not s.delete_requested and
(s.owner_id=auth.uid() or exists(select 1 from contacts c where c.owner_id=s.owner_id and c.contact_id=auth.uid() and c.accepted))) $$;
create function public.claim_expired() returns setof public.sessions language sql security definer set search_path=public as $$
update sessions set deleting=true where id in(select id from sessions where deleting or (ended_at is not null and (delete_requested or (not keep and created_at<now()-interval '30 days'))) order by created_at for update skip locked limit 20) returning * $$;
revoke all on function public.claim_expired() from public,anon,authenticated;
grant execute on function public.claim_expired() to service_role;
create function public.guard_session_deletion() returns trigger language plpgsql set search_path=public as $$ begin
if auth.role()='authenticated' and (old.deleting or new.deleting is distinct from old.deleting) then raise exception 'Incident deletion is already in progress'; end if; return new; end $$;
create trigger guard_session_deletion before update on public.sessions for each row execute function public.guard_session_deletion();
drop policy clips_insert on public.clips;
create policy clips_insert on public.clips for insert to authenticated with check(exists(select 1 from sessions s where s.id=session_id and s.owner_id=auth.uid() and not s.deleting and not s.delete_requested) and path like auth.uid()::text||'/'||session_id::text||'/%');
drop policy clips_upload on storage.objects;
create policy clips_upload on storage.objects for insert to authenticated with check(bucket_id='clips' and (storage.foldername(name))[1]=auth.uid()::text and exists(select 1 from public.sessions where id::text=(storage.foldername(name))[2] and owner_id=auth.uid() and not deleting and not delete_requested));

-- A crash on the final attempt must not leave a job 'processing' forever.
create or replace function public.claim_notifications() returns setof public.notification_jobs
language plpgsql security definer set search_path=public as $$ begin
update notification_jobs set status='failed' where status='processing' and available_at<=now() and attempts>=5;
return query update notification_jobs set status='processing',available_at=now()+interval '5 minutes',attempts=attempts+1
where id in(select id from notification_jobs where status in('queued','processing') and available_at<=now() and attempts<5 order by id for update skip locked limit 20) returning *;
end $$;
revoke all on function public.claim_notifications() from public,anon,authenticated;
grant execute on function public.claim_notifications() to service_role;
