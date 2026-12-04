-- BB6 Tracker — C5 填報紀錄改記到負責人
-- 管理員協助填報別人的節點時，紀錄原本記在填報者身上；這支把 C5 這類紀錄改回該節點的負責人。
-- 在 Supabase SQL editor 執行。先跑第 1 段看會改哪些，確認後再跑第 2 段。
-- 只動 C5、只動「填報者不是該節點負責人」的紀錄；共同負責的節點（例如 3-1 Ken／Ellen）不會被改。

with owners(task_id, owner_list) as (values
  ('A1-1', array['Daniel']), ('A2-1', array['Ken','Ellen']), ('A3-1', array['Ken']),
  ('A4-1', array['Ken']), ('A4-2', array['Ellen']), ('A4-3', array['Ellen']), ('A4-4', array['Ellen']),
  ('1-1', array['Ken']), ('1-2', array['Ken']), ('1-3', array['Daniel']), ('1-4', array['Ellen']),
  ('2-1', array['Ellen']), ('2-2', array['Daniel']),
  ('3-1', array['Ken','Ellen']), ('3-2', array['Ken']), ('3-3', array['Ellen']), ('3-4', array['Daniel','Ellen']),
  ('4-1', array['Ellen']), ('4-2', array['Ellen']), ('4-3', array['Ken']), ('4-4', array['Ellen']),
  ('5-1', array['Ken']), ('5-2', array['Daniel'])
)
-- 1. 預覽：會被改的紀錄
select l.id, l.ts, l.section, l.task_id, l.score, l.member as 目前記在, o.owner_list[1] as 改記到
from log l join owners o on o.task_id = l.task_id
where l.module = 'C5' and not (l.member = any (o.owner_list))
order by l.ts desc;

-- 2. 確認無誤後，選取下面這段單獨執行
-- with owners(task_id, owner_list) as (values
--   ('A1-1', array['Daniel']), ('A2-1', array['Ken','Ellen']), ('A3-1', array['Ken']),
--   ('A4-1', array['Ken']), ('A4-2', array['Ellen']), ('A4-3', array['Ellen']), ('A4-4', array['Ellen']),
--   ('1-1', array['Ken']), ('1-2', array['Ken']), ('1-3', array['Daniel']), ('1-4', array['Ellen']),
--   ('2-1', array['Ellen']), ('2-2', array['Daniel']),
--   ('3-1', array['Ken','Ellen']), ('3-2', array['Ken']), ('3-3', array['Ellen']), ('3-4', array['Daniel','Ellen']),
--   ('4-1', array['Ellen']), ('4-2', array['Ellen']), ('4-3', array['Ken']), ('4-4', array['Ellen']),
--   ('5-1', array['Ken']), ('5-2', array['Daniel'])
-- )
-- update log l set member = o.owner_list[1]
-- from owners o
-- where o.task_id = l.task_id and l.module = 'C5' and not (l.member = any (o.owner_list));
