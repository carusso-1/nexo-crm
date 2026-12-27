-- EXECUTE para las funciones auxiliares de RLS (sin esto, las políticas
-- que las invocan fallan con "permission denied" al evaluar USING).
grant execute on function public.es_miembro_del_workspace(uuid) to authenticated;
grant execute on function public.es_miembro_del_workspace_o_creador(uuid) to authenticated;
