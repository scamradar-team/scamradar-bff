# Resultados de SR-T020 — 29/11/2026

Reproducción y límites en [README.md](README.md). La ejecución local usó Docker Linux
arm64, kind v0.33.0, Kubernetes/kubectl v1.37.0 y Chromium de Playwright 1.65.1,
con Node.js 24.16.0. No se publicaron imágenes ni se contactó al proveedor externo.

## Suites, compilación y Docker

| Repositorio | Pruebas | Sentencias | Ramas | Funciones | Líneas |
| --- | --- | --- | --- | --- | --- |
| Web | 114 en 17 archivos | 92,50 % | 88,62 % | 86,85 % | 94,03 % |
| BFF | 344 en 24 suites | 93,48 % | 92,83 % | 90,17 % | 96,65 % |

Ambos targets de validación compilaron y exigieron al menos 60 % en las cuatro
métricas. No se retiraron fuentes ni exclusiones para conseguir cobertura.
En contenedores temporales, exigir 100 % y ejecutar una aserción deliberadamente
fallida produjo código 1 en ambos repositorios. Las pruebas originales no cambiaron.

La imagen runtime BFF se construyó. La imagen web Nginx sin privilegios validó su
configuración y sirvió SPA/rutas de acceso, assets y cabeceras. Su configuración devolvió
404 para assets inexistentes. La imagen Playwright comprobó tipado, lista de pruebas,
arranque Chromium y contexto local seguro. Los workflows pasaron actionlint.

## Recorrido Playwright integrado

El Job de kind terminó con éxito: **2 pruebas aprobadas en 18,7 segundos**, sin
reintentos automáticos. Las operaciones de producto se hicieron desde la interfaz
compilada; BFF, servicios, protocolos y bases fueron reales.

- Acceso privado, registro USER, salida, login e historial vacío inicial.
- Caso con dominio reservado, resultado de reglas, identificadores y evidencias reales.
- Reporte PENDING no verificado, seguimiento del dominio y revisión ADMIN con motivo.
- Evento real por RabbitMQ, notificación de reporte validado y marca de lectura persistida.
- Historial y detalle actualizados; investigación completada por agente/MCP/gRPC y
  evidencia que incluye el reporte validado consultado al servicio de reportes.
- Fallo del proveedor, análisis inicial conservado, reintento explícito e informe del
  mismo identificador de investigación. Duración del escenario: 11,3 segundos.
- Salida de sesión al terminar el recorrido principal. Duración: 7,1 segundos.

El único doble fue el proveedor del modelo, PolicyProvider, montado de forma explícita
en el perfil. No demuestra acceso ni calidad del proveedor real. La prueba no visitó
los enlaces de las ofertas. El control de fallos rechazó con HTTP 401 una solicitud
sin credencial. La web y Chromium compartieron loopback, sin excepciones de seguridad.

Las primeras ejecuciones detectaron aserciones de texto/sincronización y una selección
ambigua entre avisos distintos del mismo dominio. Se corrigieron los tests y se repitió
la suite completa. No se ocultaron fallos ni se añadieron reintentos para aprobarla.
No quedaron fallos externos de análisis, reportes, tracking o investigator en este recorrido.

## Revisiones y evidencia

| Componente | Revisión Git |
| --- | --- |
| BFF, fuente de servicio | d4d8ded65e5f8dcf7e33c26de0dbb225dd4fe210 |
| Analysis | d304edcac183e0ccbe2e711bb42566344f40c544 |
| Reports | 66fc8e389eda1ff10e782e00f10a0ed5de4e6333 |
| Tracking | 691d4903a13fdf969ac2f699e5444091753b4c43 |
| Investigator | 46e4cec37c9581aa8deda432ca8fbfc5df7b268e |
| Web, HEAD previo a cambios de calidad | 5bd0e70954e2ffbe5055679b76de0f928cafdc7c |

El árbol web de pruebas/runtime tuvo huella SHA-256
753b658c51a53c6386fe8b36a0d862b7965571dd9e3dc55c2cab00e9aa389014.
El lock externo registró plataforma, etiquetas y revisiones; los fixtures y orquestación
se ejecutaron desde el árbol de trabajo del BFF. El resultado saneado fue:

```json
{"status":"passed","browser":"Chromium","services":"real","provider":"simulated","environment":"kind","trace":false,"video":false}
```

Se aprobaron además seis pruebas stdlib del perfil E2E y las doce pruebas existentes
de configuración kind. Se comprobaron sintaxis, documentación, límite de 150 líneas
por archivo de código y git diff --check. El clúster, PVC, usuarios y credenciales de
verificación se retiraron al terminar. Solo se conserva evidencia no sensible e imágenes
locales. Los workflows alojados se ejecutarán al publicar manualmente los cambios;
los pasos Docker y el recorrido de esta entrega se verificaron localmente.
