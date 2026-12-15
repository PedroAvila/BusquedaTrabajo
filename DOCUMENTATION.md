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
    Run --> Providers["17 proveedores"]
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
    ├── matching/                   # Normalización, geo, scoring y contactos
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
| **Jobicy** | API JSON | ✅ Activo | Dev remoto LATAM y Europa (`geo`) |
| **We Work Remotely** | RSS | ✅ Activo | Backend y full-stack remoto |
| **Working Nomads** | API JSON | ✅ Activo | Remoto global, empresas europeas |
| **Get on Board** | API JSON | ✅ Activo | Backend LATAM |
| **Greenhouse** | API JSON por board | ✅ Activo | Backend remoto USA/México/Sudamérica (`GREENHOUSE_BOARDS`) |
| **Bumeran** | Sitemap + JSON-LD | ✅ Activo | Perú/LATAM (puede bloquear) |
| **Arbeitnow** | API JSON | ✅ Activo | Alemania (remoto y presencial) |
| **JobTech Dev** | API JSON | ✅ Activo | Suecia (Arbetsförmedlingen) |
| **Arbeidsplassen (NAV)** | API JSON | ✅ Activo | Noruega |
| **Landing.jobs** | API JSON | ✅ Activo | Portugal y Europa |
| **Adzuna** | API agregadora | ⚙️ Opcional | UK/DE/FR/NL/PL/AU/CA/US/ES/IT/AT/BE/CH |
| **JSearch / RapidAPI** | API agregadora | ⚙️ Opcional | LinkedIn, Indeed, Google Jobs (incluye IE/EE/MT/RS/CH/AT/BE/AU/PL/HU/DK/NL) |
| **LinkedIn directo** | Scraping guest | ⚙️ Opcional | LinkedIn (puede bloquear) |
| **Computrabajo directo** | Scraping guest | ⚙️ Opcional | Perú remoto y Lima (puede bloquear) |

Los adaptadores directos detectan bloqueos (`403/429/999`, authwall, captcha) y los reportan en el correo sin interrumpir el resto.

**Bumeran** publica un sitemap diario de avisos y renderiza sus páginas para agentes de búsqueda. El proveedor descarga el sitemap, prefiltra por tecnología y antigüedad y luego lee el `JobPosting` JSON-LD de cada detalle. Si el portal devuelve el shell JavaScript o un reto anti-bot, el proveedor queda como `blocked` y no afecta a los demás.

**Greenhouse** no tiene búsqueda global: cada empresa publica su board en `boards-api.greenhouse.io/v1/boards/{token}/jobs`. El proveedor recorre los tokens de `GREENHOUSE_BOARDS`, prefiltra por título de backend y por ubicación (USA, México, Centroamérica, Caribe y Sudamérica), y descarga el detalle de cada coincidencia para que el matcher tenga descripción. Las ofertas que otro portal ya devolvió se descartan por URL canónica o por título + empresa para no repetirlas.

### Consultas por portal

`src/core/search-queries.config.ts` es la fuente única de verdad. No se hardcodean búsquedas dentro de los providers.

