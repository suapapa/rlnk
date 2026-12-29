#!/bin/sh
set -eu

escape_js() {
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

API_URL="$(escape_js "${RLNK_API_URL:-}")"
KC_URL="$(escape_js "${KEYCLOAK_URL:-http://localhost:8080/auth}")"
KC_REALM="$(escape_js "${KEYCLOAK_REALM:-rlnk}")"
KC_CLIENT_ID="$(escape_js "${KEYCLOAK_CLIENT_ID:-rlnk-admin}")"
KC_REQUIRED_ROLE="$(escape_js "${KEYCLOAK_REQUIRED_ROLE:-rlnk-admin}")"

cat > /usr/share/nginx/html/config.js <<EOF
window.__RLNK_CONFIG__ = {
  apiBaseUrl: "${API_URL}",
  keycloakUrl: "${KC_URL}",
  keycloakRealm: "${KC_REALM}",
  keycloakClientId: "${KC_CLIENT_ID}",
  requiredRole: "${KC_REQUIRED_ROLE}"
};
EOF

exec nginx -g 'daemon off;'
