"""Cliente HTTP y aserciones sin exponer respuestas ni credenciales."""
import json
import time
import urllib.error
import urllib.request


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def read_json(url, payload=None, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = None if payload is None else json.dumps(payload).encode()
    request = urllib.request.Request(url, data=body, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.load(response)
    except urllib.error.HTTPError as error:
        try:
            return json.load(error)
        except (ValueError, UnicodeError):
            raise RuntimeError("La respuesta HTTP no contiene JSON válido") from None


class GraphQL:
    def __init__(self, url):
        self.url = url

    def execute(self, query, variables=None, token=None, denied=None):
        result = read_json(self.url, {"query": query, "variables": variables or {}}, token)
        errors = result.get("errors", [])
        if denied:
            require(bool(errors) and all(error.get("extensions", {}).get("code") == denied
                                        for error in errors), "La denegación no coincide con el contrato")
            return None
        require(not errors, "La operación GraphQL devolvió errores")
        require(isinstance(result.get("data"), dict), "GraphQL no devolvió datos")
        return result["data"]

    def wait_for(self, query, variables, token, field, predicate):
        deadline = time.monotonic() + 60
        while time.monotonic() < deadline:
            value = self.execute(query, variables, token)[field]
            if predicate(value):
                return value
            time.sleep(1)
        raise RuntimeError("Se agotó el plazo del estado esperado")
