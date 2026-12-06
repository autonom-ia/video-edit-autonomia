#!/bin/bash
# Estúdio de Reels: caixa de teste para quem DESENVOLVE o estúdio (issue #62). O aluno não usa.
#
# Uma caixa é um estúdio descartável para revisar ou corrigir uma branch sem mexer no estúdio
# instalado e sem copiar a pasta de ferramentas (gigas): os programas entram por link, só leitura;
# o venv entra por clone (APFS); os caches de modelos ficam no cache comum (~/.cache), com
# ESTUDIO_CACHE_COMUM=1. O código é o da worktree como está agora (arquivos do git, com as
# mudanças ainda não commitadas). Todas as caixas ficam num lugar só e saem com um comando.
#
# Uso:
#   instalar/caixa-de-teste.sh montar <nome> [--de <worktree>] [--com <caminho>]...
#   instalar/caixa-de-teste.sh rodar <nome> -- <comando> [argumentos]
#   instalar/caixa-de-teste.sh executar <nome> [--de <worktree>] [--com <caminho>]... -- <comando> [argumentos]
#   instalar/caixa-de-teste.sh apagar <nome>
#   instalar/caixa-de-teste.sh listar
#
#   --de   worktree de onde vem o código (padrão: a do próprio script).
#   --com  caminho ignorado pelo git que a caixa precisa, relativo à worktree (por exemplo
#          minha-marca ou projetos/<projeto>). Entra por clone. Pode repetir.
#
# "rodar" executa o comando dentro da caixa (pasta do estúdio dela) num grupo de processos
# próprio. Ao terminar, ou se este script for interrompido, o grupo inteiro sai junto: ffmpeg,
# Python e navegador filhos não ficam órfãos.
# Se este script for morto à força (kill -9), um vigia faz o mesmo em até 1 segundo.
# Para interromper: TERM (o que o assistente usa ao encerrar uma tarefa) ou Ctrl-C com o script
# em primeiro plano. Lançado com & de outro script, o bash ignora o Ctrl-C (INT) de nascença.
# "executar" é montar + rodar + apagar. A caixa sai sempre, com sucesso ou com falha.
#
# Variáveis:
#   ESTUDIO_CAIXAS                   onde ficam as caixas (padrão: $TMPDIR/estudio-caixas)
#   ESTUDIO_FERRAMENTAS_INSTALADAS   pasta de ferramentas do estúdio instalado
#                                    (padrão: ~/estudio-de-reels/.ferramentas)
#
# A última linha da saída é sempre um JSON numa linha só (como no ./estudio).

set -u

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
_tmp="${TMPDIR:-/tmp}"
RAIZ_CAIXAS="${ESTUDIO_CAIXAS:-${_tmp%/}/estudio-caixas}"
RAIZ_CAIXAS="${RAIZ_CAIXAS%/}"
unset _tmp
FERR_ORIGEM="${ESTUDIO_FERRAMENTAS_INSTALADAS:-$HOME/estudio-de-reels/.ferramentas}"
MARCA=".caixa-de-teste"
# Programas que não mudam com o uso: entram por link.
LIGADOS="bin node python uv-tools"

js() {
  local s="$1"
  s="${s//\\/\\\\}"
  s="${s//\"/\\\"}"
  printf '"%s"' "$s"
}

falhar() {
  # falhar <codigo> <mensagem>
  printf '%s\n' "$2" >&2
  printf '{"ok":false,"codigo":%s,"resumo":%s}\n' "$(js "$1")" "$(js "$2")"
  exit 1
}

nome_valido() {
  case "$1" in
    ''|.*|*[!A-Za-z0-9._-]*) return 1 ;;
  esac
  return 0
}

clonar() {
  # clonar <origem> <destino>: clone APFS quando dá; senão, cópia comum.
  if [ "$(uname -s)" = "Darwin" ] && cp -c -R "$1" "$2" 2>/dev/null; then
    return 0
  fi
  rm -rf "$2"
  cp -R "$1" "$2"
}

# Roda no shell principal (não dentro de $(...)), para o JSON do erro chegar à saída.
exigir_nome() {
  nome_valido "$1" || falhar CAIXA_NOME_INVALIDO "Nome de caixa inválido: \"$1\". Use letras, números, ponto, hífen e sublinhado."
}

