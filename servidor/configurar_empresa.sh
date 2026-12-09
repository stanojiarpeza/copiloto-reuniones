#!/bin/sh
# Modo empresa del Copiloto: la empresa pone UNA clave de IA y sus personas no tienen que crear ninguna.
# La clave se guarda solo en /opt/copiloto/.env (nunca llega a la app ni a los navegadores).
# Uso (como root):   sh configurar_empresa.sh          -> lo configura o lo cambia
#                    sh configurar_empresa.sh apagar   -> lo apaga (cada persona vuelve a usar su propia clave)
set -e
ENV=${COPILOTO_ENV:-/opt/copiloto/.env}
[ -f "$ENV" ] || { echo "No encuentro $ENV. ¿Está instalado el copiloto?"; exit 1; }

quitar() { sed -i '/^EMPRESA_/d' "$ENV"; }
reiniciar() {
  [ -d /opt/n8n ] || { echo "(sin /opt/n8n: no se reinicia)"; return 0; }
  cd /opt/n8n && docker compose up -d --force-recreate copiloto >/dev/null 2>&1
  echo "Reiniciando el copiloto..."
  sleep 8
  docker compose logs --tail 30 copiloto 2>/dev/null | grep -E "escuchando|Modo empresa|empresa\]" | tail -3 || true
}

if [ "$1" = "apagar" ]; then
  quitar
  echo "Modo empresa APAGADO: cada persona vuelve a usar su propia clave."
  reiniciar
  exit 0
fi

echo "== Modo empresa del Copiloto =="
echo "1) ¿Qué IA paga la empresa? Escribe: claude, gemini, openai o groq  [claude]"
read PROV
PROV=$(echo "${PROV:-claude}" | tr 'A-Z' 'a-z' | tr -d ' ')
case "$PROV" in claude|gemini|openai|groq) ;; *) echo "No conozco \"$PROV\". Vuelve a correr."; exit 1;; esac

echo ""
echo "2) ¿Quiénes la usan? Correos o dominios separados por comas."
echo "   Ej.: @miempresa.com, jefe@gmail.com, tester1@gmail.com    (o * para todos los que entren)"
read CORREOS
[ -n "$CORREOS" ] || { echo "Falta la lista de correos. Vuelve a correr."; exit 1; }

echo ""
echo "3) Tope por persona al mes, en dólares  [3]   (40 horas con Claude Haiku son ~2-4 USD)"
read POR
POR=${POR:-3}
echo "4) Tope de TODA la empresa al mes, en dólares  [30]   (al llegar, nadie más usa la IA de la empresa ese mes)"
read TOT
TOT=${TOT:-30}
case "$POR$TOT" in *[!0-9.]*) echo "Los topes deben ser números (ej.: 3 o 2.5)."; exit 1;; esac

echo ""
echo "5) Pega la clave de la IA de la empresa y presiona Enter."
echo "   (no se verá mientras la pegas; no la compartas en chats ni capturas)"
stty -echo 2>/dev/null || true
read CLAVE
stty echo 2>/dev/null || true
echo ""
CLAVE=$(echo "$CLAVE" | tr -d ' \r')
[ ${#CLAVE} -ge 20 ] || { echo "Esa clave es muy corta. Vuelve a correr."; exit 1; }
case "$PROV:$CLAVE" in
  claude:sk-ant-*|gemini:AIza*|openai:sk-*|groq:gsk_*) ;;
  *) echo "Ojo: la clave no empieza como las de $PROV (claude: sk-ant- · gemini: AIza · openai: sk- · groq: gsk_)."
     echo "¿Seguir igual? Escribe si o no  [no]"; read SEG; [ "$SEG" = "si" ] || exit 1;;
esac

quitar
{
  echo "EMPRESA_PROVEEDOR=$PROV"
  echo "EMPRESA_CLAVE=$CLAVE"
  echo "EMPRESA_CORREOS=$CORREOS"
  echo "EMPRESA_USD_MES=$POR"
  echo "EMPRESA_USD_MES_TOTAL=$TOT"
} >> "$ENV"
chmod 600 "$ENV"
CLAVE=""
echo "Guardado en $ENV (solo root puede leerlo)."
reiniciar
echo ""
echo "LISTO. Las personas de la lista ya no necesitan clave: al recargar la app verán"
echo "\"La IA te la da tu empresa\". El gasto del mes queda en la tabla uso_empresa de Supabase."
