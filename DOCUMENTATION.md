# Documentación de Implementación — Job Search Bot

> Servicio backend **headless** que corre dentro de una sola **Azure Function** (Node.js/TypeScript), busca vacantes diariamente, filtra las que coinciden con el perfil de Pedro Ávila y envía un correo HTML con resumen, enlaces de postulación y datos de contacto.

---

## 1. ¿Qué es este sistema?

Una **Azure Function** con dos triggers:

- **Timer Trigger**: se ejecuta todos los días a las **08:00 AM America/Lima** (`0 0 13 * * *` UTC).
- **HTTP Trigger manual**: `POST /api/jobs/run`, protegido por la **function key** nativa de Azure Functions.

Ambos ejecutan exactamente el mismo pipeline:

1. Consulta varios portales de empleo.
2. Normaliza y deduplica las ofertas.
3. Puntúa cada vacante contra el perfil técnico.
4. Descarta las ya enviadas usando Azure Table Storage.
5. Envía un correo HTML con resumen, links y datos de contacto.

No hay App Service, ni frontend, ni servidor HTTP propio.

---

## 2. Tecnologías

| Tecnología | Rol |
|---|---|
| **Azure Functions v4** | Host, Timer Trigger y HTTP Trigger |
| **Node.js 22+ / TypeScript** | Runtime y lenguaje |
| **Azure Table Storage** | Historial de vacantes enviadas |
| **Nodemailer + Gmail SMTP** | Envío del correo diario |
| **Axios** | Peticiones HTTP a los portales |
| **Cheerio** | Parseo de RSS/HTML |
| **Jest + ts-jest** | Pruebas unitarias |
| **ESLint + Prettier** | Calidad y formato |

---

## 3. Arquitectura

```mermaid
flowchart LR
    Timer["⏰ Timer Trigger\n08:00 Lima"] --> Run["runJobSearch()"]
    Http["🌐 POST /api/jobs/run\nfunction key"] --> Run
    Run --> Config["Config + validación"]
    Run --> Providers["10 proveedores"]
    Providers --> Match["Normalización + Scoring"]
    Match --> Store["Azure Table Storage"]
    Store --> Mail["Gmail SMTP\nCorreo HTML"]
```

### Componentes principales

```text
azure-function-trigger/src/
├── functions/
│   ├── dailyJobSearchTrigger.ts    # Timer diario
│   └── manualJobSearchTrigger.ts   # HTTP manual con function key
└── core/
    ├── config.ts                   # Lectura y validación de App Settings
    ├── logger.ts                   # Logger simple para Functions
    ├── composition-root.ts         # Wiring manual de dependencias
    ├── run-job-search.ts           # Punto de entrada compartido
    ├── job-search.service.ts       # Orquestador del pipeline
    ├── candidate-profile.config.ts # Perfil técnico ponderado
    ├── search-queries.config.ts    # Catálogo de búsquedas por stack y portal
    ├── providers/                  # Un adaptador por portal
    ├── matching/                   # Normalización, scoring y contactos
    ├── storage/                    # Azure Table Storage + fallback JSON
    └── notifications/              # HTML del correo + EmailService
```

No se usa el runtime de NestJS. Los servicios son clases TypeScript normales y se instancian en `composition-root.ts`.

---

## 4. Flujo de ejecución

```mermaid
sequenceDiagram
    participant Trigger as Timer / HTTP
    participant Run as runJobSearch
    participant Prov as Proveedores
    participant Norm as Normalizador
    participant Match as ProfileMatcher
    participant Store as Table Storage
    participant Mail as Gmail

    Trigger->>Run: Ejecutar
    Run->>Run: loadConfig() + validateConfig()
    Run->>Prov: fetchJobs() en paralelo
    Prov-->>Run: RawJobOffer[] + estado por portal
    Run->>Norm: normalize()
    Norm-->>Run: NormalizedJob[] únicos
    Run->>Match: filter()
    Match-->>Run: ScoredJob[] ordenados
    Run->>Store: filterUnseen(fingerprints)
    Store-->>Run: fingerprints nuevos
    Run->>Mail: build HTML + send()
    Mail-->>Run: OK (o DRY_RUN a disco)
    Run->>Store: markAsSeen()
```