# Variáveis de cache que um shell pode trazer do estúdio instalado (depois de um
# ". instalar/ambiente.sh" dele). Dentro da caixa elas não valem: apontariam para o cache do
# estúdio instalado, que a caixa não toca.
VARS_DE_CACHE="UV_CACHE_DIR HF_HOME EARSHOT_HOME HYPERFRAMES_CACHE_DIR npm_config_cache"

aponta_para_o_instalado() {
  case "$1" in
    "$FERR_ORIGEM"|"$FERR_ORIGEM"/*) return 0 ;;
  esac
  return 1
}

# Tira do ambiente deste shell as variáveis de cache que apontam para o estúdio instalado.
limpar_cache_herdado() {
  local v
  for v in $VARS_DE_CACHE; do
    if [ -n "${!v:-}" ] && aponta_para_o_instalado "${!v}"; then unset "$v"; fi
  done
}

# Modelo de fala pronto no estúdio instalado que ainda não está no cache comum. A transcrição
# roda sem internet (HF_HUB_OFFLINE): sem o modelo lá, ela falha dentro da caixa.
modelo_de_fala_faltando() {
  local ficha="$FERR_ORIGEM/kit-fala.json" node="$FERR_ORIGEM/node/bin/node" modelo hf m
  [ -f "$ficha" ] || return 1
  [ -x "$node" ] || node="$(command -v node)" || return 1
  modelo="$("$node" -e 'try { const f = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); if (f.pronto && f.modelo) process.stdout.write(String(f.modelo)); } catch {}' "$ficha")"
  [ -n "$modelo" ] || return 1
  hf="${HF_HOME:-}"
  if [ -z "$hf" ] || aponta_para_o_instalado "$hf"; then hf="$HOME/.cache/huggingface"; fi
  for m in "$hf"/hub/models--*--faster-whisper-"$modelo"; do
    [ -d "$m" ] && return 1
  done
  printf '%s' "$modelo"
}

# Limpeza da caixa da própria rodada (executar): a caixa com marca sai inteira; sem marca, só
# se estiver vazia (rodada interrompida entre criar a pasta e gravar a marca). O rmdir não
# apaga pasta com conteúdo, então nunca leva trabalho de outra rodada.
limpar_desta_rodada() {
  local caixa="$RAIZ_CAIXAS/$1"
  [ -L "$caixa" ] && return 1
  if [ -f "$caixa/$MARCA" ]; then rm -rf "${caixa:?}"; return; fi
  [ -d "$caixa" ] && rmdir "$caixa" 2>/dev/null
  return 0
}

montar() {
  local nome="$1"; shift
  local de="$SCRIPT_DIR/.." com=()
  while [ $# -gt 0 ]; do
    case "$1" in
      --de) [ $# -ge 2 ] || falhar CAIXA_ARGUMENTO "Falta a pasta depois de --de."; de="$2"; shift 2 ;;
      --com) [ $# -ge 2 ] || falhar CAIXA_ARGUMENTO "Falta o caminho depois de --com."; com+=("$2"); shift 2 ;;
      *) falhar CAIXA_ARGUMENTO "Opção desconhecida: $1" ;;
    esac
  done
  local caixa
  exigir_nome "$nome"
  caixa="$RAIZ_CAIXAS/$nome"
  [ -d "$de" ] || falhar CAIXA_SEM_ORIGEM "A worktree não existe: $de"
  de="$(cd "$de" && pwd)"
  git -C "$de" rev-parse --is-inside-work-tree >/dev/null || falhar CAIXA_SEM_ORIGEM "Não é uma pasta do git: $de"
  [ -d "$FERR_ORIGEM" ] || falhar CAIXA_SEM_FERRAMENTAS "Não achei as ferramentas do estúdio instalado em $FERR_ORIGEM (use ESTUDIO_FERRAMENTAS_INSTALADAS)."
  [ -e "$caixa" ] && falhar CAIXA_JA_EXISTE "A caixa \"$nome\" já existe em $caixa. Apague antes: $0 apagar $nome"

  # A marca vem primeiro: quem interromper a montagem deixa uma caixa que o apagar reconhece.
  mkdir -p "$caixa" || falhar CAIXA_NAO_MONTOU "Não consegui criar $caixa"
  printf 'origem=%s\nmontada=%s\n' "$de" "$(date '+%Y-%m-%d %H:%M:%S')" > "$caixa/$MARCA"
  mkdir -p "$caixa/estudio" "$caixa/ferramentas/cache" || { rm -rf "${caixa:?}"; falhar CAIXA_NAO_MONTOU "Não consegui criar $caixa"; }

  # Código: os arquivos do git como estão agora na worktree (com o que não foi commitado).
  # Arquivo apagado na worktree e ainda no índice fica de fora.
  local lista="$caixa/.arquivos"
  : > "$lista"
  while IFS= read -r -d '' arq; do
    [ -e "$de/$arq" ] || [ -L "$de/$arq" ] || continue
    printf '%s\0' "$arq" >> "$lista"
  done < <(git -C "$de" ls-files -z --cached --others --exclude-standard)
  if ! (cd "$de" && tar --null -T "$lista" -cf -) | tar -xf - -C "$caixa/estudio"; then
    rm -rf "${caixa:?}"
    falhar CAIXA_NAO_MONTOU "Não consegui copiar o código de $de"
  fi
  rm -f "$lista"

  local c
  for c in "${com[@]+"${com[@]}"}"; do
    case "$c" in
      /*|..|../*|*/../*|*/..) rm -rf "${caixa:?}"; falhar CAIXA_ARGUMENTO "--com aceita só caminho dentro da worktree: $c" ;;
    esac
    if [ ! -e "$de/$c" ]; then rm -rf "${caixa:?}"; falhar CAIXA_ARGUMENTO "Não existe na worktree: $c"; fi
    mkdir -p "$(dirname "$caixa/estudio/$c")"
    rm -rf "${caixa:?}/estudio/$c"
    clonar "$de/$c" "$caixa/estudio/$c" || { rm -rf "${caixa:?}"; falhar CAIXA_NAO_MONTOU "Não consegui trazer $c"; }
  done

  # node_modules: link para o da worktree; sem ele, o do estúdio instalado, com aviso se a
  # branch mudou as dependências (os testes rodariam contra as da versão instalada).
  local avisos="" aviso nm="$de/node_modules" instalado
  instalado="$(dirname "$FERR_ORIGEM")"
  if [ ! -d "$nm" ]; then
    nm="$instalado/node_modules"
    if [ -d "$nm" ] && { [ -f "$de/package-lock.json" ] || [ -f "$instalado/package-lock.json" ]; } \
      && ! cmp -s "$de/package-lock.json" "$instalado/package-lock.json"; then
      aviso="A worktree não tem node_modules e o package-lock.json dela é diferente do estúdio instalado: a caixa usa as dependências da versão instalada. Rode npm ci na worktree e monte de novo."
      printf '%s\n' "$aviso" >&2
      avisos="$(js "$aviso")"
    fi
  fi
  [ -d "$nm" ] && ln -s "$nm" "$caixa/estudio/node_modules"

  # Ferramentas: programas por link; venv por clone (o uv pode mexer nele se a branch tiver
  # outro uv.lock); os arquivos soltos (marcador da instalação, configuração) por cópia.
  # Não entram: cache (vai para o cache comum), ia-paga (chave e interruptor do Rodrigo),
  # cópias de versões anteriores, estado e logs.
  local d
  for d in $LIGADOS; do
    [ -e "$FERR_ORIGEM/$d" ] && ln -s "$FERR_ORIGEM/$d" "$caixa/ferramentas/$d"
  done
  if [ -d "$FERR_ORIGEM/venv" ]; then
    clonar "$FERR_ORIGEM/venv" "$caixa/ferramentas/venv" || { rm -rf "${caixa:?}"; falhar CAIXA_NAO_MONTOU "Não consegui clonar o venv"; }
  fi
  for d in "$FERR_ORIGEM"/*; do
    [ -f "$d" ] && cp -p "$d" "$caixa/ferramentas/"
  done
  mkdir -p "$caixa/ferramentas/estado" "$caixa/ferramentas/logs"

  local falta
  if falta="$(modelo_de_fala_faltando)"; then
    aviso="O modelo de fala $falta ainda não está no cache comum (~/.cache/huggingface), e a transcrição dentro da caixa vai falhar. Baixe uma vez (cerca de 1,5 GB no large-v3-turbo), e ele serve para todas as caixas: $0 executar preparar-fala -- ./estudio preparar-fala --modelo $falta"
    printf '%s\n' "$aviso" >&2
    avisos="$avisos${avisos:+,}$(js "$aviso")"
  fi
  printf 'Caixa montada em %s\n' "$caixa" >&2
  printf '{"ok":true,"codigo":"CAIXA_MONTADA","caixa":%s,"estudio":%s,"ferramentas":%s,"avisos":[%s],"resumo":%s}\n' \
    "$(js "$caixa")" "$(js "$caixa/estudio")" "$(js "$caixa/ferramentas")" "$avisos" "$(js "Caixa $nome pronta. Apague ao terminar: $0 apagar $nome")"
}

apagar() {
  local nome="$1" caixa
  exigir_nome "$nome"
  caixa="$RAIZ_CAIXAS/$nome"
  if [ ! -e "$caixa" ]; then
    printf '{"ok":true,"codigo":"CAIXA_NAO_EXISTE","caixa":%s,"resumo":"Nada a apagar."}\n' "$(js "$caixa")"
    return 0
  fi
  # Só apaga o que esta ferramenta montou. O rm não segue os links: os programas do estúdio
  # instalado ficam onde estão.
  [ -L "$caixa" ] && falhar CAIXA_RECUSADA "$caixa é um link, não uma caixa. Não apago."
  [ -f "$caixa/$MARCA" ] || falhar CAIXA_RECUSADA "$caixa não tem a marca de caixa de teste. Não apago."
  rm -rf "${caixa:?}" || falhar CAIXA_NAO_APAGOU "Não consegui apagar $caixa"
  printf '{"ok":true,"codigo":"CAIXA_APAGADA","caixa":%s,"resumo":"Caixa apagada."}\n' "$(js "$caixa")"
}

listar() {
  local itens="" c n
  if [ -d "$RAIZ_CAIXAS" ]; then
    for c in "$RAIZ_CAIXAS"/*; do
      [ -f "$c/$MARCA" ] || continue
      n="$(basename "$c")"
      printf '%s\t%s\n' "$n" "$(du -sh "$c" | cut -f1)" >&2
      itens="$itens${itens:+,}$(js "$n")"
    done
  fi
  printf '{"ok":true,"codigo":"CAIXAS","raiz":%s,"caixas":[%s]}\n' "$(js "$RAIZ_CAIXAS")" "$itens"
}

# Encerra um grupo de processos inteiro: TERM, CONT (um processo parado só morre ao continuar),
# e KILL em quem sobrar depois de alguns segundos.
encerrar_grupo() {
  local g="$1" _
  kill -0 -- "-$g" 2>/dev/null || return 0
  kill -TERM -- "-$g" 2>/dev/null
  kill -CONT -- "-$g" 2>/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    kill -0 -- "-$g" 2>/dev/null || return 0
    sleep 0.3
  done
  kill -KILL -- "-$g" 2>/dev/null
  return 0
}

rodar() {
  # rodar <nome> <apagar_no_fim:0|1> -- <comando...>
  local nome="$1" apagar_fim="$2"; shift 2
  [ "${1:-}" = "--" ] && shift
  [ $# -gt 0 ] || falhar CAIXA_ARGUMENTO "Falta o comando depois de --."
  local caixa
  exigir_nome "$nome"
  caixa="$RAIZ_CAIXAS/$nome"
  [ -f "$caixa/$MARCA" ] || falhar CAIXA_NAO_EXISTE "A caixa \"$nome\" não existe. Monte antes: $0 montar $nome"

  # Grupo de processos próprio para o comando (controle de tarefas ligado).
  set -m
  (
    cd "$caixa/estudio" || exit 1
    limpar_cache_herdado
    export ESTUDIO_FERRAMENTAS="$caixa/ferramentas"
    export ESTUDIO_REPO="$caixa/estudio"
    export ESTUDIO_CACHE_COMUM=1
    exec "$@"
  ) &
  local grupo=$!
  set +m

  # Vigia, num grupo próprio: se este script morrer sem chance de limpar (kill -9, o grupo
  # dele encerrado pelo assistente), o vigia encerra o grupo do comando e, no executar, apaga
  # a caixa. Ele mesmo sai quando o grupo do comando termina.
  local eu=$$
  set -m
  (
    trap '' HUP INT TERM
    while kill -0 "$eu" 2>/dev/null && kill -0 -- "-$grupo" 2>/dev/null; do sleep 1; done
    if ! kill -0 "$eu" 2>/dev/null; then
      encerrar_grupo "$grupo"
      if [ "$apagar_fim" = "1" ] && [ -f "$caixa/$MARCA" ] && [ ! -L "$caixa" ]; then rm -rf "${caixa:?}"; fi
    fi
  ) </dev/null >/dev/null 2>&1 &
  set +m

  local codigo=0 apagada=false
  finalizar() {
    encerrar_grupo "$grupo"
    # Em subshell: se o apagar falhar, ele não derruba este script nem o código do comando.
    if [ "$apagar_fim" = "1" ] && ( apagar "$nome" ) >/dev/null; then apagada=true; fi
  }
  # shellcheck disable=SC2329  # chamada pelos traps logo abaixo
  interrompido() {
    finalizar
    trap - EXIT INT TERM HUP
    printf '{"ok":false,"codigo":%s,"saida":%s,"caixa_apagada":%s}\n' "$(js "COMANDO_INTERROMPIDO")" "$1" "$apagada"
    exit "$1"
  }
  trap 'interrompido 130' INT
  trap 'interrompido 143' TERM HUP
  trap 'finalizar' EXIT
  wait "$grupo"
  codigo=$?
  finalizar
  trap - EXIT INT TERM HUP
  printf '{"ok":%s,"codigo":%s,"saida":%s,"caixa_apagada":%s}\n' \
    "$([ "$codigo" = 0 ] && echo true || echo false)" "$(js "COMANDO_TERMINOU")" "$codigo" "$apagada"
  return "$codigo"
}

acao="${1:-}"
[ $# -gt 0 ] && shift
case "$acao" in
  montar)
    [ $# -ge 1 ] || falhar CAIXA_ARGUMENTO "Uso: $0 montar <nome> [--de <worktree>] [--com <caminho>]..."
    montar "$@"
    ;;
  rodar)
    [ $# -ge 1 ] || falhar CAIXA_ARGUMENTO "Uso: $0 rodar <nome> -- <comando>"
    n="$1"; shift
    rodar "$n" 0 "$@"
    exit $?
    ;;
  executar)
    [ $# -ge 1 ] || falhar CAIXA_ARGUMENTO "Uso: $0 executar <nome> [--de <worktree>] [--com <caminho>]... -- <comando>"
    n="$1"; shift
    opcoes=()
    while [ $# -gt 0 ] && [ "$1" != "--" ]; do opcoes+=("$1"); shift; done
    [ "${1:-}" = "--" ] || falhar CAIXA_ARGUMENTO "Falta o -- antes do comando."
    exigir_nome "$n"
    # Uma caixa que já existe é de outra rodada: não monta por cima nem apaga.
    [ -e "$RAIZ_CAIXAS/$n" ] && falhar CAIXA_JA_EXISTE "A caixa \"$n\" já existe em $RAIZ_CAIXAS/$n. Apague antes: $0 apagar $n"
    # Daqui em diante a caixa é desta rodada e sai sempre, inclusive se a montagem for
    # interrompida (trap) ou se este script for morto à força (vigia).
    trap 'limpar_desta_rodada "$n"' EXIT
    trap 'limpar_desta_rodada "$n"; trap - EXIT; printf "{\"ok\":false,\"codigo\":\"COMANDO_INTERROMPIDO\",\"saida\":130,\"caixa_apagada\":true}\n"; exit 130' INT
    trap 'limpar_desta_rodada "$n"; trap - EXIT; printf "{\"ok\":false,\"codigo\":\"COMANDO_INTERROMPIDO\",\"saida\":143,\"caixa_apagada\":true}\n"; exit 143' TERM HUP
    eu=$$
    set -m
    (
      trap '' HUP INT TERM
      while kill -0 "$eu" 2>/dev/null; do sleep 1; done
      limpar_desta_rodada "$n"
    ) </dev/null >/dev/null 2>&1 &
    set +m
    montar "$n" "${opcoes[@]+"${opcoes[@]}"}" || exit 1
    rodar "$n" 1 "$@"
    exit $?
    ;;
  apagar)
    [ $# -ge 1 ] || falhar CAIXA_ARGUMENTO "Uso: $0 apagar <nome>"
    apagar "$1"
    ;;
  listar)
    listar
    ;;
  *)
    falhar CAIXA_ARGUMENTO "Uso: $0 montar|rodar|executar|apagar|listar (veja o começo do arquivo)."
    ;;
esac
