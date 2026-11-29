"""Job Playwright con web en sidecar y origen loopback seguro para Web Crypto."""
from settings import DEPLOY, NAMESPACE


def browser_job(images):
    limits = {"requests": {"cpu": "500m", "memory": "512Mi"},
              "limits": {"cpu": "2", "memory": "2Gi"}}
    restricted = {"allowPrivilegeEscalation": False, "capabilities": {"drop": ["ALL"]}}
    web = {"name": "web", "image": images["web"], "restartPolicy": "Always",
           "command": ["nginx", "-g", "daemon off;"],
           "securityContext": {**restricted, "runAsUser": 101, "runAsGroup": 101, "readOnlyRootFilesystem": True},
           "resources": {"requests": {"cpu": "25m", "memory": "16Mi"},
                         "limits": {"cpu": "500m", "memory": "128Mi"}},
           "startupProbe": {"httpGet": {"path": "/", "port": 8080}, "periodSeconds": 1, "failureThreshold": 60},
           "volumeMounts": [{"name": "nginx", "mountPath": "/etc/nginx/conf.d/default.conf", "subPath": "default.conf"},
                            {"name": "web-tmp", "mountPath": "/tmp"}]}
    browser = {"name": "browser", "image": images["browser"], "resources": limits,
               "securityContext": restricted, "envFrom": [{"secretRef": {"name": "e2e-users"}}],
               "env": [{"name": "E2E_BASE_URL", "value": "http://127.0.0.1:8080"},
                       {"name": "E2E_PROVIDER_CONTROL_URL", "value": "http://scamradar-investigator:8000/verification/provider"}],
               "volumeMounts": [{"name": "results", "mountPath": "/app/test-results"},
                                {"name": "shared-memory", "mountPath": "/dev/shm"}]}
    return {"apiVersion": "batch/v1", "kind": "Job", "metadata": {"name": "playwright-e2e", "namespace": NAMESPACE},
            "spec": {"backoffLimit": 0, "activeDeadlineSeconds": 600, "template": {
                "metadata": {"labels": {"app": "e2e-browser"},
                             "annotations": {"verification.scamradar/provider": "simulated"}},
                "spec": {"restartPolicy": "Never", "automountServiceAccountToken": False,
                         "securityContext": {"runAsNonRoot": True, "runAsUser": 1001, "runAsGroup": 1001, "fsGroup": 1001},
                         "initContainers": [web], "containers": [browser], "volumes": [
                             {"name": "nginx", "configMap": {"name": "e2e-nginx"}},
                             {"name": "web-tmp", "emptyDir": {}},
                             {"name": "shared-memory", "emptyDir": {"medium": "Memory", "sizeLimit": "256Mi"}},
                             {"name": "results", "persistentVolumeClaim": {"claimName": "e2e-results"}}]}}}}


def nginx_config():
    return {"apiVersion": "v1", "kind": "ConfigMap", "metadata": {"name": "e2e-nginx", "namespace": NAMESPACE},
            "data": {"default.conf": (DEPLOY / "e2e/fixtures/nginx.conf").read_text()}}
