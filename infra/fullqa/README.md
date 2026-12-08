# TrackFlow Full QA · Demo Readiness

Entorno aislado para el baseline `03456265866d796bb44d7ec7c551d1a432d548dc`.
El proyecto Compose es `trackflow-demo-fullqa`, con ocho volúmenes propios.
Solo `gateway-access` conecta la red interna y el bridge de acceso del
proyecto. Publica únicamente `127.0.0.1:23012` y reenvía al Nginx interno.
PostgreSQL operativo y Reporting permanecen en instancias y volúmenes separados.
El gateway interno y MCP comparten el namespace de la API para conservar el
issuer OIDC y la comunicación por loopback. API, Backoffice, bases, Qdrant y
simulador solo están en la red interna. Este Compose es independiente del overlay de
despliegue, del que reutiliza los controles aplicables a API, Backoffice,
Qdrant, Redis y procesos Python.

Todos los perfiles usan el simulador HTTP local y el modo determinista de RFP.
Los fixtures de RFP provienen de las pruebas versionadas y el índice usa el
corpus canónico. El simulador solo cubre los casos previstos. Un proveedor real
requiere una configuración y autorización posteriores, fuera de este entorno.

## Operación en PowerShell

Desde la raíz del worktree oficial, usar **PowerShell 7 o superior** (`pwsh`),
Docker Desktop Linux y Compose compatible con `!override`. Los scripts
operativo y de validación rechazan Windows PowerShell 5.1 antes de invocar Docker.

```powershell
$PSVersionTable.PSVersion
pwsh -NoProfile -File infra/fullqa/FullQA.ps1 -Action Validate
```

La validación usa un archivo temporal vacío y valores inertes. Inspecciona el
JSON de Compose sin imprimir su contenido. Valida ambos perfiles, destinos,
binds, Dockerfiles, dependencias, healthchecks y límites. Es una validación
estática, sin servicios activos ni pruebas de navegador.

Para el resto de acciones, el operador suministra un archivo privado absoluto
fuera de los repositorios, con credenciales QA nuevas. Los valores de contraseñas
de PostgreSQL deben ser seguros en URL, por ejemplo hexadecimales. La clave JWT
debe satisfacer la política de la API. Estas variables son obligatorias para
renderizar la definición completa, incluso si el escenario usa solo un subconjunto:

- `FULLQA_POSTGRES_PASSWORD`, `FULLQA_REPORTING_PASSWORD`
- `FULLQA_KEYCLOAK_ADMIN_PASSWORD`, `FULLQA_JWT_SECRET`, `FULLQA_MCP_CLIENT_SECRET`
- `FULLQA_PIPELINE_FINGERPRINT`, `FULLQA_PIPELINE_RULES_VERSION`. Para
  Knowledge se permiten marcadores explícitos de valores sin uso. Antes de
  arrancar Reporting se necesitan el fingerprint verificado y la versión aprobada.

| Acción | Propósito |
| --- | --- |
| `Validate` | Validar ambas variantes de Compose con datos inertes. |
| `Build` | Construir, uno por uno, los artefactos del escenario cuyas etiquetas oficiales falten. |
| `StartDependencies` | Iniciar solo las dependencias, con espera de healthchecks donde existen. |
| `InitializeKnowledge` | Con la API detenida, crear un manager local e indexar el corpus. El seed pide la contraseña interactivamente, sin incorporarla al archivo de variables ni a la línea de comandos. |
| `Start` | Iniciar el escenario indicado con los datos existentes. |
| `Status` / `Logs` | Ver todos los contenedores del proyecto o sus últimas 100 líneas. |
| `Stop` | Detener los servicios del proyecto conservando datos y contenedores. |

Los arranques usan `--no-build --pull never`. Para cambiar de escenario,
usar `Stop` antes del nuevo arranque y verificar los datos que exige el nuevo
recorrido. Los healthchecks cubren ambos PostgreSQL, Redis, simulador y API.
El estado de procesos de Qdrant, Keycloak, Backoffice, MCP y gateway requiere
comprobaciones funcionales propias.

## Knowledge Base · Preparación inicial

Verificar primero que `23012` continúa libre, que Docker y WSL están activos y
que el proyecto oficial no tiene un arranque en curso. Medir RAM de host antes
de cada build o grupo de servicios. Como referencias de planificación
históricas, se usaron 1,700 MiB antes de construir y 1,600 MiB antes de iniciar
infraestructura básica. Los límites de contenedor no estiman los picos del build.