### ¿Por qué `markAsSeen` va después del envío?

Si el correo falla, las vacantes **no** se marcan como vistas. En la siguiente ejecución se vuelven a incluir, evitando perder oportunidades.

### Tolerancia a fallos

El orquestador usa `Promise.allSettled()`: si un portal falla o bloquea la petición, los demás continúan. Cada proveedor también captura sus propios errores y devuelve un `ProviderFetchResult` con estado `ok`, `blocked`, `error` o `skipped`.

---

## 5. Portales integrados

| Portal | Tipo | Estado por defecto | Cobertura |
|---|---|---|---|
| **Remotive** | API JSON | ✅ Activo | Software remoto mundial |
| **RemoteOK** | API JSON | ✅ Activo | Backend remoto mundial |
| **Himalayas** | API JSON | ✅ Activo | Remoto, timezone Americas |
| **Jobicy** | API JSON | ✅ Activo | Dev remoto, incluye LATAM |
| **We Work Remotely** | RSS | ✅ Activo | Backend y full-stack remoto |
| **Get on Board** | API JSON | ✅ Activo | Backend LATAM |
| **Bumeran** | Sitemap + JSON-LD | ✅ Activo | Perú/LATAM (puede bloquear) |
| **JSearch / RapidAPI** | API agregadora | ⚙️ Opcional | LinkedIn, Indeed, Glassdoor |
| **LinkedIn directo** | Scraping guest | ⚙️ Opcional | LinkedIn (puede bloquear) |
| **Computrabajo directo** | Scraping guest | ⚙️ Opcional | LATAM (puede bloquear) |

Los adaptadores directos detectan bloqueos (`403/429/999`, authwall, captcha) y los reportan en el correo sin interrumpir el resto.

**Bumeran** publica un sitemap diario de avisos y renderiza sus páginas para agentes de búsqueda. El proveedor descarga el sitemap, prefiltra por tecnología y antigüedad y luego lee el `JobPosting` JSON-LD de cada detalle. Si el portal devuelve el shell JavaScript o un reto anti-bot, el proveedor queda como `blocked` y no afecta a los demás.

### Consultas por portal

`src/core/search-queries.config.ts` es la fuente única de verdad. No se hardcodean búsquedas dentro de los providers.

| Portal | Formato | Consultas |
|---|---|---|
| **LinkedIn** | `keywords` con frases exactas entre comillas | `.NET Developer`, `C# Developer`, `NestJS Developer`, `Node.js Developer` |
| **JSearch** | Texto libre con filtro remoto | 4 queries EN/ES, cuota diaria controlada |
| **Computrabajo** | Slug: `/trabajo-de-{slug}-en-remoto` | `net`, `c-sharp`, `node-js`, `nestjs`, `typescript`, `backend` |
| **GetOnBoard** | `/api/v0/search/jobs?query=...` | `c#`, `nestjs`, `node.js`, `typescript`, `backend`, `desarrollador backend` |
| **Bumeran** | Sitemap + regex de slugs | `net`, `dotnet`, `asp-net`, `net-core`, `csharp`, `node`, `nodejs`, `node-js`, `nestjs`, `nest-js`, `nest`, `typescript`, `backend` |

Notas:

- **LinkedIn** no expone descripción en las tarjetas guest, por eso solo se consultan títulos con stack. Las tarjetas sin descripción se puntúan con el bonus de stack en el título.
- **JSearch** usa 4 queries para no agotar la cuota gratuita (≈120 requests/mes).
- **Computrabajo** y **LinkedIn** esperan entre requests y toleran fallos parciales; un bloqueo no cancela las demás consultas.
- **GetOnBoard** devuelve descripciones completas, así que admite queries genéricas de backend. La consulta `dotnet` devuelve cero; se usa `c#`.
- **Bumeran** no acepta búsquedas por texto: su cobertura depende del regex de slugs del sitemap.

---

## 6. Motor de puntuación

Cada vacante recibe un puntaje de **0 a 100**:

| Grupo | Keywords | Peso |
|---|---|---|
| **Must-have** | C# | 22 |
| **Must-have** | .NET / .NET Core / .NET Framework | 22 |
| **Must-have** | ASP.NET / Web API | 10 |
| **Must-have** | NestJS / Nest.js | 18 |
| **Must-have** | Node.js / NodeJS | 14 |
| **Must-have** | Node (sin `.js`) | 14 |
| **Must-have** | TypeScript | 10 |
| **Bonus** | Azure | 12 |
| **Bonus** | Azure Functions / App Service / API Management / Storage | 10 / 8 / 7 / 8 |
| **Bonus** | SQL Server / T-SQL | 9 |
| **Bonus** | Microservices / Microservicios | 8 |
| **Bonus** | REST API / APIs REST | 8 |
| **Bonus** | Entity Framework / LINQ / Dapper | 8 |
| **Bonus** | MySQL / Oracle / PL-SQL | 7 |
| **Bonus** | Docker | 6 |
| **Contexto** | Backend / Clean Architecture | 10 |
| **Contexto** | Senior / Lead / Principal | 8 |
| **Contexto** | Banking / Fintech / Insurance / ERP | 6 |
| **Título** | Stack must-have presente en el título | +25 |
| **Título** | Developer / Engineer / Desarrollador / Programador | +8 |

Filtros:

1. Se descartan `Junior`, `Trainee`, `Intern`, `Practicante`, `Frontend`, `QA`, `Tester`, `DevOps`, `SRE` y `DBA`.
2. **Gate de stack:** la oferta debe mencionar al menos un must-have (C#, .NET, ASP.NET, NestJS, Node o TypeScript). Una oferta solo-Azure o solo-SQL no pasa aunque sume bonus.
3. Se descartan ofertas presenciales fuera de región o con restricciones incompatibles.
4. Solo pasan las vacantes con **score ≥ `MIN_MATCH_SCORE`** (45 por defecto).
5. Se ordenan de mayor a menor score.

El bonus de título existe porque LinkedIn y otros portales entregan tarjetas sin descripción: si el título dice `C# Developer` o `Node.js Developer`, la señal de stack es suficientemente fuerte para no perder la vacante.

---

## 7. Información de contacto

`ContactExtractorService` construye un bloque accionable:

```text
Prioridad:
1. Emails válidos en la descripción (excluye noreply, notifications, bounce...)
2. Teléfonos / WhatsApp
3. URLs de LinkedIn de empresa o reclutador
4. applyUrl ATS (Greenhouse, Lever, Workday, SmartRecruiters)
5. Sitio web de la empresa
6. Fallback: búsqueda de reclutadores en LinkedIn
```

Cada tarjeta del correo muestra un resumen `howToApplySummary` con instrucciones concretas para enviar el CV.

---

## 8. Deduplicación

Cada vacante tiene un **fingerprint SHA-256** de 48 caracteres:

```text
Si tiene externalId estable:   SHA-256("source::externalId")
Si no tiene externalId único:  SHA-256("title::company")
```

Se guarda en **Azure Table Storage** (`PartitionKey=YYYY-MM`, `RowKey=fingerprint`) después de enviar el correo. En desarrollo se usa `data/seen-jobs.json`.

> En Azure el filesystem es efímero. `AZURE_STORAGE_CONNECTION_STRING` es obligatorio en producción; la configuración falla al arrancar si falta.

---

## 9. Correo HTML

Cada tarjeta incluye:

```text
┌─────────────────────────────────────────────────────┐
│ [Título del puesto]              [Score: 87%]        │
│ 🏢 Empresa  |  🌐 Portal  |  📍 Remoto — LATAM      │
├─────────────────────────────────────────────────────┤
│ Resumen de la vacante                               │
│ 🏷️ C#  .NET  Azure Functions  SQL Server  Senior    │
│ 💰 USD 5,000 - 7,000                                │
│ [🔗 Ver publicación]  [📨 Postular directamente]   │
├─────────────────────────────────────────────────────┤
│ 📬 Cómo enviar tu CV                               │
│ 📧 talent@empresa.com                               │
│ 🔗 linkedin.com/company/empresa                     │
│ 🔎 Buscar reclutador en LinkedIn (fallback)        │
└─────────────────────────────────────────────────────┘
```

Al final hay una tabla con el estado de cada portal (`✅ OK`, `⛔ Bloqueado`, `❌ Error`, `⏭ Omitido`).

---

## 10. Configuración

| Variable | Default | Descripción |
|---|---|---|
| `AzureWebJobsStorage` | — | Requerido por el host para el Timer |
| `AZURE_STORAGE_CONNECTION_STRING` | vacío | Table Storage; vacío = JSON local |
| `AZURE_TABLE_NAME` | `SeenJobOffers` | Tabla de deduplicación |
| `LOCAL_SEEN_JOBS_PATH` | `data/seen-jobs.json` | Fallback local |
| `DRY_RUN` | `true` | Guarda HTML sin enviar correo |
| `DRY_RUN_OUTPUT_PATH` | `tmp/last-email-preview.html` | Ruta del preview |
| `MIN_MATCH_SCORE` | `45` | Puntaje mínimo |
| `MAX_JOBS_IN_EMAIL` | `25` | Máximo por correo |
| `SEND_EMAIL_WHEN_EMPTY` | `false` | Enviar correo sin vacantes |
| `REQUEST_TIMEOUT_MS` | `15000` | Timeout por portal |
| `ENABLE_DIRECT_SCRAPERS` | `false` | LinkedIn/Computrabajo directos |
| `ENABLE_BUMERAN` | `true` | Activa Bumeran (Perú) |
| `JSEARCH_API_KEY` | vacío | RapidAPI JSearch |
| `SMTP_HOST` | `smtp.gmail.com` | Servidor SMTP |
| `SMTP_PORT` | `465` | Puerto |
| `SMTP_SECURE` | `true` | TLS |
| `SMTP_USER` | — | Gmail |
| `SMTP_PASS` | — | App Password |
| `MAIL_FROM` | `Job Search Bot <SMTP_USER>` | Remitente |
| `MAIL_TO` | `SMTP_USER` | Destino |

La validación falla con un mensaje claro si `DRY_RUN=false` y faltan credenciales SMTP, o si corre en Azure sin `AZURE_STORAGE_CONNECTION_STRING`.

---

## 11. Decisiones de diseño

### ADR-0001: Simplicidad sin sobreingeniería

Solo se crearon abstracciones donde hay variantes reales:

- `JobProvider` → 10 portales.
- `SeenJobsRepository` → Azure Table Storage vs. JSON local.

No se usan CQRS, Event Bus, Redis, colas ni DDD.

### ADR-0002: Una sola Azure Function

Ver [ADR/0002-azure-function-unica.md](ADR/0002-azure-function-unica.md).

Se eliminó App Service y el runtime de NestJS:

- El Timer Trigger ejecuta el pipeline directamente.
- El HTTP Trigger manual usa la function key nativa.
- No hay `main.ts`, `app.module.ts`, controllers, guards ni `/health`.
- Menos dependencias, menos cold start y menor costo.

---

## 12. Verificación

```text
✅ npm run build   → Compilación TypeScript sin errores
✅ npm test        → 56/56 tests pasan
✅ npm run lint    → ESLint + Prettier sin errores
✅ func start      → Timer y HTTP trigger cargan; corrida real de humo completada
                     (507 vacantes leídas, 496 únicas, 20 sobre el umbral)
```

Suites:

- `test/job-normalizer.spec.ts`
- `test/profile-matcher.spec.ts`
- `test/contact-extractor.spec.ts`
- `test/job-search.service.spec.ts`
- `test/config.spec.ts`
- `test/bumeran.provider.spec.ts`
- `test/search-queries.spec.ts`
- `test/getonboard.provider.spec.ts`
- `test/computrabajo.provider.spec.ts`

---

## 13. Despliegue y operación

- Guía paso a paso: [README.md](README.md).
- El Timer corre a las 08:00 Lima (`0 0 13 * * *` UTC).
- El trigger manual se invoca con `POST /api/jobs/run?code=<function-key>`.
- Logs y métricas: Application Insights de la Function App.
- Si Azure bloquea SMTP saliente, sustituir `EmailService` por una API HTTPS (Resend/SendGrid) manteniendo el mismo contrato.
