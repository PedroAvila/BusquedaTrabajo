# Documentación de Implementación — Job Search Bot

> Documento de alto nivel que describe qué se construyó, cómo funciona y por qué se tomaron las decisiones clave.

---

## 1. ¿Qué es este sistema?

Un servicio backend **headless** (sin interfaz gráfica) que todos los días a las **8:00 AM (hora Lima)** busca automáticamente vacantes de trabajo en múltiples portales, filtra las que coinciden con el perfil técnico de **Pedro Ávila** (Senior .NET / C# / Azure Backend Developer), evita reenviar las mismas vacantes y envía un **correo HTML** a su Gmail con:

- Resumen de la vacante
- Link directo a la publicación y al formulario de postulación
- Emails, LinkedIn, teléfonos y guía de cómo contactar al reclutador para enviar el CV

---

## 2. Tecnologías utilizadas

| Tecnología                         | Rol                                                |
| ---------------------------------- | -------------------------------------------------- |
| **NestJS** (TypeScript)            | Framework principal del servicio                   |
| **Node.js 24.15.0**                | Runtime (vía nvm/scoop)                            |
| **Azure App Service**              | Dónde vive la aplicación en producción             |
| **Azure Function (Timer Trigger)** | Dispara la búsqueda diaria a las 08:00 AM          |
| **Azure Table Storage**            | Guarda las vacantes ya enviadas para no repetirlas |
| **Nodemailer + Gmail SMTP**        | Envía el correo diario (100% gratuito)             |
| **Axios**                          | Peticiones HTTP a los portales de empleo           |
| **Cheerio**                        | Parseo de RSS/HTML de portales                     |
| **Joi**                            | Validación de variables de entorno al arranque     |
| **Jest + ts-jest**                 | Pruebas unitarias                                  |

---

## 3. Arquitectura general

```mermaid
flowchart LR
    AzFunc["☁️ Azure Function\n(Timer Trigger 08:00 AM Lima)"]
    NestJS["🖥️ NestJS App Service\nPOST /jobs/run"]
    Prov["🌐 Portales de Empleo\n(9 adaptadores)"]
    Match["🎯 Motor de Matching\nScoring + Filtros"]
    Store["🗄️ Azure Table Storage\nHistorial de enviadas"]
    Gmail["📧 Gmail\nCorreo HTML diario"]

    AzFunc -->|"x-api-key"| NestJS
    NestJS --> Prov
    Prov --> Match
    Match --> Store
    Store --> Gmail
```

---

## 4. Estructura de carpetas

```
D:\BusquedaTrabajo\
│
├── src/                              # Aplicación NestJS
│   ├── config/
│   │   ├── candidate-profile.config.ts   # Perfil técnico con keywords y pesos
│   │   └── env.validation.ts             # Validación de variables de entorno (Joi)
│   │
│   ├── providers/                    # Adaptadores de portales de empleo
│   │   ├── job-provider.interface.ts     # Contrato común JobProvider + RawJobOffer
│   │   ├── provider-http.helper.ts       # httpGet(), buildProviderFailure(), inferRemoteType()
│   │   └── implementations/
│   │       ├── remotive.provider.ts
│   │       ├── remoteok.provider.ts
│   │       ├── himalayas.provider.ts
│   │       ├── jobicy.provider.ts
│   │       ├── weworkremotely.provider.ts
│   │       ├── getonboard.provider.ts
│   │       ├── jsearch-aggregator.provider.ts   # Opcional (cubre LinkedIn/Indeed)
│   │       ├── linkedin-guest.provider.ts        # Opcional (desactivado por defecto)
│   │       └── computrabajo.provider.ts          # Opcional (desactivado por defecto)
│   │
│   ├── matching/                     # Lógica de procesamiento
│   │   ├── job-normalizer.service.ts     # Limpia HTML, deduplica, genera fingerprint
│   │   ├── profile-matcher.service.ts    # Scoring ponderado y filtros de exclusión
│   │   └── contact-extractor.service.ts  # Extrae emails, teléfonos, LinkedIn, links ATS
│   │
│   ├── storage/                      # Persistencia
│   │   ├── seen-jobs.repository.ts           # Interfaz SeenJobsRepository
│   │   ├── azure-table-seen-jobs.repository.ts # Implementación Azure Table Storage
│   │   └── file-seen-jobs.repository.ts       # Fallback JSON local para desarrollo
│   │
│   ├── notifications/                # Correo
│   │   ├── email-template.builder.ts     # Genera el HTML del correo
│   │   └── email.service.ts              # Envío con Nodemailer (o DRY_RUN a disco)
│   │
│   ├── jobs/                         # Orquestación y endpoints
│   │   ├── job-search-orchestrator.service.ts  # Pipeline completo de ejecución
│   │   ├── daily-search.cron.ts               # Cron interno opcional (NestJS Schedule)
│   │   └── jobs.controller.ts                 # POST /jobs/run (con x-api-key guard)
│   │
│   ├── health/
│   │   └── health.controller.ts      # GET /health (requerido por Azure App Service)
│   │
│   ├── app.module.ts                 # Módulo raíz con toda la configuración de DI
│   └── main.ts                       # Bootstrap de la aplicación
│
├── azure-function-trigger/           # Azure Function independiente (Timer Trigger)
│   ├── src/functions/
│   │   └── dailyJobSearchTrigger.ts  # Llama a POST /jobs/run cada día a las 08:00 AM
│   ├── host.json
│   ├── package.json
│   └── local.settings.json.example
│
├── test/                             # Directorio de tests (specs están en src/matching/)
├── ADR/
│   └── 0001-simplicidad-sin-sobreingenieria.md
│
├── .env.example                      # Plantilla de variables de entorno
├── PLAN.md                           # Plan de implementación aprobado
├── AGENT.md                          # Guía para agentes de IA
├── README.md                         # Guía de despliegue paso a paso
└── DOCUMENTATION.md                  # Este archivo
```

---

## 5. Flujo de ejecución paso a paso

```mermaid
sequenceDiagram
    participant AzFunc as Azure Function
    participant App as NestJS /jobs/run
    participant Prov as Proveedores (9)
    participant Norm as Normalizador
    participant Match as ProfileMatcher
    participant Store as Table Storage
    participant Email as Gmail

    AzFunc->>App: POST /jobs/run (x-api-key)
    App->>Prov: fetchJobs() en paralelo (Promise.allSettled)
    Prov-->>App: RawJobOffer[] + estado por portal
    App->>Norm: normalize() — limpia HTML, deduplica
    Norm-->>App: NormalizedJob[] únicos
    App->>Match: filter() — exclusiones + scoring ponderado
    Match-->>App: ScoredJob[] ordenados por score desc
    App->>Store: filterUnseen(fingerprints)
    Store-->>App: fingerprints nuevos no enviados antes
    App->>Email: build HTML + send()
    Email-->>App: OK (o escribe HTML en disco si DRY_RUN)
    App->>Store: markAsSeen() — solo si email fue exitoso
```

### ¿Por qué `markAsSeen` va DESPUÉS del envío?

Si el email falla, las vacantes **no** se marcan como vistas. Al día siguiente se reintentará incluirlas, evitando pérdida silenciosa de oportunidades.

---

## 6. Portales de empleo integrados

| Portal                    | Tipo             | Estado por defecto                     | Cubre                                                  |
| ------------------------- | ---------------- | -------------------------------------- | ------------------------------------------------------ |
| **Remotive**              | API JSON pública | ✅ Activo                              | Software Dev remoto mundial                            |
| **RemoteOK**              | API JSON pública | ✅ Activo                              | Backend remoto mundial                                 |
| **Himalayas**             | API JSON pública | ✅ Activo                              | Remoto con filtro de timezone Americas                 |
| **Jobicy**                | API JSON pública | ✅ Activo                              | Dev remoto, incluye LATAM                              |
| **We Work Remotely**      | RSS oficial      | ✅ Activo                              | Back-end y Full-stack remoto                           |
| **Get on Board**          | API JSON         | ✅ Activo                              | Backend LATAM (ES/EN)                                  |
| **JSearch / RapidAPI**    | API agregadora   | ⚙️ Opcional (`JSEARCH_API_KEY`)        | LinkedIn, Indeed, Glassdoor, Computrabajo sin bloqueos |
| **LinkedIn (direct)**     | Scraping guest   | ⚙️ Opcional (`ENABLE_DIRECT_SCRAPERS`) | LinkedIn — puede bloquearse desde Azure                |
| **Computrabajo (direct)** | Scraping guest   | ⚙️ Opcional (`ENABLE_DIRECT_SCRAPERS`) | LATAM — puede bloquearse desde Azure                   |

> **Nota sobre bloqueos**: LinkedIn y Computrabajo aplican protección anti-bot agresiva desde IPs de datacenters. Los adaptadores directos detectan bloqueos (`HTTP 403/429`, authwall) y los reportan limpiamente en el correo sin interrumpir el resto de la búsqueda. Para cobertura estable de LinkedIn se recomienda activar `JSEARCH_API_KEY`.

---

## 7. Motor de puntuación (Scoring)

Cada vacante recibe un puntaje de **0 a 100** basado en coincidencias con el perfil de Pedro Ávila:

| Categoría                    | Ejemplos                                                                         | Peso máx.         |
| ---------------------------- | -------------------------------------------------------------------------------- | ----------------- |
| **Core Microsoft / Backend** | C#, .NET, .NET Core, .NET Framework, ASP.NET, Microservices                      | Alto (22 pts c/u) |
| **Azure**                    | Azure, Azure Functions, App Service, API Management, Table Storage, Blob Storage | Alto/Medio        |
| **Backend secundario**       | NestJS, Node.js, TypeScript, Entity Framework, LINQ, REST API                    | Medio             |
| **Bases de datos**           | SQL Server, Oracle, MySQL                                                        | Medio             |
| **Seniority / Dominio**      | Senior, Lead, Architect, Banking, Insurance, ERP                                 | Bonus             |
| **Modalidad**                | Remote, Remoto, LATAM, USA, Worldwide                                            | Requerido         |

**Proceso de filtrado**:

1. Se descartan vacantes con `Junior`, `Trainee`, `Intern`, `Presencial only`, etc.
2. Se descarta si no es remoto o no cubre LATAM/USA.
3. Solo pasan las vacantes con **score ≥ 45** (configurable con `MIN_MATCH_SCORE`).
4. Se ordenan de mayor a menor score en el correo.

---

## 8. Información de contacto en cada vacante

El `ContactExtractorService` analiza la descripción de cada vacante y construye un bloque accionable:

```
Prioridad de extracción:
1. Emails válidos en la descripción (excluye noreply, notifications, bounce, etc.)
2. Teléfonos / WhatsApp (frecuentes en ofertas LATAM)
3. URLs de LinkedIn de empresa o reclutador
4. applyUrl ATS (Greenhouse, Lever, Workday, SmartRecruiters)
5. Sitio web de la empresa
6. Fallback: enlace de búsqueda de reclutadores en LinkedIn generado automáticamente
```

Cada tarjeta del correo muestra un resumen `howToApplySummary` que dice exactamente cómo enviar el CV.

---

## 9. Deduplicación (evitar reenvíos)

Cada vacante tiene un **fingerprint SHA-256** de 48 caracteres calculado así:

```
Si tiene externalId estable:   SHA-256("source::externalId")
Si no tiene externalId único:  SHA-256("title::company")
```

El fingerprint se guarda en **Azure Table Storage** (`PartitionKey=YYYY-MM`, `RowKey=fingerprint`) cuando el correo se envía exitosamente. En desarrollo se usa un archivo `data/seen-jobs.json`.

---

## 10. Correo HTML generado

El correo tiene estructura de tarjetas, una por vacante, ordenadas de mayor a menor afinidad. Cada tarjeta incluye:

```
┌─────────────────────────────────────────────────────┐
│ [Título del puesto]              [Score: 87%]        │
│ 🏢 Empresa  |  🌐 Portal  |  📍 Remoto — LATAM      │
├─────────────────────────────────────────────────────┤
│ Resumen de la vacante (extracto limpio)             │
│ 🏷️ C#  .NET  Azure Functions  SQL Server  Senior    │
│ 💰 USD 5,000 - 7,000                                │
│                                                     │
│ [🔗 Ver publicación]  [📨 Postular directamente]   │
├─────────────────────────────────────────────────────┤
│ 📬 Cómo enviar tu CV                               │
│ 📧 talent@empresa.com                               │
│ 🔗 linkedin.com/company/empresa                     │
│ 🔎 Buscar reclutador en LinkedIn (fallback)        │
└─────────────────────────────────────────────────────┘
```

Al final del correo hay una tabla con el estado de cada portal (`✅ OK`, `⛔ Bloqueado`, `❌ Error`, `⏭ Omitido`).

---

## 11. Variables de entorno principales

| Variable                          | Valor por defecto             | Descripción                                              |
| --------------------------------- | ----------------------------- | -------------------------------------------------------- |
| `PORT`                            | `3000`                        | Puerto HTTP del servidor                                 |
| `TRIGGER_API_KEY`                 | `dev-local-api-key`           | Clave que usa la Azure Function para autenticarse        |
| `DRY_RUN`                         | `true`                        | Si `true`, guarda el HTML en disco sin enviar correo     |
| `DRY_RUN_OUTPUT_PATH`             | `tmp/last-email-preview.html` | Dónde guardar el HTML en modo DRY_RUN                    |
| `ENABLE_INTERNAL_CRON`            | `false`                       | Cron interno de NestJS (usar `false` con Azure Function) |
| `MIN_MATCH_SCORE`                 | `45`                          | Puntaje mínimo para incluir una vacante                  |
| `MAX_JOBS_IN_EMAIL`               | `25`                          | Máximo de vacantes por correo                            |
| `AZURE_STORAGE_CONNECTION_STRING` | _(vacío = JSON local)_        | Conexión a Azure Table Storage                           |
| `SMTP_USER`                       | —                             | Tu correo Gmail                                          |
| `SMTP_PASS`                       | —                             | App Password de 16 caracteres de Google                  |
| `MAIL_TO`                         | —                             | Destino del correo diario                                |
| `JSEARCH_API_KEY`                 | _(vacío = desactivado)_       | API key de RapidAPI JSearch para LinkedIn/Indeed         |
| `ENABLE_DIRECT_SCRAPERS`          | `false`                       | Activa adaptadores directos de LinkedIn/Computrabajo     |

---

## 12. Decisiones de diseño (ADR)

### ADR-0001: Simplicidad sin sobreingeniería

> Ver [ADR/0001-simplicidad-sin-sobreingenieria.md](ADR/0001-simplicidad-sin-sobreingenieria.md)

Solo se crearon abstracciones donde hay variantes reales:

- `JobProvider` → 9 portales distintos
- `SeenJobsRepository` → Azure Table Storage (prod) vs. JSON local (dev)

No se usó: CQRS, Event Bus, Redis, bases de datos relacionales, colas de mensajes ni patrones de DDD porque no aportan valor en un servicio personal de esta escala.

### Tolerancia a fallos por proveedor

Cada proveedor captura sus propios errores y retorna `ProviderFetchResult` con `status: 'error' | 'blocked' | 'skipped'` sin propagar la excepción. El orquestador usa `Promise.allSettled()` para garantizar que el fallo de un portal nunca detiene la búsqueda en los demás.

### Azure Function vs. cron interno

Se usa **Azure Function Timer Trigger** como disparador externo en lugar del cron interno de NestJS (`@Cron`) porque:

- Funciona con cualquier tier de Azure App Service (incluso Free F1 sin `Always On`).
- El disparo está desacoplado del proceso NestJS — si la app está en cold start, la Function espera hasta `REQUEST_TIMEOUT_MS` (120 s por defecto).
- Logs del disparo separados de los logs de la aplicación.

---

## 13. Verificación (resultados)

```
✅ npm run build   → Compilación TypeScript sin errores
✅ npm test        → 16/16 tests pasan
   PASS src/matching/job-normalizer.spec.ts
   PASS src/matching/contact-extractor.spec.ts
   PASS src/matching/profile-matcher.spec.ts
```

**Cobertura de tests:**

- `JobNormalizerService`: limpieza HTML, deduplicación, strip UTM params, generación de fingerprint.
- `ContactExtractorService`: extracción de emails válidos, filtrado de noreply, URLs de LinkedIn, distinción `applyUrl` vs `postingUrl`, fallback de búsqueda de reclutadores.
- `ProfileMatcherService`: scoring C#/.NET/Azure, exclusión Junior, exclusión on-site, umbral mínimo, ordenamiento por score.

---

## 14. Próximos pasos para producción

1. **Generar App Password de Gmail** → [myaccount.google.com/security](https://myaccount.google.com/security) → Contraseñas de aplicaciones.
2. **Crear Azure Storage Account** y copiar la connection string.
3. **Configurar `.env`** con `DRY_RUN=false`, credenciales SMTP y Azure Storage.
4. **Probar localmente** con `npm run start:dev` + `POST /jobs/run` y abrir `tmp/last-email-preview.html`.
5. **Desplegar App Service** y **Azure Function** siguiendo el [README.md](README.md).