Las etiquetas del proyecto nuevo son independientes. Para evitar reconstruir API,
se puede etiquetar por ID la imagen histórica únicamente después de corroborar
su procedencia con el baseline. La etiqueta histórica por sí sola no la
acredita. Si no se acredita, `Build` construye la API desde el Dockerfile
versionado. Backoffice requiere su imagen oficial con la configuración pública de QA.
Comprobar previamente que las imágenes exactas de PostgreSQL, Qdrant y Nginx
estén disponibles en el motor local. Cualquier recurso de build que falte
debe evaluarse antes de autorizar la construcción.

Ejecutar esta secuencia solo al preparar una instancia nueva. `$PrivateFullQAEnv`
debe contener la ruta privada ya preparada:

```powershell
$qa = @{ Scenario = 'Knowledge'; EnvFile = $PrivateFullQAEnv }
$fullqa = '.\infra\fullqa\FullQA.ps1'
& $fullqa -Action Validate
& $fullqa @qa -Action Build
& $fullqa @qa -Action StartDependencies
& $fullqa @qa -Action InitializeKnowledge
& $fullqa @qa -Action Start
& $fullqa @qa -Action Status
```

La inicialización de Knowledge usa el volumen TinyDB de QA y
`python -m pipelines.rag`. Esperar el resultado `succeeded` y 14 chunks de
1024 dimensiones. La API crea sus tablas base de SQLModel en el arranque
normal. Knowledge Base no requiere los DDL de RFP, chat, Memory o Reporting.
El seed conserva una cuenta existente si sigue activa y con rol manager.

Abrir `http://127.0.0.1:23012/backoffice/knowledge-base` e iniciar sesión como
`fullqa-knowledge@example.invalid`. Consultar en inglés
`What is the standard return window?` y comprobar plazo de 30 días y fuente
`returns-policy`. Luego consultar `What does TrackFlow charge for payroll services?`
y comprobar abstención y ausencia de fuentes. Registrar y contrastar el
resultado de la UI con `POST /knowledge/query` si hay discrepancias.
## Knowledge Base · Operación habitual

En una sesión `pwsh` desde el worktree oficial, configurar los argumentos una
vez. La ruta corresponde al archivo privado usado en la aceptación local:

```powershell
$dir = Join-Path $env:LOCALAPPDATA 'TrackFlow-Demo-FullQA'
$qa = @{ Scenario = 'Knowledge'; EnvFile = (Join-Path $dir 'knowledge.env') }
$fullqa = '.\infra\fullqa\FullQA.ps1'
```

Ejecutar la acción que corresponda:

```powershell
& $fullqa @qa -Action Start   # inicia o reinicia después de Stop con los datos existentes
& $fullqa @qa -Action Status  # consulta el estado
& $fullqa @qa -Action Logs    # consulta los registros del proyecto
& $fullqa @qa -Action Stop    # detiene el proyecto y conserva los volúmenes
```

Después de `Start`, verificar HTTP desde Windows y la página de Knowledge Base.
La operación habitual reutiliza el manager y el corpus; se prescinde de
`Build` e `InitializeKnowledge` si las imágenes y los datos siguen presentes.
La contraseña del manager se recupera en privado desde el archivo
`knowledge-manager.password` de esa carpeta, cuando se preparó con ese mecanismo.

**Aceptación humana, 30 de noviembre de 2026.** El usuario reportó PASS de
devoluciones (30 días y fuentes) y de la consulta fuera del corpus
(abstención sin fuentes), `Status` funcional en PowerShell 7.7.0 y los siete
servicios detenidos mediante `Stop`. Tras volver a iniciar, reportó PASS
visual de una consulta documental. El registro de aceptación no incluye
una segunda prueba manual de abstención después del reinicio.

El `Stop` inicial registró `137` en el simulador sin OOM. El proceso Python
era PID 1 y carecía de manejador de SIGTERM. La comparación de paradas
dirigidas solo al simulador reprodujo `137` antes de cargar la corrección y
`0` después de cargarla, ambos con `OOMKilled=false`.

## Escenarios siguientes y orden de provisión

