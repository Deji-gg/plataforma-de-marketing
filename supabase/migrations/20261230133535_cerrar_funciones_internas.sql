-- Las funciones de los disparadores son internas: nadie las llama desde la API.
revoke execute on function public.marcar_cambio(), public.preparar_gasto(), public.mover_proyecto()
  from authenticated;
