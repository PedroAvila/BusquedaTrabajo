# ADR-0002: Una sola Azure Function, sin App Service

- **Estado**: Aceptado
- **Fecha**: 2026-11-28

## Contexto

La primera versión desplegaba dos componentes:

1. Una aplicación **NestJS en Azure App Service** con `POST /jobs/run`, guard `x-api-key` y `/health`.
2. Una **Azure Function Timer Trigger** que llamaba por HTTP al App Service.

Ese diseño funciona, pero para un proceso que corre una vez al día implica mantener un App Service, un servidor HTTP, autenticación propia y dos despliegues. El objetivo del proyecto es una herramienta personal simple, no una plataforma con API pública.

## Decisión

Consolidar todo en **una sola Azure Function**:

- **Timer Trigger** diario a las 08:00 America/Lima (`0 0 13 * * *` UTC).
- **HTTP Trigger manual** `POST /api/jobs/run` con `authLevel: 'function'`.
- **TypeScript plano**: se elimina el runtime de NestJS y su DI.
- **Composition root manual** en `src/core/composition-root.ts`.
- **Azure Table Storage** para deduplicación; JSON local solo en desarrollo.
- **Nodemailer + Gmail SMTP** para el correo.

No se usa App Service, ni `x-api-key` propia, ni `/health`, ni cron interno de NestJS.

## Consecuencias

### Positivas

- Un solo componente y un solo despliegue.
- Menos dependencias (`@nestjs/*`, `rxjs`, `reflect-metadata` fuera).
- Menos cold start y menor consumo de memoria.
- Costo prácticamente nulo en plan Consumption (una ejecución diaria).
- La autenticación del trigger manual la resuelve Azure Functions con function keys.
- Menos superficie expuesta: no hay API pública permanente.

### Negativas / consideraciones

- El filesystem de la Function es efímero: `AZURE_STORAGE_CONNECTION_STRING` es obligatorio en Azure.
- El HTTP trigger tiene un límite de respuesta (~230 s); la corrida real debe usar el Timer. Con este volumen debería sobrar.
- El Timer Trigger requiere `AzureWebJobsStorage`.
- Azure Functions v4 recomienda Node 22 LTS; verificar disponibilidad de Node 24 antes de usarlo.
- Si Azure bloquea SMTP saliente, habrá que sustituir `EmailService` por una API HTTPS (Resend/SendGrid).
- El guard en memoria evita solapamientos dentro de una instancia; si se necesitara garantía entre instancias, se añadiría un lock en Table Storage.

## Alternativas consideradas

1. **Mantener App Service + Function** — descartada: dos componentes y costo innecesario.
2. **NestJS embebido en una Function HTTP con adaptador serverless** — descartada: más dependencias, cold start y fragilidad; no aporta valor.
3. **Durable Functions / Container Apps Jobs** — descartadas: complejidad innecesaria para una corrida diaria.

## Referencias

- `ADR/0001-simplicidad-sin-sobreingenieria.md`
- `README.md`
- `DOCUMENTATION.md`
