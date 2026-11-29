# Jobs de migración

Los Jobs conectan a la base propietaria mediante Secrets externos. Deben completar
antes de iniciar las aplicaciones. El perfil kind resuelve las etiquetas de ejemplo
a las revisiones construidas y cargadas; estas definiciones también sirven fuera
del perfil si se sustituyen sus imágenes y se prepara la configuración.

| Archivo | Comando, configuración y resultado |
| --- | --- |
| `analysis-migrate.yaml` | Imagen de Analysis; `alembic upgrade head`, con `DATABASE_URL` de `scamradar-analysis-secrets`. Actualiza su esquema e historial Alembic. |
| `reports-migrate.yaml` | Misma imagen que Reports; `--migrate-only`, con Secret propio y host/puerto del ConfigMap. Ejecuta las migraciones EF Core existentes y termina sin abrir gRPC. |
| `tracking-migrate.yaml` | Imagen de Tracking; `npm run migrate:deploy` en `/app`, con `DATABASE_URL` propia. Usa schema/configuración y migraciones Prisma aportados por el servicio. |

No se mantiene una imagen ni un bundle separado para Reports. Los tres Jobs tienen
plazo de 300 segundos, reintentos limitados y etiquetas permitidas por las políticas
de sus bases. No contienen SQL de negocio ni duplican migraciones.

Recrear el Job para reaplicar las migraciones con la misma imagen y Secret. No
ejecutar migradores simultáneamente contra la misma base. Si falla, revisar logs y
corregir la causa conservando los PVC. Procedimiento:
[PostgreSQL privado](../postgres-private.md).
