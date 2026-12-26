-- 0055 · Friend invitations a bit less rewarding (Juan, 2026-12-26: "make the friends invites a bit less rewarding").
--
--   1 friend: 80 -> 60 questions a day.  3 friends: 150 -> 100.  5 friends: the pass lasts 60 -> 30 days, and each
--   further friend adds 30 -> 15.  Each friend who counts gives 2 -> 1 full simulacro.
--
-- What the invited friend gets does not change. Only touches numbers still at 0053's values, so a number changed by
-- hand is kept. Nobody had reached a level when this ran. Re-runnable.
update public.app_limits l set value = n.new
  from (values ('ref_l1_questions', 80, 60), ('ref_l2_questions', 150, 100), ('ref_pass_days', 60, 30),
               ('ref_pass_extra_days', 30, 15), ('ref_simulacros_per_friend', 2, 1)) as n (key, old, new)
 where l.key = n.key and l.value = n.old;