| Portal | Formato | Consultas |
|---|---|---|
| **LinkedIn** | `keywords` con frases exactas entre comillas | `.NET Developer`, `C# Developer`, `NestJS Developer`, `Node.js Developer`, `Full Stack .NET`, `Software Engineer .NET` |
| **JSearch** | Texto libre con filtro remoto y `country` opcional | 5 queries por corrida: 2 globales/LATAM + 3 países rotativos de `ie`, `ee`, `mt`, `rs`, `ch`, `at`, `be`, `au`, `pl`, `hu`, `dk`, `nl` |
| **Computrabajo** | Slug: `/trabajo-de-{slug}-en-{remoto\|lima}` | remoto: `net`, `c-sharp`, `node-js`, `nestjs`, `typescript`, `backend`, `full-stack`, `analista-programador`, `tech-lead`; Lima: `net`, `c-sharp`, `backend`, `full-stack`, `analista-programador`, `tech-lead` |
| **GetOnBoard** | `/api/v0/search/jobs?query=...` | `c#`, `nestjs`, `node.js`, `typescript`, `backend`, `desarrollador backend`, `full stack .net`, `backend engineer`, `software engineer .net`, `analista programador`, `tech lead`, `desarrollador full stack` |
| **Bumeran** | Sitemap + regex de slugs | `net`, `dotnet`, `asp-net`, `net-core`, `csharp`, `node`, `nodejs`, `node-js`, `nestjs`, `nest-js`, `nest`, `typescript`, `backend`, `analista`, `tech`, `lead` |
| **Jobicy** | `geo` + `industry=dev` | `latam`, `europe` |
| **JobTech** | `q` + `limit` | `.NET`, `C#`, `backend` |
| **NAV** | `q` + `size` | `utvikler`, `.NET` |
| **Adzuna** | `what` + país | `.NET` en `gb`, `de`, `fr`, `nl`, `pl`, `au`, `ca`, `us`, `es`, `it`, `at`, `be`, `ch` |
| **Greenhouse** | Board por empresa + prefiltro local | Títulos `backend`/`.NET`/`C#`/`Node`/`NestJS`/`TypeScript`; ubicación USA/México/Sudamérica o remoto global |

Notas:

- **LinkedIn** no expone descripción en las tarjetas guest, por eso solo se consultan títulos con stack (incluidos `Full Stack .NET` y `Software Engineer .NET`). Las tarjetas sin descripción se puntúan con el bonus de stack en el título; los títulos genéricos (`Backend Engineer`, `Tech Lead`, etc.) se buscan en portales que sí entregan descripción.
- **JSearch** usa 5 queries por corrida para no agotar la cuota gratuita (≈150 requests/mes). Dos son globales/LATAM y tres rotan por día entre los países sin edición de Adzuna o solicitados para remoto desde Perú: `ie`, `ee`, `mt`, `rs`, `ch`, `at`, `be`, `au`, `pl`, `hu`, `dk` y `nl`. La ventana de publicación es de 7 días para que la rotación no pierda avisos entre consultas del mismo país.
- **Computrabajo** y **LinkedIn** esperan entre requests y toleran fallos parciales; un bloqueo no cancela las demás consultas. La variante `lima` es clave para las híbridas.
- **GetOnBoard** devuelve descripciones completas, así que admite queries genéricas de backend. La consulta `dotnet` devuelve cero; se usa `c#`.
- **Bumeran** no acepta búsquedas por texto: su cobertura depende del regex de slugs del sitemap.
- **Adzuna** se omite si faltan `ADZUNA_APP_ID`/`ADZUNA_APP_KEY`. Los portales europeos de API pública (Arbeitnow, JobTech, NAV, Landing.jobs, Working Nomads) no requieren clave.
- **Greenhouse** usa `GREENHOUSE_BOARDS` (lista curada por defecto). Si una empresa no está en la lista, no se consulta. Las búsquedas de USA/México/Sudamérica se aceptan con un alcance propio (`sourceScope`) sin relajar la política del resto de portales.

---

## 6. Motor de puntuación

Cada vacante recibe un puntaje de **0 a 100**. El stack principal es **Microsoft/.NET** y el stack **Node/NestJS/TypeScript** queda soportado como secundario, con menor peso:

| Grupo | Keywords | Peso |
|---|---|---|
| **Must-have (core)** | C# | 26 |
| **Must-have (core)** | .NET / .NET Core / .NET Framework | 26 |
| **Must-have (core)** | ASP.NET | 10 |
| **Must-have (secundario)** | NestJS / Nest.js | 14 |
| **Must-have (secundario)** | Node.js / NodeJS / Node | 14 |
| **Secundario** | TypeScript (no abre el gate por sí solo) | 8 |
| **Bonus** | Azure | 12 |
| **Bonus** | Azure Functions / App Service / API Management / Storage | 10 / 8 / 7 / 8 |
| **Bonus** | SQL Server / T-SQL | 9 |
| **Bonus** | Entity Framework / LINQ / Dapper | 8 |
| **Bonus** | REST API / APIs REST | 6 |
| **Bonus** | Web API (señal genérica, no abre el gate) | 5 |
| **Bonus** | Microservices / Microservicios | 5 |
| **Bonus** | MySQL / Oracle / PL-SQL | 5 |
| **Bonus** | Docker | 3 |
| **Contexto** | Backend / Clean Architecture | 10 |
| **Contexto** | Semi Senior / Semisenior / SSR / Senior / Sr / Lead / Principal | 8 |
| **Contexto** | Banking / Fintech / Insurance / ERP | 4 |
| **Extra** | Presencia de stack core C#/.NET/ASP.NET | +8 |
| **Título** | Stack core en el título (`C#`, `.NET`, `ASP.NET`) | +20 |
| **Título** | Stack secundario en el título (`NestJS`, `Node`, `TypeScript`) | +10 |
| **Título** | Developer / Engineer / Desarrollador / Programador / Ingeniero | +8 |
| **Extra** | Node/NestJS + Angular/React (perfil full-stack aceptado) | +15 |

