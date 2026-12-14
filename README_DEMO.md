# TrackFlow — Guía rápida de demostración

## Estado del proyecto

TrackFlow Integral RC1 está instalado en GitHub Codespaces.

La instalación utiliza 15 servicios Docker y cuatro imágenes
de aplicación con la etiqueta integral-rc1.

## Iniciar una demostración

Desde la raíz del repositorio:

    ./demo-start.sh

Abrir la pestaña PORTS de Codespaces.
Localizar el puerto 23012 y abrirlo en el navegador.

Mantener la visibilidad del puerto en Private.

## Consultar estado

    ./demo-status.sh

## Detener TrackFlow

    ./demo-stop.sh

Este comando conserva los volúmenes y los datos.

## Cuentas de demostración

| Usuario | Funcionalidad |
|---|---|
| academic-admin@trackflow.test | RFP y Reporting |
| academic-miguel@trackflow.test | Gestión de aprobaciones |
| academic-ana@trackflow.test | Warehouse Operations |
| academic-sofia@trackflow.test | Reverse Logistics |
| fullqa-knowledge@example.invalid | Knowledge y Support |
| fullqa-knowledge2@example.invalid | Aislamiento de clientes |
| fullqa-support@example.invalid | Autenticación Keycloak |

Utilizar las contraseñas privadas creadas durante la instalación.
No almacenar contraseñas en este documento.

## Consultas para una demostración

Knowledge y Support:

    What is the standard return window?

MCP Incidents:

    What is the status of incident TRF-000001?

MCP Inventory:

    What is the current stock for product ID 1?

Agent Memory:

    What is the current carrier coverage for SEUR in Spain?

Reporting:

    Semana: 2026-12-07

## Información para futuros agentes

Proyecto Docker activo:

    trackflow-rc1-cleanqa

Configuración privada:

    $HOME/.trackflow-qa/rc1-release.env

Proyecto anterior conservado como respaldo:

    trackflow-demo-fullqa

No iniciar ambos proyectos simultáneamente:
utilizan el mismo puerto 23012.

No reconstruir imágenes para una demostración rutinaria.
No ejecutar migraciones ni provisionadores sobre datos existentes.
No eliminar volúmenes.
No utilizar docker compose down -v.
No mostrar credenciales ni tokens.

Si Codespaces se suspende, ejecutar demo-start.sh nuevamente.

Si el Codespace o sus volúmenes fueron eliminados, esta guía
no sustituye una instalación nueva.

## Documentación técnica

Consultar:

    infra/fullqa/README_RC1.md

## Limitaciones

RC1 es un entorno QA y de demostración profesional.
Utiliza un simulador determinista de IA.
No está certificado para producción empresarial.

La aprobación RFP completa se validó en V3.
En RC1 se repitieron la recepción y autorización del flujo.
