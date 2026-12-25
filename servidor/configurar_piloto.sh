#!/bin/sh
# Piloto de COLLIX: todos los que entren usan SOLO la IA interna de la empresa (no se aceptan claves propias).
# Necesita el modo empresa ya configurado (sh configurar_empresa.sh): aquí no se toca la clave.
# Uso (como root):   sh configurar_piloto.sh          -> activa «solo IA interna» para todos
#                    sh configurar_piloto.sh apagar   -> vuelve a permitir claves propias
set -e
ENV=${COPILOTO_ENV:-/opt/copiloto/.env}
[ -f "$ENV" ] || { echo "No encuentro $ENV. ¿Está instalado el copiloto?"; exit 1; }
grep -q '^EMPRESA_CLAVE=.\+' "$ENV" || { echo "Primero configura la IA de la empresa: sudo sh /opt/copiloto/configurar_empresa.sh"; exit 1; }

sed -i '/^EMPRESA_SOLO=/d' "$ENV"
if [ "$1" = "apagar" ]; then
  echo "Piloto APAGADO: cada persona puede volver a usar su propia clave."
else
  echo "EMPRESA_SOLO=si" >> "$ENV"
  echo "Piloto ACTIVADO: quienes usan la IA de la empresa ya no pueden poner su propia clave."
  echo "(La lista de correos EMPRESA_CORREOS no se toca.)"
fi

if [ -d /opt/n8n ]; then
  cd /opt/n8n && docker compose up -d --force-recreate copiloto >/dev/null 2>&1
  echo "Reiniciando..."
  sleep 8
  docker compose logs --tail 30 copiloto 2>/dev/null | grep -E "escuchando|empresa" | tail -2 || true
fi