Penalizaciones (se aplican después de tope 100 para que sean visibles en ofertas .NET muy cargadas):

- **Stack secundario genérico (−15):** hay Node/NestJS/TypeScript sin C#/.NET/ASP.NET, y el título no indica stack secundario ni rol backend.
- **Frontend en título (−20 + exclusión):** React, Angular, Vue, Ionic, Redux, Next.js o Svelte en el título. Excepción: roles **Node/NestJS + Angular/React**, que se aceptan y no reciben penalizaciones frontend.
- **Frontend en descripción (−10):** frameworks frontend, HTML/CSS/PWA o frontend/front-end en la descripción. No aplica a la excepción Node/NestJS + Angular/React.
- **Full-stack con frontend (−15 + exclusión si hay framework):** título full-stack con framework frontend en la descripción. Excepción: Node/NestJS con Angular/React en la descripción; Vue/Ionic-only sigue excluido.
- **Multi-lenguaje ambiguo (−20):** sin señal .NET/ASP.NET y con dos o más lenguajes alternativos (Java, Python, PHP, Kotlin, C++, etc.).

Niveles aceptados: **semi-senior** (`Semi Senior`, `Semisenior`, `SSR`, `Semi Sr`) y **senior** (`Senior`, `Sr`, `Lead`, `Principal`). `Junior`, `Jr`, `Trainee`, `Intern`, `Pasantía` y `Practicante` quedan excluidos.

Filtros:

1. **Exclusión por título/foco:**
   - Seniority no aceptada (`Junior`, `Jr`, `Trainee`, `Intern`, `Pasantía`, `Practicante`).
   - Roles no backend o foco equivocado: `Frontend`, `QA`, `Tester`, `DevOps`, `SRE`, `DBA`, iOS/Android/Flutter, Data/Analytics, AI/ML/GenAI/AI Engineering, Forward Deployed, Blockchain/Web3, Dynamics 365/CRM, Liferay, Code Reviewer, Engineering Manager, System/Storage Engineer.
   - **Híbridos frontend-heavy:** cualquier framework frontend en el título (React, Angular, Vue, Ionic, Redux, Next.js, Svelte) se rechaza aunque el título diga `.NET`, `C#` o `Full Stack .NET`. También se rechaza un título full-stack si la descripción nombra un framework frontend. **Excepción explícita:** los roles **Node/NestJS + Angular/React** sí se aceptan (full-stack con Angular/React incluido) y no reciben penalizaciones frontend; Node/NestJS con Vue o Ionic-only sigue rechazado.
   - **Otros lenguajes/plataformas:** título Java/Python/Ruby/PHP/Magento/Go/Kotlin/Swift/Scala/Rust/C++ se rechaza salvo que el título también nombre el stack core Microsoft (`.NET + Java` sigue siendo elegible).
2. **Gate de stack:** la oferta debe mencionar al menos un must-have real: **C#, .NET, ASP.NET, NestJS o Node.js**. `TypeScript`, `Web API`, Azure, SQL o Docker por sí solos no abren el gate.
3. **Gate geográfico (ADR-0003):** se aplica `GeoEligibilityService` con base en Lima, Perú (ver detalle abajo).
4. Solo pasan las vacantes con **score ≥ `MIN_MATCH_SCORE`** (45 por defecto).
5. Se ordenan de mayor a menor score. En empate, primero híbrido Lima, luego remoto LATAM y por último remoto internacional.

