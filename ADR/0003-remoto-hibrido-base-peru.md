# ADR-0003: Remoto/híbrido con base en Perú y remoto internacional sin reubicación

- **Estado**: Aceptado
- **Fecha**: 2026-12-09
- **Decisor**: Pedro Ávila

## Contexto

Pedro reside en **Lima, Perú** (`America/Lima`, UTC-5) y no planea reubicarse.
Su perfil es Senior Backend Developer C#/.NET/Azure (10+ años, inglés B2,
stack secundario NestJS/Node/TypeScript).

El objetivo de búsqueda es:

1. **En Perú**: vacantes **remotas e híbridas** (híbridas solo en Lima/Callao,
   porque son las únicas a las que puede asistir presencialmente).
2. **Fuera de Perú**: únicamente vacantes **remotas**, en empresas de
   Alemania, Suecia, Francia, Reino Unido (incluida Escocia), USA, Irlanda,
   Canadá, Noruega, Australia, Malta, Estonia, Polonia, Serbia, Suiza,
   Austria, Bélgica, Hungría, Dinamarca, Países Bajos (Holanda) y el resto de
   Europa, **siempre que la publicación permita trabajar desde Perú/LATAM**.
3. **Nunca** vacantes presenciales ni híbridas fuera de Perú.
4. **Nunca** ofertas etiquetadas como "remotas" que en realidad exigen
   residencia, permiso de trabajo o presencia en el país de la empresa.

La implementación anterior no cumplía esto:

- `ProfileMatcherService.isLocationOk()` aceptaba cualquier oferta con
  `remoteType === 'remote'` o con las palabras "remote/remoto", sin comprobar
  restricciones de residencia. Entraban ofertas como "Remote (USA only)" o
  "must be based in Canada".
- Una vacante **híbrida en Lima** no cumplía `remoteType === 'remote'` y su
  ubicación ("San Isidro, Lima") no coincidía con `preferredLocations`, así que
  se descartaba.
- Los portales europeos no estaban integrados y la búsqueda no distinguía
  "remoto global" de "remoto limitado a un país".

## Decisión

Definir una **política geográfica explícita** con base de residencia
`Lima, Perú` y estas reglas:

| # | Modalidad | Condición | ¿Acepta? |
|---|---|---|---|
| 1 | Remoto en Perú/LATAM | `remote` sin restricción de país, o con señal "LATAM / Latin America / Americas / Perú" | ✅ |
| 2 | Híbrido en Lima/Callao | `hybrid` con ubicación en Lima o Callao | ✅ |
| 3 | Remoto internacional | `remote` de empresa en país objetivo o Europa, y la publicación permite explícitamente trabajar desde Perú/LATAM/Americas/"worldwide"/"work from anywhere"/"any location"/"global remote" | ✅ |
| 4 | Remoto ambiguo en país extranjero | `remote` + país objetivo sin señal de apertura ("Remote - USA", "Remote - Germany") | ❌ por defecto |
| 5 | Remoto restringido por residencia | "US only", "must reside in Canada", "EU based", "authorized to work in Germany", "remote within France", "relocation required" | ❌ |
| 6 | Híbrido fuera de Lima/Callao | `hybrid` en otra ciudad de Perú o del extranjero | ❌ |
| 7 | Presencial (onsite) | cualquier ubicación | ❌ |

Reglas operativas:

- `remote` sin mención de país → **aceptar** (se asume remoto global/LATAM).
- País extranjero **con** señal de apertura → **aceptar** como remoto
  internacional. Solo cuentan frases inequívocas (`worldwide`, `work from
  anywhere`, `any location`, `global remote`, `LATAM/Americas`). Palabras
  sueltas como `global team`, `international` o `anywhere in Europe` **no**
  cuentan.
- País extranjero **sin** señal de apertura → **rechazar por defecto**.
  Se puede habilitar con `ALLOW_UNVERIFIED_FOREIGN_REMOTE=true`, pero aun así
  solo para los países objetivo; un país fuera de la lista sigue rechazado.
- `hybrid` → aceptar solo Lima/Callao. `onsite` → rechazar siempre.
- Restricciones de zona horaria ("overlap EST/PST/CET") **no** excluyen; se
  muestran como advertencia. Desde Lima se cubre EST y parcialmente CET.

Fuente única de verdad: `candidate-profile.config.ts` (`GEO_POLICY`). La lógica
vive en un `GeoEligibilityService` puro, invocado por `ProfileMatcherService`.
Sin APIs de geolocalización, sin base de datos nueva y sin dependencias nuevas
(ADR-0001).

