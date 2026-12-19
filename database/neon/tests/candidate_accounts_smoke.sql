\set ON_ERROR_STOP on
insert into auth."user" (id, email) values
 ('10000000-0000-4000-8000-000000000001', 'candidate-one@example.test'),
 ('10000000-0000-4000-8000-000000000002', 'candidate-two@example.test');

insert into app_private.candidate_profiles (id, display_name) values
 ('10000000-0000-4000-8000-000000000001', 'Candidate One'),
 ('10000000-0000-4000-8000-000000000002', 'Candidate Two');

insert into app_private.candidate_preparations (
 candidate_id, track, target_exam_date, weekly_availability, weekly_target_minutes
) values (
 '10000000-0000-4000-8000-000000000001', 'external-classic', '2027-06-20',
 '[{"weekday":1,"minutes":60},{"weekday":3,"minutes":60}]'::jsonb, 90
);

do $$
begin
  begin
    insert into app_private.candidate_preparations (
      candidate_id, track, weekly_availability, weekly_target_minutes
    ) values (
      '10000000-0000-4000-8000-000000000001', 'external-spv',
      '[{"weekday":2,"minutes":60}]'::jsonb, 60
    );
    raise exception 'expected one-active-preparation constraint to reject duplicate';
  exception when unique_violation then
    null;
  end;

  if (select count(*) from app_private.candidate_preparations
      where candidate_id = '10000000-0000-4000-8000-000000000001' and status = 'active') <> 1 then
    raise exception 'candidate must have exactly one active preparation';
  end if;

  if (select count(*) from app_private.candidate_preparations
      where candidate_id = '10000000-0000-4000-8000-000000000002') <> 0 then
    raise exception 'candidate rows must not leak across candidate IDs';
  end if;
end $$;

update app_private.candidate_preparations
set status = 'archived', version = version + 1, updated_at = now()
where candidate_id = '10000000-0000-4000-8000-000000000001';

insert into app_private.candidate_preparations (
 candidate_id, track, weekly_availability, weekly_target_minutes
) values (
 '10000000-0000-4000-8000-000000000001', 'external-spv',
 '[{"weekday":5,"minutes":90}]'::jsonb, 90
);

do $$
begin
  if (select count(*) from app_private.candidate_preparations
      where candidate_id = '10000000-0000-4000-8000-000000000001') <> 2 then
    raise exception 'archived preparation history must be retained';
  end if;
end $$;

-- Non-array JSON must fail as a check violation rather than raising a function error.
do $$
begin
  begin
    insert into app_private.candidate_preparations (
      candidate_id, track, weekly_availability, weekly_target_minutes
    ) values (
      '10000000-0000-4000-8000-000000000002', 'external-classic',
      '{"weekday":1}'::jsonb, 60
    );
    raise exception 'expected weekly availability JSON shape check to reject object';
  exception when check_violation then
    null;
  end;
end $$;