El bonus de título existe porque LinkedIn y otros portales entregan tarjetas sin descripción: si el título dice `C# Developer`, `.NET Developer` o `Desarrollador .NET`, la señal de stack es suficientemente fuerte para no perder la vacante, incluso sin Azure/SQL/EF en la descripción.

### Gate geográfico (ADR-0003)

Fuente de verdad: `GEO_POLICY` en `candidate-profile.config.ts`. Lógica pura: `GeoEligibilityService`.

| Caso | Decisión | `geo.scope` |
|---|---|---|
| Remoto sin país, o con señal Perú/LATAM/Americas | ✅ Aceptar | `latam-remote` |
| Híbrido en Lima o Callao | ✅ Aceptar | `peru-hybrid` |
| Remoto de país objetivo con señal `worldwide / work from anywhere / any location / LATAM` | ✅ Aceptar | `international-remote` |
| Remoto de país objetivo sin señal de apertura | ❌ Rechazar (salvo `ALLOW_UNVERIFIED_FOREIGN_REMOTE=true`) | `unverified` |
| Remoto que exige residencia, visa o permiso de trabajo extranjero | ❌ Rechazar | `ineligible` |
| Remoto de país fuera de la lista objetivo | ❌ Rechazar | `ineligible` |
| Remoto Greenhouse en USA, México, Centroamérica, Caribe o Sudamérica | ✅ Aceptar solo para esa fuente | `latam-expanded-remote` |
| Híbrido fuera de Lima/Callao, o cualquier presencial | ❌ Rechazar | `ineligible` |

Países objetivo: Alemania, Suecia, Francia, Reino Unido (incluida Escocia), USA, Irlanda, Canadá, Noruega, Australia, Malta, Estonia, Polonia, Serbia, Suiza, Austria, Bélgica, Hungría, Dinamarca, Países Bajos (Holanda) y el resto de Europa. Un "Remote - USA" ambiguo se descarta por defecto; se puede aceptar con `ALLOW_UNVERIFIED_FOREIGN_REMOTE=true`, pero nunca un país fuera de la lista. Los requisitos de zona horaria (`overlap EST/CET`) no excluyen: desde Lima se cubre EST y parcialmente CET.

Greenhouse es la excepción solicitada: sus ofertas llevan `sourceScope: 'greenhouse-latam'` y aceptan remoto en USA, México, Centroamérica, Caribe y Sudamérica sin cambiar la política de los demás portales. Siguen excluyéndose presenciales, híbridos fuera de Lima y ubicaciones EMEA/APAC/Canadá.

Los descartes geográficos se registran en el log con título, empresa y motivo (máximo 20 por corrida) para poder ajustar los patrones.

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
│ 🏠 Remoto LATAM                                     │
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

El badge geográfico indica por qué la oferta es elegible, y su `title` muestra el motivo completo:

| Badge | Significado |
|---|---|
| 🇵🇪 Híbrido Perú | Híbrido en Lima/Callao |
| 🏠 Remoto LATAM | Remoto sin restricción o abierto a Perú/LATAM/Americas |
| 🌎 Remoto internacional | Remoto de país objetivo abierto a Perú/LATAM/worldwide |
| ⚠️ Verificar elegibilidad | Solo aparece si `ALLOW_UNVERIFIED_FOREIGN_REMOTE=true` |
| 🚫 No elegible | No debería llegar al correo; queda para diagnóstico |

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
| `ENABLE_GREENHOUSE` | `true` | Activa Greenhouse (USA/México/Sudamérica) |
| `GREENHOUSE_BOARDS` | lista curada | Tokens de empresas de Greenhouse separados por coma |
| `ALLOW_UNVERIFIED_FOREIGN_REMOTE` | `false` | Acepta "Remote - país objetivo" sin confirmar que admita Perú |
| `JSEARCH_API_KEY` | vacío | RapidAPI JSearch |
| `ADZUNA_APP_ID` | vacío | Adzuna app id; vacío = Adzuna desactivado |
| `ADZUNA_APP_KEY` | vacío | Adzuna app key; vacío = Adzuna desactivado |
| `SMTP_HOST` | `smtp.gmail.com` | Servidor SMTP |
| `SMTP_PORT` | `465` | Puerto |
| `SMTP_SECURE` | `true` | TLS |
| `SMTP_USER` | — | Gmail |
| `SMTP_PASS` | — | App Password |
| `MAIL_FROM` | `Job Search Bot <SMTP_USER>` | Remitente |
| `MAIL_TO` | `SMTP_USER` | Destino |