| Escenario | Servicios y datos adicionales | Tope agregado prioritario |
| --- | --- | ---: |
| Knowledge | PostgreSQL operativo, simulador, Qdrant, API, Backoffice, gateway y proxy de acceso. Manager local y corpus. | 1,056 MiB |
| RFP | PostgreSQL operativo, Redis, simulador, API, Backoffice, gateway, proxy de acceso, worker y relay. DDL, caso ModaViva e identidades con grants departamentales. | 1,680 MiB |
| Support | Escenario Knowledge más Keycloak y MCP. Identidad OIDC, pertenencias aisladas e historial durable. | 1,952 MiB |
| Integral | Incluye Reporting, segundo PostgreSQL, Prefect y relay de Reporting. | Referencia histórica de host · 6 GiB |

1. Iniciar las dependencias del escenario. Comprobar nombre de proyecto,
   contenedor, base de destino y readiness antes de cada escritura.
2. Para RFP, usar el orden versionado en
   [el E2E académico](../../tests/test_rfp_hito9_academic_e2e.py).
   Aplicar a la base operativa `rfp_intake.sql`, `rfp_sse.sql`,
   `rfp_response_generation.sql`, `rfp_approval.sql`,
   `rfp_approval_extension.sql`, `rfp_approval_monthly_storage_volume.sql`
   y `rfp_approval_indicative_validation_bundle.sql`. Proveer el caso académico,
   usuarios y grants antes de activar el worker y el relay. Verificar la
   publicación del outbox, SSE, resultado y autorización de revisión.
3. Para Support, revisar el DDL base y los DDL de incidentes, chat y Agent
   Memory del baseline antes de aplicarlos a la base operativa. Sembrar los
   clientes y sus pertenencias. Provisionar el realm `demo-fullqa` vía el
   plano privado de Keycloak, el cliente público `fullqa-backoffice` con PKCE
   S256 y retorno `http://127.0.0.1:23012/backoffice/support`, y el cliente
   confidencial, audiencia, canje y scopes de MCP. Asociar `trackflow_user_id`
   y comprobar aislamiento con dos identidades. Los provisionadores
   históricos tienen guardas para otros puertos y no se reutilizan sin
   adaptar. Indexar el corpus antes de probar consultas y reconexión.
4. Para el integral, aplicar el DDL de Reporting a `report-db`, verificando
   contratos, orden de tablas, roles y una semana sintética cerrada antes de
   habilitar Prefect, worker y relays. El scheduler periódico queda fuera del
   arranque inicial. La provisión de RFP, Support y Reporting sigue siendo
   manual y debe validarse antes de usar `Start` para esos escenarios.

### Propuesta para el siguiente gate · Support prioritario

Ejecutar solo tras una nueva autorización y medición de recursos. El escenario
reutiliza los siete servicios de Knowledge, sus volúmenes, el gateway en
`23012` y el corpus existente. Añade únicamente Keycloak y MCP. La imagen
exacta de Keycloak ya está local; falta la imagen oficial de MCP. Los
896 MiB adicionales son topes de contenedor, sin contar picos de build o de
arranque de Keycloak.

1. Conservar un respaldo QA verificable de PostgreSQL y del volumen de cuentas
   antes de escribir DDL o identidades. Acreditar las imágenes y el margen
   para construir MCP y arrancar Keycloak. Usar el mismo archivo privado.
2. Tras la autorización, preparar la imagen de MCP con `Build` para
   `Support`. Usar `StartDependencies` para incorporar Keycloak con PostgreSQL,
   Qdrant y simulador existentes. Verificar el destino QA de cada escritura.
3. Verificar el esquema y aplicar solo lo que falte, en orden de dependencias:
   base operativa, `incident_query_security.sql`, `agent_memory.sql` y
   `chat_websocket.sql`. Usar datos sintéticos y dos pertenencias separadas.
   Provisionar el realm y los clientes previstos usando el plano privado;
   la receta histórica se consulta como referencia, con sus guardas intactas.
4. Usar `Start` para `Support` cuando estén listos los datos y la identidad.
   Comprobar issuer, PKCE S256, vínculo del usuario local, canje y scopes de MCP,
   upgrade de `/chat/ws`, consulta determinista y reconexión sin duplicar el
   turno. Verificar rechazo de acceso cruzado y repetir ambos casos de
   Knowledge Base como regresión. Acreditar la respuesta terminal existente;
   este gate no presupone streaming de un proveedor real.

Referencias versionadas: [operación de WebSocket](../../docs/operations/websocket-chat.md)
y [receta QA de identidad y MCP](../../mcps/trackflow/qa/README.md).
