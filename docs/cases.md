# Creación y consulta de casos · SR-T008

## Operaciones consumidas

GraphQL conserva el SDL de contracts/schema. Las operaciones de casos exigen JWT
válido USER o ADMIN y siempre actúan sobre casos propios, también para ADMIN.
No admiten sujeto, propietario o rol como entrada.

```graphql
mutation CreateCase($input: CreateCaseInput!) {
  createCase(input: $input) { id }
}
query CaseResult($id: ID!) {
  case(id: $id) {
    id offerText declaredSeller offerUrl domain status createdAt updatedAt
  }
  analysis(caseId: $id) {
    id caseId score band rulesVersion completedAt
    activatedRules { id description }
  }
}
```

Variables de creación de ejemplo (datos ficticios):

```json
{"input":{"offerText":"Paga un anticipo.","declaredSeller":"Ejemplo","offerUrl":"https://tienda.example.test/oferta"}}
```

createCase devuelve el ID persistido; el cliente lo usa como variable id para
consultar caso y resultado. Texto: 1–10000 caracteres; vendedor: 1–200; enlace
opcional HTTP/HTTPS hasta 2048 sin credenciales. Se recortan extremos. Los IDs
son opacos; analysis comprueba su formato. Estado: PENDING, ANALYZING, COMPLETED
o FAILED. analysis puede ser null para un caso autorizado sin resultado.
El BFF no asigna pesos, bandas, reglas ni estados. La interfaz muestra score,
band, rulesVersion y descripciones recibidos. Cero no certifica seguridad.

## Contrato y conexión

contracts/grpc/cases.proto reproduce el contrato de analysis basado en ada5c79
con la extensión aditiva ListCases de feat/private-case-history,
paquete scamradar.cases.v1, servicio Cases. Correspondencia:

| GraphQL | gRPC | Adaptación |
| --- | --- | --- |
| cases(page) | ListCases | page.first/page.after; conexión privada paginada |
| createCase(input) | CreateCase | offerText/offerUrl/declaredSeller → campos snake_case del descriptor |
| case(id) | GetCase | id → case_id |
| analysis(caseId) | GetAnalysis | caseId → case_id; found=false → null |

Se reutiliza la conexión configurada para analysis: ACCOUNTS_GRPC_TARGET,
ACCOUNTS_INTERNAL_TOKEN y ACCOUNTS_CA_PATH o excepción explícita de desarrollo.
No requiere otro puerto ni nuevas credenciales. cases.proto está incluido en la
imagen. Las variables y montajes de conexión existentes están en accounts-gateway.md.

Metadata privada: x-internal-token, x-correlation-id y x-scamradar-identity con
subjectId, role, correlationId y authVersion=1 del contexto verificado. No se
copian cabeceras de identidad del navegador. Analysis autoriza antes de devolver
caso o análisis; caso ajeno e inexistente responden NOT_FOUND indistinguible.

INVALID_ARGUMENT → BAD_USER_INPUT; NOT_FOUND → NOT_FOUND; DEADLINE_EXCEEDED →
TIMEOUT; UNAVAILABLE/UNIMPLEMENTED/CANCELLED → SERVICE_UNAVAILABLE;
UNAUTHENTICATED → UNAUTHENTICATED; otros → INTERNAL_ERROR. Se preserva la
correlación pública sin filtrar detalles. Deadline: menor entre 3 s y presupuesto
restante. Sin reintentos automáticos de mutaciones; tras fallo incierto no se
promete que la operación no se guardó.

## Verificación reproducible en Docker

Crear una copia temporal del commit de analysis, sin modificar su checkout:

```bash
mkdir -p /tmp/scamradar-cases-check/analysis
git -C ../scamradar-analysis archive 7853e52 | tar -x -C /tmp/scamradar-cases-check/analysis
```

En /tmp/scamradar-cases-check/verification.env guardar valores aleatorios
independientes de al menos 32 bytes para TEST_DATABASE_PASSWORD,
TEST_INTERNAL_TOKEN y TEST_JWT_SECRET, además de
ANALYSIS_BUILD_CONTEXT=/tmp/scamradar-cases-check/analysis. No versionar ese archivo.

```bash
docker compose --env-file /tmp/scamradar-cases-check/verification.env -p scamradar-cases-check -f compose.cases-test.yaml up --build --abort-on-container-exit --exit-code-from checks
docker compose --env-file /tmp/scamradar-cases-check/verification.env -p scamradar-cases-check -f compose.cases-test.yaml down
```

PostgreSQL 16 usa almacenamiento temporal. Se aplican migraciones desde cero;
no se publican puertos en esa comprobación. checks ejecuta test:cases-real; la
construcción también valida esquema, compila y ejecuta la suite unitaria.

Para comprobar desde navegador, añadir al archivo de entorno WEB_BUILD_CONTEXT
con la carpeta absoluta de scamradar-web. Opcionalmente CASE_TEST_WEB_PORT y
CASE_TEST_BFF_PORT (15173 y 13000 por defecto):

```bash
docker compose --env-file /tmp/scamradar-cases-check/verification.env -p scamradar-cases-check -f compose.cases-test.yaml -f compose.cases-browser.yaml up --build -d database accounts bff web
```

Abrir http://127.0.0.1:15173, registrar cuenta temporal, entrar a Nuevo caso,
enviar oferta y comprobar ID/resultado. Volver a consultar conserva el ID.
Cerrar con el mismo comando sustituyendo up y sus opciones por down. Eliminar
las credenciales temporales al terminar. Solo web y BFF publican puertos locales;
base de datos y gRPC permanecen en la red interna.

## Resultado verificado

El 16 de noviembre de 2026 se aprobaron 181 pruebas de BFF, cobertura de líneas
96,21 %, y 6 pruebas separadas con analysis/PostgreSQL reales. Cubren creación,
consulta persistida, aislamiento entre dos usuarios, identidad falsificada,
entrada inválida, análisis con cero y JWT inválido. Las pruebas con dobles de
servicio cubren indisponibilidad y timeout sin confundirse con integración real.

En navegador se registró una cuenta real temporal y se crearon/consultaron dos
casos mediante Apollo: anticipo (40/MEDIUM) y texto sin señales (0/LOW). Se verificó
reconsulta del mismo ID, validación de campos, envío por teclado y vista de 320 px
sin desbordamiento. Ningún enlace de oferta se abrió o visitó.

## Historial privado

`cases(page: PageInput)` consulta `ListCases` por gRPC; no simula el historial usando
almacenamiento del navegador. `first` admite 1–100 y vale 20 por defecto; `after`
es opaco, tiene hasta 512 caracteres y se valida en análisis con firma y alcance
por sujeto. Un cursor alterado o de otra persona genera `BAD_USER_INPUT`.
El orden es `created_at DESC, id DESC`, mediante búsqueda posterior al cursor;
las inserciones recientes no desplazan páginas anteriores. ADMIN también recibe
exclusivamente sus propios casos. No se expone total ni identificador de propietario.

Ejemplo de consulta (variables ficticias `{"page":{"first":20}}`):

```graphql
query Historial($page: PageInput) {
  cases(page: $page) {
    nodes { id declaredSeller status domain createdAt }
    pageInfo { endCursor hasNextPage }
  }
}
```

Una lista sin casos devuelve `nodes: []`, `endCursor: null`, `hasNextPage: false`.
El cursor proviene del proveedor y no se fabrica en el BFF. La credencial interna
protege tanto el transporte como la firma del cursor; al rotarla los cursores
anteriores dejan de ser válidos y la interfaz debe volver a la primera página.
