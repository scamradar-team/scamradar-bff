"""Recorrido público con dos cuentas temporales y servicios reales."""
import secrets
import uuid

from client import require

ANALYSIS = """query($id:ID!){analysis(caseId:$id){id caseId score band
 rulesVersion evidence{id ruleId description} activatedRules{id evidenceIds}}}"""
JOB = "query($id:ID!){investigation(id:$id){id caseId status failureCode report{summary}}}"


def account(api):
    credentials = {"email": f"kind-{uuid.uuid4().hex}@example.test",
                   "password": secrets.token_urlsafe(24)}
    registered = api.execute("""mutation($input:RegisterInput!){register(input:$input){
      accessToken account{id role}}}""", {"input": credentials})["register"]
    logged = api.execute("""mutation($input:LoginInput!){login(input:$input){
      accessToken account{id role}}}""", {"input": credentials})["login"]
    require(registered["account"] == logged["account"], "Registro y login difieren")
    require(logged["account"]["role"] == "USER", "El registro no asignó USER")
    token = logged["accessToken"]
    me = api.execute("{me{id role}}", token=token)["me"]
    require(me == logged["account"], "La identidad de me no coincide")
    return token


def run_graphql(api, checks):
    api.execute("{me{id}}", denied="UNAUTHENTICATED")
    owner, other = account(api), account(api)
    checks.append("registro_login_me_y_denegacion_sin_jwt")
    created = api.execute("""mutation($input:CreateCaseInput!){createCase(input:$input){id domain}}
      """, {"input": {"offerText": "Paga un anticipo.", "declaredSeller": "Prueba kind",
                        "offerUrl": "https://example.test/oferta"}}, owner)["createCase"]
    case_id = created["id"]
    require(created["domain"] == "example.test", "No se normalizó el dominio")
    analysis = api.wait_for(ANALYSIS, {"id": case_id}, owner, "analysis", lambda value: value is not None)
    require(analysis["caseId"] == case_id and 0 <= analysis["score"] <= 100
            and bool(analysis["evidence"]) and bool(analysis["activatedRules"]),
            "El análisis no contiene reglas y evidencias")
    history = api.execute("{cases{nodes{id}}}", token=owner)["cases"]["nodes"]
    require(any(item["id"] == case_id for item in history), "El historial no contiene el caso")
    for query in ("query($id:ID!){case(id:$id){id}}", ANALYSIS):
        api.execute(query, {"id": case_id}, other, denied="NOT_FOUND")
    checks.append("caso_analisis_evidencias_historial_y_propiedad")
    report_and_tracking(api, owner, other, checks)
    started = api.execute("""mutation($input:StartInvestigationInput!){
      startInvestigation(input:$input){id}}""", {"input": {"caseId": case_id,
      "idempotencyKey": uuid.uuid4().hex}}, owner)["startInvestigation"]
    failed = api.wait_for(JOB, {"id": started["id"]}, owner, "investigation",
                          lambda value: value["status"] in ("FAILED", "COMPLETED"))
    require(failed["status"] == "FAILED" and failed["failureCode"] == "PROVIDER_UNAVAILABLE"
            and failed["report"] is None, "El proveedor no produjo el fallo controlado esperado")
    api.execute(JOB, {"id": started["id"]}, other, denied="NOT_FOUND")
    retained = api.execute(ANALYSIS, {"id": case_id}, owner)["analysis"]
    require(retained == analysis, "El fallo de investigación alteró el análisis")
    checks.append("investigacion_fallida_controlada_y_analisis_conservado")


def report_and_tracking(api, owner, other, checks):
    domain = f"kind-{uuid.uuid4().hex}.example.test"
    variables = {"input": {"domain": domain, "description": "Reporte temporal de despliegue"}}
    report = api.execute("""mutation($input:CreateReportInput!){createReport(input:$input){
      id status}}""", variables, owner)["createReport"]
    query = "query($id:ID!){report(id:$id){id status}}"
    require(report["status"] == "PENDING" and
            api.execute(query, {"id": report["id"]}, owner)["report"] == report,
            "No se recuperó el reporte PENDING")
    api.execute(query, {"id": report["id"]}, other, denied="NOT_FOUND")
    history = api.execute("query($domain:String!){domainReports(domain:$domain){nodes{id status}}}",
                          {"domain": domain}, owner)["domainReports"]["nodes"]
    require(any(item == report for item in history), "Los antecedentes no contienen el reporte PENDING")
    variables = {"input": {"domain": domain}}
    api.execute("mutation($input:FollowDomainInput!){followDomain(input:$input){domain}}", variables, owner)
    followed = api.execute("{followedDomains{nodes{domain}}}", token=owner)["followedDomains"]["nodes"]
    require(any(item["domain"] == domain for item in followed), "No se recuperó el seguimiento")
    removed = api.execute("""mutation($input:FollowDomainInput!){
      unfollowDomain(input:$input){removed}}""", variables, owner)["unfollowDomain"]["removed"]
    require(removed, "No se eliminó el seguimiento")
    followed = api.execute("{followedDomains{nodes{domain}}}", token=owner)["followedDomains"]["nodes"]
    require(all(item["domain"] != domain for item in followed), "El seguimiento permanece")
    notifications = api.execute("{notifications{nodes{id}}}", token=other)["notifications"]["nodes"]
    require(not notifications, "La cuenta sin actividad recibió notificaciones")
    checks.append("reportes_pending_seguimientos_y_notificaciones")
