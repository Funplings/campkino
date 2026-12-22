-- Category is selected in start_thread. Members (including owners) have no
-- direct UPDATE grant on threads, so remove the only privileged move operation.
drop function public.move_thread(uuid, text);
notify pgrst, 'reload schema';
