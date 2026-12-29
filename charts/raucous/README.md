# Raucous Helm Chart

Deploy **Raucous — Play Loud** cleanly on Kubernetes with SQLite PVC persistence, non-root hardened pods, secret management, and your choice of classic **Ingress** or **Gateway API `HTTPRoute`**.

## Architecture Notes for Kubernetes

- **Single replica + `Recreate` strategy**: Raucous holds live WebSocket room state in memory and stores rooms, custom packs, and Club Profiles in SQLite (`/data/raucous.db`) on a `ReadWriteOnce` PVC. Keep `replicaCount: 1` and `strategy.type: Recreate` so rolling upgrades never contend for the PVC lock.
- **WebSockets**: Ensure your Ingress controller or Gateway allows HTTP/1.1 WebSocket upgrades and long-lived idle connections (e.g. `proxy-read-timeout: "3600"` for NGINX Ingress).
- **Read-only root filesystem**: Enabled by default (`readOnlyRootFilesystem: true`) with writable mounts strictly at `/data` (PVC) and `/tmp` (`emptyDir`).

## Quick Install

```bash
# Basic install (ClusterIP + 2Gi PVC + auto-generated RAUCOUS_SECRET)
helm upgrade --install raucous ./charts/raucous \
  --namespace raucous --create-namespace
```

### With NGINX Ingress + cert-manager TLS

```bash
helm upgrade --install raucous ./charts/raucous \
  --namespace raucous --create-namespace \
  --set image.tag=v1.0.0 \
  --set ingress.enabled=true \
  --set ingress.className=nginx \
  --set 'ingress.annotations.cert-manager\.io/cluster-issuer=letsencrypt-prod' \
  --set 'ingress.annotations.nginx\.ingress\.kubernetes\.io/proxy-read-timeout=3600' \
  --set 'ingress.annotations.nginx\.ingress\.kubernetes\.io/proxy-send-timeout=3600' \
  --set ingress.hosts[0].host=raucous.example.com \
  --set ingress.hosts[0].paths[0].path=/ \
  --set ingress.hosts[0].paths[0].pathType=Prefix \
  --set ingress.tls[0].secretName=raucous-tls \
  --set ingress.tls[0].hosts[0]=raucous.example.com
```

### With Kubernetes Gateway API (`HTTPRoute`)

```yaml
# values-gateway.yaml
image:
  tag: v1.0.0

auth:
  existingSecret: raucous-secrets   # contains key RAUCOUS_SECRET

persistence:
  storageClass: fast-ssd
  size: 5Gi

httpRoute:
  enabled: true
  parentRefs:
    - name: external-gateway
      namespace: gateway-system
      sectionName: https
  hostnames:
    - raucous.example.com
```

```bash
helm upgrade --install raucous ./charts/raucous \
  --namespace raucous --create-namespace \
  -f values-gateway.yaml
```

## Key Values

| Value | Default | Description |
| --- | --- | --- |
| `image.repository` | `ghcr.io/zazathomas/raucous` | Container image repository (`amd64` + `arm64`) |
| `image.tag` | `main` | Image tag (pin a release tag like `v1.0.0` in production) |
| `replicaCount` | `1` | Must remain `1` for SQLite + in-memory WebSocket rooms |
| `strategy.type` | `Recreate` | Prevents RWO PVC lock contention on upgrades |
| `auth.existingSecret` | `""` | Existing Secret name containing `RAUCOUS_SECRET` (best for GitOps) |
| `auth.secret` | `""` | Explicit secret value (auto-generated & preserved across upgrades if empty) |
| `persistence.enabled` | `true` | Enable PVC mounted at `/data` |
| `persistence.existingClaim` | `""` | Reuse an existing PVC instead of creating a new one |
| `persistence.storageClass` | `""` | StorageClass name (cluster default when empty) |
| `persistence.size` | `2Gi` | Persistent volume size for SQLite database |
| `persistence.keepOnDelete` | `true` | Adds `helm.sh/resource-policy: keep` to protect data on uninstall |
| `ingress.enabled` | `false` | Create a `networking.k8s.io/v1` Ingress |
| `httpRoute.enabled` | `false` | Create a `gateway.networking.k8s.io/v1` HTTPRoute |
| `resources` | `100m/128Mi` req, `500m/512Mi` lim | CPU & memory requests/limits |