La validación falla con un mensaje claro si `DRY_RUN=false` y faltan credenciales SMTP, o si corre en Azure sin `AZURE_STORAGE_CONNECTION_STRING`.

**Pendiente (Adzuna):** registrar una cuenta gratuita en https://developer.adzuna.com/signup con la opción "Personal job search" y copiar `app_id`/`app_key` en `local.settings.json` y en los App Settings de Azure como `ADZUNA_APP_ID` y `ADZUNA_APP_KEY`. Landing.jobs no requiere clave ni registro.

---

## 11. Decisiones de diseño

### ADR-0001: Simplicidad sin sobreingeniería

Solo se crearon abstracciones donde hay variantes reales:

- `JobProvider` → 17 portales.
- `SeenJobsRepository` → Azure Table Storage vs. JSON local.

No se usan CQRS, Event Bus, Redis, colas ni DDD.

### ADR-0002: Una sola Azure Function

Ver [ADR/0002-azure-function-unica.md](ADR/0002-azure-function-unica.md).

Se eliminó App Service y el runtime de NestJS:

- El Timer Trigger ejecuta el pipeline directamente.
- El HTTP Trigger manual usa la function key nativa.
- No hay `main.ts`, `app.module.ts`, controllers, guards ni `/health`.
- Menos dependencias, menos cold start y menor costo.

### ADR-0003: Remoto/híbrido con base en Perú

Ver [ADR/0003-remoto-hibrido-base-peru.md](ADR/0003-remoto-hibrido-base-peru.md).

- En Perú se acepta remoto en todo el país e híbrido solo en Lima/Callao.
- Fuera de Perú solo remoto, y solo si la oferta admite Perú/LATAM/worldwide.
- Se excluyen presenciales y "remotos" que exigen residencia o permiso de trabajo extranjero.
- La decisión vive en `GeoEligibilityService` y usa `GEO_POLICY` como fuente única de verdad.
- Los portales europeos se integran vía APIs públicas; Adzuna es opcional.

---

## 12. Verificación

```text
✅ npm run build   → Compilación TypeScript sin errores
✅ npm test        → 116/116 tests pasan
✅ npm run lint    → ESLint + Prettier sin errores
✅ func start      → Timer y HTTP trigger cargan; corrida real de humo completada
                     (507 vacantes leídas, 496 únicas, 20 sobre el umbral)
```

Suites:

- `test/job-normalizer.spec.ts`
- `test/profile-matcher.spec.ts`
- `test/geo-eligibility.spec.ts`
- `test/contact-extractor.spec.ts`
- `test/job-search.service.spec.ts`
- `test/config.spec.ts`
- `test/bumeran.provider.spec.ts`
- `test/search-queries.spec.ts`
- `test/getonboard.provider.spec.ts`
- `test/computrabajo.provider.spec.ts`
- `test/arbeitnow.provider.spec.ts`
- `test/jobtech-sweden.provider.spec.ts`
- `test/nav-norway.provider.spec.ts`
- `test/landing-jobs.provider.spec.ts`
- `test/working-nomads.provider.spec.ts`
- `test/adzuna.provider.spec.ts`
- `test/jsearch-aggregator.provider.spec.ts`

---

## 13. Despliegue y operación

- Guía paso a paso: [README.md](README.md).
- El Timer corre a las 08:00 Lima (`0 0 13 * * *` UTC).
- El trigger manual se invoca con `POST /api/jobs/run?code=<function-key>`.
- Logs y métricas: Application Insights de la Function App.
- Si Azure bloquea SMTP saliente, sustituir `EmailService` por una API HTTPS (Resend/SendGrid) manteniendo el mismo contrato.
