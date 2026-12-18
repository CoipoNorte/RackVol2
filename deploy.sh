#!/usr/bin/env bash
# ==============================================================================
# deploy.sh — Automatiza verificación, build, commit/push forzado y despliegue
#             forzado de RackVol en GitHub Pages (rama gh-pages).
#
# Repositorio: https://github.com/CoipoNorte/RackVol2.git
# Política del proyecto: TODA modificación debe terminar con este script para
# quedar forzada en origin/main y publicada en gh-pages (no hay pruebas locales).
# Uso:
#   ./deploy.sh "mensaje del commit"
#   ./deploy.sh --deploy-only
#   ./deploy.sh --branch main "mensaje del commit"
# ==============================================================================

set -euo pipefail

REPO_URL="https://github.com/CoipoNorte/RackVol2.git"
BASE_PATH="/RackVol2/"
PAGES_URL="https://coiponorte.github.io/RackVol2/"
SOURCE_BRANCH=""
DEPLOY_ONLY=false
COMMIT_MSG=""

print_usage() {
  cat <<EOF
Uso: ./deploy.sh [opciones] ["mensaje de commit"]

Opciones:
  -b, --branch <rama>   Rama de origen a publicar (por defecto: rama actual o main)
  -d, --deploy-only     Solo compila y despliega dist/ en gh-pages (omite commit/push)
  -h, --help            Muestra esta ayuda
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -b|--branch)
      if [[ $# -lt 2 ]]; then
        echo "Error: falta el nombre de la rama después de $1" >&2
        exit 1
      fi
      SOURCE_BRANCH="$2"
      shift 2
      ;;
    -d|--deploy-only)
      DEPLOY_ONLY=true
      shift
      ;;
    -h|--help)
      print_usage
      exit 0
      ;;
    *)
      if [[ -z "$COMMIT_MSG" ]]; then
        COMMIT_MSG="$1"
      else
        COMMIT_MSG="$COMMIT_MSG $1"
      fi
      shift
      ;;
  esac
done

# Verificar dependencias básicas
for cmd in git node npm npx; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: no se encontró '$cmd' en el PATH." >&2
    exit 1
  fi
done

# Asegurar ejecución desde la raíz del proyecto
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [[ ! -f "package.json" ]]; then
  echo "Error: no se encontró package.json en $SCRIPT_DIR" >&2
  exit 1
fi

# Inicializar repositorio Git si aún no existe
if [[ ! -d ".git" ]]; then
  echo "→ Inicializando repositorio Git (rama main)..."
  git init -b main
fi

# Configurar remoto origin si no existe
if ! git remote get-url origin >/dev/null 2>&1; then
  echo "→ Configurando remoto origin: $REPO_URL"
  git remote add origin "$REPO_URL"
else
  CURRENT_ORIGIN="$(git remote get-url origin)"
  if [[ "$CURRENT_ORIGIN" != "$REPO_URL" ]]; then
    echo "ℹ Remoto origin actual: $CURRENT_ORIGIN (esperado: $REPO_URL)"
  fi
fi

# Determinar rama de origen
if [[ -z "$SOURCE_BRANCH" ]]; then
  SOURCE_BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "main")"
  if [[ "$SOURCE_BRANCH" == "HEAD" || -z "$SOURCE_BRANCH" ]]; then
    SOURCE_BRANCH="main"
  fi
fi

# Instalar dependencias si falta node_modules
if [[ ! -d "node_modules" ]]; then
  echo "→ Instalando dependencias..."
  npm install
fi

# Verificación de tipos y compilación para GitHub Pages
echo "→ Verificando tipos TypeScript..."
npx tsc --noEmit

echo "→ Compilando aplicación para producción (base: ${BASE_PATH})..."
npx vite build --base="$BASE_PATH"

# Evitar que GitHub Pages procese archivos con Jekyll
touch dist/.nojekyll

# Commit y push del código fuente (salvo --deploy-only)
if [[ "$DEPLOY_ONLY" == false ]]; then
  if [[ -n "$(git status --porcelain)" ]]; then
    if [[ -z "$COMMIT_MSG" ]]; then
      COMMIT_MSG="chore: actualiza RackVol ($(date '+%Y-%m-%d %H:%M'))"
    fi
    echo "→ Creando commit en '$SOURCE_BRANCH': $COMMIT_MSG"
    git add -A
    git commit -m "$COMMIT_MSG"
  else
    echo "ℹ No hay cambios pendientes para hacer commit."
  fi

  echo "→ Subiendo rama '$SOURCE_BRANCH' a origin (push forzado)..."
  git push --force -u origin "$SOURCE_BRANCH"
fi

# Desplegar dist/ en la rama gh-pages (forzado, sin historial padre)
DEPLOY_MSG="deploy: publica RackVol ($(date '+%Y-%m-%d %H:%M:%S'))"
echo "→ Desplegando dist/ en la rama gh-pages (push forzado)..."
npx --yes gh-pages -d dist --branch gh-pages --dotfiles --no-history -m "$DEPLOY_MSG"

echo ""
echo "✓ Despliegue completado correctamente."
echo "  Repositorio : $(git remote get-url origin)"
echo "  GitHub Pages: $PAGES_URL"
