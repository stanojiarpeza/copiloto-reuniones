#!/bin/sh
# «Entrar con Microsoft (Outlook)» en el Copiloto: guarda el Id. de la app y su secreto SOLO en /opt/copiloto/.env.
# Uso (como root):   sh configurar_microsoft.sh          -> lo activa o cambia el secreto
#                    sh configurar_microsoft.sh apagar   -> quita el botón de Microsoft (las cuentas ya creadas siguen)
set -e
ENV=${COPILOTO_ENV:-/opt/copiloto/.env}
[ -f "$ENV" ] || { echo "No encuentro $ENV. ¿Está instalado el copiloto?"; exit 1; }
ID_APP_DEFECTO="50161a41-3789-4948-ad52-189cb3859175"

quitar() { sed -i '/^MS_CLIENT_ID=/d; /^MS_CLIENT_SECRET=/d' "$ENV"; }
reiniciar() {
  [ -d /opt/n8n ] || { echo "(sin /opt/n8n: no se reinicia)"; return 0; }
  cd /opt/n8n && docker compose up -d --force-recreate copiloto >/dev/null 2>&1
  echo "Reiniciando el copiloto..."
  sleep 8
  docker compose exec -T copiloto wget -qO- http://127.0.0.1:3000/healthz 2>/dev/null || echo "(revisa: docker compose logs copiloto)"; echo ""
}

if [ "$1" = "apagar" ]; then
  quitar
  echo "Entrar con Microsoft APAGADO."
  reiniciar
  exit 0
fi

echo "== Entrar con Microsoft (Outlook) =="
echo "1) Id. de aplicación (cliente) de Azure  [$ID_APP_DEFECTO]"
echo "   (Enter para usar ese)"
read IDAPP
IDAPP=$(echo "${IDAPP:-$ID_APP_DEFECTO}" | tr -d ' \r')
echo "$IDAPP" | grep -Eq '^[0-9a-fA-F-]{36}$' || { echo "Ese Id. no tiene el formato de Azure (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)."; exit 1; }

echo ""
echo "2) Pega el VALOR del secreto de cliente y presiona Enter."
echo "   (no se verá mientras lo pegas; no lo compartas en chats ni capturas)"
stty -echo 2>/dev/null || true
read SECRETO
stty echo 2>/dev/null || true
echo ""
SECRETO=$(echo "$SECRETO" | tr -d ' \r')
if echo "$SECRETO" | grep -Eq '^[0-9a-fA-F-]{36}$'; then
  echo "Eso parece el «Id. de secreto», no el «Valor». En Azure copia la columna VALOR (si ya no se ve, crea otro secreto)."
  exit 1
fi
[ ${#SECRETO} -ge 30 ] || { echo "Ese secreto es muy corto. Copia la columna VALOR completa y vuelve a correr."; exit 1; }

quitar
{
  echo "MS_CLIENT_ID=$IDAPP"
  echo "MS_CLIENT_SECRET=$SECRETO"
} >> "$ENV"
chmod 600 "$ENV"
SECRETO=""
echo "Guardado en $ENV (solo root puede leerlo)."
reiniciar
echo ""
echo "LISTO. En la app aparece «Entrar con Microsoft (Outlook)». Las cuentas de Microsoft guardan su historial en «Mis reuniones»."