`ScoredJob` expone `geo.scope` (`peru-hybrid` | `latam-remote` |
`international-remote` | `unverified` | `ineligible`) y `geo.reason`, para que
el correo muestre un badge y el motivo. Los descartes se registran en el log
con título y razón, para poder ajustar patrones.

## Cobertura de portales

Además de los portales globales y LATAM existentes, se integran fuentes
públicas que cubren los países objetivo sin scraping frágil:

| Cobertura | Portales |
|---|---|
| Alemania | Arbeitnow, Adzuna DE |
| Suecia | JobTech Dev (Arbetsförmedlingen) |
| Noruega | Arbeidsplassen (NAV) |
| Francia | Adzuna FR |
| Reino Unido / Escocia | Adzuna UK |
| Irlanda, Malta, Estonia | JSearch por país (Google Jobs) |
| Polonia | Adzuna PL, JSearch PL |
| Serbia, Hungría, Dinamarca | JSearch por país (Google Jobs) |
| Suiza, Austria, Bélgica, Países Bajos | Adzuna CH/AT/BE/NL y JSearch por país |
| Portugal / Europa | Landing.jobs |
| USA, Canadá, Australia, Europa | Adzuna (US, CA, AU, NL, ES, IT, AT, BE, CH) |
| Remoto global | Remotive, RemoteOK, Himalayas, Jobicy, We Work Remotely, Working Nomads |
| LATAM | GetOnBoard, Bumeran, Computrabajo |

Adzuna es opcional y se activa con `ADZUNA_APP_ID` + `ADZUNA_APP_KEY`. El resto
usa APIs públicas. JSearch rota tres países por corrida dentro de un pool que
incluye Serbia, Suiza, Austria, Bélgica, Australia, Polonia, Hungría, Dinamarca
y Países Bajos, para respetar la cuota gratuita de RapidAPI sin dejar de cubrir
esos mercados. No se integran scrapers de portales que no expongan una API
o RSS razonable; se prioriza cobertura estable sobre cantidad de nombres.

## Consecuencias

### Positivas

- El correo deja de incluir ofertas que exigen vivir en el extranjero.
- Se incorporan las híbridas de Lima, antes invisibles.
- Cubre remoto internacional real (USA/CA/DE/FR/SE/NO/UK/IE/AU/PL/RS/CH/AT/
  BE/HU/DK/NL/Europa) sin reubicación.
- Reglas auditables, testeables y en un solo lugar.
- Cobertura europea con APIs públicas, tolerante a fallos por portal.

### Negativas / consideraciones

- Los patrones de texto no son perfectos: puede haber falsos negativos
  ("Remote - USA" que sí aceptaba Perú) y falsos positivos residuales.
  Mitigación: badge `geo.reason` en el correo y flag de configuración.
- Hay que mantener la lista de países objetivo y los verbos de restricción.
- Algunos portales entregan tarjetas sin descripción; el filtro trabaja con lo
  disponible y, en caso ambiguo, descarta.
- Varias ofertas europeas "remote" son en realidad "remote within EU"; el
  filtro las excluye correctamente, lo que reduce el volumen.
- Más portales implican más peticiones diarias; se ejecutan en paralelo y un
  fallo no cancela la corrida.

## Alternativas consideradas

1. **Solo portales peruanos** — descartada: pierde el remoto internacional.
2. **Aceptar todo lo marcado remoto** (situación anterior) — descartada: es el
   problema reportado.
3. **Excluir toda oferta con país extranjero** — descartada: pierde empresas
   de USA/CA/DE/FR que sí contratan en LATAM.
4. **API de geolocalización/visa por oferta** — descartada por costo y
   sobreingeniería.
5. **Reubicación** — fuera de alcance por decisión del candidato.
6. **Scraping de todos los portales europeos** — descartada: frágil y contraria
   a ADR-0001; se usan APIs/RSS públicos y un agregador opcional (Adzuna).

## Referencias

- `ADR/0001-simplicidad-sin-sobreingenieria.md`
- `ADR/0002-azure-function-unica.md`
- `azure-function-trigger/src/core/candidate-profile.config.ts`
- `azure-function-trigger/src/core/matching/geo-eligibility.service.ts`
- `azure-function-trigger/src/core/matching/profile-matcher.service.ts`
- `azure-function-trigger/src/core/search-queries.config.ts`
