# Plan de Implementación — Job Search Bot en una sola Azure Function

## Objetivo

Mantener un sistema *headless* que busque vacantes diariamente según el perfil de Pedro Ávila (Senior Backend Developer C# / .NET / Azure, con base en Lima, Perú), puntúe las coincidencias, evite duplicados y envíe un correo HTML con resumen, enlaces y datos de contacto.

**Alcance geográfico (ADR-0003):**

- **Perú:** remoto en todo el país e híbrido solo en Lima/Callao.
- **Fuera de Perú:** solo remoto, desde Perú, para Alemania, Suecia, Francia, Reino Unido (incluida Escocia), USA, Irlanda, Canadá, Noruega, Australia, Malta, Estonia, Polonia, Serbia, Suiza, Austria, Bélgica, Hungría, Dinamarca, Países Bajos (Holanda) y el resto de Europa, siempre que la oferta admita Perú/LATAM/worldwide.
- **Nunca:** presencial, híbrido fuera de Lima/Callao, ni "remoto" que exija residencia/permiso de trabajo extranjero.

**Restricción aprobada:** no desplegar App Service. Toda la lógica vive dentro de una sola **Azure Function**.

---

## Decisión de arquitectura

- **Timer Trigger** diario a las 08:00 America/Lima (`0 0 13 * * *` UTC).
- **HTTP Trigger manual** `POST /api/jobs/run` con `authLevel: 'function'`.
- **TypeScript plano**: sin runtime de NestJS, sin `main.ts`, sin controllers, sin `/health`.
- **Wiring manual** en `composition-root.ts`.
- **Azure Table Storage** para deduplicación; JSON local solo en desarrollo.
- **Nodemailer + Gmail SMTP** para el correo.
- **Azure Functions v4**, Node 22+.

Ver `ADR/0002-azure-function-unica.md`.
Alcance geográfico: ver `ADR/0003-remoto-hibrido-base-peru.md`.

---

## Estructura

```text
azure-function-trigger/
├── src/
│   ├── functions/
│   │   ├── dailyJobSearchTrigger.ts
│   │   └── manualJobSearchTrigger.ts
│   └── core/
│       ├── config.ts
│       ├── logger.ts
│       ├── composition-root.ts
│       ├── run-job-search.ts
│       ├── job-search.service.ts
│       ├── candidate-profile.config.ts
│       ├── search-queries.config.ts
│       ├── providers/
│       ├── matching/
│       ├── storage/
│       └── notifications/
├── test/
├── host.json
├── local.settings.json.example
└── package.json
```

---

## Flujo

```text
Timer / HTTP
   → runJobSearch()
      → loadConfig() + validateConfig()
      → composition root
      → JobSearchService.run()
         → fetch providers (Promise.allSettled)
         → normalize + deduplicate
         → profile matching
         → filter unseen (Table Storage)
         → build HTML + send email
         → mark as seen (solo si el correo salió)
```

---

## Configuración

- App Settings de la Function o `local.settings.json`.
- `DRY_RUN=true` por defecto para desarrollo.
- `AZURE_STORAGE_CONNECTION_STRING` obligatorio en Azure.
- `AzureWebJobsStorage` obligatorio para el Timer.
- `ALLOW_UNVERIFIED_FOREIGN_REMOTE=false` por defecto (ambiguo se excluye).
- `ADZUNA_APP_ID` / `ADZUNA_APP_KEY` opcionales para cobertura europea.
- Sin `PORT`, `TRIGGER_API_KEY`, `ENABLE_INTERNAL_CRON`, `JOB_BOT_BASE_URL` ni `JOB_BOT_API_KEY`.

---

## Verificación

```text
✅ npm run build
✅ npm test        (92 tests)
✅ npm run lint
```

Pruebas manuales pendientes de entorno Azure:

1. `func start` local con `DRY_RUN=true` y revisar `tmp/last-email-preview.html`.
2. Segunda corrida para validar deduplicación.
3. Envío real con `DRY_RUN=false`.
4. Verificar Timer en el portal y el HTTP trigger con function key.
5. Revisar logs en Application Insights.

---

## Despliegue

1. Crear/reutilizar Function App Node 22, Functions v4, Consumption.
2. Configurar App Settings.
3. `func azure functionapp publish fn-jobbot-trigger --no-build`.
4. Verificar correo real y Table Storage.
5. Eliminar el App Service `api-jobbot` y su plan si ya no se usa.
6. Mantener solo el workflow de GitHub Actions de la Function.
